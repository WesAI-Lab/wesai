import { Message, Attachment, AppMode, GroundingSource, Skill } from '../types';
import { getCurrentUserIdToken } from './authService';
import { buildMemoryPromptContext } from './memoryService';
import {
  canFallbackToLocalLlama,
  canUseLocalLlama,
  completeLocalLlamaPrompt,
  getLocalLlamaPreference,
  streamLocalLlamaResponse,
} from './localLlamaService';
import { getStoredGeminiModelSelection } from '../utils/geminiModelRouting';
import {
  executeWithLocalFallback,
  normalizeGeneratedChatTitle,
} from '../utils/localFallbackRouting';
import type { ArtifactKind } from '../contexts/ArtifactContext';
import {
  buildArtifactEditPrompts,
  stripCodeFenceFromArtifactEdit,
  validateArtifactEditRequest,
} from '../utils/artifactEditUtils';

export interface StreamFallbackNotice {
  reason: 'quota_cooldown' | 'key_rotation' | 'model_fallback' | 'local_fallback' | 'groq_fallback';
  fromModel?: string;
  toModel?: string;
}

export const streamChatResponse = async (
  history: Message[],
  newMessage: string,
  attachments: Attachment[],
  onChunk: (text: string, metadata?: GroundingSource[]) => void,
  userName: string = 'Partner',
  mode: AppMode = AppMode.CHAT,
  signal?: AbortSignal,
  activeSkill?: Pick<Skill, 'name' | 'instructions'> | null,
  workspaceContext?: { projectContext?: string; recallContext?: string },
  onFallback?: (notice: StreamFallbackNotice) => void
): Promise<{ text: string; metadata: GroundingSource[]; toolCalls: any[] }> => {
  const customInstruction =
    typeof window !== 'undefined' ? localStorage.getItem('wesai_custom_instruction') : null;
  const memoryContext =
    typeof window !== 'undefined' ? buildMemoryPromptContext() : undefined;
  const projectContext = workspaceContext?.projectContext?.trim() || undefined;
  const recallContext = workspaceContext?.recallContext?.trim() || undefined;
  const skillContext =
    activeSkill?.name?.trim() && activeSkill?.instructions?.trim()
      ? {
          name: activeSkill.name.trim(),
          instructions: activeSkill.instructions.trim(),
        }
      : undefined;

  const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
  const preferLocal = getLocalLlamaPreference();
  const preferredModel = getStoredGeminiModelSelection() ?? undefined;

  const runLocal = async (isFallback: boolean) => {
    const result = await streamLocalLlamaResponse({
      history,
      newMessage,
      attachments,
      onChunk: (text) => onChunk(text, []),
      userName,
      customInstruction,
      memoryContext,
      projectContext,
      recallContext,
      skillContext,
      mode,
      isFallback,
      signal,
    });
    return { text: result.text, metadata: [], toolCalls: [] };
  };

  const runRemote = async () => {
    const idToken = await getCurrentUserIdToken();
    const response = await fetch('/api/gemini/chat/stream', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
      },
      body: JSON.stringify({
        history,
        newMessage,
        attachments,
        userName,
        mode,
        preferredModel,
        customInstruction: customInstruction || undefined,
        memoryContext,
        projectContext,
        recallContext,
        skillContext,
      }),
      signal,
    });

    if (!response.ok) {
      let errorMessage = `Request failed (${response.status})`;
      try {
        const errData = await response.json();
        if (errData?.error) errorMessage = errData.error;
      } catch {
        // Use fallback status message
      }
      throw new Error(errorMessage);
    }

    if (!response.body) {
      throw new Error('Streaming response unavailable.');
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let finalText = '';
    let finalMetadata: GroundingSource[] = [];
    let finalToolCalls: any[] = [];

    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const frames = buffer.split('\n\n');
        buffer = frames.pop() ?? '';

        for (const frame of frames) {
          const lines = frame.split('\n');
          for (const line of lines) {
            if (!line.startsWith('data:')) continue;
            const payloadStr = line.slice(5).trim();
            if (!payloadStr) continue;

            let event: any;
            try {
              event = JSON.parse(payloadStr);
            } catch {
              continue;
            }

            if (event.type === 'chunk') {
              finalText = event.text ?? finalText;
              finalMetadata = Array.isArray(event.metadata) ? event.metadata : finalMetadata;
              onChunk(finalText, finalMetadata);
            } else if (event.type === 'fallback') {
              onFallback?.({
                reason:
                  event.reason === 'quota_cooldown' ||
                  event.reason === 'key_rotation' ||
                  event.reason === 'model_fallback' ||
                  event.reason === 'groq_fallback'
                    ? event.reason
                    : 'model_fallback',
                fromModel: typeof event.fromModel === 'string' ? event.fromModel : undefined,
                toModel: typeof event.toModel === 'string' ? event.toModel : undefined,
              });
            } else if (event.type === 'done') {
              finalText = event.text ?? finalText;
              finalMetadata = Array.isArray(event.metadata) ? event.metadata : finalMetadata;
              finalToolCalls = Array.isArray(event.toolCalls) ? event.toolCalls : [];
              onChunk(finalText, finalMetadata);
              return { text: finalText, metadata: finalMetadata, toolCalls: finalToolCalls };
            } else if (event.type === 'error') {
              throw new Error(event.error || 'Generation failed.');
            }
          }
        }
      }
    } catch (err: any) {
      if (err?.name === 'AbortError' || signal?.aborted) {
        return { text: finalText, metadata: finalMetadata, toolCalls: finalToolCalls };
      }
      throw err;
    } finally {
      reader.releaseLock();
    }

    return { text: finalText, metadata: finalMetadata, toolCalls: finalToolCalls };
  };

  let triedLocalPrimary = false;
  const { result } = await executeWithLocalFallback({
    preferLocal,
    isOnline,
    allowLocalPrimary: canUseLocalLlama(mode),
    allowLocalFallback: canFallbackToLocalLlama(mode),
    signal,
    runRemote,
    runLocal: () => {
      const isFallback = !((preferLocal || !isOnline) && !triedLocalPrimary && canUseLocalLlama(mode));
      triedLocalPrimary = true;
      if (isFallback) {
        onFallback?.({ reason: 'local_fallback' });
      }
      return runLocal(isFallback);
    },
  });

  return result;
};

