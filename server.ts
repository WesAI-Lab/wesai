import http from 'node:http';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { loadEnvFile } from 'node:process';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import {
  GoogleGenAI,
  Type,
  Modality,
  ThinkingLevel,
  type Content,
  type Part,
  type GenerateContentResponse,
  type FunctionDeclaration,
  type LiveServerMessage,
} from '@google/genai';
import {
  createRateLimiter,
  createTokenIdentityCache,
  type RateLimitIdentity,
} from './utils/rateLimit';
import {
  applyQuotaHeaders,
  createUserQuotaStore,
} from './utils/userQuota';
import { extractAttachmentAsText } from './utils/officeParser';
import { getSystemInstruction } from './utils/promptUtils';
import {
  buildArtifactRepairPrompt,
  MAX_AUTO_REPAIR_ATTEMPTS,
  validateRepairedArtifactContent,
} from './utils/artifactRepairUtils';
import {
  checkAdminAuthorization,
  PRIMARY_ADMIN_EMAIL,
  verifyFirebaseIdToken,
  type AdminAccessStatus,
} from './utils/firebaseTokenVerifier';
import {
  AuthRefreshError,
  createVscodeAuthHandoffStore,
  refreshFirebaseIdTokenWithApiKey,
} from './utils/vscodeAuthHandoff';
import { isValidAuthState } from './utils/vscodeAuthUrl';
import {
  FirestoreUserContextError,
  buildWorkspacePromptInjections,
  fetchUserFirestoreWorkspaceContext,
  readFirebaseRuntimeConfig,
} from './utils/userFirestoreContext';
import {
  isValidFirestoreDocId,
  listUserFirestoreSessionMessages,
  listUserFirestoreSessions,
  saveUserFirestoreChatTurn,
} from './utils/userFirestoreSessions';
import {
  recordGeminiCall,
  setLastQuotaProbeSnapshot,
  getTelemetryOverview,
  type QuotaProbeModelResult,
} from './utils/adminTelemetry';
import {
  createRequestLoggerMiddleware,
  redactStringSecrets,
} from './utils/requestLogger';
import {
  attachLiveBridge,
  isAbortError,
  isTransientGeminiError,
  retryWithBackoff,
  runStreamWithFallback,
  runWithConcurrency,
} from './utils/runtimeReliability';
import {
  buildGroqMessages,
  getGroqModel,
  getGroqStatusSnapshot,
  isGroqConfigured,
  isGroqInCooldown,
  isGroqTextMode,
  probeGroqHealth,
  recordGroqFailure,
  recordGroqSuccess,
  streamGroqChat,
} from './utils/groqClient';
import {
  MAX_SKILL_INSTRUCTIONS_LEN,
  MAX_SKILL_NAME_LEN,
} from './utils/skillUtils';
import {
  buildSkillRouterPrompt,
  normalizeSkillRouteRequest,
  parseSkillRouterResponse,
} from './utils/skillRoutingUtils';
import {
  buildGeminiModelAvailabilityList,
  isValidSelectableGeminiModel,
  normalizeGeminiModelSelection,
  resolveGeminiModelChain,
  stripUnsupportedModelConfig,
} from './utils/geminiModelRouting';
import {
  GeminiKeyPoolManager,
  decodeAttemptTarget,
  encodeAttemptTarget,
  loadGeminiKeySlotsFromEnv,
  type GeminiKeySlotConfig,
} from './utils/geminiKeyPool';
import {
  renderPublicShellHtml,
  renderRobotsTxt,
  renderSitemapXml,
} from './utils/publicHtmlRenderer';
import {
  isKnownAppRoute,
  isStaticAssetRequestPath,
  resolveServerRedirect,
} from './utils/redirectUtils';
import {
  buildMemorySummaryPrompts,
  cleanGeneratedMemorySummary,
  normalizeSummaryMemories,
} from './utils/memorySummaryUtils';
import {
  buildMemoryCleanupPrompts,
  normalizeCleanupCandidates,
  parseAndValidateCleanupProposals,
} from './utils/memoryCleanupUtils';
import {
  BACKGROUND_JOB_TTL_MS,
  MAX_STORED_JOBS,
  buildBackgroundJobPrompts,
  cleanBackgroundJobOutput,
  validateBackgroundJobRequest,
  type BackgroundJobPreset,
  type BackgroundJobStatus,
  type SanitizedBackgroundJobInput,
} from './utils/backgroundJobUtils';
import {
  buildExtensionBundleZip,
  collectExtensionBundleFiles,
} from './utils/vscodeExtensionBundle';
import {
  looksLikeAdminApiKey,
  normalizeApiKeyScopes,
  validateApiKeyLabel,
  type AdminApiKeyExpiry,
} from './utils/adminApiKeyUtils';
import {
  getApiKeyLastUsedSnapshot,
  hasStaticEnvKeysConfigured,
  isApiKeySecretConfigured,
  issueSignedAdminApiKey,
  markApiKeyRevoked,
  recordApiKeyUsage,
  syncRevokedApiKeyIds,
  verifyAdminApiKey,
} from './utils/adminApiKeyServer';
import { handleMcpRpcMessage } from './utils/mcpProtocolUtils';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load local development secrets before reading any environment-backed config.
// Existing shell/host variables are preserved by Node's loadEnvFile behavior.
const localEnvFile = path.resolve(process.cwd(), '.env');
if (existsSync(localEnvFile)) {
  loadEnvFile(localEnvFile);
}

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const isProduction = process.env.NODE_ENV === 'production';

// ---------------------------------------------------------------------------
// Server-side Model Configuration (strictly controlled on the server)
// ---------------------------------------------------------------------------
const TEXT_MODEL = 'gemini-helium';
const SEARCH_MODEL = 'gemini-helium';
const THINKING_MODEL = 'gemini-helium';
const VIDEO_MODEL = 'gemini-helium';
const DECISION_MODEL = 'gemini-decision-2';
const IMAGE_MODEL = 'gemini-2.5-flash-image';
const LIVE_MODEL = 'gemini-2.5-flash-native-audio-preview-09-2025';
const FALLBACK_MODELS = ['gemini-3.5-flash-lite', 'gemini-4-hydrogen'];
let adminSelectedGeminiModel: string | null = null;

function getEffectivePinnedGeminiModel(requestPreferredModel: unknown): string | null {
  if (requestPreferredModel === undefined) {
    return adminSelectedGeminiModel;
  }
  return normalizeGeminiModelSelection(requestPreferredModel);
}

const STREAMING_UPDATE_INTERVAL_MS = 25;
const CONNECT_TIMEOUT_MS = 15000;
const MAX_RETRIES = 2;
const BASE_RETRY_DELAY_MS = 1000;

const ALLOWED_MODES = new Set(['chat', 'image', 'video', 'thinking', 'search', 'fast', 'live']);

// ---------------------------------------------------------------------------
// Shared Gemini SDK Client Pool (multi-key rotation + quota cooldown recovery)
// ---------------------------------------------------------------------------
const geminiKeyPool = new GeminiKeyPoolManager();

interface GeminiClientBundle {
  slot: GeminiKeySlotConfig;
  ai: GoogleGenAI;
  liveAi: GoogleGenAI;
  decisionsAi: GoogleGenAI;
}

const clientBundleCache = new Map<string, GeminiClientBundle>();

function getConfiguredClientBundles(): GeminiClientBundle[] {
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
}

function ensureClients(modelHint: string = TEXT_MODEL): GeminiClientBundle {
  const bundles = getConfiguredClientBundles();
  const bestSlot = geminiKeyPool.pickBestSlot(
    bundles.map((b) => b.slot),
    modelHint
  );
  return bundles.find((b) => b.slot.slotId === bestSlot?.slotId) ?? bundles[0];
}

