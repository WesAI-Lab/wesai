import {
  GoogleGenAI,
  ThinkingLevel,
  Type,
  type Content,
  type FunctionDeclaration,
  type GenerateContentResponse,
  type Part,
} from '@google/genai';
import {
  CONNECT_TIMEOUT_MS,
  DECISION_MODEL,
  FALLBACK_MODELS,
  SEARCH_MODEL,
  TEXT_MODEL,
  THINKING_MODEL,
  VIDEO_MODEL,
} from './config';
import {
  GeminiKeyPoolManager,
  loadGeminiKeySlotsFromEnv,
  type GeminiKeySlotConfig,
} from '../utils/geminiKeyPool';
import {
  normalizeGeminiModelSelection,
  resolveGeminiModelChain,
} from '../utils/geminiModelRouting';
import { recordGeminiCall } from '../utils/adminTelemetry';
import { extractAttachmentAsText } from '../utils/officeParser';
import { getSystemInstruction } from '../utils/promptUtils';
import {
  MAX_SKILL_INSTRUCTIONS_LEN,
  MAX_SKILL_NAME_LEN,
} from '../utils/skillUtils';

export interface GeminiClientBundle {
  slot: GeminiKeySlotConfig;
  ai: GoogleGenAI;
  liveAi: GoogleGenAI;
  decisionsAi: GoogleGenAI;
}

export interface IncomingAttachment {
  mimeType: string;
  data: string;
  fileName?: string;
}

export interface IncomingMessage {
  role?: string;
  content?: string;
  type?: string;
  attachments?: IncomingAttachment[];
}

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface IncomingSkillContext {
  name: string;
  instructions: string;
}

export type DecisionInputBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; data: string; mime_type: string }
  | { type: 'document'; data: string; mime_type: 'application/pdf' };

export type NormalizedQuestionsResult =
  | { ok: true; questions: Record<string, any> }
  | { ok: false; error: string };

export const generateImageTool: FunctionDeclaration = {
  name: 'generate_image',
  description:
    'Generates an image based on a text prompt. Use this when the user asks to draw, create, or generate an image.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      prompt: {
        type: Type.STRING,
        description: 'The detailed description of the image to generate.',
      },
    },
    required: ['prompt'],
  },
};

