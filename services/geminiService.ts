import { Message, Attachment, AppMode, GroundingSource, Skill } from '../types';
import { getCachedCustomInstruction, getCurrentUserIdToken } from './authService';
import { emitQuotaUpdated } from './quotaService';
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
import { matchSkillLocallyForAuto } from '../utils/skillSuggest';
import {
  buildSkillCandidateCatalog,
  buildSkillRouterPrompt,
  parseSkillRouterResponse,
} from '../utils/skillRoutingUtils';

export interface StreamFallbackNotice {
  reason: 'quota_cooldown' | 'key_rotation' | 'model_fallback' | 'local_fallback' | 'groq_fallback';
  fromModel?: string;
  toModel?: string;
}

export type AutoSkillSource = 'auto-local' | 'auto-ai' | 'manual' | 'none';

export interface AutoSkillResolution {
  skill: Skill | null;
  source: AutoSkillSource;
  reason?: string;
}

const AUTO_SKILL_ROUTE_TIMEOUT_MS = 2600;

export async function resolveAutoSkillForPrompt(params: {
  prompt: string;
  allSkills: readonly Skill[];
  recentUserMessages?: readonly string[];
  mode?: AppMode;
  hasAttachments?: boolean;
  signal?: AbortSignal;
}): Promise<AutoSkillResolution> {
  const {
    prompt,
    allSkills,
    recentUserMessages = [],
    mode = AppMode.CHAT,
    hasAttachments = false,
    signal,
  } = params;

  const localMatch = matchSkillLocallyForAuto(prompt, allSkills, { hasAttachments });
  if (localMatch.shouldSkipAiRouter) {
    return { skill: null, source: 'none' };
  }

  if (localMatch.confidence === 'high' && localMatch.skill) {
    return {
      skill: localMatch.skill,
      source: 'auto-local',
      reason: localMatch.reason,
    };
  }

  const catalog = buildSkillCandidateCatalog(allSkills);
  if (catalog.length === 0) {
    return { skill: null, source: 'none' };
  }

  const fallbackResult: AutoSkillResolution =
    localMatch.confidence === 'medium' && localMatch.skill
      ? { skill: localMatch.skill, source: 'auto-local', reason: localMatch.reason }
      : { skill: null, source: 'none' };

  const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
  const preferLocal = getLocalLlamaPreference();
  const preferredModel = getStoredGeminiModelSelection() ?? undefined;

  const timeoutController = new AbortController();
  const timeoutId = setTimeout(() => timeoutController.abort('timeout'), AUTO_SKILL_ROUTE_TIMEOUT_MS);
  const handleExternalAbort = () => timeoutController.abort('user_abort');

  if (signal?.aborted) {
    clearTimeout(timeoutId);
    throw new Error('Aborted by user');
  }
  signal?.addEventListener('abort', handleExternalAbort, { once: true });

  try {
    const allowedIds = new Set(catalog.map((c) => c.id));
    const canLocal = canUseLocalLlama(mode) || canFallbackToLocalLlama(mode);

    const { result } = await executeWithLocalFallback({
      preferLocal,
      isOnline,
      allowLocalPrimary: canUseLocalLlama(mode),
      allowLocalFallback: canLocal,
      signal: timeoutController.signal,
      runRemote: async () => {
        const idToken = await getCurrentUserIdToken();
        const response = await fetch('/api/gemini/skills/route', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
          },
          body: JSON.stringify({
            prompt: prompt.slice(0, 2500),
            candidates: catalog,
            recentUserMessages: recentUserMessages.slice(-3),
            mode,
            preferredModel,
          }),
          signal: timeoutController.signal,
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(data?.error || 'Skill routing request failed.');
        }
        const skillId = typeof data?.skillId === 'string' ? data.skillId : null;
        const reason = typeof data?.reason === 'string' ? data.reason : undefined;
        return { skillId, reason };
      },
      runLocal: async () => {
        const routerPrompt = buildSkillRouterPrompt({
          prompt: prompt.slice(0, 2500),
          candidates: catalog,
          recentUserMessages: recentUserMessages.slice(-3),
          mode,
        });
        const completion = await completeLocalLlamaPrompt({
          prompt: routerPrompt,
          maxTokens: 96,
          temperature: 0.1,
          signal: timeoutController.signal,
        });
        return parseSkillRouterResponse(completion.text, allowedIds);
      },
    });

    if (!result.skillId) {
      return { skill: null, source: 'none', reason: result.reason };
    }

    const chosenSkill = allSkills.find((s) => s.id === result.skillId) ?? null;
    if (!chosenSkill) {
      return fallbackResult;
    }

    return {
      skill: chosenSkill,
      source: 'auto-ai',
      reason: result.reason || `Selected ${chosenSkill.name}`,
    };
  } catch (err: any) {
    if (signal?.aborted) {
      throw new Error('Aborted by user');
    }
    return fallbackResult;
  } finally {
    clearTimeout(timeoutId);
    signal?.removeEventListener('abort', handleExternalAbort);
  }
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
  workspaceContext?: {
    projectContext?: string;
    recallContext?: string;
    artifactContext?: string;
    currentTags?: string[];
    currentProjectTags?: string[];
  },
  onFallback?: (notice: StreamFallbackNotice) => void
): Promise<{ text: string; metadata: GroundingSource[]; toolCalls: any[] }> => {
  const customInstruction =
    typeof window !== 'undefined' ? getCachedCustomInstruction() || null : null;
  const memoryContext =
    typeof window !== 'undefined'
      ? buildMemoryPromptContext({
          currentTags: workspaceContext?.currentTags,
          currentProjectTags: workspaceContext?.currentProjectTags,
          query: newMessage,
        })
      : undefined;
  const projectContext = workspaceContext?.projectContext?.trim() || undefined;
  const recallContext = workspaceContext?.recallContext?.trim() || undefined;
  const artifactContext = workspaceContext?.artifactContext?.trim() || undefined;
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
      artifactContext,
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
        artifactContext,
        skillContext,
      }),
      signal,
    });

    if (!response.ok) {
      let errorMessage = `Request failed (${response.status})`;
      try {
        const errData = await response.json();
        if (errData?.error) errorMessage = errData.error;
        if (errData?.quota) emitQuotaUpdated(errData.quota);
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
              emitQuotaUpdated();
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
  const idToken = await getCurrentUserIdToken();
  const response = await fetch('/api/gemini/image', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
    },
    body: JSON.stringify({ prompt }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data?.url) {
    if (data?.quota) emitQuotaUpdated(data.quota);
    throw new Error(data?.error || 'No image generated.');
  }

  emitQuotaUpdated();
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
      const idToken = await getCurrentUserIdToken();
      const response = await fetch('/api/gemini/title', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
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

export interface RepairArtifactParams {
  code: string;
  language: string;
  fileName?: string | null;
  errors: string[];
  attempt: number;
  signal?: AbortSignal;
}

export interface RepairArtifactResponse {
  content: string;
  summary: string;
  attempt: number;
}

export const repairArtifactWithAI = async (
  params: RepairArtifactParams
): Promise<RepairArtifactResponse> => {
  const preferredModel = getStoredGeminiModelSelection() ?? undefined;
  const idToken = await getCurrentUserIdToken();
  const response = await fetch('/api/gemini/artifact/repair', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
    },
    signal: params.signal,
    body: JSON.stringify({
      code: params.code,
      language: params.language,
      fileName: params.fileName ?? null,
      errors: params.errors.slice(0, 6),
      attempt: params.attempt,
      preferredModel,
    }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || typeof data?.content !== 'string') {
    throw new Error(data?.error || 'Could not auto-repair artifact.');
  }

  return {
    content: data.content,
    summary: typeof data.summary === 'string' ? data.summary : 'Fixed sandbox error.',
    attempt: typeof data.attempt === 'number' ? data.attempt : params.attempt,
  };
};
