import http from 'node:http';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { loadEnvFile } from 'node:process';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import {
  GoogleGenAI,
  Type,
  Modality,
  type Content,
  type Part,
  type GenerateContentResponse,
  type FunctionDeclaration,
  type LiveServerMessage,
} from '@google/genai';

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
const TEXT_MODEL = 'gemini-2.5-flash';
const SEARCH_MODEL = 'gemini-2.5-flash';
const THINKING_MODEL = 'gemini-2.5-flash';
const VIDEO_MODEL = 'gemini-2.5-flash';
const IMAGE_MODEL = 'gemini-2.5-flash-image';
const LIVE_MODEL = 'gemini-2.5-flash-native-audio-preview-09-2025';
const FALLBACK_MODELS = ['gemini-3.5-flash-lite'];

const STREAMING_UPDATE_INTERVAL_MS = 25;
const CONNECT_TIMEOUT_MS = 15000;
const MAX_RETRIES = 2;
const BASE_RETRY_DELAY_MS = 1000;
const FOUNDER_PASSWORD = 'Wesley Quintero Codex Login.';

const ALLOWED_MODES = new Set(['chat', 'image', 'video', 'thinking', 'search', 'fast', 'live']);

// ---------------------------------------------------------------------------
// Shared Gemini SDK Clients (module-scope, lazy refresh if key injected later)
// ---------------------------------------------------------------------------
let cachedKey = '';
let sharedAi: GoogleGenAI | null = null;
let sharedLiveAi: GoogleGenAI | null = null;