export function createGeminiCore() {
  const geminiKeyPool = new GeminiKeyPoolManager();
  const clientBundleCache = new Map<string, GeminiClientBundle>();
  let adminSelectedGeminiModel: string | null = null;

  const getAdminSelectedModel = () => adminSelectedGeminiModel;
  const setAdminSelectedModel = (model: string | null) => {
    adminSelectedGeminiModel = model;
  };

  const getEffectivePinnedGeminiModel = (requestPreferredModel: unknown): string | null => {
    if (requestPreferredModel === undefined) {
      return adminSelectedGeminiModel;
    }
    return normalizeGeminiModelSelection(requestPreferredModel);
  };

  const getConfiguredClientBundles = (): GeminiClientBundle[] => {
    const slots = loadGeminiKeySlotsFromEnv(process.env);
    if (slots.length === 0) {
      throw new Error('PROTOCOL_ERROR: Server Gemini API key is not configured.');
    }

    const activeCacheKeys = new Set(slots.map((slot) => `${slot.slotId}:${slot.apiKey}`));
    for (const cached of clientBundleCache.keys()) {
      if (!activeCacheKeys.has(cached)) {
        clientBundleCache.delete(cached);
      }
    }

    return slots.map((slot) => {
      const cacheKey = `${slot.slotId}:${slot.apiKey}`;
      const existing = clientBundleCache.get(cacheKey);
      if (existing) return existing;

      const bundle: GeminiClientBundle = {
        slot,
        ai: new GoogleGenAI({
          apiKey: slot.apiKey,
          apiVersion: 'v1beta',
          httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
        }),
        liveAi: new GoogleGenAI({
          apiKey: slot.apiKey,
          apiVersion: 'v1beta',
          httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
        }),
        decisionsAi: new GoogleGenAI({
          apiKey: slot.apiKey,
          apiVersion: 'v1beta',
          httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
        }),
      };
      clientBundleCache.set(cacheKey, bundle);
      return bundle;
    });
  };

  const ensureClients = (modelHint: string = TEXT_MODEL): GeminiClientBundle => {
    const bundles = getConfiguredClientBundles();
    const bestSlot = geminiKeyPool.pickBestSlot(
      bundles.map((b) => b.slot),
      modelHint
    );
    return bundles.find((b) => b.slot.slotId === bestSlot?.slotId) ?? bundles[0];
  };

  const runAdminTextCompletion = async (params: {
    prompt: string;
    systemInstruction?: string;
    mode?: 'chat' | 'thinking' | 'fast';
    endpoint: string;
    temperature?: number;
    maxOutputTokens?: number;
  }): Promise<{
    text: string;
    model: string;
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
  }> => {
    const bundles = getConfiguredClientBundles();
    const bundleBySlot = new Map(bundles.map((b) => [b.slot.slotId, b]));
    const mode = params.mode || 'chat';
    const defaultModel =
      mode === 'thinking'
        ? THINKING_MODEL
        : mode === 'fast'
          ? FALLBACK_MODELS[0] || TEXT_MODEL
          : TEXT_MODEL;

    const { models: modelsToTry } = resolveGeminiModelChain({
      defaultModelForMode: defaultModel,
      pinnedModel: getEffectivePinnedGeminiModel(undefined),
      fallbackModels: FALLBACK_MODELS,
      supportsFallback: true,
    });
    const attempts = geminiKeyPool.planAttempts(
      bundles.map((b) => b.slot),
      modelsToTry
    );

    let lastError: any = null;
    for (const plan of attempts) {
      const attemptStartedAt = Date.now();
      const bundle = bundleBySlot.get(plan.slot.slotId) ?? bundles[0];
      try {
        const response = await bundle.ai.models.generateContent({
          model: plan.model,
          contents: params.prompt,
          config: {
            ...(params.systemInstruction ? { systemInstruction: params.systemInstruction } : {}),
            ...(typeof params.temperature === 'number'
              ? { temperature: Math.max(0, Math.min(2, params.temperature)) }
              : {}),
            maxOutputTokens: Math.max(64, Math.min(8192, Number(params.maxOutputTokens) || 4096)),
          },
        });
        geminiKeyPool.recordSuccess(plan.slot.slotId, plan.model);
        const u = (response as any)?.usageMetadata;
        const inputTokens = Number(u?.promptTokenCount) || 0;
        const outputTokens = Number(u?.candidatesTokenCount) || 0;
        const totalTokens = Number(u?.totalTokenCount) || inputTokens + outputTokens;
        recordGeminiCall({
          endpoint: params.endpoint,
          model: plan.model,
          ok: true,
          statusCode: 200,
          latencyMs: Date.now() - attemptStartedAt,
          inputTokens,
          outputTokens,
          totalTokens,
        });
        return {
          text: response.text ?? '',
          model: plan.model,
          inputTokens,
          outputTokens,
          totalTokens,
        };
      } catch (err: any) {
        lastError = err;
        const parsedMsg = parseGeminiError(err);
        const { isQuota, isAuthOrBilling, cooldownMs } = classifyGeminiFailure(err, parsedMsg);
        geminiKeyPool.recordFailure({
          slotId: plan.slot.slotId,
          model: plan.model,
          isQuotaError: isQuota,
          isAuthOrBillingError: isAuthOrBilling,
          cooldownMs,
          errorSummary: parsedMsg.slice(0, 140),
        });
        recordGeminiCall({
          endpoint: params.endpoint,
          model: plan.model,
          ok: false,
          statusCode: isQuota ? 429 : 500,
          latencyMs: Date.now() - attemptStartedAt,
          errorSummary: parsedMsg.slice(0, 140),
        });
      }
    }

    throw new Error(lastError ? parseGeminiError(lastError) : 'WesAI generation failed.');
  };

  async function* streamAdminTextCompletion(params: {
    prompt: string;
    systemInstruction?: string;
    mode?: 'chat' | 'thinking' | 'fast';
    endpoint: string;
    temperature?: number;
    maxOutputTokens?: number;
    signal?: AbortSignal;
  }): AsyncGenerator<
    | { type: 'delta'; text: string; model: string }
    | { type: 'done'; text: string; model: string; inputTokens: number; outputTokens: number; totalTokens: number }
  > {
    const bundles = getConfiguredClientBundles();
    const bundleBySlot = new Map(bundles.map((b) => [b.slot.slotId, b]));
    const mode = params.mode || 'chat';
    const defaultModel =
      mode === 'thinking'
        ? THINKING_MODEL
        : mode === 'fast'
          ? FALLBACK_MODELS[0] || TEXT_MODEL
          : TEXT_MODEL;

    const { models: modelsToTry } = resolveGeminiModelChain({
      defaultModelForMode: defaultModel,
      pinnedModel: getEffectivePinnedGeminiModel(undefined),
      fallbackModels: FALLBACK_MODELS,
      supportsFallback: true,
    });
    const attempts = geminiKeyPool.planAttempts(
      bundles.map((b) => b.slot),
      modelsToTry
    );

    let lastError: any = null;
    for (const plan of attempts) {
      if (params.signal?.aborted) {
        return;
      }
      const attemptStartedAt = Date.now();
      const bundle = bundleBySlot.get(plan.slot.slotId) ?? bundles[0];
      let emittedAny = false;
      let fullText = '';
      let inputTokens = 0;
      let outputTokens = 0;
      let totalTokens = 0;

      try {
        const stream = await bundle.ai.models.generateContentStream({
          model: plan.model,
          contents: params.prompt,
          config: {
            ...(params.systemInstruction ? { systemInstruction: params.systemInstruction } : {}),
            ...(typeof params.temperature === 'number'
              ? { temperature: Math.max(0, Math.min(2, params.temperature)) }
              : {}),
            maxOutputTokens: Math.max(64, Math.min(8192, Number(params.maxOutputTokens) || 4096)),
          },
        });

        for await (const chunk of stream) {
          if (params.signal?.aborted) {
            return;
          }
          const delta = typeof chunk?.text === 'string' ? chunk.text : '';
          const u = (chunk as any)?.usageMetadata;
          if (u && typeof u === 'object') {
            inputTokens = Number(u.promptTokenCount) || inputTokens;
            outputTokens = Number(u.candidatesTokenCount) || outputTokens;
            totalTokens = Number(u.totalTokenCount) || inputTokens + outputTokens;
          }
          if (delta) {
            emittedAny = true;
            fullText += delta;
            yield { type: 'delta', text: delta, model: plan.model };
          }
        }

        geminiKeyPool.recordSuccess(plan.slot.slotId, plan.model);
        recordGeminiCall({
          endpoint: params.endpoint,
          model: plan.model,
          ok: true,
          statusCode: 200,
          latencyMs: Date.now() - attemptStartedAt,
          inputTokens,
          outputTokens,
          totalTokens,
        });
        yield {
          type: 'done',
          text: fullText,
          model: plan.model,
          inputTokens,
          outputTokens,
          totalTokens,
        };
        return;
      } catch (err: any) {
        lastError = err;
        const parsedMsg = parseGeminiError(err);
        const { isQuota, isAuthOrBilling, cooldownMs } = classifyGeminiFailure(err, parsedMsg);
        geminiKeyPool.recordFailure({
          slotId: plan.slot.slotId,
          model: plan.model,
          isQuotaError: isQuota,
          isAuthOrBillingError: isAuthOrBilling,
          cooldownMs,
          errorSummary: parsedMsg.slice(0, 140),
        });
        recordGeminiCall({
          endpoint: params.endpoint,
          model: plan.model,
          ok: false,
          statusCode: isQuota ? 429 : 500,
          latencyMs: Date.now() - attemptStartedAt,
          errorSummary: parsedMsg.slice(0, 140),
        });
        // Do not retry/failover once tokens have already started streaming to the client
        if (emittedAny) {
          throw new Error(parsedMsg);
        }
      }
    }

    throw new Error(lastError ? parseGeminiError(lastError) : 'WesAI streaming generation failed.');
  }

  return {
    geminiKeyPool,
    getAdminSelectedModel,
    setAdminSelectedModel,
    getEffectivePinnedGeminiModel,
    getConfiguredClientBundles,
    ensureClients,
    runAdminTextCompletion,
    streamAdminTextCompletion,
  };
}