function classifyGeminiFailure(err: any, parsedMsg: string) {
  const lowerRaw = String(err?.message || '').toLowerCase();
  const isQuota =
    err?.status === 429 ||
    parsedMsg.startsWith('QUOTA_ERROR') ||
    lowerRaw.includes('resource_exhausted') ||
    lowerRaw.includes('quota');
  const isAuthOrBilling =
    parsedMsg.startsWith('PROTOCOL_ERROR') ||
    parsedMsg.startsWith('PROJECT_ERROR') ||
    parsedMsg.startsWith('BILLING_ERROR') ||
    err?.status === 401 ||
    err?.status === 403 ||
    lowerRaw.includes('api_key_invalid') ||
    lowerRaw.includes('permission_denied');
  return { isQuota, isAuthOrBilling };
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface IncomingAttachment {
  mimeType: string;
  data: string;
  fileName?: string;
}

interface IncomingMessage {
  role?: string;
  content?: string;
  type?: string;
  attachments?: IncomingAttachment[];
}

interface GroundingSource {
  title: string;
  uri: string;
}

// ---------------------------------------------------------------------------
// Prompt, Tool & Utility Helpers
// ---------------------------------------------------------------------------
const generateImageTool: FunctionDeclaration = {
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

function isImageIntent(text: string): boolean {
  const t = text.toLowerCase();
  return (
    /generate (an? )?(image|picture|photo|art|visual)/i.test(t) ||
    /create (an? )?(image|picture|photo|art|visual)/i.test(t) ||
    /draw (an? )?(picture|image|sketch)/i.test(t) ||
    /^image of/i.test(t)
  );
}

function getModelConfiguration(mode: string, hasVideo: boolean, currentMessage: string) {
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

interface IncomingSkillContext {
  name: string;
  instructions: string;
}

function sanitizeSkillContext(raw: unknown): IncomingSkillContext | undefined {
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

function constructChatConfig(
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

function sanitizeAttachments(raw: unknown): IncomingAttachment[] {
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

function attachmentToGeminiPart(att: IncomingAttachment): Part {
  const extracted = extractAttachmentAsText(att.data, att.mimeType, att.fileName);
  if (extracted) {
    return { text: extracted.text };
  }
  return { inlineData: { mimeType: att.mimeType, data: att.data } };
}

function convertHistoryToGeminiParts(history: unknown): Content[] {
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

function prepareContentParts(text: string, attachments: IncomingAttachment[]): Part[] {
  const parts: Part[] = [];
  for (const att of attachments) {
    parts.push(attachmentToGeminiPart(att));
  }
  if (text) {
    parts.push({ text });
  }
  return parts;
}

function parseGeminiError(e: any): string {
  const msg = typeof e?.message === 'string' ? e.message : 'Unknown error';
  const lowerMsg = msg.toLowerCase();

  if (lowerMsg.includes('protocol_error')) {
    return msg;
  }
  if (lowerMsg.includes('api key not found') || lowerMsg.includes('invalid api key') || lowerMsg.includes('api_key_invalid')) {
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

async function establishChatStream(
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

function processGroundingMetadata(groundingChunks: any[]): GroundingSource[] {
  if (!Array.isArray(groundingChunks) || groundingChunks.length === 0) return [];
  const sources = groundingChunks
    .filter((chunk: any) => chunk?.web?.uri && chunk?.web?.title)
    .map((chunk: any) => ({ uri: String(chunk.web.uri), title: String(chunk.web.title) }));
  return Array.from(new Map(sources.map((s) => [s.uri, s])).values());
}

class StreamAggregator {
  private _fullText = '';
  private _uniqueSourcesMap = new Map<string, GroundingSource>();
  private _toolCalls: any[] = [];
  private _usage = { inputTokens: 0, outputTokens: 0, totalTokens: 0 };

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

function isSameOriginUpgrade(req: http.IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const hostHeader = String(req.headers.host || '').toLowerCase();
    const forwardedHost = String(req.headers['x-forwarded-host'] || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    return (
      originHost === hostHeader ||
      (forwardedHost.length > 0 && originHost === forwardedHost)
    );
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Express Application & API Routes
// ---------------------------------------------------------------------------
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(createRequestLoggerMiddleware());

const tokenIdentityCache = createTokenIdentityCache(60_000, 1_000);
const MAX_ACTIVE_JOBS_PER_OWNER = 5;
const MAX_ADMIN_STORED_JOBS = MAX_STORED_JOBS * 2;

async function resolveRequestRateIdentity(req: express.Request): Promise<RateLimitIdentity> {
  const ipKey = `ip:${req.ip || 'unknown'}`;
  const bearerToken = extractBearerToken(req);
  if (!bearerToken) {
    return { key: ipKey, isAdmin: false };
  }

  // Verified, non-revoked admin API keys (VS Code extension, MCP, /v1 clients)
  if (looksLikeAdminApiKey(bearerToken)) {
    const keyCheck = verifyAdminApiKey(bearerToken, 'chat');
    if (keyCheck.valid) {
      return { key: `admin-key:${keyCheck.keyId || 'verified'}`, isAdmin: true };
    }
    return { key: ipKey, isAdmin: false };
  }

  // Cache by SHA-256 digest so raw bearer tokens are never retained in memory
  const tokenHash = createHash('sha256').update(bearerToken).digest('hex');
  const cached = tokenIdentityCache.get(tokenHash);
  if (cached) {
    return {
      key: cached.uid ? `uid:${cached.uid}` : ipKey,
      isAdmin: cached.isAdmin,
    };
  }

  try {
    const adminStatus = await checkAdminAuthorization(bearerToken);
    tokenIdentityCache.set(tokenHash, {
      uid: adminStatus.uid,
      isAdmin: adminStatus.isAdmin,
    });
    return {
      key: adminStatus.uid ? `uid:${adminStatus.uid}` : ipKey,
      isAdmin: adminStatus.isAdmin,
    };
  } catch {
    tokenIdentityCache.set(tokenHash, { isAdmin: false });
    return { key: ipKey, isAdmin: false };
  }
}

// Tiered pre-body-parser rate limits: signed-in users are keyed by verified uid,
// anonymous users by IP, and verified admins/API keys bypass throttling entirely.
const imageRateLimit = createRateLimiter({
  limit: 15,
  windowMs: 60_000,
  resolveIdentity: resolveRequestRateIdentity,
  message: 'Too many image generation requests. Please wait a moment and try again.',
});
const chatStreamRateLimit = createRateLimiter({
  limit: 40,
  windowMs: 60_000,
  resolveIdentity: resolveRequestRateIdentity,
  message: 'Too many chat requests. Please wait a moment and try again.',
});
const geminiHelperRateLimit = createRateLimiter({
  limit: 120,
  windowMs: 60_000,
  resolveIdentity: resolveRequestRateIdentity,
});
const jobRateLimit = createRateLimiter({
  limit: 15,
  windowMs: 60_000,
  resolveIdentity: resolveRequestRateIdentity,
  message: 'Too many background task requests. Please wait a moment and try again.',
});
const vscodeAuthRateLimit = createRateLimiter({
  limit: 30,
  windowMs: 60_000,
  resolveIdentity: resolveRequestRateIdentity,
  message: 'Too many VS Code authentication attempts. Please wait a moment and try again.',
});
const vscodeAuthHandoffStore = createVscodeAuthHandoffStore();
const userQuotaStore = createUserQuotaStore();

async function enforceEndpointQuota(
  req: express.Request,
  res: express.Response,
  kind: 'chat' | 'image',
  count = 1
): Promise<RateLimitIdentity | null> {
  const identity = await resolveRequestRateIdentity(req);
  const decision = userQuotaStore.checkAndConsume(identity, kind, count);
  applyQuotaHeaders(res, decision.snapshot, kind);
  if (!decision.allowed) {
    res.setHeader('Retry-After', String(decision.snapshot.secondsUntilReset));
    res.status(429).json({
      error: decision.message || 'Daily usage quota reached.',
      code: 'USER_QUOTA_EXCEEDED',
      quota: decision.snapshot,
    });
    return null;
  }
  return identity;
}

app.post('/api/gemini/image', imageRateLimit);
app.post('/api/gemini/chat/stream', chatStreamRateLimit);
app.use('/api/gemini', geminiHelperRateLimit);
app.post('/api/jobs', jobRateLimit);
app.use('/api/vscode-extension/auth', vscodeAuthRateLimit);
app.get('/api/vscode-extension/context', geminiHelperRateLimit);
app.use('/api/vscode-extension/sessions', geminiHelperRateLimit);
app.use(express.json({ limit: '50mb' }));

// Read current caller's daily quota usage and remaining limits (zero Firestore reads)
app.get('/api/user/quota', async (req, res) => {
  const identity = await resolveRequestRateIdentity(req);
  const snapshot = userQuotaStore.peek(identity);
  applyQuotaHeaders(res, snapshot, 'chat');
  res.setHeader('Cache-Control', 'no-store');
  res.json({ quota: snapshot });
});

// Platform health check. This intentionally reports configuration state only;
// it does not make a paid Gemini request.
app.get('/healthz', (_req, res) => {
  res.json({
    status: 'ok',
    geminiConfigured: loadGeminiKeySlotsFromEnv(process.env).length > 0,
  });
});

// Canonical HTTPS / apex-vs-www / trailing-slash / legacy alias redirects
app.use((req, res, next) => {
  const decision = resolveServerRedirect({
    isProduction,
    method: req.method,
    originalUrl: req.originalUrl || req.url || '/',
    pathname: req.path || '/',
    protocol: req.protocol,
    host: req.headers.host,
    forwardedProto:
      typeof req.headers['x-forwarded-proto'] === 'string'
        ? req.headers['x-forwarded-proto']
        : undefined,
    forwardedHost:
      typeof req.headers['x-forwarded-host'] === 'string'
        ? req.headers['x-forwarded-host']
        : undefined,
    appUrl: process.env.APP_URL,
  });

  if (decision) {
    res.redirect(decision.status, decision.location);
    return;
  }
  next();
});

// Streaming Chat Endpoint (SSE)
app.post('/api/gemini/chat/stream', async (req, res) => {
  const body = req.body ?? {};
  const newMessage = typeof body.newMessage === 'string' ? body.newMessage : '';
  const userName =
    typeof body.userName === 'string' && body.userName.trim()
      ? body.userName.trim().slice(0, 100)
      : 'Partner';
  const mode =
    typeof body.mode === 'string' && ALLOWED_MODES.has(body.mode) ? body.mode : 'chat';
  const customInstruction =
    typeof body.customInstruction === 'string' ? body.customInstruction : undefined;
  const memoryContext =
    typeof body.memoryContext === 'string' ? body.memoryContext : undefined;
  const projectContext =
    typeof body.projectContext === 'string' ? body.projectContext : undefined;
  const recallContext =
    typeof body.recallContext === 'string' ? body.recallContext : undefined;
  const artifactContext =
    typeof body.artifactContext === 'string' ? body.artifactContext : undefined;
  const skillContext = sanitizeSkillContext(body.skillContext);
  const attachments = sanitizeAttachments(body.attachments);
  const rawHistory = Array.isArray(body.history) ? body.history : [];

  if (!newMessage && attachments.length === 0) {
    res.status(400).json({ error: 'Message text or attachments are required.' });
    return;
  }

  const useFirebaseContext = body.useFirebaseContext === true;
  const requestedProjectId =
    typeof body.projectId === 'string' && body.projectId.trim()
      ? body.projectId.trim().slice(0, 128)
      : undefined;
  const preBearerToken = extractBearerToken(req);

  let effectiveUserName = userName;
  let effectiveCustomInstruction = customInstruction;
  let effectiveMemoryContext = memoryContext;
  let effectiveProjectContext = projectContext;
  let preVerifiedAdmin: boolean | null = null;

  if (useFirebaseContext && preBearerToken && !looksLikeAdminApiKey(preBearerToken)) {
    let verifiedClaims;
    try {
      verifiedClaims = await verifyFirebaseIdToken(preBearerToken);
    } catch (err) {
      res.status(401).json({
        error: err instanceof Error ? err.message : 'Firebase session expired. Please sign in again.',
      });
      return;
    }

    try {
      const fbConfig = readFirebaseRuntimeConfig();
      const workspaceCtx = await fetchUserFirestoreWorkspaceContext({
        idToken: preBearerToken,
        uid: verifiedClaims.uid,
        projectId: fbConfig.projectId,
        firestoreDatabaseId: fbConfig.firestoreDatabaseId,
      });
      const injected = buildWorkspacePromptInjections(workspaceCtx, {
        selectedProjectId: requestedProjectId,
        messageQuery: newMessage,
      });

      if (effectiveUserName === 'VS Code Developer' || effectiveUserName === 'Partner') {
        effectiveUserName =
          injected.displayName || verifiedClaims.name || effectiveUserName;
      }
      if (!effectiveMemoryContext && injected.memoryContext) {
        effectiveMemoryContext = injected.memoryContext;
      }
      if (!effectiveProjectContext && injected.projectContext) {
        effectiveProjectContext = injected.projectContext;
      }
      if (injected.customInstruction) {
        effectiveCustomInstruction = [injected.customInstruction, effectiveCustomInstruction]
          .filter(Boolean)
          .join('\n\n')
          .slice(0, 8000);
      }
    } catch (err) {
      if (
        err instanceof FirestoreUserContextError &&
        (err.statusCode === 401 || err.statusCode === 403)
      ) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      console.warn(
        'VS Code Firebase workspace context lookup warning:',
        err instanceof Error ? err.message : String(err)
      );
    }
  } else if (useFirebaseContext && !preBearerToken) {
    res.status(401).json({ error: 'Sign in with Google/Firebase to load workspace context.' });
    return;
  }

  const quotaIdentity = await enforceEndpointQuota(req, res, 'chat');
  if (!quotaIdentity) {
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const abortController = new AbortController();
  const handleClose = () => {
    if (!res.writableEnded) {
      abortController.abort();
    }
  };
  res.on('close', handleClose);

  const sendEvent = (payload: Record<string, any>) => {
    if (!res.writableEnded && !abortController.signal.aborted) {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    }
  };

  try {
    let isVerifiedAdmin = preVerifiedAdmin ?? false;
    const bearerToken = preBearerToken;
    if (bearerToken && preVerifiedAdmin === null) {
      if (looksLikeAdminApiKey(bearerToken)) {
        const keyCheck = verifyAdminApiKey(bearerToken, 'chat');
        if (!keyCheck.valid) {
          sendEvent({
            type: 'error',
            error: keyCheck.reason || 'Invalid API key.',
            statusCode: keyCheck.statusCode || 401,
          });
          res.end();
          return;
        }
        isVerifiedAdmin = true;
        if (keyCheck.keyId) recordApiKeyUsage(keyCheck.keyId);
      } else {
        try {
          const adminStatus = await checkAdminAuthorization(bearerToken);
          isVerifiedAdmin = adminStatus.isAdmin;
        } catch {
          isVerifiedAdmin = false;
        }
      }
    }

    const bundles = getConfiguredClientBundles();
    const bundleBySlot = new Map(bundles.map((b) => [b.slot.slotId, b]));
    const historyParts = convertHistoryToGeminiParts(rawHistory);
    const hasVideo =
      attachments.some((att) => att.mimeType.startsWith('video/')) ||
      rawHistory.some((m: any) =>
        Array.isArray(m?.attachments) &&
        m.attachments.some((a: any) => typeof a?.mimeType === 'string' && a.mimeType.startsWith('video/'))
      );

    const { model: defaultModeModel, chatConfig } = constructChatConfig(
      mode,
      hasVideo,
      effectiveUserName,
      newMessage,
      effectiveCustomInstruction,
      effectiveMemoryContext,
      skillContext,
      effectiveProjectContext,
      recallContext,
      isVerifiedAdmin,
      artifactContext
    );
    const parts = prepareContentParts(newMessage, attachments);

    const supportsFallback = ['chat', 'fast', 'thinking', 'search', 'image'].includes(mode);
    const pinnedModel = getEffectivePinnedGeminiModel(body.preferredModel);
    const { models: uniqueModels } = resolveGeminiModelChain({
      defaultModelForMode: defaultModeModel,
      pinnedModel,
      fallbackModels: FALLBACK_MODELS,
      supportsFallback,
    });

    const plannedAttempts = geminiKeyPool.planAttempts(
      bundles.map((b) => b.slot),
      uniqueModels
    );
    const attemptTargets = plannedAttempts.map((a) => encodeAttemptTarget(a.slot.slotId, a.model));

    const aggregator = new StreamAggregator();
    let lastChunkEmitTime = 0;
    let lastFatalGeminiError: unknown = null;

    const streamResult = await runStreamWithFallback({
      models: attemptTargets,
      signal: abortController.signal,
      retry: {
        maxRetries: attemptTargets.length > 1 ? 1 : MAX_RETRIES,
        baseDelayMs: attemptTargets.length > 1 ? 400 : BASE_RETRY_DELAY_MS,
      },
      openStream: (target) => {
        const { slotId, model } = decodeAttemptTarget(target);
        const bundle = bundleBySlot.get(slotId) ?? bundles[0];
        return establishChatStream(
          bundle.ai,
          model,
          historyParts,
          stripUnsupportedModelConfig(model, chatConfig),
          parts
        );
      },
      onChunk: (chunk) => {
        aggregator.append(chunk as GenerateContentResponse);
        const now = Date.now();
        if (now - lastChunkEmitTime > STREAMING_UPDATE_INTERVAL_MS) {
          sendEvent({
            type: 'chunk',
            text: aggregator.text,
            metadata: aggregator.metadata,
          });
          lastChunkEmitTime = now;
        }
      },
      onComplete: (target, latencyMs) => {
        const { slotId, model } = decodeAttemptTarget(target);
        geminiKeyPool.recordSuccess(slotId, model);
        recordGeminiCall({
          endpoint: `chat:${mode}`,
          model,
          ok: true,
          statusCode: 200,
          latencyMs,
          inputTokens: aggregator.usage.inputTokens,
          outputTokens: aggregator.usage.outputTokens,
          totalTokens: aggregator.usage.totalTokens,
        });
        userQuotaStore.recordTokens(quotaIdentity, aggregator.usage.totalTokens);

        sendEvent({
          type: 'done',
          text: aggregator.text,
          metadata: aggregator.metadata,
          toolCalls: aggregator.toolCalls,
        });
      },
      onError: (target, err: any, latencyMs) => {
        const { slotId, model } = decodeAttemptTarget(target);
        const parsedMsg = parseGeminiError(err);
        const { isQuota, isAuthOrBilling } = classifyGeminiFailure(err, parsedMsg);
        geminiKeyPool.recordFailure({
          slotId,
          model,
          isQuotaError: isQuota,
          isAuthOrBillingError: isAuthOrBilling,
          errorSummary: parsedMsg,
        });
        recordGeminiCall({
          endpoint: `chat:${mode}`,
          model,
          ok: false,
          statusCode: typeof err?.status === 'number' ? err.status : isQuota ? 429 : 500,
          latencyMs,
          isQuotaError: isQuota,
          errorSummary: parsedMsg,
        });
      },
      onFallback: ({ fromModel, toModel, error }) => {
        const from = decodeAttemptTarget(fromModel);
        const to = decodeAttemptTarget(toModel);
        const parsedMsg = parseGeminiError(error);
        const { isQuota } = classifyGeminiFailure(error, parsedMsg);
        sendEvent({
          type: 'fallback',
          reason: isQuota
            ? 'quota_cooldown'
            : from.slotId !== to.slotId
              ? 'key_rotation'
              : 'model_fallback',
          fromModel: from.model,
          toModel: to.model,
        });
      },
      onFatalError: (lastError) => {
        lastFatalGeminiError = lastError;
      },
      isNonFallbackError: (err: any) => {
        const msg = String(err?.message || '').toLowerCase();
        return msg.includes('invalid_argument');
      },
    });

    if (!streamResult.completed && !streamResult.aborted && !abortController.signal.aborted) {
      const geminiError = streamResult.lastError ?? lastFatalGeminiError;
      const parsedGeminiMsg = parseGeminiError(geminiError);
      const { isQuota, isAuthOrBilling } = classifyGeminiFailure(geminiError, parsedGeminiMsg);

      let hasUnsupportedAttachment = false;
      const currentTextAttachments: string[] = [];
      for (const att of attachments) {
        const extracted = extractAttachmentAsText(att.data, att.mimeType, att.fileName);
        if (extracted?.text) {
          currentTextAttachments.push(extracted.text);
        } else {
          hasUnsupportedAttachment = true;
          break;
        }
      }

      const canTryGroq =
        isGroqConfigured() &&
        !isGroqInCooldown() &&
        isGroqTextMode(mode) &&
        aggregator.text.length === 0 &&
        !hasUnsupportedAttachment &&
        !isAuthOrBilling &&
        (isQuota || isTransientGeminiError(geminiError));

      if (canTryGroq) {
        const groqHistory: Array<{ role: 'user' | 'assistant'; content: string }> = [];
        for (const item of rawHistory.slice(-40)) {
          const m = item as IncomingMessage;
          if (!m || typeof m !== 'object' || m.type === 'error') continue;
          const segments: string[] = [];
          for (const att of sanitizeAttachments(m.attachments)) {
            const extracted = extractAttachmentAsText(att.data, att.mimeType, att.fileName);
            if (extracted?.text) segments.push(extracted.text);
          }
          if (typeof m.content === 'string' && m.content.trim().length > 0) {
            segments.push(m.content.trim());
          }
          if (segments.length > 0) {
            groqHistory.push({
              role: m.role === 'user' ? 'user' : 'assistant',
              content: segments.join('\n\n'),
            });
          }
        }

        const flattenedNewMessage = [...currentTextAttachments, newMessage.trim()]
          .filter(Boolean)
          .join('\n\n');
        const groqMessages = buildGroqMessages({
          systemInstruction:
            typeof chatConfig.systemInstruction === 'string'
              ? chatConfig.systemInstruction
              : undefined,
          history: groqHistory,
          newMessage: flattenedNewMessage,
        });

        sendEvent({
          type: 'fallback',
          reason: 'groq_fallback',
          toModel: getGroqModel(),
        });

        const groqStartedAt = Date.now();
        try {
          let lastGroqEmitTime = 0;
          const { text, model, usage, latencyMs } = await streamGroqChat({
            messages: groqMessages,
            signal: abortController.signal,
            onDelta: (fullText) => {
              const now = Date.now();
              if (now - lastGroqEmitTime > STREAMING_UPDATE_INTERVAL_MS) {
                sendEvent({ type: 'chunk', text: fullText, metadata: [] });
                lastGroqEmitTime = now;
              }
            },
          });
          recordGroqSuccess({ latencyMs, usage });
          userQuotaStore.recordTokens(quotaIdentity, Number(usage?.totalTokens) || 0);
          sendEvent({ type: 'chunk', text, metadata: [] });
          sendEvent({
            type: 'done',
            text,
            metadata: [],
            toolCalls: [],
            model,
            route: 'groq',
          });
          return;
        } catch (groqError) {
          if (abortController.signal.aborted || isAbortError(groqError)) {
            return;
          }
          recordGroqFailure(groqError, { latencyMs: Math.max(0, Date.now() - groqStartedAt) });
          console.warn(
            JSON.stringify({
              ts: new Date().toISOString(),
              level: 'warn',
              event: 'groq_fallback_failed',
              error: redactStringSecrets(String((groqError as any)?.message || groqError)),
            })
          );
        }
      }

      sendEvent({ type: 'error', error: parsedGeminiMsg });
    }
  } catch (err: any) {
    if (!abortController.signal.aborted) {
      sendEvent({ type: 'error', error: parseGeminiError(err) });
    }
  } finally {
    res.off('close', handleClose);
    if (!res.writableEnded) {
      res.end();
    }
  }
});

// Image Generation Endpoint
app.post('/api/gemini/image', async (req, res) => {
  const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
  if (!prompt || prompt.length > 4000) {
    res.status(400).json({ error: 'A valid image prompt is required.' });
    return;
  }

  const quotaIdentity = await enforceEndpointQuota(req, res, 'image');
  if (!quotaIdentity) {
    return;
  }

  try {
    const bundles = getConfiguredClientBundles();
    const bundleBySlot = new Map(bundles.map((b) => [b.slot.slotId, b]));
    const attempts = geminiKeyPool.planAttempts(
      bundles.map((b) => b.slot),
      [IMAGE_MODEL]
    );

    let response: GenerateContentResponse | null = null;
    let lastError: any = null;

    for (const attempt of attempts) {
      const attemptStart = Date.now();
      const bundle = bundleBySlot.get(attempt.slot.slotId) ?? bundles[0];
      try {
        response = await bundle.ai.models.generateContent({
          model: IMAGE_MODEL,
          contents: { parts: [{ text: prompt }] },
          config: { imageConfig: { aspectRatio: '1:1' } },
        });
        geminiKeyPool.recordSuccess(attempt.slot.slotId, IMAGE_MODEL);
        const u = (response as any)?.usageMetadata;
        recordGeminiCall({
          endpoint: 'image',
          model: IMAGE_MODEL,
          ok: true,
          statusCode: 200,
          latencyMs: Date.now() - attemptStart,
          inputTokens: Number(u?.promptTokenCount) || 0,
          outputTokens: Number(u?.candidatesTokenCount) || 0,
          totalTokens: Number(u?.totalTokenCount) || 0,
        });
        userQuotaStore.recordTokens(quotaIdentity, Number(u?.totalTokenCount) || 0);
        break;
      } catch (err: any) {
        lastError = err;
        const parsedMsg = parseGeminiError(err);
        const { isQuota, isAuthOrBilling } = classifyGeminiFailure(err, parsedMsg);
        geminiKeyPool.recordFailure({
          slotId: attempt.slot.slotId,
          model: IMAGE_MODEL,
          isQuotaError: isQuota,
          isAuthOrBillingError: isAuthOrBilling,
          errorSummary: parsedMsg,
        });
        recordGeminiCall({
          endpoint: 'image',
          model: IMAGE_MODEL,
          ok: false,
          statusCode: typeof err?.status === 'number' ? err.status : isQuota ? 429 : 500,
          latencyMs: Date.now() - attemptStart,
          isQuotaError: isQuota,
          errorSummary: parsedMsg,
        });
      }
    }

    if (!response) {
      throw lastError ?? new Error('No image generated.');
    }

    const candidate = response.candidates?.[0];
    if (candidate?.content?.parts) {
      for (const part of candidate.content.parts) {
        if (part.inlineData?.data) {
          const base64Str = part.inlineData.data;
          const mime = part.inlineData.mimeType || 'image/png';
          res.json({ url: `data:${mime};base64,${base64Str}`, mimeType: mime });
          return;
        }
      }
    }

    const textPart = candidate?.content?.parts?.find((p) => p.text);
    if (textPart?.text) {
      res.status(422).json({ error: `Model Refusal: ${textPart.text}` });
      return;
    }
    if (candidate?.finishReason === 'SAFETY') {
      res.status(422).json({ error: 'Blocked by safety filters.' });
      return;
    }
    res.status(502).json({ error: 'No image generated.' });
  } catch (err: any) {
    const parsedMsg = parseGeminiError(err);
    const isQuota = err?.status === 429 || parsedMsg.startsWith('QUOTA_ERROR');
    res.status(isQuota ? 429 : 500).json({ error: parsedMsg });
  }
});

// Personal Intelligence Memory Summary Endpoint
app.post('/api/gemini/memory/summary', async (req, res) => {
  const memories = normalizeSummaryMemories(req.body?.memories);
  if (memories.length === 0) {
    res.status(400).json({ error: 'Add at least one memory before generating a summary.' });
    return;
  }

  const quotaIdentity = await enforceEndpointQuota(req, res, 'chat');
  if (!quotaIdentity) {
    return;
  }

  try {
    const bundles = getConfiguredClientBundles();
    const bundleBySlot = new Map(bundles.map((b) => [b.slot.slotId, b]));
    const { systemInstruction, prompt } = buildMemorySummaryPrompts({
      memories,
      userName: typeof req.body?.userName === 'string' ? req.body.userName : undefined,
      customInstruction:
        typeof req.body?.customInstruction === 'string' ? req.body.customInstruction : undefined,
      previousSummary:
        typeof req.body?.previousSummary === 'string' ? req.body.previousSummary : undefined,
    });

    const { models: modelsToTry } = resolveGeminiModelChain({
      defaultModelForMode: TEXT_MODEL,
      pinnedModel: getEffectivePinnedGeminiModel(req.body?.preferredModel),
      fallbackModels: FALLBACK_MODELS,
      supportsFallback: true,
    });
    const attempts = geminiKeyPool.planAttempts(
      bundles.map((b) => b.slot),
      modelsToTry
    );
    let summary = '';
    let lastError: any = null;

    for (const attempt of attempts) {
      const attemptStartedAt = Date.now();
      const bundle = bundleBySlot.get(attempt.slot.slotId) ?? bundles[0];
      try {
        const response = await bundle.ai.models.generateContent({
          model: attempt.model,
          contents: prompt,
          config: {
            systemInstruction,
            temperature: 0.35,
          },
        });
        geminiKeyPool.recordSuccess(attempt.slot.slotId, attempt.model);
        const u = (response as any)?.usageMetadata;
        recordGeminiCall({
          endpoint: 'memory:summary',
          model: attempt.model,
          ok: true,
          statusCode: 200,
          latencyMs: Date.now() - attemptStartedAt,
          inputTokens: Number(u?.promptTokenCount) || 0,
          outputTokens: Number(u?.candidatesTokenCount) || 0,
          totalTokens: Number(u?.totalTokenCount) || 0,
        });
        userQuotaStore.recordTokens(quotaIdentity, Number(u?.totalTokenCount) || 0);
        summary = cleanGeneratedMemorySummary(response.text || '');
        if (summary) break;
      } catch (err: any) {
        lastError = err;
        const parsedMsg = parseGeminiError(err);
        const { isQuota, isAuthOrBilling } = classifyGeminiFailure(err, parsedMsg);
        geminiKeyPool.recordFailure({
          slotId: attempt.slot.slotId,
          model: attempt.model,
          isQuotaError: isQuota,
          isAuthOrBillingError: isAuthOrBilling,
          errorSummary: parsedMsg,
        });
        recordGeminiCall({
          endpoint: 'memory:summary',
          model: attempt.model,
          ok: false,
          statusCode: typeof err?.status === 'number' ? err.status : isQuota ? 429 : 500,
          latencyMs: Date.now() - attemptStartedAt,
          isQuotaError: isQuota,
          errorSummary: parsedMsg,
        });
      }
    }

    if (!summary) {
      if (lastError) throw lastError;
      res.status(502).json({ error: 'Could not generate a summary right now.' });
      return;
    }

    res.json({ summary });
  } catch (err: any) {
    const parsedMsg = parseGeminiError(err);
    const { isQuota } = classifyGeminiFailure(err, parsedMsg);
    res.status(isQuota ? 429 : 500).json({ error: parsedMsg });
  }
});

// Auto-generate concise conversation title endpoint
app.post('/api/gemini/title', async (req, res) => {
  const userMessage =
    typeof req.body?.userMessage === 'string' ? req.body.userMessage.trim().slice(0, 1000) : '';
  const assistantMessage =
    typeof req.body?.assistantMessage === 'string'
      ? req.body.assistantMessage.trim().slice(0, 1000)
      : '';

  if (!userMessage && !assistantMessage) {
    res.status(400).json({ error: 'Message content is required to generate a title.' });
    return;
  }

  try {
    const bundles = getConfiguredClientBundles();
    const bundleBySlot = new Map(bundles.map((b) => [b.slot.slotId, b]));
    const prompt = `Generate a concise, descriptive title (3 to 6 words, max 48 characters) for the chat below.
Rules:
- Return ONLY the title text, with no quotation marks, no markdown, no prefixes like "Title:", and no trailing period.
- Use natural Title Case matching the user's language.
- Focus on the core topic or goal, not greetings.

User: ${userMessage || '(attachment or short message)'}${assistantMessage ? `\nAssistant: ${assistantMessage}` : ''}`;

    const { models: modelsToTry } = resolveGeminiModelChain({
      defaultModelForMode: TEXT_MODEL,
      pinnedModel: getEffectivePinnedGeminiModel(req.body?.preferredModel),
      fallbackModels: FALLBACK_MODELS,
      supportsFallback: true,
    });
    const attempts = geminiKeyPool.planAttempts(
      bundles.map((b) => b.slot),
      modelsToTry
    );
    let rawTitle = '';
    let lastError: any = null;

    for (const attempt of attempts) {
      const attemptStartedAt = Date.now();
      const bundle = bundleBySlot.get(attempt.slot.slotId) ?? bundles[0];
      try {
        const response = await bundle.ai.models.generateContent({
          model: attempt.model,
          contents: prompt,
          config: { maxOutputTokens: 32 },
        });
        geminiKeyPool.recordSuccess(attempt.slot.slotId, attempt.model);
        const u = (response as any)?.usageMetadata;
        recordGeminiCall({
          endpoint: 'title',
          model: attempt.model,
          ok: true,
          statusCode: 200,
          latencyMs: Date.now() - attemptStartedAt,
          inputTokens: Number(u?.promptTokenCount) || 0,
          outputTokens: Number(u?.candidatesTokenCount) || 0,
          totalTokens: Number(u?.totalTokenCount) || 0,
        });
        const titleTokens = Number(u?.totalTokenCount) || 0;
        if (titleTokens > 0) {
          void resolveRequestRateIdentity(req).then((id) => userQuotaStore.recordTokens(id, titleTokens));
        }
        rawTitle = response.text?.trim() || '';
        if (rawTitle) break;
      } catch (err: any) {
        lastError = err;
        const parsedMsg = parseGeminiError(err);
        const { isQuota, isAuthOrBilling } = classifyGeminiFailure(err, parsedMsg);
        geminiKeyPool.recordFailure({
          slotId: attempt.slot.slotId,
          model: attempt.model,
          isQuotaError: isQuota,
          isAuthOrBillingError: isAuthOrBilling,
          errorSummary: parsedMsg,
        });
        recordGeminiCall({
          endpoint: 'title',
          model: attempt.model,
          ok: false,
          statusCode: typeof err?.status === 'number' ? err.status : isQuota ? 429 : 500,
          latencyMs: Date.now() - attemptStartedAt,
          isQuotaError: isQuota,
          errorSummary: parsedMsg,
        });
      }
    }

    const title = rawTitle
      .split(/\r?\n/)[0]
      .replace(/^title\s*:\s*/i, '')
      .replace(/^["'`*#_\-\s]+|["'`*#_\.\!\?\s]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 60);

    if (!title) {
      if (lastError) throw lastError;
      res.status(502).json({ error: 'Could not generate a title right now.' });
      return;
    }

    res.json({ title });
  } catch (err: any) {
    res.status(500).json({ error: parseGeminiError(err) });
  }
});

// Auto-repair a previewed artifact that failed to compile or threw a runtime error
app.post('/api/gemini/artifact/repair', async (req, res) => {
  const code = typeof req.body?.code === 'string' ? req.body.code : '';
  const language =
    typeof req.body?.language === 'string' ? req.body.language.trim().slice(0, 32) : 'tsx';
  const fileName =
    typeof req.body?.fileName === 'string' ? req.body.fileName.trim().slice(0, 120) : null;
  const rawErrors = Array.isArray(req.body?.errors) ? req.body.errors : [];
  const errors = rawErrors
    .filter((e: unknown): e is string => typeof e === 'string' && e.trim().length > 0)
    .map((e: string) => e.trim().slice(0, 800))
    .slice(0, 6);
  const attempt = Math.min(
    MAX_AUTO_REPAIR_ATTEMPTS,
    Math.max(1, Number(req.body?.attempt) || 1)
  );

  if (!code.trim() || code.length > 120_000) {
    res.status(400).json({ error: 'Artifact source code is required and must be under 120 KB.' });
    return;
  }
  if (errors.length === 0) {
    res.status(400).json({ error: 'At least one error message is required for repair.' });
    return;
  }

  const quotaIdentity = await enforceEndpointQuota(req, res, 'chat');
  if (!quotaIdentity) {
    return;
  }

  try {
    const bundles = getConfiguredClientBundles();
    const bundleBySlot = new Map(bundles.map((b) => [b.slot.slotId, b]));
    const prompt = buildArtifactRepairPrompt({
      code,
      language,
      fileName,
      errors,
      attempt,
    });

    const { models: modelsToTry } = resolveGeminiModelChain({
      defaultModelForMode: TEXT_MODEL,
      pinnedModel: getEffectivePinnedGeminiModel(req.body?.preferredModel),
      fallbackModels: FALLBACK_MODELS,
      supportsFallback: true,
    });
    const attempts = geminiKeyPool.planAttempts(
      bundles.map((b) => b.slot),
      modelsToTry
    );

    let rawText = '';
    let lastError: any = null;

    for (const plan of attempts) {
      const attemptStartedAt = Date.now();
      const bundle = bundleBySlot.get(plan.slot.slotId) ?? bundles[0];
      try {
        const response = await bundle.ai.models.generateContent({
          model: plan.model,
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
            temperature: 0.15,
            maxOutputTokens: 8192,
          },
        });
        geminiKeyPool.recordSuccess(plan.slot.slotId, plan.model);
        const u = (response as any)?.usageMetadata;
        recordGeminiCall({
          endpoint: 'artifact-repair',
          model: plan.model,
          ok: true,
          statusCode: 200,
          latencyMs: Date.now() - attemptStartedAt,
          inputTokens: Number(u?.promptTokenCount) || 0,
          outputTokens: Number(u?.candidatesTokenCount) || 0,
          totalTokens: Number(u?.totalTokenCount) || 0,
        });
        userQuotaStore.recordTokens(quotaIdentity, Number(u?.totalTokenCount) || 0);
        rawText = response.text?.trim() || '';
        if (rawText) break;
      } catch (err: any) {
        lastError = err;
        const parsedMsg = parseGeminiError(err);
        const { isQuota, isAuthOrBilling } = classifyGeminiFailure(err, parsedMsg);
        geminiKeyPool.recordFailure({
          slotId: plan.slot.slotId,
          model: plan.model,
          isQuotaError: isQuota,
          isAuthOrBillingError: isAuthOrBilling,
          errorSummary: parsedMsg,
        });
        recordGeminiCall({
          endpoint: 'artifact-repair',
          model: plan.model,
          ok: false,
          statusCode: typeof err?.status === 'number' ? err.status : isQuota ? 429 : 500,
          latencyMs: Date.now() - attemptStartedAt,
          isQuotaError: isQuota,
          errorSummary: parsedMsg,
        });
      }
    }

    if (!rawText) {
      if (lastError) throw lastError;
      res.status(502).json({ error: 'Auto-repair did not return a response.' });
      return;
    }

    let parsedPayload: { content?: unknown; summary?: unknown } | null = null;
    try {
      const cleaned = rawText.replace(/^```json\s*/i, '').replace(/\s*```$/, '').trim();
      parsedPayload = JSON.parse(cleaned);
    } catch {
      res.status(422).json({ error: 'Auto-repair returned invalid JSON payload.' });
      return;
    }

    const candidateContent = typeof parsedPayload?.content === 'string' ? parsedPayload.content : '';
    const summary =
      typeof parsedPayload?.summary === 'string' && parsedPayload.summary.trim()
        ? parsedPayload.summary.trim().slice(0, 140)
        : 'Fixed sandbox error.';

    const validated = validateRepairedArtifactContent(candidateContent, code, language, fileName);
    if (!validated.ok) {
      res.status(422).json({ error: validated.reason });
      return;
    }

    res.json({
      content: validated.content,
      summary,
      attempt,
    });
  } catch (err: any) {
    const parsedMsg = parseGeminiError(err);
    const { isQuota } = classifyGeminiFailure(err, parsedMsg);
    res.status(isQuota ? 429 : 500).json({ error: parsedMsg });
  }
});

// Extract candidate long-term memories from a completed chat turn
app.post('/api/gemini/memory/extract', async (req, res) => {
  const userMessage =
    typeof req.body?.userMessage === 'string' ? req.body.userMessage.trim().slice(0, 2000) : '';
  const assistantMessage =
    typeof req.body?.assistantMessage === 'string'
      ? req.body.assistantMessage.trim().slice(0, 2000)
      : '';
  const rawExisting = Array.isArray(req.body?.existingMemories) ? req.body.existingMemories : [];
  const existingMemories = rawExisting
    .filter((item: unknown): item is string => typeof item === 'string' && item.trim().length > 0)
    .map((s: string) => s.trim().slice(0, 300))
    .slice(0, 80);

  if (userMessage.length < 8 || !assistantMessage) {
    res.json({ suggestions: [] });
    return;
  }

  try {
    const bundles = getConfiguredClientBundles();
    const bundleBySlot = new Map(bundles.map((b) => [b.slot.slotId, b]));
    const existingSet = new Set(existingMemories.map((m) => m.toLowerCase()));
    const prompt = `Identify 0 to 3 durable, helpful facts about the user revealed in this chat exchange that are worth remembering for future conversations (such as their role, ongoing project, preferred tech stack, tools, workflow, goals, or communication preference).

Rules:
- Return JSON matching: {"suggestions": ["..."]}
- Write each item as a single concise, neutral statement (under 140 chars), avoiding first-person pronouns (e.g., "Prefers TypeScript with React and Vite").
- Return an empty array [] if nothing durable was shared, if the user was only asking a one-off question, or if all points are already covered below.
- Never include passwords, API keys, tokens, or sensitive personal data.

Already saved memories:
${existingMemories.length > 0 ? existingMemories.map((m) => `- ${m}`).join('\n') : '(none)'}

Exchange:
User: ${userMessage}
Assistant: ${assistantMessage}`;

    const { models: modelsToTry } = resolveGeminiModelChain({
      defaultModelForMode: TEXT_MODEL,
      pinnedModel: getEffectivePinnedGeminiModel(req.body?.preferredModel),
      fallbackModels: FALLBACK_MODELS,
      supportsFallback: true,
    });
    const attempts = geminiKeyPool.planAttempts(
      bundles.map((b) => b.slot),
      modelsToTry
    );
    let rawJson = '';

    for (const attempt of attempts) {
      const attemptStartedAt = Date.now();
      const bundle = bundleBySlot.get(attempt.slot.slotId) ?? bundles[0];
      try {
        const response = await bundle.ai.models.generateContent({
          model: attempt.model,
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
          },
        });
        geminiKeyPool.recordSuccess(attempt.slot.slotId, attempt.model);
        const u = (response as any)?.usageMetadata;
        recordGeminiCall({
          endpoint: 'memory:extract',
          model: attempt.model,
          ok: true,
          statusCode: 200,
          latencyMs: Date.now() - attemptStartedAt,
          inputTokens: Number(u?.promptTokenCount) || 0,
          outputTokens: Number(u?.candidatesTokenCount) || 0,
          totalTokens: Number(u?.totalTokenCount) || 0,
        });
        const extractTokens = Number(u?.totalTokenCount) || 0;
        if (extractTokens > 0) {
          void resolveRequestRateIdentity(req).then((id) => userQuotaStore.recordTokens(id, extractTokens));
        }
        rawJson = response.text?.trim() || '';
        if (rawJson) break;
      } catch (err: any) {
        const parsedMsg = parseGeminiError(err);
        const { isQuota, isAuthOrBilling } = classifyGeminiFailure(err, parsedMsg);
        geminiKeyPool.recordFailure({
          slotId: attempt.slot.slotId,
          model: attempt.model,
          isQuotaError: isQuota,
          isAuthOrBillingError: isAuthOrBilling,
          errorSummary: parsedMsg,
        });
        recordGeminiCall({
          endpoint: 'memory:extract',
          model: attempt.model,
          ok: false,
          statusCode: typeof err?.status === 'number' ? err.status : isQuota ? 429 : 500,
          latencyMs: Date.now() - attemptStartedAt,
          isQuotaError: isQuota,
          errorSummary: parsedMsg,
        });
      }
    }

    if (!rawJson) {
      res.json({ suggestions: [] });
      return;
    }

    const cleaned = rawJson
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/```\s*$/, '')
      .trim();

    let parsed: any = null;
    try {
      parsed = JSON.parse(cleaned);
    } catch {
      res.json({ suggestions: [] });
      return;
    }

    const candidates: unknown[] = Array.isArray(parsed?.suggestions)
      ? parsed.suggestions
      : Array.isArray(parsed)
        ? parsed
        : [];

    const suggestions: string[] = [];
    const seen = new Set<string>();
    for (const item of candidates) {
      if (typeof item !== 'string') continue;
      const normalized = item.replace(/\s+/g, ' ').trim().slice(0, 200);
      if (normalized.length < 6) continue;
      const lower = normalized.toLowerCase();
      if (existingSet.has(lower) || seen.has(lower)) continue;
      seen.add(lower);
      suggestions.push(normalized);
      if (suggestions.length >= 3) break;
    }

    res.json({ suggestions });
  } catch (err: any) {
    res.status(500).json({ error: parseGeminiError(err) });
  }
});

// Fast AI Skill Router Endpoint (Stage 2 of Smart Hybrid Auto Skill Picking)
app.post('/api/gemini/skills/route', async (req, res) => {
  const normalized = normalizeSkillRouteRequest(req.body);
  if (normalized.ok === false) {
    res.status(400).json({ error: normalized.error });
    return;
  }

  const { prompt, candidates, recentUserMessages, mode, preferredModel } = normalized.data;
  const allowedIds = new Set(candidates.map((c) => c.id));
  const routerPrompt = buildSkillRouterPrompt({
    prompt,
    candidates,
    recentUserMessages,
    mode,
  });

  try {
    const bundles = getConfiguredClientBundles();
    const bundleBySlot = new Map(bundles.map((b) => [b.slot.slotId, b]));
    const { models: modelsToTry } = resolveGeminiModelChain({
      defaultModelForMode: 'gemini-3.5-flash-lite',
      pinnedModel: getEffectivePinnedGeminiModel(preferredModel),
      fallbackModels: [TEXT_MODEL, ...FALLBACK_MODELS],
      supportsFallback: true,
    });
    const attempts = geminiKeyPool.planAttempts(
      bundles.map((b) => b.slot),
      modelsToTry
    );

    let rawJson = '';
    let usedModel = '';

    for (const attempt of attempts) {
      const attemptStartedAt = Date.now();
      const bundle = bundleBySlot.get(attempt.slot.slotId) ?? bundles[0];
      try {
        const response = await bundle.ai.models.generateContent({
          model: attempt.model,
          contents: routerPrompt,
          config: stripUnsupportedModelConfig(attempt.model, {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                skillId: { type: Type.STRING, nullable: true },
                reason: { type: Type.STRING },
              },
              required: ['skillId', 'reason'],
            },
            temperature: 0.1,
            maxOutputTokens: 96,
          }),
        });
        geminiKeyPool.recordSuccess(attempt.slot.slotId, attempt.model);
        const u = (response as any)?.usageMetadata;
        recordGeminiCall({
          endpoint: 'skills:route',
          model: attempt.model,
          ok: true,
          statusCode: 200,
          latencyMs: Date.now() - attemptStartedAt,
          inputTokens: Number(u?.promptTokenCount) || 0,
          outputTokens: Number(u?.candidatesTokenCount) || 0,
          totalTokens: Number(u?.totalTokenCount) || 0,
        });
        const routeTokens = Number(u?.totalTokenCount) || 0;
        if (routeTokens > 0) {
          void resolveRequestRateIdentity(req).then((id) => userQuotaStore.recordTokens(id, routeTokens));
        }
        rawJson = response.text?.trim() || '';
        usedModel = attempt.model;
        if (rawJson) break;
      } catch (err: any) {
        const parsedMsg = parseGeminiError(err);
        const { isQuota, isAuthOrBilling } = classifyGeminiFailure(err, parsedMsg);
        geminiKeyPool.recordFailure({
          slotId: attempt.slot.slotId,
          model: attempt.model,
          isQuotaError: isQuota,
          isAuthOrBillingError: isAuthOrBilling,
          errorSummary: parsedMsg,
        });
        recordGeminiCall({
          endpoint: 'skills:route',
          model: attempt.model,
          ok: false,
          statusCode: typeof err?.status === 'number' ? err.status : isQuota ? 429 : 500,
          latencyMs: Date.now() - attemptStartedAt,
          isQuotaError: isQuota,
          errorSummary: parsedMsg,
        });
      }
    }

    if (!rawJson) {
      res.json({ skillId: null, reason: 'General chat', model: usedModel || undefined });
      return;
    }

    const decision = parseSkillRouterResponse(rawJson, allowedIds);
    res.json({
      skillId: decision.skillId,
      reason: decision.reason,
      model: usedModel || undefined,
    });
  } catch (err: any) {
    res.status(500).json({ error: parseGeminiError(err) });
  }
});

// Smart Memory Duplicate Cleanup Endpoint (proposes atomic merges for overlapping facts)
app.post('/api/gemini/memory/cleanup', async (req, res) => {
  const candidates = normalizeCleanupCandidates(req.body?.memories);
  if (candidates.length < 2) {
    res.json({ groups: [] });
    return;
  }

  const quotaIdentity = await enforceEndpointQuota(req, res, 'chat');
  if (!quotaIdentity) {
    return;
  }

  try {
    const bundles = getConfiguredClientBundles();
    const bundleBySlot = new Map(bundles.map((b) => [b.slot.slotId, b]));
    const { systemInstruction, prompt } = buildMemoryCleanupPrompts(candidates);

    const { models: modelsToTry } = resolveGeminiModelChain({
      defaultModelForMode: TEXT_MODEL,
      pinnedModel: getEffectivePinnedGeminiModel(req.body?.preferredModel),
      fallbackModels: FALLBACK_MODELS,
      supportsFallback: true,
    });
    const attempts = geminiKeyPool.planAttempts(
      bundles.map((b) => b.slot),
      modelsToTry
    );

    let rawJson = '';
    let lastError: any = null;

    for (const attempt of attempts) {
      const attemptStartedAt = Date.now();
      const bundle = bundleBySlot.get(attempt.slot.slotId) ?? bundles[0];
      try {
        const response = await bundle.ai.models.generateContent({
          model: attempt.model,
          contents: prompt,
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
            temperature: 0.2,
          },
        });
        geminiKeyPool.recordSuccess(attempt.slot.slotId, attempt.model);
        const u = (response as any)?.usageMetadata;
        recordGeminiCall({
          endpoint: 'memory:cleanup',
          model: attempt.model,
          ok: true,
          statusCode: 200,
          latencyMs: Date.now() - attemptStartedAt,
          inputTokens: Number(u?.promptTokenCount) || 0,
          outputTokens: Number(u?.candidatesTokenCount) || 0,
          totalTokens: Number(u?.totalTokenCount) || 0,
        });
        userQuotaStore.recordTokens(quotaIdentity, Number(u?.totalTokenCount) || 0);
        rawJson = response.text?.trim() || '';
        if (rawJson) break;
      } catch (err: any) {
        lastError = err;
        const parsedMsg = parseGeminiError(err);
        const { isQuota, isAuthOrBilling } = classifyGeminiFailure(err, parsedMsg);
        geminiKeyPool.recordFailure({
          slotId: attempt.slot.slotId,
          model: attempt.model,
          isQuotaError: isQuota,
          isAuthOrBillingError: isAuthOrBilling,
          errorSummary: parsedMsg,
        });
        recordGeminiCall({
          endpoint: 'memory:cleanup',
          model: attempt.model,
          ok: false,
          statusCode: typeof err?.status === 'number' ? err.status : isQuota ? 429 : 500,
          latencyMs: Date.now() - attemptStartedAt,
          isQuotaError: isQuota,
          errorSummary: parsedMsg,
        });
      }
    }

    if (!rawJson) {
      if (lastError) throw lastError;
      res.status(502).json({ error: 'Could not scan memories for duplicates right now.' });
      return;
    }

    const groups = parseAndValidateCleanupProposals(rawJson, candidates);
    res.json({ groups });
  } catch (err: any) {
    const parsedMsg = parseGeminiError(err);
    const { isQuota } = classifyGeminiFailure(err, parsedMsg);
    res.status(isQuota ? 429 : 500).json({ error: parsedMsg });
  }
});

// Decisions API Endpoint: Sort, score & decide with structured JSON output
type NormalizedQuestionsResult =
  | { ok: true; questions: Record<string, any> }
  | { ok: false; error: string };

function validateAndNormalizeQuestions(rawQuestions: unknown): NormalizedQuestionsResult {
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
        const trueDesc = typeof q.criteria.true_description === 'string' ? q.criteria.true_description.trim().slice(0, 500) : '';
        const falseDesc = typeof q.criteria.false_description === 'string' ? q.criteria.false_description.trim().slice(0, 500) : '';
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
        return { ok: false, error: `Score question "${key}" requires a criteria array ordered lowest to highest.` };
      }
      const levels = q.criteria
        .filter((item: unknown): item is string => typeof item === 'string' && item.trim().length > 0)
        .map((s: string) => s.trim().slice(0, 200));
      if (levels.length < 2 || levels.length > 255) {
        return { ok: false, error: `Score question "${key}" requires between 2 and 255 ordered levels.` };
      }
      normalizedQuestions[key] = { type: 'score', instructions, criteria: levels };
    } else {
      return { ok: false, error: `Question "${key}" has unsupported type "${String(qType)}".` };
    }
  }

  return { ok: true, questions: normalizedQuestions };
}

type DecisionInputBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; data: string; mime_type: string }
  | { type: 'document'; data: string; mime_type: 'application/pdf' };

async function createDecisionEvaluation(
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

app.post('/api/gemini/decide', async (req, res) => {
  const body = req.body ?? {};
  const validated = validateAndNormalizeQuestions(body.questions);
  if (validated.ok === false) {
    res.status(400).json({ error: validated.error });
    return;
  }
  const normalizedQuestions = validated.questions;

  const textInput = typeof body.input === 'string' ? body.input.trim().slice(0, 80_000) : '';
  const attachments = sanitizeAttachments(body.attachments);

  const decisionBlocks: DecisionInputBlock[] = [];
  for (const att of attachments) {
    const lowerMime = att.mimeType.toLowerCase();
    const extracted = extractAttachmentAsText(att.data, att.mimeType, att.fileName);
    if (extracted) {
      decisionBlocks.push({ type: 'text', text: `${extracted.text}\n` });
    } else if (lowerMime.startsWith('image/')) {
      decisionBlocks.push({ type: 'image', data: att.data, mime_type: att.mimeType });
    } else if (lowerMime === 'application/pdf') {
      decisionBlocks.push({ type: 'document', data: att.data, mime_type: 'application/pdf' });
    } else {
      res.status(400).json({
        error: `Unsupported attachment "${att.fileName || att.mimeType}" for Decisions evaluation. Use images, PDFs, Office docs (.docx/.xlsx/.pptx), or text files.`,
      });
      return;
    }
  }

  if (textInput) {
    decisionBlocks.push({ type: 'text', text: textInput });
  }

  if (decisionBlocks.length === 0) {
    res.status(400).json({ error: 'Provide input text or an attachment to evaluate.' });
    return;
  }

  const normalizedInput: string | DecisionInputBlock[] =
    decisionBlocks.length === 1 && decisionBlocks[0].type === 'text'
      ? decisionBlocks[0].text
      : decisionBlocks;

  const quotaIdentity = await enforceEndpointQuota(req, res, 'chat');
  if (!quotaIdentity) {
    return;
  }

  try {
    const bundles = getConfiguredClientBundles();
    const bundleBySlot = new Map(bundles.map((b) => [b.slot.slotId, b]));
    const attempts = geminiKeyPool.planAttempts(
      bundles.map((b) => b.slot),
      [DECISION_MODEL]
    );

    let result: Awaited<ReturnType<typeof createDecisionEvaluation>> | null = null;
    let lastError: any = null;
    let successLatency = 0;

    for (const attempt of attempts) {
      const attemptStartedAt = Date.now();
      const bundle = bundleBySlot.get(attempt.slot.slotId) ?? bundles[0];
      try {
        result = await createDecisionEvaluation(
          bundle.decisionsAi,
          normalizedInput,
          normalizedQuestions
        );
        successLatency = Date.now() - attemptStartedAt;
        geminiKeyPool.recordSuccess(attempt.slot.slotId, DECISION_MODEL);
        const usage = (result as any)?.usage;
        recordGeminiCall({
          endpoint: 'decide',
          model: DECISION_MODEL,
          ok: true,
          statusCode: 200,
          latencyMs: successLatency,
          inputTokens: Number(usage?.total_input_tokens) || 0,
          outputTokens: Number(usage?.total_output_tokens) || 0,
          totalTokens: Number(usage?.total_tokens) || 0,
        });
        userQuotaStore.recordTokens(quotaIdentity, Number(usage?.total_tokens) || 0);
        break;
      } catch (err: any) {
        lastError = err;
        const parsedMsg = parseGeminiError(err);
        const { isQuota, isAuthOrBilling } = classifyGeminiFailure(err, parsedMsg);
        geminiKeyPool.recordFailure({
          slotId: attempt.slot.slotId,
          model: DECISION_MODEL,
          isQuotaError: isQuota,
          isAuthOrBillingError: isAuthOrBilling,
          errorSummary: parsedMsg,
        });
        const status =
          typeof err?.status === 'number' && err.status >= 400 && err.status < 600
            ? err.status
            : isQuota
              ? 429
              : 500;
        recordGeminiCall({
          endpoint: 'decide',
          model: DECISION_MODEL,
          ok: false,
          statusCode: status,
          latencyMs: Date.now() - attemptStartedAt,
          isQuotaError: isQuota,
          errorSummary: parsedMsg,
        });
      }
    }

    if (!result) {
      throw lastError ?? new Error('The decision model returned no answers.');
    }

    res.json({
      model: DECISION_MODEL,
      decisions: result.answers,
      latencyMs: successLatency,
    });
  } catch (err: any) {
    const parsedMsg = parseGeminiError(err);
    const isQuota = err?.status === 429 || parsedMsg.startsWith('QUOTA_ERROR');
    const status =
      typeof err?.status === 'number' && err.status >= 400 && err.status < 600
        ? err.status
        : isQuota
          ? 429
          : 500;
    res.status(status).json({ error: parsedMsg });
  }
});

// Batch Decisions API Endpoint: evaluate & rank multiple items (sentiment, competitors, etc.)
app.post('/api/gemini/decide/batch', async (req, res) => {
  const body = req.body ?? {};
  const validated = validateAndNormalizeQuestions(body.questions);
  if (validated.ok === false) {
    res.status(400).json({ error: validated.error });
    return;
  }
  const normalizedQuestions = validated.questions;

  if (!Array.isArray(body.items) || body.items.length < 2 || body.items.length > 15) {
    res.status(400).json({ error: 'Provide between 2 and 15 items for batch evaluation.' });
    return;
  }

  const normalizedItems: Array<{ id: string; label: string; input: string }> = [];
  for (let i = 0; i < body.items.length; i++) {
    const raw = body.items[i];
    if (!raw || typeof raw !== 'object') {
      res.status(400).json({ error: `Item #${i + 1} must be an object.` });
      return;
    }
    const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().slice(0, 64) : `item_${i + 1}`;
    const label =
      typeof raw.label === 'string' && raw.label.trim()
        ? raw.label.trim().slice(0, 120)
        : `Item ${i + 1}`;
    const input = typeof raw.input === 'string' ? raw.input.trim().slice(0, 25_000) : '';
    if (!input) {
      res.status(400).json({ error: `Item "${label}" cannot have empty text.` });
      return;
    }
    normalizedItems.push({ id, label, input });
  }

  const quotaIdentity = await enforceEndpointQuota(req, res, 'chat');
  if (!quotaIdentity) {
    return;
  }

  let bundles: GeminiClientBundle[];
  try {
    bundles = getConfiguredClientBundles();
  } catch (err: any) {
    res.status(500).json({ error: parseGeminiError(err) });
    return;
  }
  const bundleBySlot = new Map(bundles.map((b) => [b.slot.slotId, b]));

  const batchStartedAt = Date.now();
  const batchAbortController = new AbortController();
  const handleBatchClose = () => {
    if (!res.writableEnded) {
      batchAbortController.abort();
    }
  };
  res.on('close', handleBatchClose);

  try {
    const itemResults = await runWithConcurrency(
      normalizedItems,
      4,
      async (item) => {
        const itemStart = Date.now();
        const pickedSlot =
          geminiKeyPool.pickBestSlot(
            bundles.map((b) => b.slot),
            DECISION_MODEL
          ) ?? bundles[0].slot;
        const bundle = bundleBySlot.get(pickedSlot.slotId) ?? bundles[0];
        try {
          const { value: result, attempts } = await retryWithBackoff(
            () => createDecisionEvaluation(bundle.decisionsAi, item.input, normalizedQuestions),
            {
              maxRetries: 2,
              baseDelayMs: 250,
              maxDelayMs: 2000,
              jitterRatio: 0.25,
              signal: batchAbortController.signal,
              isRetryable: isTransientGeminiError,
            }
          );

          geminiKeyPool.recordSuccess(bundle.slot.slotId, DECISION_MODEL);
          const usage = (result as any)?.usage;
          const latencyMs = Date.now() - itemStart;
          recordGeminiCall({
            endpoint: 'decide_batch',
            model: DECISION_MODEL,
            ok: true,
            statusCode: 200,
            latencyMs,
            inputTokens: Number(usage?.total_input_tokens) || 0,
            outputTokens: Number(usage?.total_output_tokens) || 0,
            totalTokens: Number(usage?.total_tokens) || 0,
          });
          userQuotaStore.recordTokens(quotaIdentity, Number(usage?.total_tokens) || 0);

          return {
            id: item.id,
            label: item.label,
            ok: true as const,
            decisions: result.answers,
            latencyMs,
            attempts,
          };
        } catch (err: any) {
          if (batchAbortController.signal.aborted || isAbortError(err)) {
            return {
              id: item.id,
              label: item.label,
              ok: false as const,
              latencyMs: Date.now() - itemStart,
              statusCode: 499,
              error: 'Request cancelled by client.',
            };
          }

          const parsedMsg = parseGeminiError(err);
          const { isQuota, isAuthOrBilling } = classifyGeminiFailure(err, parsedMsg);
          geminiKeyPool.recordFailure({
            slotId: bundle.slot.slotId,
            model: DECISION_MODEL,
            isQuotaError: isQuota,
            isAuthOrBillingError: isAuthOrBilling,
            errorSummary: parsedMsg,
          });
          const statusCode =
            typeof err?.status === 'number' && err.status >= 400 && err.status < 600
              ? err.status
              : isQuota
                ? 429
                : 500;
          const latencyMs = Date.now() - itemStart;
          recordGeminiCall({
            endpoint: 'decide_batch',
            model: DECISION_MODEL,
            ok: false,
            statusCode,
            latencyMs,
            isQuotaError: isQuota,
            errorSummary: parsedMsg,
          });

          return {
            id: item.id,
            label: item.label,
            ok: false as const,
            latencyMs,
            statusCode,
            error: parsedMsg,
          };
        }
      },
      batchAbortController.signal
    );

    if (batchAbortController.signal.aborted || res.writableEnded) {
      return;
    }

    const completedResults = itemResults.filter(Boolean);
    if (completedResults.every((r) => !r.ok)) {
      const firstErr = completedResults[0];
      res.status((firstErr && 'statusCode' in firstErr && firstErr.statusCode) || 500).json({
        error: firstErr?.error || 'Batch evaluation failed.',
        results: completedResults,
      });
      return;
    }

    res.json({
      model: DECISION_MODEL,
      totalLatencyMs: Date.now() - batchStartedAt,
      results: completedResults.map((row) => {
        if ('statusCode' in row) {
          const { statusCode: _statusCode, ...rest } = row;
          return rest;
        }
        return row;
      }),
    });
  } finally {
    res.off('close', handleBatchClose);
  }
});

// ---------------------------------------------------------------------------
// Background & Scheduled Long-Running Tasks (In-Memory Queue, Free-Tier Safe)
// ---------------------------------------------------------------------------
interface ServerBackgroundJob {
  id: string;
  title: string;
  prompt: string;
  preset: BackgroundJobPreset;
  artifactKind: 'html' | 'markdown';
  suggestedFileName: string;
  status: BackgroundJobStatus;
  createdAt: number;
  runAt: number;
  startedAt?: number;
  completedAt?: number;
  projectId?: string;
  projectName?: string;
  projectContext?: string;
  preferredModel?: string;
  ownerKey?: string;
  ownerIsAdmin?: boolean;
  result?: string;
  model?: string;
  error?: string;
}

const backgroundJobs = new Map<string, ServerBackgroundJob>();
const backgroundJobTimers = new Map<string, ReturnType<typeof setTimeout>>();
const backgroundJobAbortControllers = new Map<string, AbortController>();
const backgroundJobQueue: string[] = [];
let isBackgroundRunnerBusy = false;

function serializeBackgroundJob(job: ServerBackgroundJob) {
  return {
    id: job.id,
    title: job.title,
    prompt: job.prompt,
    preset: job.preset,
    artifactKind: job.artifactKind,
    suggestedFileName: job.suggestedFileName,
    status: job.status,
    createdAt: job.createdAt,
    runAt: job.runAt,
    startedAt: job.startedAt,
    completedAt: job.completedAt,
    projectId: job.projectId,
    projectName: job.projectName,
    result: job.result,
    model: job.model,
    error: job.error,
  };
}

function pruneBackgroundJobs(reserveSlot = false) {
  const now = Date.now();
  for (const [id, job] of backgroundJobs.entries()) {
    const isTerminal = job.status === 'completed' || job.status === 'failed' || job.status === 'cancelled';
    if (isTerminal && now - (job.completedAt ?? job.createdAt) > BACKGROUND_JOB_TTL_MS) {
      backgroundJobs.delete(id);
    }
  }
  const targetSize = reserveSlot ? MAX_STORED_JOBS - 1 : MAX_STORED_JOBS;
  // Only finished jobs are evicted, so new requests can never abort pending or running work.
  for (const [id, job] of backgroundJobs.entries()) {
    if (backgroundJobs.size <= targetSize) break;
    if (job.status === 'completed' || job.status === 'failed' || job.status === 'cancelled') {
      backgroundJobs.delete(id);
    }
  }
}

async function processBackgroundQueue() {
  if (isBackgroundRunnerBusy) return;
  const nextId = backgroundJobQueue.shift();
  if (!nextId) return;

  const job = backgroundJobs.get(nextId);
  if (!job || job.status === 'cancelled') {
    queueMicrotask(processBackgroundQueue);
    return;
  }

  isBackgroundRunnerBusy = true;
  const abortController = new AbortController();
  backgroundJobAbortControllers.set(job.id, abortController);
  job.status = 'running';
  job.startedAt = Date.now();

  try {
    const bundles = getConfiguredClientBundles();
    const bundleBySlot = new Map(bundles.map((b) => [b.slot.slotId, b]));
    const input: SanitizedBackgroundJobInput = {
      title: job.title,
      prompt: job.prompt,
      preset: job.preset,
      delayMs: 0,
      projectId: job.projectId,
      projectName: job.projectName,
      projectContext: job.projectContext,
      preferredModel: job.preferredModel,
    };
    const { systemInstruction, prompt, artifactKind } = buildBackgroundJobPrompts(input);
    const { models: modelsToTry } = resolveGeminiModelChain({
      defaultModelForMode: TEXT_MODEL,
      pinnedModel: getEffectivePinnedGeminiModel(job.preferredModel),
      fallbackModels: FALLBACK_MODELS,
      supportsFallback: true,
    });
    const attempts = geminiKeyPool.planAttempts(
      bundles.map((b) => b.slot),
      modelsToTry
    );

    let finalOutput = '';
    let usedModel = '';
    let lastError: any = null;

    for (const attempt of attempts) {
      if (abortController.signal.aborted) break;
      const attemptStart = Date.now();
      const bundle = bundleBySlot.get(attempt.slot.slotId) ?? bundles[0];
      try {
        const response = await bundle.ai.models.generateContent({
          model: attempt.model,
          contents: prompt,
          config: stripUnsupportedModelConfig(attempt.model, {
            systemInstruction,
            temperature: artifactKind === 'html' ? 0.35 : 0.45,
          }),
        });
        geminiKeyPool.recordSuccess(attempt.slot.slotId, attempt.model);
        const u = (response as any)?.usageMetadata;
        recordGeminiCall({
          endpoint: 'job:background',
          model: attempt.model,
          ok: true,
          statusCode: 200,
          latencyMs: Date.now() - attemptStart,
          inputTokens: Number(u?.promptTokenCount) || 0,
          outputTokens: Number(u?.candidatesTokenCount) || 0,
          totalTokens: Number(u?.totalTokenCount) || 0,
        });
        if (job.ownerKey) {
          userQuotaStore.recordTokens(
            { key: job.ownerKey, isAdmin: Boolean(job.ownerIsAdmin) },
            Number(u?.totalTokenCount) || 0
          );
        }
        const cleaned = cleanBackgroundJobOutput(response.text || '', artifactKind);
        if (cleaned) {
          finalOutput = cleaned;
          usedModel = attempt.model;
          break;
        }
      } catch (err: any) {
        lastError = err;
        const parsedMsg = parseGeminiError(err);
        const { isQuota, isAuthOrBilling } = classifyGeminiFailure(err, parsedMsg);
        geminiKeyPool.recordFailure({
          slotId: attempt.slot.slotId,
          model: attempt.model,
          isQuotaError: isQuota,
          isAuthOrBillingError: isAuthOrBilling,
          errorSummary: parsedMsg,
        });
        recordGeminiCall({
          endpoint: 'job:background',
          model: attempt.model,
          ok: false,
          statusCode: typeof err?.status === 'number' ? err.status : isQuota ? 429 : 500,
          latencyMs: Date.now() - attemptStart,
          isQuotaError: isQuota,
          errorSummary: parsedMsg,
        });
      }
    }

    if (abortController.signal.aborted) {
      job.status = 'cancelled';
      job.completedAt = Date.now();
    } else if (!finalOutput) {
      job.status = 'failed';
      job.completedAt = Date.now();
      job.error = lastError ? parseGeminiError(lastError) : 'Background task returned empty output.';
    } else {
      job.status = 'completed';
      job.completedAt = Date.now();
      job.result = finalOutput;
      job.model = usedModel;
    }
  } catch (err: any) {
    job.status = abortController.signal.aborted ? 'cancelled' : 'failed';
    job.completedAt = Date.now();
    if (!abortController.signal.aborted) {
      job.error = parseGeminiError(err);
    }
  } finally {
    backgroundJobAbortControllers.delete(job.id);
    isBackgroundRunnerBusy = false;
    pruneBackgroundJobs();
    if (backgroundJobQueue.length > 0) {
      queueMicrotask(processBackgroundQueue);
    }
  }
}

function enqueueBackgroundJob(jobId: string) {
  const job = backgroundJobs.get(jobId);
  if (!job || job.status === 'cancelled') return;
  job.status = 'queued';
  if (!backgroundJobQueue.includes(jobId)) {
    backgroundJobQueue.push(jobId);
  }
  void processBackgroundQueue();
}

app.post('/api/jobs', async (req, res) => {
  const validated = validateBackgroundJobRequest(req.body);
  if (validated.ok === false) {
    res.status(400).json({ error: validated.error });
    return;
  }

  const identity = await resolveRequestRateIdentity(req);
  pruneBackgroundJobs(true);

  if (!identity.isAdmin) {
    let activeForOwner = 0;
    for (const existing of backgroundJobs.values()) {
      const isActive =
        existing.status === 'scheduled' ||
        existing.status === 'queued' ||
        existing.status === 'running';
      if (isActive && existing.ownerKey === identity.key) {
        activeForOwner += 1;
      }
    }
    if (activeForOwner >= MAX_ACTIVE_JOBS_PER_OWNER) {
      res.status(429).json({
        error: 'You already have several background tasks queued or running. Please wait for one to finish.',
      });
      return;
    }
    if (backgroundJobs.size >= MAX_STORED_JOBS) {
      res.status(429).json({
        error: 'The background task queue is full. Please try again later.',
      });
      return;
    }
  } else if (backgroundJobs.size >= MAX_ADMIN_STORED_JOBS) {
    res.status(429).json({
      error: 'The background task queue has reached its safety limit. Please wait for active tasks to finish.',
    });
    return;
  }

  const quotaDecision = userQuotaStore.checkAndConsume(identity, 'chat');
  applyQuotaHeaders(res, quotaDecision.snapshot, 'chat');
  if (!quotaDecision.allowed) {
    res.setHeader('Retry-After', String(quotaDecision.snapshot.secondsUntilReset));
    res.status(429).json({
      error: quotaDecision.message || 'Daily usage quota reached.',
      code: 'USER_QUOTA_EXCEEDED',
      quota: quotaDecision.snapshot,
    });
    return;
  }

  const data = validated.data;
  const { artifactKind, suggestedFileName } = buildBackgroundJobPrompts(data);
  const id = `job_${randomUUID()}`;
  const now = Date.now();
  const runAt = now + data.delayMs;

  const job: ServerBackgroundJob = {
    id,
    title: data.title,
    prompt: data.prompt,
    preset: data.preset,
    artifactKind,
    suggestedFileName,
    status: data.delayMs > 0 ? 'scheduled' : 'queued',
    createdAt: now,
    runAt,
    projectId: data.projectId,
    projectName: data.projectName,
    projectContext: data.projectContext,
    preferredModel: data.preferredModel,
    ownerKey: identity.key,
    ownerIsAdmin: identity.isAdmin,
  };

  backgroundJobs.set(id, job);

  if (data.delayMs > 0) {
    const timer = setTimeout(() => {
      backgroundJobTimers.delete(id);
      enqueueBackgroundJob(id);
    }, data.delayMs);
    backgroundJobTimers.set(id, timer);
  } else {
    enqueueBackgroundJob(id);
  }

  res.status(202).json({ job: serializeBackgroundJob(job) });
});

app.get('/api/jobs/:id', (req, res) => {
  pruneBackgroundJobs();
  const id = typeof req.params.id === 'string' ? req.params.id.trim() : '';
  const job = backgroundJobs.get(id);
  if (!job) {
    res.status(404).json({ error: 'Background task not found or expired.' });
    return;
  }
  res.json({ job: serializeBackgroundJob(job) });
});

app.post('/api/jobs/:id/cancel', (req, res) => {
  const id = typeof req.params.id === 'string' ? req.params.id.trim() : '';
  const job = backgroundJobs.get(id);
  if (!job) {
    res.status(404).json({ error: 'Background task not found.' });
    return;
  }

  const timer = backgroundJobTimers.get(id);
  if (timer) {
    clearTimeout(timer);
    backgroundJobTimers.delete(id);
  }

  const idx = backgroundJobQueue.indexOf(id);
  if (idx >= 0) backgroundJobQueue.splice(idx, 1);

  const controller = backgroundJobAbortControllers.get(id);
  if (controller) controller.abort();

  if (job.status === 'scheduled' || job.status === 'queued' || job.status === 'running') {
    job.status = 'cancelled';
    job.completedAt = Date.now();
  }

  res.json({ job: serializeBackgroundJob(job) });
});

// ---------------------------------------------------------------------------
// Admin Auth Guard, Telemetry Overview & On-Demand Live Quota Prober
// ---------------------------------------------------------------------------
function extractBearerToken(req: express.Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() || null;
}

async function requireVerifiedAdmin(
  req: express.Request,
  res: express.Response
): Promise<AdminAccessStatus | null> {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication token required.' });
    return null;
  }

  let status: AdminAccessStatus;
  try {
    status = await checkAdminAuthorization(token);
  } catch (err: any) {
    res.status(401).json({ error: err?.message || 'Invalid authentication token.' });
    return null;
  }

  if (!status.isAdmin) {
    res.status(403).json({
      error: `Access restricted. Signed-in email (${status.email}) is not on the admin allowlist.`,
    });
    return null;
  }

  return status;
}

function getFirebaseProjectMeta() {
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (existsSync(cfgPath)) {
      const cfg = JSON.parse(readFileSync(cfgPath, 'utf8'));
      return {
        projectId: String(cfg.projectId || ''),
        firestoreDatabaseId: String(cfg.firestoreDatabaseId || ''),
      };
    }
  } catch {
    // Ignore read errors
  }
  return { projectId: '', firestoreDatabaseId: '' };
}

// Check whether the currently signed-in verified Firebase user has Admin privileges
app.get('/api/admin/access', async (req, res) => {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication token required.' });
    return;
  }

  try {
    const status = await checkAdminAuthorization(token);
    res.json({
      isAdmin: status.isAdmin,
      isPrimaryOwner: status.isPrimaryOwner,
      email: status.email,
      allowlistConfigured: status.allowlistConfigured,
    });
  } catch (err: any) {
    res.status(401).json({ error: err?.message || 'Invalid authentication token.' });
  }
});

// Admin Overview: live usage telemetry, model routing, quota snapshots, and Firebase caps
app.get('/api/admin/overview', async (req, res) => {
  const admin = await requireVerifiedAdmin(req, res);
  if (!admin) return;

  const fbMeta = getFirebaseProjectMeta();
  const overview = getTelemetryOverview();

  res.json({
    admin: {
      email: admin.email,
      uid: admin.uid,
      isPrimaryOwner: admin.isPrimaryOwner,
      primaryOwnerEmail: PRIMARY_ADMIN_EMAIL,
      allowlistEmails: admin.allowlistEmails,
      allowlistConfigured: admin.allowlistConfigured,
    },
    environment: {
      geminiConfigured: loadGeminiKeySlotsFromEnv(process.env).length > 0,
      nodeEnv: process.env.NODE_ENV || 'development',
      serverStartedAt: overview.startedAt,
      uptimeSeconds: overview.uptimeSeconds,
    },
    groq: getGroqStatusSnapshot(),
    keyPool: geminiKeyPool.getSnapshot(loadGeminiKeySlotsFromEnv(process.env)),
    geminiModelSelection: adminSelectedGeminiModel,
    availableGeminiModels: buildGeminiModelAvailabilityList(overview.lastQuotaProbe),
    routingTable: [
      {
        feature: 'General Chat & Docs',
        model: adminSelectedGeminiModel ? `${adminSelectedGeminiModel} (Pinned)` : `${TEXT_MODEL} (Auto)`,
        tier: 'free',
        notes: adminSelectedGeminiModel
          ? 'Pinned in Admin Dashboard; automatic fallback remains enabled'
          : 'PDF, Word (.docx), Excel (.xlsx), PPT (.pptx), media',
      },
      {
        feature: 'Deep Reasoning (Think)',
        model: adminSelectedGeminiModel && adminSelectedGeminiModel !== THINKING_MODEL
          ? `${adminSelectedGeminiModel} (Pinned)`
          : THINKING_MODEL,
        tier: 'free',
        notes: adminSelectedGeminiModel && adminSelectedGeminiModel !== THINKING_MODEL
          ? 'Pinned override active (thinking budget applied only on thinking-capable models)'
          : 'thinkingLevel: HIGH',
      },
      {
        feature: 'Fast Mode & Fallbacks',
        model: resolveGeminiModelChain({
          defaultModelForMode: 'gemini-3.5-flash-lite',
          pinnedModel: adminSelectedGeminiModel,
          fallbackModels: FALLBACK_MODELS,
          supportsFallback: true,
        }).models.join(' → '),
        tier: 'free',
        notes: 'Automatic failover chain',
      },
      { feature: 'Sort, Score & Decide', model: DECISION_MODEL, tier: 'free', notes: 'Calibrated noul / choice / score (v1beta)' },
      { feature: 'Web Search Grounding', model: `${adminSelectedGeminiModel || SEARCH_MODEL} + googleSearch`, tier: 'restricted', notes: 'Free tier quota may be 0 on developer keys' },
      { feature: 'Image Generation', model: IMAGE_MODEL, tier: 'restricted', notes: 'gemini-3.1-flash-lite-image requires paid key; legacy free quota may be 0' },
      { feature: 'Deep Reasoning / Interactive Tier', model: 'gemini-4-carbon, gemini-4-neon', tier: 'paid_only', notes: 'Requires paid API key (not active in free routing)' },
    ],
    usage: overview,
    firebase: {
      projectId: fbMeta.projectId,
      firestoreDatabaseId: fbMeta.firestoreDatabaseId,
      enterpriseFreeDailyLimits: {
        readUnitsPerDay: 50_000,
        writeUnitsPerDay: 40_000,
        realtimeUpdatesPerDay: 50_000,
        resetSchedule: 'Midnight Pacific (PT)',
      },
      consoleUsageUrl: fbMeta.projectId && fbMeta.firestoreDatabaseId
        ? `https://console.firebase.google.com/project/${fbMeta.projectId}/firestore/databases/${fbMeta.firestoreDatabaseId}/usage`
        : null,
    },
  });
});

// Update Admin-selected default Gemini chat model (Auto vs pinned available model)
app.put('/api/admin/gemini-model', async (req, res) => {
  const admin = await requireVerifiedAdmin(req, res);
  if (!admin) return;

  const rawModel = req.body?.model;
  const isAuto =
    rawModel === null ||
    rawModel === undefined ||
    rawModel === '' ||
    (typeof rawModel === 'string' && rawModel.trim().toLowerCase() === 'auto');

  if (!isAuto && !isValidSelectableGeminiModel(rawModel)) {
    res.status(400).json({
      error: 'Unsupported Gemini model selection. Choose Auto or an available free-tier chat model.',
    });
    return;
  }

  adminSelectedGeminiModel = isAuto ? null : normalizeGeminiModelSelection(rawModel);
  const overview = getTelemetryOverview();

  res.json({
    selectedModel: adminSelectedGeminiModel,
    availableGeminiModels: buildGeminiModelAvailabilityList(overview.lastQuotaProbe),
  });
});

// Admin-triggered live health check for the optional Groq text backup provider
app.post('/api/admin/probe-groq', async (req, res) => {
  const admin = await requireVerifiedAdmin(req, res);
  if (!admin) return;

  await probeGroqHealth();
  res.json({ groq: getGroqStatusSnapshot() });
});

// ---------------------------------------------------------------------------
// Admin-Only API Keys, OpenAI-Compatible /v1 Endpoint & Remote MCP Server
// ---------------------------------------------------------------------------
const VALID_API_KEY_EXPIRIES = new Set<AdminApiKeyExpiry>(['30d', '90d', 'never']);

app.get('/api/admin/api-keys/status', async (req, res) => {
  const admin = await requireVerifiedAdmin(req, res);
  if (!admin) return;
  res.json({
    secretConfigured: isApiKeySecretConfigured(),
    staticEnvKeysConfigured: hasStaticEnvKeysConfigured(),
    lastUsedByKeyId: getApiKeyLastUsedSnapshot(),
  });
});

app.post('/api/admin/api-keys', async (req, res) => {
  const admin = await requireVerifiedAdmin(req, res);
  if (!admin) return;

  const labelCheck = validateApiKeyLabel(req.body?.label);
  if (!labelCheck.valid) {
    res.status(400).json({ error: labelCheck.error });
    return;
  }

  const scopes = normalizeApiKeyScopes(req.body?.scopes);
  if (scopes.length === 0) {
    res.status(400).json({ error: 'Select at least one scope (Chat, OpenAI Endpoint, or MCP).' });
    return;
  }

  const rawExpiry = typeof req.body?.expiry === 'string' ? req.body.expiry : '90d';
  const expiry: AdminApiKeyExpiry = VALID_API_KEY_EXPIRIES.has(rawExpiry as AdminApiKeyExpiry)
    ? (rawExpiry as AdminApiKeyExpiry)
    : '90d';

  const { key, record } = issueSignedAdminApiKey({
    label: labelCheck.label,
    scopes,
    expiry,
    createdByEmail: admin.email,
  });

  res.status(201).json({
    key,
    record,
    secretConfigured: isApiKeySecretConfigured(),
  });
});

app.post('/api/admin/api-keys/sync-revoked', async (req, res) => {
  const admin = await requireVerifiedAdmin(req, res);
  if (!admin) return;

  const rawIds = Array.isArray(req.body?.ids) ? req.body.ids.slice(0, 200) : [];
  const added = syncRevokedApiKeyIds(rawIds);
  res.json({ synced: added, lastUsedByKeyId: getApiKeyLastUsedSnapshot() });
});

app.post('/api/admin/api-keys/:id/revoke', async (req, res) => {
  const admin = await requireVerifiedAdmin(req, res);
  if (!admin) return;

  const keyId = typeof req.params.id === 'string' ? req.params.id.trim() : '';
  if (!/^ak_[a-f0-9]{12,32}$/.test(keyId)) {
    res.status(400).json({ error: 'Invalid API key ID.' });
    return;
  }
  markApiKeyRevoked(keyId);
  res.json({ revoked: true, id: keyId, revokedAt: Date.now() });
});

function requireAdminApiKeyScope(
  req: express.Request,
  res: express.Response,
  scope: 'chat' | 'openai' | 'mcp'
): { keyId: string } | null {
  const token = extractBearerToken(req);
  const check = verifyAdminApiKey(token, scope);
  if (!check.valid || !check.keyId) {
    res.status(check.statusCode || 401).json({
      error: {
        message: check.reason || 'Valid WesAI API key required.',
        type: 'authentication_error',
        code: check.statusCode === 403 ? 'insufficient_scope' : 'invalid_api_key',
      },
    });
    return null;
  }
  recordApiKeyUsage(check.keyId);
  return { keyId: check.keyId };
}

async function runAdminTextCompletion(params: {
  prompt: string;
  systemInstruction?: string;
  mode?: 'chat' | 'thinking' | 'fast';
  endpoint: string;
  temperature?: number;
  maxOutputTokens?: number;
}): Promise<{ text: string; model: string; inputTokens: number; outputTokens: number; totalTokens: number }> {
  const bundles = getConfiguredClientBundles();
  const bundleBySlot = new Map(bundles.map((b) => [b.slot.slotId, b]));
  const mode = params.mode || 'chat';
  const defaultModel =
    mode === 'thinking' ? THINKING_MODEL : mode === 'fast' ? FALLBACK_MODELS[0] || TEXT_MODEL : TEXT_MODEL;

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
      const { isQuota, isAuthOrBilling } = classifyGeminiFailure(err, parsedMsg);
      geminiKeyPool.recordFailure({
        slotId: plan.slot.slotId,
        model: plan.model,
        isQuotaError: isQuota,
        isAuthOrBillingError: isAuthOrBilling,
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
}

const OPENAI_MODEL_CATALOG = [
  { id: 'wesai-chat', mode: 'chat' as const },
  { id: 'wesai-thinking', mode: 'thinking' as const },
  { id: 'wesai-fast', mode: 'fast' as const },
];

app.get('/v1/models', (req, res) => {
  if (!requireAdminApiKeyScope(req, res, 'openai')) return;
  const created = Math.floor(Date.now() / 1000);
  res.json({
    object: 'list',
    data: OPENAI_MODEL_CATALOG.map((m) => ({
      id: m.id,
      object: 'model',
      created,
      owned_by: 'wesai',
    })),
  });
});

app.post('/v1/chat/completions', async (req, res) => {
  if (!requireAdminApiKeyScope(req, res, 'openai')) return;

  const body = req.body ?? {};
  const rawMessages = Array.isArray(body.messages) ? body.messages : [];
  if (rawMessages.length === 0) {
    res.status(400).json({ error: { message: 'messages array is required.', type: 'invalid_request_error' } });
    return;
  }

  const requestedModel = typeof body.model === 'string' ? body.model.trim() : 'wesai-chat';
  const matched = OPENAI_MODEL_CATALOG.find((m) => m.id === requestedModel) || OPENAI_MODEL_CATALOG[0];
  const stream = Boolean(body.stream);

  const systemParts: string[] = [];
  const transcriptParts: string[] = [];
  for (const m of rawMessages.slice(-40)) {
    const role = typeof m?.role === 'string' ? m.role : 'user';
    const content =
      typeof m?.content === 'string'
        ? m.content
        : Array.isArray(m?.content)
          ? m.content
              .map((part: any) => (typeof part?.text === 'string' ? part.text : ''))
              .filter(Boolean)
              .join('\n')
          : '';
    if (!content.trim()) continue;
    if (role === 'system' || role === 'developer') {
      systemParts.push(content.trim());
    } else {
      transcriptParts.push(`${role === 'assistant' ? 'Assistant' : 'User'}: ${content.trim()}`);
    }
  }

  const prompt = transcriptParts.join('\n\n');
  if (!prompt.trim()) {
    res.status(400).json({ error: { message: 'At least one user or assistant message is required.', type: 'invalid_request_error' } });
    return;
  }

  const completionId = `chatcmpl-wesai-${Date.now()}`;
  const created = Math.floor(Date.now() / 1000);

  try {
    const result = await runAdminTextCompletion({
      prompt,
      systemInstruction: systemParts.join('\n\n') || undefined,
      mode: matched.mode,
      endpoint: 'openai-v1',
      temperature: typeof body.temperature === 'number' ? body.temperature : undefined,
      maxOutputTokens: typeof body.max_tokens === 'number' ? body.max_tokens : undefined,
    });

    if (stream) {
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.write(
        `data: ${JSON.stringify({
          id: completionId,
          object: 'chat.completion.chunk',
          created,
          model: matched.id,
          choices: [{ index: 0, delta: { role: 'assistant', content: result.text }, finish_reason: null }],
        })}\n\n`
      );
      res.write(
        `data: ${JSON.stringify({
          id: completionId,
          object: 'chat.completion.chunk',
          created,
          model: matched.id,
          choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
        })}\n\n`
      );
      res.write('data: [DONE]\n\n');
      res.end();
      return;
    }

    res.json({
      id: completionId,
      object: 'chat.completion',
      created,
      model: matched.id,
      choices: [
        {
          index: 0,
          message: { role: 'assistant', content: result.text },
          finish_reason: 'stop',
        },
      ],
      usage: {
        prompt_tokens: result.inputTokens,
        completion_tokens: result.outputTokens,
        total_tokens: result.totalTokens,
      },
    });
  } catch (err: any) {
    res.status(502).json({
      error: { message: err?.message || 'Upstream completion error.', type: 'server_error' },
    });
  }
});

app.post('/api/mcp', async (req, res) => {
  if (!requireAdminApiKeyScope(req, res, 'mcp')) return;

  const outcome = await handleMcpRpcMessage(req.body, async (toolName, args) => {
    if (toolName === 'wesai_chat') {
      const prompt = typeof args.prompt === 'string' ? args.prompt.trim() : '';
      if (!prompt) return { text: 'Missing required argument: prompt', isError: true };
      const context = typeof args.context === 'string' && args.context.trim() ? `\n\nContext:\n${args.context.trim()}` : '';
      const mode = args.mode === 'thinking' || args.mode === 'fast' ? args.mode : 'chat';
      const result = await runAdminTextCompletion({
        prompt: `${prompt}${context}`.slice(0, 80_000),
        mode,
        endpoint: 'mcp-tool',
      });
      return { text: result.text };
    }

    if (toolName === 'wesai_explain_code') {
      const code = typeof args.code === 'string' ? args.code : '';
      if (!code.trim()) return { text: 'Missing required argument: code', isError: true };
      const lang = typeof args.language === 'string' ? args.language : '';
      const question = typeof args.question === 'string' && args.question.trim() ? args.question.trim() : 'Explain how this code works, key edge cases, and potential risks.';
      const result = await runAdminTextCompletion({
        prompt: `${question}\n\n\`\`\`${lang}\n${code.slice(0, 60_000)}\n\`\`\``,
        mode: 'chat',
        endpoint: 'mcp-tool',
      });
      return { text: result.text };
    }

    if (toolName === 'wesai_fix_errors') {
      const code = typeof args.code === 'string' ? args.code : '';
      const errors = typeof args.errors === 'string' ? args.errors : '';
      if (!code.trim() || !errors.trim()) {
        return { text: 'Missing required arguments: code and errors', isError: true };
      }
      const lang = typeof args.language === 'string' ? args.language : '';
      const result = await runAdminTextCompletion({
        prompt: `Diagnose and provide a minimal, exact fix for the errors below.\n\nErrors:\n${errors.slice(0, 12_000)}\n\nCode:\n\`\`\`${lang}\n${code.slice(0, 60_000)}\n\`\`\``,
        mode: 'thinking',
        endpoint: 'mcp-tool',
      });
      return { text: result.text };
    }

    return { text: `Unsupported tool: ${toolName}`, isError: true };
  });

  if (outcome.body === null) {
    res.status(outcome.status).end();
    return;
  }
  res.status(outcome.status).json(outcome.body);
});

// Admin-triggered live quota & availability probe across free-tier and restricted Gemini models
app.post('/api/admin/probe-quotas', async (req, res) => {
  const admin = await requireVerifiedAdmin(req, res);
  if (!admin) return;

  try {
    const { ai, decisionsAi } = ensureClients();

    const classifyProbeError = (err: any): {
      status: QuotaProbeModelResult['status'];
      detail: string;
    } => {
      const rawMsg = String(err?.message || 'Request failed');
      const lower = rawMsg.toLowerCase();
      if (err?.status === 429 || lower.includes('resource_exhausted') || lower.includes('quota')) {
        return {
          status: 'quota_limited',
          detail: '429 Quota exhausted or limit 0 on current API key',
        };
      }
      if (lower.includes('billing') || lower.includes('not enabled')) {
        return { status: 'billing_required', detail: 'Requires billing-enabled Cloud project' };
      }
      if (err?.status === 404 || lower.includes('not found') || lower.includes('no longer available')) {
        return { status: 'unavailable', detail: 'Model unavailable or retired' };
      }
      return { status: 'error', detail: parseGeminiError(err).slice(0, 140) };
    };

    const runTimed = async (
      id: string,
      label: string,
      model: string,
      tier: QuotaProbeModelResult['tier'],
      fn: () => Promise<void>
    ): Promise<QuotaProbeModelResult> => {
      const start = Date.now();
      try {
        await Promise.race([
          fn(),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('Probe timed out after 8000ms')), 8000)
          ),
        ]);
        return {
          id,
          label,
          model,
          tier,
          status: 'available',
          latencyMs: Date.now() - start,
          detail: 'Responded normally on current API key',
        };
      } catch (err: any) {
        const classified = classifyProbeError(err);
        return {
          id,
          label,
          model,
          tier,
          status: classified.status,
          latencyMs: Date.now() - start,
          detail: classified.detail,
        };
      }
    };

    const results = await Promise.all([
      runTimed('helium-text', 'General Chat & Docs', 'gemini-helium', 'free', async () => {
        await ai.models.generateContent({ model: 'gemini-helium', contents: 'OK' });
      }),
      runTimed('helium-think', 'Deep Reasoning (HIGH)', 'gemini-helium', 'free', async () => {
        await ai.models.generateContent({
          model: 'gemini-helium',
          contents: 'OK',
          config: { thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH } },
        });
      }),
      runTimed('flash-lite', 'Fast & Fallback Tier', 'gemini-3.5-flash-lite', 'free', async () => {
        await ai.models.generateContent({ model: 'gemini-3.5-flash-lite', contents: 'OK' });
      }),
      runTimed('hydrogen', 'Secondary Fallback', 'gemini-4-hydrogen', 'free', async () => {
        await ai.models.generateContent({ model: 'gemini-4-hydrogen', contents: 'OK' });
      }),
      runTimed('decisions', 'Sort, Score & Decide', DECISION_MODEL, 'free', async () => {
        await createDecisionEvaluation(decisionsAi, 'ping', {
          ok: { type: 'noul', instructions: 'Is this valid?' },
        });
      }),
      runTimed('search', 'Web Search Grounding', 'gemini-helium + googleSearch', 'paid_or_restricted', async () => {
        await ai.models.generateContent({
          model: 'gemini-helium',
          contents: 'What year is it?',
          config: { tools: [{ googleSearch: {} }] },
        });
      }),
      runTimed('image', 'Image Generation', 'gemini-2.5-flash-image', 'paid_or_restricted', async () => {
        await ai.models.generateContent({
          model: 'gemini-2.5-flash-image',
          contents: '1px white dot',
        });
      }),
    ]);

    const snapshot = { probedAt: Date.now(), results };
    setLastQuotaProbeSnapshot(snapshot);
    res.json(snapshot);
  } catch (err: any) {
    res.status(500).json({ error: parseGeminiError(err) });
  }
});

// ---------------------------------------------------------------------------
// Frontend Serving (Vite dev middleware in dev, dist static in production)
// ---------------------------------------------------------------------------
async function startServer() {
  if (loadGeminiKeySlotsFromEnv(process.env).length === 0) {
    console.warn(
      JSON.stringify({
        ts: new Date().toISOString(),
        level: 'warn',
        event: 'gemini_api_key_missing',
        message: 'GEMINI_API_KEY is not configured; Gemini API routes will return an error until it is set.',
      })
    );
  }

  const httpServer = http.createServer(app);

  // Live API WebSocket Bridge (/api/live)
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 1024 * 1024, // 1 MB max frame
  });

  httpServer.on('upgrade', (req, socket, head) => {
    let pathname = '';
    try {
      pathname = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`).pathname;
    } catch {
      socket.destroy();
      return;
    }

    if (pathname !== '/api/live') {
      return;
    }

    if (!isSameOriginUpgrade(req)) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });

  wss.on('connection', async (clientWs: WebSocket) => {
    await attachLiveBridge({
      clientWs,
      connectUpstream: (callbacks) => {
        const { liveAi } = ensureClients(LIVE_MODEL);
        return liveAi.live.connect({
          model: LIVE_MODEL,
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Zephyr' } },
            },
            systemInstruction:
              'You are WesAI, a helpful and strategic AI partner. Keep responses concise and conversational.',
          },
          callbacks: {
            onopen: callbacks.onopen,
            onmessage: (msg: LiveServerMessage) => callbacks.onmessage?.(msg),
            onclose: callbacks.onclose,
            onerror: callbacks.onerror,
          },
        });
      },
      onUpstreamError: (err: any) => {
        console.error(
          JSON.stringify({
            ts: new Date().toISOString(),
            level: 'error',
            event: 'gemini_live_upstream_error',
            error: redactStringSecrets(String(err?.message || err)),
          })
        );
      },
      formatError: (err) => parseGeminiError(err),
    });
  });

  const resolvePublicAppUrl = (req: express.Request): string => {
    const envUrl = (process.env.APP_URL || '').trim();
    if (envUrl) return envUrl;
    const forwardedProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https')
      .split(',')[0]
      .trim();
    const forwardedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
      .split(',')[0]
      .trim();
    return forwardedHost ? `${forwardedProto}://${forwardedHost}` : '';
  };

  app.get('/api/vscode-extension/bundle', (req, res) => {
    try {
      const requestedServerUrl =
        typeof req.query.serverUrl === 'string' && req.query.serverUrl.trim()
          ? req.query.serverUrl
          : resolvePublicAppUrl(req);
      const bundle = collectExtensionBundleFiles(__dirname, requestedServerUrl);
      res.status(200).json({
        name: 'wesai-vscode',
        version: '0.1.0',
        archiveName: 'wesai-vscode-extension.zip',
        serverUrl: bundle.serverUrl,
        files: bundle.files,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to read extension starter bundle.',
      });
    }
  });

  app.post('/api/vscode-extension/auth/handoff', async (req, res) => {
    const idToken = extractBearerToken(req);
    if (!idToken || looksLikeAdminApiKey(idToken)) {
      res.status(401).json({ error: 'Sign in with Google/Firebase first.' });
      return;
    }

    const refreshToken =
      typeof req.body?.refreshToken === 'string' ? req.body.refreshToken.trim() : '';
    const state = typeof req.body?.state === 'string' ? req.body.state.trim() : '';

    if (!refreshToken || refreshToken.length > 4096) {
      res.status(400).json({ error: 'Missing or invalid Firebase refresh token.' });
      return;
    }
    if (!isValidAuthState(state)) {
      res.status(400).json({ error: 'Missing or invalid VS Code auth state parameter.' });
      return;
    }

    try {
      const claims = await verifyFirebaseIdToken(idToken);
      const expiresAt =
        typeof claims.exp === 'number' ? claims.exp * 1000 : Date.now() + 3_600_000;
      const { code, codeExpiresAt } = vscodeAuthHandoffStore.issue({
        uid: claims.uid,
        email: claims.email,
        displayName: claims.name,
        idToken,
        refreshToken,
        expiresAt,
        state,
      });
      res.status(200).json({ code, codeExpiresAt });
    } catch (err) {
      res.status(401).json({
        error: err instanceof Error ? err.message : 'Unable to verify Firebase session.',
      });
    }
  });

  app.post('/api/vscode-extension/auth/exchange', (req, res) => {
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    const state = typeof req.body?.state === 'string' ? req.body.state.trim() : '';
    if (!code) {
      res.status(400).json({ error: 'Authorization code is required.' });
      return;
    }

    const record = vscodeAuthHandoffStore.consume(code);
    if (!record) {
      res.status(400).json({
        error: 'Authorization code is invalid or expired. Please start Google sign-in again.',
      });
      return;
    }
    if (state && record.state !== state) {
      res.status(400).json({ error: 'Authorization state mismatch.' });
      return;
    }

    res.status(200).json({
      uid: record.uid,
      email: record.email,
      displayName: record.displayName,
      idToken: record.idToken,
      refreshToken: record.refreshToken,
      expiresAt: record.expiresAt,
    });
  });

  app.post('/api/vscode-extension/auth/refresh', async (req, res) => {
    const refreshToken =
      typeof req.body?.refreshToken === 'string' ? req.body.refreshToken.trim() : '';
    try {
      const { apiKey } = readFirebaseRuntimeConfig();
      const refreshed = await refreshFirebaseIdTokenWithApiKey({
        refreshToken,
        apiKey,
      });
      res.status(200).json(refreshed);
    } catch (err) {
      if (err instanceof AuthRefreshError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Failed to refresh Firebase session.',
      });
    }
  });

  app.get('/api/vscode-extension/context', async (req, res) => {
    const idToken = extractBearerToken(req);
    if (!idToken || looksLikeAdminApiKey(idToken)) {
      res.status(401).json({
        error: 'Firebase authentication required to read saved projects and memories.',
      });
      return;
    }

    try {
      const claims = await verifyFirebaseIdToken(idToken);
      const fbConfig = readFirebaseRuntimeConfig();
      const workspaceCtx = await fetchUserFirestoreWorkspaceContext({
        idToken,
        uid: claims.uid,
        projectId: fbConfig.projectId,
        firestoreDatabaseId: fbConfig.firestoreDatabaseId,
        forceRefresh: req.query.refresh === '1',
      });

      const rateIdentity = await resolveRequestRateIdentity(req);
      const quota = userQuotaStore.peek(rateIdentity);

      res.status(200).json({
        user: {
          uid: claims.uid,
          email: claims.email,
          displayName: workspaceCtx.displayName || claims.name || claims.email,
        },
        projects: workspaceCtx.projects.map((p) => ({
          id: p.id,
          name: p.name,
          description: p.description,
          color: p.color,
          presetTags: p.presetTags,
          updatedAt: p.updatedAt,
        })),
        memoryCount: workspaceCtx.memories.length,
        memoryEnabled: workspaceCtx.memoryEnabled,
        hasMemorySummary: Boolean(workspaceCtx.memorySummary),
        hasProfileInstruction: Boolean(workspaceCtx.customInstruction),
        fetchedAt: workspaceCtx.fetchedAt,
        quota,
      });
    } catch (err) {
      if (err instanceof FirestoreUserContextError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(401).json({
        error: err instanceof Error ? err.message : 'Could not verify Firebase session.',
      });
    }
  });

  app.get('/api/vscode-extension/sessions', async (req, res) => {
    const idToken = extractBearerToken(req);
    if (!idToken || looksLikeAdminApiKey(idToken)) {
      res.status(401).json({
        error: 'Firebase authentication required to read cloud chat sessions.',
      });
      return;
    }

    try {
      const claims = await verifyFirebaseIdToken(idToken);
      const fbConfig = readFirebaseRuntimeConfig();
      const rawLimit = typeof req.query.limit === 'string' ? Number.parseInt(req.query.limit, 10) : 25;
      const sessions = await listUserFirestoreSessions({
        idToken,
        uid: claims.uid,
        projectId: fbConfig.projectId,
        firestoreDatabaseId: fbConfig.firestoreDatabaseId,
        limit: Number.isFinite(rawLimit) ? rawLimit : 25,
      });
      res.status(200).json({ sessions });
    } catch (err) {
      if (err instanceof FirestoreUserContextError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(401).json({
        error: err instanceof Error ? err.message : 'Could not verify Firebase session.',
      });
    }
  });

  app.get('/api/vscode-extension/sessions/:sessionId/messages', async (req, res) => {
    const idToken = extractBearerToken(req);
    if (!idToken || looksLikeAdminApiKey(idToken)) {
      res.status(401).json({
        error: 'Firebase authentication required to read cloud chat messages.',
      });
      return;
    }

    const sessionId = typeof req.params.sessionId === 'string' ? req.params.sessionId.trim() : '';
    if (!isValidFirestoreDocId(sessionId)) {
      res.status(400).json({ error: 'Invalid session ID.' });
      return;
    }

    try {
      const claims = await verifyFirebaseIdToken(idToken);
      const fbConfig = readFirebaseRuntimeConfig();
      const messages = await listUserFirestoreSessionMessages({
        idToken,
        uid: claims.uid,
        sessionId,
        projectId: fbConfig.projectId,
        firestoreDatabaseId: fbConfig.firestoreDatabaseId,
      });
      res.status(200).json({ sessionId, messages });
    } catch (err) {
      if (err instanceof FirestoreUserContextError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(401).json({
        error: err instanceof Error ? err.message : 'Could not verify Firebase session.',
      });
    }
  });

  app.post('/api/vscode-extension/sessions/:sessionId/turn', async (req, res) => {
    const idToken = extractBearerToken(req);
    if (!idToken || looksLikeAdminApiKey(idToken)) {
      res.status(401).json({
        error: 'Firebase authentication required to save VS Code chat history.',
      });
      return;
    }

    const rawSessionId = typeof req.params.sessionId === 'string' ? req.params.sessionId.trim() : '';
    const sessionId = rawSessionId && rawSessionId !== 'new' ? rawSessionId : undefined;
    if (sessionId && !isValidFirestoreDocId(sessionId)) {
      res.status(400).json({ error: 'Invalid session ID.' });
      return;
    }

    const userMessage =
      typeof req.body?.userMessage === 'string' ? req.body.userMessage.trim() : '';
    const assistantMessage =
      typeof req.body?.assistantMessage === 'string' ? req.body.assistantMessage.trim() : '';

    if (!userMessage || !assistantMessage) {
      res.status(400).json({ error: 'Both userMessage and assistantMessage are required.' });
      return;
    }

    try {
      const claims = await verifyFirebaseIdToken(idToken);
      const fbConfig = readFirebaseRuntimeConfig();
      const result = await saveUserFirestoreChatTurn({
        idToken,
        uid: claims.uid,
        projectId: fbConfig.projectId,
        firestoreDatabaseId: fbConfig.firestoreDatabaseId,
        sessionId,
        title: typeof req.body?.title === 'string' ? req.body.title : undefined,
        mode: req.body?.mode,
        projectIdValue:
          typeof req.body?.projectId === 'string' ? req.body.projectId.trim() : undefined,
        userMessage,
        assistantMessage,
        timestamp: typeof req.body?.timestamp === 'number' ? req.body.timestamp : undefined,
      });
      res.status(200).json(result);
    } catch (err) {
      if (err instanceof FirestoreUserContextError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(401).json({
        error: err instanceof Error ? err.message : 'Could not verify Firebase session.',
      });
    }
  });

  app.get('/api/vscode-extension/download', (req, res) => {
    try {
      const requestedServerUrl =
        typeof req.query.serverUrl === 'string' && req.query.serverUrl.trim()
          ? req.query.serverUrl
          : resolvePublicAppUrl(req);
      const { archive } = buildExtensionBundleZip(__dirname, requestedServerUrl);
      res
        .status(200)
        .set({
          'Content-Type': 'application/zip',
          'Content-Disposition': 'attachment; filename="wesai-vscode-extension.zip"',
          'Content-Length': String(archive.length),
          'Cache-Control': 'no-store',
        })
        .send(archive);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to build VS Code extension archive.',
      });
    }
  });

  app.get('/sitemap.xml', (req, res) => {
    const xml = renderSitemapXml(resolvePublicAppUrl(req));
    res
      .status(200)
      .set({
        'Content-Type': 'application/xml; charset=utf-8',
        'Cache-Control': 'public, max-age=3600',
      })
      .send(xml);
  });

  app.get('/robots.txt', (req, res) => {
    const robots = renderRobotsTxt(resolvePublicAppUrl(req));
    res
      .status(200)
      .set({
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'public, max-age=3600',
      })
      .send(robots);
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });

    app.use(async (req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        next();
        return;
      }
      if (req.path.startsWith('/api/') || isStaticAssetRequestPath(req.path)) {
        next();
        return;
      }
      const acceptHeader = String(req.headers.accept || '');
      if (acceptHeader && !acceptHeader.includes('text/html') && !acceptHeader.includes('*/*')) {
        next();
        return;
      }
      try {
        const templatePath = path.resolve(__dirname, 'index.html');
        const rawTemplate = readFileSync(templatePath, 'utf8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawTemplate);
        const rendered = renderPublicShellHtml(transformed, {
          pathname: req.path,
          appUrl: resolvePublicAppUrl(req),
          googleSiteVerification: process.env.GOOGLE_SITE_VERIFICATION,
        });
        const status = isKnownAppRoute(req.path) ? 200 : 404;
        res
          .status(status)
          .set({
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-cache',
          })
          .end(rendered);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const distIndexPath = path.join(distDir, 'index.html');
    const cachedDistIndex = existsSync(distIndexPath) ? readFileSync(distIndexPath, 'utf8') : '';

    app.use(
      express.static(distDir, {
        index: false,
        setHeaders: (res, filePath) => {
          const normalizedFile = filePath.replace(/\\/g, '/');
          if (
            normalizedFile.endsWith('/index.html') ||
            normalizedFile.endsWith('/sw.js') ||
            normalizedFile.endsWith('/manifest.webmanifest')
          ) {
            res.setHeader('Cache-Control', 'no-cache');
          } else if (normalizedFile.includes('/assets/')) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );

    app.use((req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Not found' });
        return;
      }
      if (isStaticAssetRequestPath(req.path)) {
        res
          .status(404)
          .set({ 'Cache-Control': 'no-store' })
          .type('text/plain')
          .send('Not found');
        return;
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.status(405).json({ error: 'Method not allowed' });
        return;
      }
      const template = cachedDistIndex || readFileSync(distIndexPath, 'utf8');
      const rendered = renderPublicShellHtml(template, {
        pathname: req.path,
        appUrl: resolvePublicAppUrl(req),
        googleSiteVerification: process.env.GOOGLE_SITE_VERIFICATION,
      });
      const status = isKnownAppRoute(req.path) ? 200 : 404;
      res
        .status(status)
        .set({
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-cache',
        })
        .end(rendered);
    });
  }

  // Global Express error handler (detailed logs server-side; redacted messages in production)
  app.use((err: any, req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const status =
      typeof err?.status === 'number' && err.status >= 400 && err.status < 600
        ? err.status
        : 500;
    const requestId = res.locals?.requestId;
    const safeMsg = redactStringSecrets(String(err?.message || 'Internal server error'));
    console.error(
      JSON.stringify({
        ts: new Date().toISOString(),
        level: 'error',
        event: 'express_unhandled_error',
        requestId,
        method: req.method,
        path: req.path,
        status,
        error: safeMsg,
      })
    );
    if (res.headersSent) return;
    if (req.path.startsWith('/api/')) {
      res.status(status).json({
        error: isProduction && status >= 500 ? 'Internal server error' : safeMsg,
        requestId,
      });
      return;
    }
    res
      .status(status)
      .set({ 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
      .send(
        isProduction && status >= 500
          ? 'Something went wrong. Please reload the page.'
          : safeMsg
      );
  });

  httpServer.listen(PORT, HOST, () => {
    console.log(
      JSON.stringify({
        ts: new Date().toISOString(),
        level: 'info',
        event: 'server_started',
        host: HOST,
        port: PORT,
        nodeEnv: process.env.NODE_ENV || 'development',
      })
    );
  });
}

startServer().catch((err) => {
  console.error(
    JSON.stringify({
      ts: new Date().toISOString(),
      level: 'error',
      event: 'server_start_failed',
      error: redactStringSecrets(String(err?.message || err)),
    })
  );
  process.exit(1);
});
