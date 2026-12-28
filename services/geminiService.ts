import { Message, Attachment, AppMode, GroundingSource, Skill } from '../types';
import { buildMemoryPromptContext } from './memoryService';
import {
  canUseLocalLlama,
  getLocalLlamaPreference,
  streamLocalLlamaResponse,
} from './localLlamaService';
import { getStoredGeminiModelSelection } from '../utils/geminiModelRouting';

export const streamChatResponse = async (
  history: Message[],
  newMessage: string,
  attachments: Attachment[],
  onChunk: (text: string, metadata?: GroundingSource[]) => void,
  userName: string = 'Partner',
  mode: AppMode = AppMode.CHAT,
  signal?: AbortSignal,
  activeSkill?: Pick<Skill, 'name' | 'instructions'> | null
): Promise<{ text: string; metadata: GroundingSource[]; toolCalls: any[] }> => {
  const customInstruction =
    typeof window !== 'undefined' ? localStorage.getItem('wesai_custom_instruction') : null;
  const memoryContext =
    typeof window !== 'undefined' ? buildMemoryPromptContext() : undefined;
  const skillContext =
    activeSkill?.name?.trim() && activeSkill?.instructions?.trim()
      ? {
          name: activeSkill.name.trim(),
          instructions: activeSkill.instructions.trim(),
        }
      : undefined;

  const preferLocal =
    (typeof navigator !== 'undefined' && navigator.onLine === false) || getLocalLlamaPreference();
  const shouldUseLocal = canUseLocalLlama(mode);

  const useLocal = async () => {
    const result = await streamLocalLlamaResponse({
      history,
      newMessage,
      attachments,
      onChunk: (text) => onChunk(text, []),
      userName,
      customInstruction,
      memoryContext,
      skillContext,
      signal,
    });
    return { text: result.text, metadata: [], toolCalls: [] };
  };

  if (shouldUseLocal && preferLocal) {
    try {
      return await useLocal();
    } catch (localError) {
      if (typeof navigator === 'undefined' || navigator.onLine === false) throw localError;
    }
  }

  const preferredModel = getStoredGeminiModelSelection() ?? undefined;

  try {
    const response = await fetch('/api/gemini/chat/stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        history,
        newMessage,
        attachments,
        userName,
        mode,
        preferredModel,
        customInstruction: customInstruction || undefined,
        memoryContext,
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
  } catch (remoteError) {
    if (!shouldUseLocal || signal?.aborted) throw remoteError;
    try {
      return await useLocal();
    } catch {
      throw remoteError;
    }
  }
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
};