export type GeminiCore = ReturnType<typeof createGeminiCore>;

export function extractGeminiRetryCooldownMs(err: any, parsedMsg = ''): number | undefined {
  const rawMsg = String(err?.message || '');
  const combined = `${rawMsg}\n${parsedMsg}`;
  const lower = combined.toLowerCase();

  // Explicit daily or zero-quota exhaustion should cool down for the max 10 minutes
  if (
    /limit:\s*0\b/i.test(combined) ||
    lower.includes('perday') ||
    lower.includes('per day') ||
    lower.includes('daily quota')
  ) {
    return 10 * 60_000;
  }

  // Gemini RetryInfo ("retryDelay":"38s") or prose ("Please retry in 24.5s")
  const delayMatch =
    combined.match(/"retrydelay"\s*:\s*"(\d+(?:\.\d+)?)s"/i) ||
    combined.match(/retry\s+in\s+(\d+(?:\.\d+)?)s/i);
  if (delayMatch) {
    const seconds = Number(delayMatch[1]);
    if (Number.isFinite(seconds) && seconds > 0) {
      return Math.max(5_000, Math.min(10 * 60_000, Math.ceil(seconds * 1000)));
    }
  }

  const retryAfterHeader =
    typeof err?.headers?.get === 'function' ? err.headers.get('retry-after') : undefined;
  if (retryAfterHeader) {
    const sec = Number(retryAfterHeader);
    if (Number.isFinite(sec) && sec > 0) {
      return Math.max(5_000, Math.min(10 * 60_000, Math.ceil(sec * 1000)));
    }
  }

  return undefined;
}

