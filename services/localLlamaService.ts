import { AppMode, Attachment, Message, Role, Skill } from '../types';
import {
  LOCAL_LLAMA_MODEL_EXCLUSIONS,
  LOCAL_LLAMA_MODEL_PREFERENCE,
  LOCAL_LLAMA_URL,
} from '../constants';
import { composeSkillInstructionBlock } from '../utils/skillUtils';
import {
  isLocalFallbackCapableMode,
  isLocalInferenceOriginAllowed,
  isLocalPrimaryCapableMode,
} from '../utils/localFallbackRouting';
import { isAbortError } from '../utils/runtimeReliability';

interface LocalChatOptions {
  history: Message[];
  newMessage: string;
  attachments: Attachment[];
  onChunk: (text: string) => void;
  userName: string;
  customInstruction?: string | null;
  memoryContext?: string;
  projectContext?: string;
  recallContext?: string;
  artifactContext?: string;
  skillContext?: Pick<Skill, 'name' | 'instructions'> | null;
  mode?: AppMode;
  isFallback?: boolean;
  signal?: AbortSignal;
}

interface LocalCompletionOptions {
  systemPrompt?: string;
  prompt: string;
  maxTokens?: number;
  temperature?: number;
  signal?: AbortSignal;
}

interface LocalModel {
  id: string;
  architecture?: {
    input_modalities?: string[];
  };
}

interface LocalChatResult {
  text: string;
  model: string;
}

const LOCAL_URL_STORAGE_KEY = 'wesai_local_llama_url';
const LOCAL_PREFERENCE_STORAGE_KEY = 'wesai_local_llama_preferred';
const LOCAL_MODEL_STORAGE_KEY = 'wesai_local_llama_model';
const LOCAL_PROBE_TIMEOUT_MS = 2500;
let cachedModelId: string | null = null;

const getLocalUrl = (): string => {
  if (typeof window === 'undefined') return LOCAL_LLAMA_URL;
  const configured = window.localStorage.getItem(LOCAL_URL_STORAGE_KEY)?.trim();
  return (configured || LOCAL_LLAMA_URL).replace(/\/$/, '');
};

export interface LocalLlamaStatus {
  available: boolean;
  endpoint: string;
  models: string[];
  activeModel: string | null;
  latencyMs: number;
  checkedAt: number;
  detail: string;
}

export const getLocalLlamaPreference = (): boolean => {
  if (!isLocalInferenceOriginAllowed()) return false;
  return window.localStorage.getItem(LOCAL_PREFERENCE_STORAGE_KEY) === 'true';
};

export const setLocalLlamaPreference = (enabled: boolean): void => {
  if (typeof window === 'undefined') return;
  if (enabled && !isLocalInferenceOriginAllowed()) return;
  window.localStorage.setItem(LOCAL_PREFERENCE_STORAGE_KEY, String(enabled));
  window.dispatchEvent(new CustomEvent('wesai-local-preference-change'));
};

export const getLocalLlamaModelSelection = (): string | null => {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(LOCAL_MODEL_STORAGE_KEY)?.trim() || null;
};

export const setLocalLlamaModelSelection = (modelId: string | null): void => {
  if (typeof window === 'undefined') return;
  const normalized = modelId?.trim() || null;
  if (normalized) {
    window.localStorage.setItem(LOCAL_MODEL_STORAGE_KEY, normalized);
  } else {
    window.localStorage.removeItem(LOCAL_MODEL_STORAGE_KEY);
  }
  cachedModelId = normalized;
  window.dispatchEvent(new CustomEvent('wesai-local-model-change', {
    detail: { modelId: normalized },
  }));
};

const isLocalCapableMode = (mode: AppMode): boolean => isLocalPrimaryCapableMode(mode);

export const canUseLocalLlama = (mode: AppMode): boolean =>
  isLocalPrimaryCapableMode(mode) && isLocalInferenceOriginAllowed();

export const canFallbackToLocalLlama = (mode: AppMode): boolean =>
  isLocalFallbackCapableMode(mode) && isLocalInferenceOriginAllowed();