export const generateImage = async (
  prompt: string
): Promise<{ url: string; mimeType: string }> => {
  const response = await fetch('/api/gemini/image', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data?.url) {
    throw new Error(data?.error || 'No image generated.');
  }

  return {
    url: data.url,
    mimeType: data.mimeType || 'image/png',
  };
};

export const generateChatTitle = async (
  userMessage: string,
  assistantMessage?: string
): Promise<string> => {
  const preferredModel = getStoredGeminiModelSelection() ?? undefined;
  const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
  const preferLocal = getLocalLlamaPreference();
  const canLocal = typeof window !== 'undefined';

  const { result } = await executeWithLocalFallback({
    preferLocal,
    isOnline,
    allowLocalPrimary: canLocal,
    allowLocalFallback: canLocal,
    runRemote: async () => {
      const response = await fetch('/api/gemini/title', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userMessage: userMessage.slice(0, 1000),
          assistantMessage: assistantMessage?.slice(0, 1000),
          preferredModel,
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data?.title) {
        throw new Error(data?.error || 'Could not generate title.');
      }

      return String(data.title).trim();
    },
    runLocal: async () => {
      const clippedUser = userMessage.trim().slice(0, 800);
      const clippedAssistant = assistantMessage?.trim().slice(0, 800) || '';
      const prompt = `Generate a concise, descriptive title (3 to 6 words, max 48 characters) for the chat below.
Rules:
- Return ONLY the title text, with no quotation marks, no markdown, no prefixes like "Title:", and no trailing period.
- Use natural Title Case matching the user's language.
- Focus on the core topic or goal, not greetings.

User: ${clippedUser || '(attachment or short message)'}${clippedAssistant ? `\nAssistant: ${clippedAssistant}` : ''}`;

      const completion = await completeLocalLlamaPrompt({
        prompt,
        maxTokens: 32,
        temperature: 0.3,
      });
      const cleaned = normalizeGeneratedChatTitle(completion.text);
      if (!cleaned) {
        throw new Error('Could not generate local title.');
      }
      return cleaned;
    },
  });

  return result;
};

export const editArtifactWithAI = async (params: {
  instruction: string;
  content: string;
  kind: ArtifactKind;
  language?: string;
  title?: string;
  signal?: AbortSignal;
}): Promise<{ content: string; model?: string; route: 'remote' | 'local' | 'local_fallback' }> => {
  const validated = validateArtifactEditRequest(params);
  if (validated.ok === false) {
    throw new Error(validated.error);
  }

  const preferredModel = getStoredGeminiModelSelection() ?? undefined;
  const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
  const preferLocal = getLocalLlamaPreference();
  const canLocal = typeof window !== 'undefined';

  const { result, route } = await executeWithLocalFallback({
    preferLocal,
    isOnline,
    allowLocalPrimary: canLocal,
    allowLocalFallback: canLocal,
    signal: params.signal,
    runRemote: async () => {
      const response = await fetch('/api/gemini/artifact/edit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          instruction: validated.data.instruction,
          content: validated.data.content,
          kind: validated.data.kind,
          language: validated.data.language,
          title: validated.data.title,
          preferredModel,
        }),
        signal: params.signal,
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data?.content) {
        throw new Error(data?.error || 'Could not apply AI edit to this artifact.');
      }

      return {
        content: String(data.content),
        model: typeof data.model === 'string' ? data.model : undefined,
      };
    },
    runLocal: async () => {
      const { systemInstruction, prompt } = buildArtifactEditPrompts(validated.data);
      const completion = await completeLocalLlamaPrompt({
        systemPrompt: systemInstruction,
        prompt,
        maxTokens: 4096,
        temperature: 0.25,
        signal: params.signal,
      });
      const cleaned = stripCodeFenceFromArtifactEdit(
        completion.text,
        validated.data.language,
        validated.data.kind
      );
      if (!cleaned) {
        throw new Error('Local model returned an empty artifact edit.');
      }
      return {
        content: cleaned,
        model: completion.model,
      };
    },
  });

  return {
    content: result.content,
    model: result.model,
    route,
  };
};