export function classifyGeminiFailure(err: any, parsedMsg: string) {
  const lowerRaw = String(err?.message || '').toLowerCase();
  const isQuota =
    err?.status === 429 ||
    parsedMsg.startsWith('QUOTA_ERROR') ||
    lowerRaw.includes('resource_exhausted') ||
    lowerRaw.includes('quota') ||
    lowerRaw.includes('rate limit') ||
    lowerRaw.includes('too many requests') ||
    /\b429\b/.test(lowerRaw);
  const isAuthOrBilling =
    parsedMsg.startsWith('PROTOCOL_ERROR') ||
    parsedMsg.startsWith('PROJECT_ERROR') ||
    parsedMsg.startsWith('BILLING_ERROR') ||
    err?.status === 401 ||
    err?.status === 403 ||
    lowerRaw.includes('api_key_invalid') ||
    lowerRaw.includes('permission_denied');
  const cooldownMs = isQuota ? extractGeminiRetryCooldownMs(err, parsedMsg) : undefined;
  return { isQuota, isAuthOrBilling, cooldownMs };
}

export function isImageIntent(text: string): boolean {
  const t = text.toLowerCase();
  return (
    /generate (an? )?(image|picture|photo|art|visual)/i.test(t) ||
    /create (an? )?(image|picture|photo|art|visual)/i.test(t) ||
    /draw (an? )?(picture|image|sketch)/i.test(t) ||
    /^image of/i.test(t)
  );
}

export function getModelConfiguration(mode: string, hasVideo: boolean, currentMessage: string) {
  if (hasVideo || mode === 'video') {
    return {
      model: VIDEO_MODEL,
      config: {} as Record<string, any>,
    };
  }

  switch (mode) {
    case 'thinking':
      return {
        model: THINKING_MODEL,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
        } as Record<string, any>,
      };
    case 'image':
      return {
        model: TEXT_MODEL,
        config: {
          tools: [{ functionDeclarations: [generateImageTool] }],
        } as Record<string, any>,
      };
    case 'search':
      return {
        model: SEARCH_MODEL,
        config: {
          tools: [{ googleSearch: {} }],
        } as Record<string, any>,
      };
    case 'fast':
      return {
        model: 'gemini-3.5-flash-lite',
        config: {} as Record<string, any>,
      };
    case 'chat':
    default:
      if (isImageIntent(currentMessage)) {
        return {
          model: TEXT_MODEL,
          config: {
            tools: [{ functionDeclarations: [generateImageTool] }],
          } as Record<string, any>,
        };
      }
      return {
        model: TEXT_MODEL,
        config: {} as Record<string, any>,
      };
  }
}

export function sanitizeSkillContext(raw: unknown): IncomingSkillContext | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const candidate = raw as Record<string, unknown>;
  if (typeof candidate.name !== 'string' || typeof candidate.instructions !== 'string') {
    return undefined;
  }
  const name = candidate.name.trim().slice(0, MAX_SKILL_NAME_LEN);
  const instructions = candidate.instructions.trim().slice(0, MAX_SKILL_INSTRUCTIONS_LEN);
  if (!name || !instructions) return undefined;
  return { name, instructions };
}