const fetchLocalModels = async (signal?: AbortSignal): Promise<LocalModel[]> => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), LOCAL_PROBE_TIMEOUT_MS);
  const forwardAbort = () => controller.abort();
  if (signal?.aborted) {
    clearTimeout(timeout);
    controller.abort();
  } else {
    signal?.addEventListener('abort', forwardAbort, { once: true });
  }

  try {
    const response = await fetch(`${getLocalUrl()}/v1/models`, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`Local model server unavailable (${response.status}).`);
    }

    const payload = await response.json().catch(() => ({}));
    return Array.isArray(payload?.data)
      ? (payload.data as LocalModel[]).filter(
          (model) => model?.id && !LOCAL_LLAMA_MODEL_EXCLUSIONS.includes(model.id)
        )
      : [];
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', forwardAbort);
  }
};

const selectLocalModel = (models: LocalModel[]): LocalModel | undefined => {
  const selectedId = getLocalLlamaModelSelection();
  return (
    (selectedId ? models.find((model) => model.id === selectedId) : undefined) ||
    LOCAL_LLAMA_MODEL_PREFERENCE.map((preferred) => models.find((model) => model?.id === preferred)).find(Boolean) ||
    models[0]
  );
};

export const getLocalLlamaDefaultModel = (modelIds: string[]): string | null =>
  selectLocalModel(modelIds.map((id) => ({ id })))?.id || null;

const getLocalModel = async (signal?: AbortSignal): Promise<LocalModel> => {
  const selectedId = getLocalLlamaModelSelection();
  if (cachedModelId && (!selectedId || selectedId === cachedModelId)) return { id: cachedModelId };

  const models = await fetchLocalModels(signal);
  const selected = selectLocalModel(models);

  if (!selected?.id) {
    throw new Error('No local llama.cpp model is available.');
  }

  cachedModelId = selected.id;
  return selected;
};

export const checkLocalLlamaStatus = async (signal?: AbortSignal): Promise<LocalLlamaStatus> => {
  const startedAt = Date.now();
  const endpoint = getLocalUrl();
  try {
    const models = await fetchLocalModels(signal);
    const selected = selectLocalModel(models);
    if (!selected?.id) throw new Error('No local llama.cpp model is available.');

    cachedModelId = selected.id;
    return {
      available: true,
      endpoint,
      models: models.map((model) => model.id),
      activeModel: selected.id,
      latencyMs: Date.now() - startedAt,
      checkedAt: Date.now(),
      detail: `${models.length} cached model${models.length === 1 ? '' : 's'} discovered`,
    };
  } catch (error: any) {
    cachedModelId = null;
    return {
      available: false,
      endpoint,
      models: [],
      activeModel: null,
      latencyMs: Date.now() - startedAt,
      checkedAt: Date.now(),
      detail: error?.message || 'Local model server is unavailable.',
    };
  }
};

const toLocalRole = (role: Role): 'user' | 'assistant' | 'system' => {
  if (role === Role.MODEL) return 'assistant';
  if (role === Role.SYSTEM) return 'system';
  return 'user';
};

const buildUserContent = (text: string, attachments: Attachment[]) => {
  const imageParts = attachments
    .filter((attachment) => attachment.mimeType.toLowerCase().startsWith('image/'))
    .map((attachment) => ({
      type: 'image_url',
      image_url: {
        url: `data:${attachment.mimeType};base64,${attachment.data}`,
      },
    }));

  if (imageParts.length === 0) return text;

  return [
    { type: 'text', text: text || 'Please inspect the attached image.' },
    ...imageParts,
  ];
};