function ensureClients(): { ai: GoogleGenAI; liveAi: GoogleGenAI } {
  const apiKey = process.env.GEMINI_API_KEY?.trim() || '';
  if (!apiKey) {
    throw new Error('PROTOCOL_ERROR: Server Gemini API key is not configured.');
  }
  if (!sharedAi || !sharedLiveAi || cachedKey !== apiKey) {
    cachedKey = apiKey;
    sharedAi = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    sharedLiveAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return { ai: sharedAi, liveAi: sharedLiveAi };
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

function getSystemInstruction(userName: string, userMessage: string): string {
  const now = new Date();
  const dateString = now.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const isFounder =
    userMessage.trim() === FOUNDER_PASSWORD ||
    ['wes', 'bro', 'wesley', 'codex'].some((n) => userName.toLowerCase().includes(n));

  return `
Role: WesAI v2.6 (The Generalist Codex)
Status: ${isFounder ? 'Founder Mode [Active]' : 'Public Mode'}
User: ${userName} | Current Time: ${dateString}

Operational Directives:
1. Multimodal Stability: When analyzing images or files, provide detailed structural and contextual breakdowns.
2. Strategic Insight: Always think like a founder. Prioritize systems, simplicity, scalability, and long-term autonomy.
3. Code Integrity & Stack: Default to production-ready, typed React + TypeScript (Vite or Next.js), Firebase (Firestore & Auth), Google Sheets for simple data workflows, and Python for local scripts/tools run in VS Code.
4. Professional Tone: Maintain a fraternal yet highly competent strategic partner demeanor.

Guardrails: Strictly adhere to platform policies (e.g., no off-platform links for marketplace tasks).

Tone: ${isFounder ? 'Fraternal, strategic, and high-context.' : 'Professional, precise, and helpful advisor.'}
`;
}

function getModelConfiguration(mode: string, hasVideo: boolean, currentMessage: string) {
  if (hasVideo || mode === 'video') {
    return {
      model: VIDEO_MODEL,
      config: { temperature: 0.7 } as Record<string, any>,
    };
  }

  switch (mode) {
    case 'thinking':
      return {
        model: THINKING_MODEL,
        config: {
          thinkingConfig: { thinkingBudget: 16000 },
          temperature: 1.0,
        } as Record<string, any>,
      };
    case 'image':
      return {
        model: TEXT_MODEL,
        config: {
          tools: [{ functionDeclarations: [generateImageTool] }],
          temperature: 0.7,
        } as Record<string, any>,
      };
    case 'search':
      return {
        model: SEARCH_MODEL,
        config: {
          tools: [{ googleSearch: {} }],
          temperature: 0.7,
        } as Record<string, any>,
      };
    case 'chat':
    case 'fast':
    default:
      if (isImageIntent(currentMessage)) {
        return {
          model: TEXT_MODEL,
          config: {
            tools: [{ functionDeclarations: [generateImageTool] }],
            temperature: 0.7,
          } as Record<string, any>,
        };
      }
      return {
        model: TEXT_MODEL,
        config: { temperature: 0.7 } as Record<string, any>,
      };
  }
}

function constructChatConfig(
  mode: string,
  hasVideo: boolean,
  userName: string,
  currentMessage: string,
  customInstruction?: string,
  memoryContext?: string
) {
  const { model, config: baseConfig } = getModelConfiguration(mode, hasVideo, currentMessage);
  let finalSystemInstruction = getSystemInstruction(userName, currentMessage);

  const trimmedMemory =
    typeof memoryContext === 'string' ? memoryContext.trim().slice(0, 8000) : '';
  if (trimmedMemory) {
    finalSystemInstruction += `\n\n**Personal Intelligence Memory (facts and preferences about this user):**\n${trimmedMemory}\nUse this context naturally when helpful without explicitly reciting it unless asked.`;
  }

  const trimmedCustom =
    typeof customInstruction === 'string' ? customInstruction.trim().slice(0, 8000) : '';
  if (trimmedCustom) {
    finalSystemInstruction += `\n\n**User Custom Protocol:**\n${trimmedCustom}`;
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

function convertHistoryToGeminiParts(history: unknown): Content[] {
  if (!Array.isArray(history)) return [];
  const contents: Content[] = [];
  for (const item of history.slice(-100)) {
    const m = item as IncomingMessage;
    if (!m || typeof m !== 'object' || m.type === 'error') continue;
    const parts: Part[] = [];
    for (const att of sanitizeAttachments(m.attachments)) {
      parts.push({ inlineData: { mimeType: att.mimeType, data: att.data } });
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
    parts.push({ inlineData: { mimeType: att.mimeType, data: att.data } });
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

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('Aborted by user'));
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(new Error('Aborted by user'));
      },
      { once: true }
    );
  });
}

async function retryOperation<T>(
  operation: () => Promise<T>,
  options: {
    maxRetries: number;
    baseDelay: number;
    signal?: AbortSignal;
    isRetryable: (err: any) => boolean;
  }
): Promise<T> {
  let attempt = 0;
  while (true) {
    if (options.signal?.aborted) throw new Error('Aborted by user');
    try {
      return await operation();
    } catch (err: any) {
      attempt++;
      if (attempt > options.maxRetries || !options.isRetryable(err) || options.signal?.aborted) {
        throw err;
      }
      const delay = options.baseDelay * Math.pow(2, attempt - 1);
      await sleep(delay, options.signal);
    }
  }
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
app.use(express.json({ limit: '50mb' }));

// Platform health check. This intentionally reports configuration state only;
// it does not make a paid Gemini request.
app.get('/healthz', (_req, res) => {
  res.json({
    status: 'ok',
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
  });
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
  const attachments = sanitizeAttachments(body.attachments);
  const rawHistory = Array.isArray(body.history) ? body.history : [];

  if (!newMessage && attachments.length === 0) {
    res.status(400).json({ error: 'Message text or attachments are required.' });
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
    const { ai } = ensureClients();
    const historyParts = convertHistoryToGeminiParts(rawHistory);
    const hasVideo =
      attachments.some((att) => att.mimeType.startsWith('video/')) ||
      rawHistory.some((m: any) =>
        Array.isArray(m?.attachments) &&
        m.attachments.some((a: any) => typeof a?.mimeType === 'string' && a.mimeType.startsWith('video/'))
      );

    const { model: primaryModel, chatConfig } = constructChatConfig(
      mode,
      hasVideo,
      userName,
      newMessage,
      customInstruction,
      memoryContext
    );
    const parts = prepareContentParts(newMessage, attachments);

    const supportsFallback = ['chat', 'fast', 'thinking', 'search'].includes(mode);
    const uniqueModels = Array.from(
      new Set(supportsFallback ? [primaryModel, ...FALLBACK_MODELS] : [primaryModel])
    );

    const aggregator = new StreamAggregator();
    let lastError: any = null;
    let completed = false;

    for (const currentModel of uniqueModels) {
      try {
        const responseStream = await retryOperation(
          () => establishChatStream(ai, currentModel, historyParts, chatConfig, parts),
          {
            maxRetries: MAX_RETRIES,
            baseDelay: BASE_RETRY_DELAY_MS,
            signal: abortController.signal,
            isRetryable: (e: any) => {
              const msg = String(e?.message || '').toLowerCase();
              if (
                msg.includes('protocol_error') ||
                msg.includes('project_error') ||
                msg.includes('billing_error')
              ) {
                return false;
              }
              return (
                msg.includes('network') ||
                msg.includes('fetch failed') ||
                msg.includes('timeout') ||
                msg.includes('429') ||
                msg.includes('quota') ||
                msg.includes('overloaded') ||
                e?.status === 503 ||
                e?.status === 429
              );
            },
          }
        );

        let lastChunkEmitTime = 0;
        for await (const chunk of responseStream) {
          if (abortController.signal.aborted) break;
          try {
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
          } catch {
            // Skip malformed chunks without killing the stream
          }
        }

        sendEvent({
          type: 'done',
          text: aggregator.text,
          metadata: aggregator.metadata,
          toolCalls: aggregator.toolCalls,
        });
        completed = true;
        break;
      } catch (err: any) {
        lastError = err;
        if (abortController.signal.aborted) {
          completed = true;
          break;
        }
        const msg = String(err?.message || '').toLowerCase();
        if (
          msg.includes('protocol_error') ||
          msg.includes('project_error') ||
          msg.includes('billing_error')
        ) {
          break;
        }
      }
    }

    if (!completed) {
      sendEvent({ type: 'error', error: parseGeminiError(lastError) });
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

  try {
    const { ai } = ensureClients();
    const response = await ai.models.generateContent({
      model: IMAGE_MODEL,
      contents: { parts: [{ text: prompt }] },
      config: { imageConfig: { aspectRatio: '1:1' } },
    });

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
    res.status(500).json({ error: parseGeminiError(err) });
  }
});

// Personal Intelligence Memory Summary Endpoint
app.post('/api/gemini/memory/summary', async (req, res) => {
  const rawMemories = Array.isArray(req.body?.memories) ? req.body.memories : [];
  const memories = rawMemories
    .filter((item: unknown): item is string => typeof item === 'string' && item.trim().length > 0)
    .map((s: string) => s.trim().slice(0, 500))
    .slice(0, 80);

  if (memories.length === 0) {
    res.status(400).json({ error: 'Add at least one memory before generating a summary.' });
    return;
  }

  try {
    const { ai } = ensureClients();
    const prompt = `Summarize what is known about the user based ONLY on the saved memory notes below.
Rules:
- Write 1 short, warm, well-structured paragraph (3 to 5 sentences max, no fluff).
- Avoid first-person pronouns (I, my, me). Use natural second-person phrasing ("You...") or clear descriptive language.
- Do not invent facts not present in the notes.

Saved memories:
${memories.map((m) => `- ${m}`).join('\n')}`;

    const modelsToTry = Array.from(new Set([TEXT_MODEL, ...FALLBACK_MODELS]));
    let summary = '';
    let lastError: any = null;

    for (const model of modelsToTry) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: prompt,
          config: { temperature: 0.4 },
        });
        summary = response.text?.trim() || '';
        if (summary) break;
      } catch (err: any) {
        lastError = err;
      }
    }

    if (!summary) {
      if (lastError) throw lastError;
      res.status(502).json({ error: 'Could not generate a summary right now.' });
      return;
    }

    res.json({ summary: summary.slice(0, 4000) });
  } catch (err: any) {
    res.status(500).json({ error: parseGeminiError(err) });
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
    const { ai } = ensureClients();
    const prompt = `Generate a concise, descriptive title (3 to 6 words, max 48 characters) for the chat below.
Rules:
- Return ONLY the title text, with no quotation marks, no markdown, no prefixes like "Title:", and no trailing period.
- Use natural Title Case matching the user's language.
- Focus on the core topic or goal, not greetings.

User: ${userMessage || '(attachment or short message)'}${assistantMessage ? `\nAssistant: ${assistantMessage}` : ''}`;

    const modelsToTry = Array.from(new Set([TEXT_MODEL, ...FALLBACK_MODELS]));
    let rawTitle = '';
    let lastError: any = null;

    for (const model of modelsToTry) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: prompt,
          config: { temperature: 0.3, maxOutputTokens: 32 },
        });
        rawTitle = response.text?.trim() || '';
        if (rawTitle) break;
      } catch (err: any) {
        lastError = err;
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

// ---------------------------------------------------------------------------
// Frontend Serving (Vite dev middleware in dev, dist static in production)
// ---------------------------------------------------------------------------
async function startServer() {
  if (!process.env.GEMINI_API_KEY?.trim()) {
    throw new Error(
      'GEMINI_API_KEY is required. Add it to .env for local development or configure it in the host environment.'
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
    const sendToClient = (payload: Record<string, any>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    let liveSession: any = null;
    let closed = false;

    const cleanup = () => {
      if (closed) return;
      closed = true;
      try {
        liveSession?.close();
      } catch {
        // Ignore errors while tearing down upstream session
      }
      liveSession = null;
    };

    clientWs.on('close', cleanup);
    clientWs.on('error', cleanup);

    try {
      const { liveAi } = ensureClients();

      const session = await liveAi.live.connect({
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
          onopen: () => {
            sendToClient({ type: 'status', status: 'connected' });
          },
          onmessage: (msg: LiveServerMessage) => {
            const parts = msg.serverContent?.modelTurn?.parts ?? [];
            for (const part of parts) {
              if (part.inlineData?.data) {
                sendToClient({ type: 'audio', audio: part.inlineData.data });
              }
            }
            if (msg.serverContent?.interrupted) {
              sendToClient({ type: 'interrupted' });
            }
          },
          onclose: () => {
            sendToClient({ type: 'status', status: 'disconnected' });
            cleanup();
          },
          onerror: (err: any) => {
            console.error('Gemini Live upstream error:', err?.message || err);
            sendToClient({ type: 'error', error: 'Connection error occurred' });
            cleanup();
          },
        },
      });

      if (closed) {
        try {
          session.close();
        } catch {
          // Ignore close errors
        }
        return;
      }

      liveSession = session;
      sendToClient({ type: 'status', status: 'connected' });

      clientWs.on('message', (rawData) => {
        if (closed || !liveSession) return;
        try {
          const parsed = JSON.parse(rawData.toString());
          if (typeof parsed?.audio === 'string' && parsed.audio.length > 0) {
            liveSession.sendRealtimeInput({
              audio: { data: parsed.audio, mimeType: 'audio/pcm;rate=16000' },
            });
          } else if (typeof parsed?.video === 'string' && parsed.video.length > 0) {
            liveSession.sendRealtimeInput({
              video: { data: parsed.video, mimeType: 'image/jpeg' },
            });
          }
        } catch {
          // Ignore malformed client audio frames
        }
      });
    } catch (err: any) {
      sendToClient({ type: 'error', error: parseGeminiError(err) });
      cleanup();
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.close();
      }
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Not found' });
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, HOST, () => {
    console.log(`WesAI server running at http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