export function constructChatConfig(
  mode: string,
  hasVideo: boolean,
  userName: string,
  currentMessage: string,
  customInstruction?: string,
  memoryContext?: string,
  skillContext?: IncomingSkillContext,
  projectContext?: string,
  recallContext?: string,
  isVerifiedAdmin: boolean = false,
  artifactContext?: string
) {
  const { model, config: baseConfig } = getModelConfiguration(mode, hasVideo, currentMessage);
  let finalSystemInstruction = getSystemInstruction(userName, isVerifiedAdmin);

  const trimmedMemory =
    typeof memoryContext === 'string' ? memoryContext.trim().slice(0, 8000) : '';
  if (trimmedMemory) {
    finalSystemInstruction += `\n\n**Personal Intelligence Memory (facts and preferences about this user):**\n${trimmedMemory}\nUse this context naturally when helpful without explicitly reciting it unless asked.`;
  }

  const trimmedProject =
    typeof projectContext === 'string' ? projectContext.trim().slice(0, 6000) : '';
  if (trimmedProject) {
    finalSystemInstruction += `\n\n**Active Workspace Project Context (follow these project instructions and reference notes closely):**\n${trimmedProject}`;
  }

  const trimmedRecall =
    typeof recallContext === 'string' ? recallContext.trim().slice(0, 2400) : '';
  if (trimmedRecall) {
    finalSystemInstruction += `\n\n**Relevant Excerpts From User's Past Chats (use seamlessly for continuity when relevant):**\n${trimmedRecall}`;
  }

  const trimmedArtifact =
    typeof artifactContext === 'string' ? artifactContext.trim().slice(0, 40000) : '';
  if (trimmedArtifact) {
    finalSystemInstruction += `\n\n**Active Open Artifact & Runtime Console (use this directly when the user asks to edit, explain, or fix it):**\n${trimmedArtifact}`;
  }

  if (skillContext) {
    finalSystemInstruction += `\n\n**Active Skill (${skillContext.name}):**\n${skillContext.instructions}`;
  }

  const trimmedCustom =
    typeof customInstruction === 'string' ? customInstruction.trim().slice(0, 8000) : '';
  if (trimmedCustom) {
    finalSystemInstruction += `\n\n**User Custom Protocol:**\n${trimmedCustom}`;
  }

  if (mode === 'image') {
    finalSystemInstruction += `\n\n**Image Generation Mode Active:** Invoke the \`generate_image\` tool with a vivid, detailed prompt based on the user's request, then add a brief confirmation.`;
  }

  return {
    model,
    chatConfig: {
      ...baseConfig,
      systemInstruction: finalSystemInstruction,
    },
  };
}

export function sanitizeAttachments(raw: unknown): IncomingAttachment[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (item): item is IncomingAttachment =>
        !!item &&
        typeof item === 'object' &&
        typeof (item as any).mimeType === 'string' &&
        typeof (item as any).data === 'string'
    )
    .slice(0, 20)
    .map((item) => ({
      mimeType: item.mimeType,
      data: item.data,
      fileName: typeof item.fileName === 'string' ? item.fileName : undefined,
    }));
}

export function attachmentToGeminiPart(att: IncomingAttachment): Part {
  const extracted = extractAttachmentAsText(att.data, att.mimeType, att.fileName);
  if (extracted) {
    return { text: extracted.text };
  }
  return { inlineData: { mimeType: att.mimeType, data: att.data } };
}

export function convertHistoryToGeminiParts(history: unknown): Content[] {
  if (!Array.isArray(history)) return [];
  const contents: Content[] = [];
  for (const item of history.slice(-100)) {
    const m = item as IncomingMessage;
    if (!m || typeof m !== 'object' || m.type === 'error') continue;
    const parts: Part[] = [];
    for (const att of sanitizeAttachments(m.attachments)) {
      parts.push(attachmentToGeminiPart(att));
    }
    if (typeof m.content === 'string' && m.content.length > 0) {
      parts.push({ text: m.content });
    }
    if (parts.length > 0) {
      contents.push({
        role: m.role === 'user' ? 'user' : 'model',
        parts,
      });
    }
  }
  return contents;
}

export function prepareContentParts(text: string, attachments: IncomingAttachment[]): Part[] {
  const parts: Part[] = [];
  for (const att of attachments) {
    parts.push(attachmentToGeminiPart(att));
  }
  if (text) {
    parts.push({ text });
  }
  return parts;
}