const buildLocalMessages = ({
  history,
  newMessage,
  attachments,
  userName,
  customInstruction,
  memoryContext,
  projectContext,
  recallContext,
  artifactContext,
  skillContext,
  mode,
  isFallback,
}: Omit<LocalChatOptions, 'onChunk' | 'signal'>) => {
  const skillBlock = composeSkillInstructionBlock(skillContext);
  const systemParts = [
    `You are WesAI, a helpful generalist AI workspace partner. Address the user as ${userName || 'Partner'}.`,
    isFallback && mode === AppMode.SEARCH
      ? 'Web Search is temporarily unavailable, so you are answering via the local offline fallback model without live web search or tools. Be concise and honest about limitations.'
      : 'You are running locally in offline mode. Be concise, honest about limitations, and do not claim to have used tools or current web data.',
    skillBlock,
    projectContext?.trim() ? `Active Project Context:\n${projectContext.trim().slice(0, 6000)}` : '',
    recallContext?.trim() ? `Relevant Excerpts From Past Chats:\n${recallContext.trim().slice(0, 2400)}` : '',
    artifactContext?.trim()
      ? `Active Open Artifact & Runtime Console:\n${artifactContext.trim().slice(0, 40000)}`
      : '',
    customInstruction?.trim() ? `User custom instruction:\n${customInstruction.trim().slice(0, 8000)}` : '',
    memoryContext?.trim() ? `Relevant user memory:\n${memoryContext.trim().slice(0, 8000)}` : '',
  ].filter(Boolean);

  return [
    { role: 'system', content: systemParts.join('\n\n') },
    ...history.slice(-40).map((message) => ({
      role: toLocalRole(message.role),
      content: message.content,
    })),
    { role: 'user', content: buildUserContent(newMessage, attachments) },
  ];
};

export const streamLocalLlamaResponse = async ({
  history,
  newMessage,
  attachments,
  onChunk,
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
}: LocalChatOptions): Promise<LocalChatResult> => {
  try {
    const model = await getLocalModel(signal);
    const response = await fetch(`${getLocalUrl()}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: model.id,
        messages: buildLocalMessages({
          history,
          newMessage,
          attachments,
          userName,
          customInstruction,
          memoryContext,
          projectContext,
          recallContext,
          artifactContext,
          skillContext,
          mode,
          isFallback,
        }),
        stream: true,
        temperature: 0.7,
        max_tokens: 2048,
      }),
      signal,
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new Error(detail || `Local model request failed (${response.status}).`);
    }
    if (!response.body) throw new Error('Local model streaming response unavailable.');

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let finalText = '';

    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const frames = buffer.split(/\r?\n\r?\n/);
        buffer = frames.pop() ?? '';

        for (const frame of frames) {
          for (const line of frame.split(/\r?\n/)) {
            if (!line.startsWith('data:')) continue;
            const payload = line.slice(5).trim();
            if (!payload || payload === '[DONE]') continue;

            try {
              const event = JSON.parse(payload);
              const delta = event?.choices?.[0]?.delta?.content;
              if (typeof delta === 'string' && delta) {
                finalText += delta;
                onChunk(finalText);
              }
            } catch {
              // Ignore malformed SSE chunks
            }
          }
        }
      }
    } finally {
      reader.releaseLock();
    }

    return { text: finalText, model: model.id };
  } catch (err) {
    if (!signal?.aborted && !isAbortError(err)) {
      cachedModelId = null;
    }
    throw err;
  }
};

export const completeLocalLlamaPrompt = async ({
  systemPrompt,
  prompt,
  maxTokens = 512,
  temperature = 0.4,
  signal,
}: LocalCompletionOptions): Promise<LocalChatResult> => {
  if (typeof window === 'undefined') {
    throw new Error('Local model server is unavailable outside the browser.');
  }

  try {
    const model = await getLocalModel(signal);
    const messages = [
      ...(systemPrompt?.trim() ? [{ role: 'system', content: systemPrompt.trim() }] : []),
      { role: 'user', content: prompt },
    ];

    const response = await fetch(`${getLocalUrl()}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: model.id,
        messages,
        stream: false,
        temperature,
        max_tokens: maxTokens,
      }),
      signal,
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new Error(detail || `Local model request failed (${response.status}).`);
    }

    const payload = await response.json().catch(() => ({}));
    const text = String(payload?.choices?.[0]?.message?.content ?? '').trim();
    if (!text) {
      throw new Error('Local model returned an empty completion.');
    }

    return { text, model: model.id };
  } catch (err) {
    if (!signal?.aborted && !isAbortError(err)) {
      cachedModelId = null;
    }
    throw err;
  }
};

export const resetLocalLlamaModelCache = () => {
  cachedModelId = null;
};

export { isLocalCapableMode };