export function parseGeminiError(e: any): string {
  const msg = typeof e?.message === 'string' ? e.message : 'Unknown error';
  const lowerMsg = msg.toLowerCase();

  if (lowerMsg.includes('protocol_error')) {
    return msg;
  }
  if (
    lowerMsg.includes('api key not found') ||
    lowerMsg.includes('invalid api key') ||
    lowerMsg.includes('api_key_invalid')
  ) {
    return 'PROTOCOL_ERROR: The server Gemini API key is invalid or not configured.';
  }
  if (lowerMsg.includes('requested entity was not found')) {
    return 'PROJECT_ERROR: The Google Cloud project associated with the API key was not found.';
  }
  if (lowerMsg.includes('billing') || lowerMsg.includes('not enabled')) {
    return 'BILLING_ERROR: This feature requires a billing-enabled Google Cloud project.';
  }

  const jsonMatch = msg.match(/\{[\s\S]*"error":[\s\S]*\}/);
  if (jsonMatch) {
    try {
      const parsed = JSON.parse(jsonMatch[0]);
      const errDetails = parsed.error;
      if (errDetails) {
        if (errDetails.code === 429 || errDetails.status === 'RESOURCE_EXHAUSTED') {
          return 'QUOTA_ERROR: Rate limit reached for this model. Please wait a moment and try again.';
        }
        if (typeof errDetails.message === 'string' && errDetails.message) {
          return errDetails.message;
        }
      }
    } catch {
      // Ignore malformed JSON snippet
    }
  }

  if (e?.status === 503 || lowerMsg.includes('overloaded')) {
    return 'SERVER_BUSY: The model is currently overloaded. Please try again shortly.';
  }
  if (lowerMsg.includes('network_timeout') || lowerMsg.includes('fetch failed')) {
    return 'NETWORK_ERROR: Connection timed out. Please try again.';
  }

  return msg;
}

export async function establishChatStream(
  ai: GoogleGenAI,
  model: string,
  historyParts: Content[],
  chatConfig: Record<string, any>,
  messageParts: Part[]
) {
  const chat = ai.chats.create({
    model,
    history: historyParts,
    config: chatConfig,
  });

  const streamPromise = chat.sendMessageStream({ message: messageParts });
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(
      () => reject(new Error('NETWORK_TIMEOUT: The model took too long to begin responding.')),
      CONNECT_TIMEOUT_MS
    );
  });

  try {
    return await Promise.race([streamPromise, timeoutPromise]);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

export function processGroundingMetadata(groundingChunks: any[]): GroundingSource[] {
  if (!Array.isArray(groundingChunks) || groundingChunks.length === 0) return [];
  const sources = groundingChunks
    .filter((chunk: any) => chunk?.web?.uri && chunk?.web?.title)
    .map((chunk: any) => ({ uri: String(chunk.web.uri), title: String(chunk.web.title) }));
  return Array.from(new Map(sources.map((s) => [s.uri, s])).values());
}

export class StreamAggregator {
  private _fullText = '';
  private _uniqueSourcesMap = new Map<string, GroundingSource>();
  private _toolCalls: any[] = [];
  private _usage = { inputTokens: 0, outputTokens: 0, totalTokens: 0 };

  reset() {
    this._fullText = '';
    this._uniqueSourcesMap.clear();
    this._toolCalls = [];
    this._usage = { inputTokens: 0, outputTokens: 0, totalTokens: 0 };
  }

  append(chunk: GenerateContentResponse) {
    if (chunk.text) {
      this._fullText += chunk.text;
    }
    const groundingChunks = chunk.candidates?.[0]?.groundingMetadata?.groundingChunks;
    if (Array.isArray(groundingChunks) && groundingChunks.length > 0) {
      for (const s of processGroundingMetadata(groundingChunks)) {
        if (!this._uniqueSourcesMap.has(s.uri)) {
          this._uniqueSourcesMap.set(s.uri, s);
        }
      }
    }
    if (Array.isArray(chunk.functionCalls) && chunk.functionCalls.length > 0) {
      this._toolCalls.push(...chunk.functionCalls);
    }
    const u = (chunk as any)?.usageMetadata;
    if (u && typeof u === 'object') {
      this._usage = {
        inputTokens: Number(u.promptTokenCount) || this._usage.inputTokens,
        outputTokens: Number(u.candidatesTokenCount) || this._usage.outputTokens,
        totalTokens: Number(u.totalTokenCount) || this._usage.totalTokens,
      };
    }
  }

  get text() {
    return this._fullText;
  }

  get metadata() {
    return Array.from(this._uniqueSourcesMap.values());
  }

  get toolCalls() {
    return this._toolCalls;
  }

  get usage() {
    return this._usage;
  }
}

export function validateAndNormalizeQuestions(rawQuestions: unknown): NormalizedQuestionsResult {
  if (!rawQuestions || typeof rawQuestions !== 'object' || Array.isArray(rawQuestions)) {
    return { ok: false, error: 'A questions map is required.' };
  }

  const questionEntries = Object.entries(rawQuestions);
  if (questionEntries.length === 0 || questionEntries.length > 20) {
    return { ok: false, error: 'Provide between 1 and 20 evaluation questions.' };
  }

  const normalizedQuestions: Record<string, any> = {};
  for (const [key, spec] of questionEntries) {
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(key)) {
      return { ok: false, error: `Invalid question key "${key}". Use letters, numbers, _ or -.` };
    }
    if (!spec || typeof spec !== 'object') {
      return { ok: false, error: `Question "${key}" must be an object.` };
    }
    const q = spec as Record<string, any>;
    const qType = q.type;
    const instructions =
      typeof q.instructions === 'string' ? q.instructions.trim().slice(0, 2000) : '';
    if (!instructions) {
      return { ok: false, error: `Question "${key}" requires instructions.` };
    }

    if (qType === 'noul') {
      const normalized: Record<string, any> = { type: 'noul', instructions };
      if (q.criteria && typeof q.criteria === 'object' && !Array.isArray(q.criteria)) {
        const trueDesc =
          typeof q.criteria.true_description === 'string'
            ? q.criteria.true_description.trim().slice(0, 500)
            : '';
        const falseDesc =
          typeof q.criteria.false_description === 'string'
            ? q.criteria.false_description.trim().slice(0, 500)
            : '';
        if (trueDesc || falseDesc) {
          normalized.criteria = {
            ...(trueDesc ? { true_description: trueDesc } : {}),
            ...(falseDesc ? { false_description: falseDesc } : {}),
          };
        }
      }
      normalizedQuestions[key] = normalized;
    } else if (qType === 'choice') {
      if (!q.criteria || typeof q.criteria !== 'object' || Array.isArray(q.criteria)) {
        return { ok: false, error: `Choice question "${key}" requires a criteria map.` };
      }
      const cleanCriteria: Record<string, string> = {};
      for (const [optKey, optDesc] of Object.entries(q.criteria)) {
        const cleanKey = String(optKey).trim().slice(0, 64);
        const cleanDesc = typeof optDesc === 'string' ? optDesc.trim().slice(0, 500) : '';
        if (cleanKey && cleanDesc) {
          cleanCriteria[cleanKey] = cleanDesc;
        }
      }
      const optCount = Object.keys(cleanCriteria).length;
      if (optCount < 2 || optCount > 255) {
        return { ok: false, error: `Choice question "${key}" requires between 2 and 255 options.` };
      }
      normalizedQuestions[key] = { type: 'choice', instructions, criteria: cleanCriteria };
    } else if (qType === 'score') {
      if (!Array.isArray(q.criteria)) {
        return {
          ok: false,
          error: `Score question "${key}" requires a criteria array ordered lowest to highest.`,
        };
      }
      const levels = q.criteria
        .filter((item: unknown): item is string => typeof item === 'string' && item.trim().length > 0)
        .map((s: string) => s.trim().slice(0, 200));
      if (levels.length < 2 || levels.length > 255) {
        return {
          ok: false,
          error: `Score question "${key}" requires between 2 and 255 ordered levels.`,
        };
      }
      normalizedQuestions[key] = { type: 'score', instructions, criteria: levels };
    } else {
      return { ok: false, error: `Question "${key}" has unsupported type "${String(qType)}".` };
    }
  }

  return { ok: true, questions: normalizedQuestions };
}

export async function createDecisionEvaluation(
  decisionsAi: GoogleGenAI,
  input: string | DecisionInputBlock[],
  questions: Record<string, any>
) {
  const result = await decisionsAi.decisions.create({
    model: DECISION_MODEL,
    input,
    questions,
  });

  if (!result.answers || typeof result.answers !== 'object') {
    const feedback = (result as any)?.prompt_feedback;
    const reason = feedback?.block_reason || feedback?.blockReason;
    throw new Error(
      reason
        ? `Evaluation blocked by safety filters (${String(reason)}).`
        : 'The decision model returned no answers.'
    );
  }

  return result;
}
