import { redactStringSecrets } from './requestLogger';

export const GROQ_DEFAULT_MODEL = 'openai/gpt-oss-20b';
export const GROQ_API_BASE = 'https://api.groq.com/openai/v1';
export const GROQ_COOLDOWN_MS = 60_000;
export const GROQ_PROBE_TIMEOUT_MS = 10_000;

export const GROQ_DEFAULT_MAX_SYSTEM_CHARS = 6_000;
export const GROQ_DEFAULT_MAX_HISTORY_CHARS = 10_000;
export const GROQ_DEFAULT_MAX_MESSAGE_CHARS = 4_000;
export const GROQ_DEFAULT_MAX_TOTAL_CHARS = 18_000;

export type GroqMessageRole = 'system' | 'user' | 'assistant';

export interface GroqMessage {
  role: GroqMessageRole;
  content: string;
}

export interface GroqUsageStats {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

export interface GroqProbeSnapshot {
  probedAt: number;
  status: 'available' | 'quota_limited' | 'unconfigured' | 'error';
  latencyMs: number;
  model: string;
  detail: string;
}

export interface GroqStatusSnapshot {
  configured: boolean;
  model: string;
  inCooldown: boolean;
  cooldownRemainingSec: number;
  calls: number;
  successes: number;
  quotaErrors429: number;
  otherErrors: number;
  avgLatencyMs: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  lastUsedAt: number | null;
  lastError?: string;
  lastProbe: GroqProbeSnapshot | null;
}

export interface GroqStreamParams {
  messages: GroqMessage[];
  signal?: AbortSignal;
  model?: string;
  apiKey?: string;
  fetchImpl?: typeof fetch;
  onDelta?: (fullText: string) => void;
}

export interface GroqApiError extends Error {
  status?: number;
  isQuota?: boolean;
}

interface GroqRuntimeState {
  cooldownUntil: number;
  calls: number;
  successes: number;
  quotaErrors429: number;
  otherErrors: number;
  totalLatencyMs: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  lastUsedAt: number | null;
  lastError?: string;
  lastProbe: GroqProbeSnapshot | null;
}

function createInitialState(): GroqRuntimeState {
  return {
    cooldownUntil: 0,
    calls: 0,
    successes: 0,
    quotaErrors429: 0,
    otherErrors: 0,
    totalLatencyMs: 0,
    inputTokens: 0,
    outputTokens: 0,
    totalTokens: 0,
    lastUsedAt: null,
    lastError: undefined,
    lastProbe: null,
  };
}

let runtimeState: GroqRuntimeState = createInitialState();

const TEXT_CAPABLE_MODES = new Set(['chat', 'fast', 'thinking', 'search']);

export function isGroqConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  const key = env.GROQ_API_KEY;
  return typeof key === 'string' && key.trim().length > 0;
}

export function getGroqModel(env: NodeJS.ProcessEnv = process.env): string {
  const model = env.GROQ_MODEL;
  if (typeof model === 'string' && model.trim().length > 0) {
    return model.trim();
  }
  return GROQ_DEFAULT_MODEL;
}

export function isGroqTextMode(mode: string): boolean {
  return TEXT_CAPABLE_MODES.has(mode);
}

export function isGroqInCooldown(now: number = Date.now()): boolean {
  return runtimeState.cooldownUntil > now;
}

function extractUsage(raw: unknown): GroqUsageStats | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const u = raw as {
    prompt_tokens?: unknown;
    completion_tokens?: unknown;
    total_tokens?: unknown;
  };
  const inputTokens = typeof u.prompt_tokens === 'number' && Number.isFinite(u.prompt_tokens)
    ? Math.max(0, Math.round(u.prompt_tokens))
    : 0;
  const outputTokens = typeof u.completion_tokens === 'number' && Number.isFinite(u.completion_tokens)
    ? Math.max(0, Math.round(u.completion_tokens))
    : 0;
  const totalRaw = typeof u.total_tokens === 'number' && Number.isFinite(u.total_tokens)
    ? Math.max(0, Math.round(u.total_tokens))
    : inputTokens + outputTokens;
  if (inputTokens === 0 && outputTokens === 0 && totalRaw === 0) return undefined;
  return {
    inputTokens,
    outputTokens,
    totalTokens: totalRaw,
  };
}

function classifyGroqError(err: unknown): { status?: number; isQuota: boolean; message: string } {
  const e = err as { status?: unknown; isQuota?: unknown; message?: unknown } | null | undefined;
  const status = typeof e?.status === 'number' ? e.status : undefined;
  const rawMessage = typeof e?.message === 'string' ? e.message : String(err ?? 'Groq request failed');
  const safeMessage = redactStringSecrets(rawMessage).slice(0, 200);
  const lower = safeMessage.toLowerCase();
  const isQuota =
    e?.isQuota === true ||
    status === 429 ||
    lower.includes('rate limit') ||
    lower.includes('rate_limit') ||
    lower.includes('quota') ||
    lower.includes('too many requests');
  return { status, isQuota, message: safeMessage };
}

export function recordGroqSuccess(meta?: {
  latencyMs?: number;
  usage?: GroqUsageStats;
  now?: number;
}): void {
  const now = meta?.now ?? Date.now();
  runtimeState.cooldownUntil = 0;
  runtimeState.lastError = undefined;
  runtimeState.calls += 1;
  runtimeState.successes += 1;
  runtimeState.lastUsedAt = now;
  if (typeof meta?.latencyMs === 'number' && Number.isFinite(meta.latencyMs)) {
    runtimeState.totalLatencyMs += Math.max(0, Math.round(meta.latencyMs));
  }
  if (meta?.usage) {
    runtimeState.inputTokens += Math.max(0, Math.round(meta.usage.inputTokens));
    runtimeState.outputTokens += Math.max(0, Math.round(meta.usage.outputTokens));
    runtimeState.totalTokens += Math.max(0, Math.round(meta.usage.totalTokens));
  }
}

export function recordGroqFailure(
  err: unknown,
  nowOrMeta: number | { latencyMs?: number; now?: number } = Date.now()
): void {
  const meta = typeof nowOrMeta === 'number' ? { now: nowOrMeta } : nowOrMeta;
  const now = meta.now ?? Date.now();
  const { isQuota, message } = classifyGroqError(err);
  runtimeState.calls += 1;
  runtimeState.lastUsedAt = now;
  runtimeState.lastError = message;
  if (typeof meta.latencyMs === 'number' && Number.isFinite(meta.latencyMs)) {
    runtimeState.totalLatencyMs += Math.max(0, Math.round(meta.latencyMs));
  }
  if (isQuota) {
    runtimeState.quotaErrors429 += 1;
    runtimeState.cooldownUntil = now + GROQ_COOLDOWN_MS;
  } else {
    runtimeState.otherErrors += 1;
  }
}

export function resetGroqState(): void {
  runtimeState = createInitialState();
}

export function getGroqStatusSnapshot(
  env: NodeJS.ProcessEnv = process.env,
  now: number = Date.now()
): GroqStatusSnapshot {
  const remainingMs = Math.max(0, runtimeState.cooldownUntil - now);
  const avgLatencyMs =
    runtimeState.calls > 0 ? Math.round(runtimeState.totalLatencyMs / runtimeState.calls) : 0;
  return {
    configured: isGroqConfigured(env),
    model: getGroqModel(env),
    inCooldown: remainingMs > 0,
    cooldownRemainingSec: remainingMs > 0 ? Math.ceil(remainingMs / 1000) : 0,
    calls: runtimeState.calls,
    successes: runtimeState.successes,
    quotaErrors429: runtimeState.quotaErrors429,
    otherErrors: runtimeState.otherErrors,
    avgLatencyMs,
    inputTokens: runtimeState.inputTokens,
    outputTokens: runtimeState.outputTokens,
    totalTokens: runtimeState.totalTokens,
    lastUsedAt: runtimeState.lastUsedAt,
    ...(runtimeState.lastError ? { lastError: runtimeState.lastError } : {}),
    lastProbe: runtimeState.lastProbe ? { ...runtimeState.lastProbe } : null,
  };
}

function clampText(input: string, maxChars: number): string {
  const trimmed = input.trim();
  if (trimmed.length <= maxChars) return trimmed;
  return `${trimmed.slice(0, Math.max(0, maxChars - 1)).trimEnd()}…`;
}

/**
 * Builds an OpenAI-compatible message list bounded for Groq's free-tier TPM budget.
 * Always preserves the newest user message and trims oldest history turns first.
 */
export function buildGroqMessages(params: {
  systemInstruction?: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  newMessage: string;
  maxSystemChars?: number;
  maxHistoryChars?: number;
  maxMessageChars?: number;
  maxTotalChars?: number;
}): GroqMessage[] {
  const maxSystemChars = params.maxSystemChars ?? GROQ_DEFAULT_MAX_SYSTEM_CHARS;
  const maxHistoryChars = params.maxHistoryChars ?? GROQ_DEFAULT_MAX_HISTORY_CHARS;
  const maxMessageChars = params.maxMessageChars ?? GROQ_DEFAULT_MAX_MESSAGE_CHARS;
  const maxTotalChars = params.maxTotalChars ?? GROQ_DEFAULT_MAX_TOTAL_CHARS;

  const messages: GroqMessage[] = [];
  let usedChars = 0;

  const cleanNewMessage = clampText(params.newMessage || '', maxMessageChars);
  const reserveForNewMessage = cleanNewMessage.length;

  const rawSystem = typeof params.systemInstruction === 'string' ? params.systemInstruction.trim() : '';
  if (rawSystem) {
    const allowedSystem = Math.min(maxSystemChars, Math.max(0, maxTotalChars - reserveForNewMessage));
    if (allowedSystem > 0) {
      const clampedSystem = clampText(rawSystem, allowedSystem);
      if (clampedSystem) {
        messages.push({ role: 'system', content: clampedSystem });
        usedChars += clampedSystem.length;
      }
    }
  }

  const historyBudget = Math.min(
    maxHistoryChars,
    Math.max(0, maxTotalChars - usedChars - reserveForNewMessage)
  );

  const selectedHistory: GroqMessage[] = [];
  let historyUsed = 0;
  for (let i = params.history.length - 1; i >= 0; i -= 1) {
    const turn = params.history[i];
    if (!turn || typeof turn.content !== 'string') continue;
    const clamped = clampText(turn.content, maxMessageChars);
    if (!clamped) continue;
    if (historyUsed + clamped.length > historyBudget) break;
    selectedHistory.push({
      role: turn.role === 'user' ? 'user' : 'assistant',
      content: clamped,
    });
    historyUsed += clamped.length;
  }
  selectedHistory.reverse();
  messages.push(...selectedHistory);

  if (cleanNewMessage) {
    messages.push({ role: 'user', content: cleanNewMessage });
  }

  return messages;
}

export type GroqSsePayload =
  | { done: true }
  | { done: false; delta?: string; usage?: GroqUsageStats };

/**
 * Parses an OpenAI-compatible SSE `data:` line, extracting both delta text and optional usage stats.
 */
export function parseGroqSsePayload(line: string): GroqSsePayload | null {
  const trimmed = line.trim();
  if (!trimmed.startsWith('data:')) return null;
  const payload = trimmed.slice(5).trim();
  if (!payload) return null;
  if (payload === '[DONE]') return { done: true };
  try {
    const parsed = JSON.parse(payload);
    const deltaRaw = parsed?.choices?.[0]?.delta?.content;
    const delta = typeof deltaRaw === 'string' && deltaRaw.length > 0 ? deltaRaw : undefined;
    const usage = extractUsage(parsed?.usage);
    if (!delta && !usage) return null;
    return { done: false, ...(delta ? { delta } : {}), ...(usage ? { usage } : {}) };
  } catch {
    return null;
  }
}

/**
 * Parses a single OpenAI-compatible SSE `data:` payload line for delta text only.
 */
export function parseGroqSseLine(
  line: string
): { done: true } | { done: false; delta: string } | null {
  const parsed = parseGroqSsePayload(line);
  if (!parsed) return null;
  if (parsed.done === true) return { done: true };
  if (typeof parsed.delta === 'string') return { done: false, delta: parsed.delta };
  return null;
}

async function readGroqErrorMessage(response: Response): Promise<string> {
  let detail = '';
  try {
    const text = await response.text();
    if (text) {
      try {
        const parsed = JSON.parse(text);
        detail = typeof parsed?.error?.message === 'string' ? parsed.error.message : text;
      } catch {
        detail = text;
      }
    }
  } catch {
    // Ignore body read error on non-OK response
  }
  const safeDetail = redactStringSecrets(detail).slice(0, 180);
  return safeDetail
    ? `Groq HTTP ${response.status}: ${safeDetail}`
    : `Groq HTTP ${response.status}`;
}

export async function streamGroqChat(
  params: GroqStreamParams
): Promise<{ text: string; model: string; usage?: GroqUsageStats; latencyMs: number }> {
  const startedAt = Date.now();
  const apiKey = (params.apiKey ?? process.env.GROQ_API_KEY ?? '').trim();
  if (!apiKey) {
    const err = new Error('GROQ_API_KEY is not configured.') as GroqApiError;
    err.status = 401;
    throw err;
  }

  const model = (params.model ?? getGroqModel()).trim() || GROQ_DEFAULT_MODEL;
  const fetchFn = params.fetchImpl ?? fetch;

  const response = await fetchFn(`${GROQ_API_BASE}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      stream: true,
      stream_options: { include_usage: true },
      messages: params.messages,
    }),
    signal: params.signal,
  });

  if (!response.ok) {
    const message = await readGroqErrorMessage(response);
    const err = new Error(message) as GroqApiError;
    err.status = response.status;
    err.isQuota = response.status === 429;
    throw err;
  }

  if (!response.body) {
    throw new Error('Groq streaming response body unavailable.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let fullText = '';
  let lastUsage: GroqUsageStats | undefined;
  let streamDone = false;

  try {
    while (!streamDone) {
      if (params.signal?.aborted) {
        const abortErr = new Error('Groq stream aborted');
        abortErr.name = 'AbortError';
        throw abortErr;
      }

      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        const parsed = parseGroqSsePayload(line);
        if (!parsed) continue;
        if (parsed.done === true) {
          streamDone = true;
          break;
        }
        if (parsed.usage) {
          lastUsage = parsed.usage;
        }
        if (parsed.delta) {
          fullText += parsed.delta;
          params.onDelta?.(fullText);
        }
      }
    }

    if (!streamDone && buffer.trim()) {
      const parsed = parseGroqSsePayload(buffer);
      if (parsed && parsed.done === false) {
        if (parsed.usage) lastUsage = parsed.usage;
        if (parsed.delta) {
          fullText += parsed.delta;
          params.onDelta?.(fullText);
        }
      }
    }
  } finally {
    try {
      await reader.cancel();
    } catch {
      // Ignore cancel errors once done or aborted
    }
    reader.releaseLock();
  }

  if (!fullText.trim()) {
    throw new Error('Groq returned an empty response.');
  }

  return {
    text: fullText,
    model,
    ...(lastUsage ? { usage: lastUsage } : {}),
    latencyMs: Math.max(0, Date.now() - startedAt),
  };
}

/**
 * Runs a lightweight admin-triggered connectivity and inference check against Groq.
 * Updates live runtime metrics, cooldown state on 429, and `lastProbe` snapshot.
 */
export async function probeGroqHealth(params?: {
  apiKey?: string;
  model?: string;
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  now?: number;
}): Promise<GroqProbeSnapshot> {
  const env = params?.env ?? process.env;
  const now = params?.now ?? Date.now();
  const apiKey = (params?.apiKey ?? env.GROQ_API_KEY ?? '').trim();
  const model = (params?.model ?? getGroqModel(env)).trim() || GROQ_DEFAULT_MODEL;

  if (!apiKey) {
    const snap: GroqProbeSnapshot = {
      probedAt: now,
      status: 'unconfigured',
      latencyMs: 0,
      model,
      detail: 'GROQ_API_KEY is not configured on the server.',
    };
    runtimeState.lastProbe = snap;
    return snap;
  }

  const fetchFn = params?.fetchImpl ?? fetch;
  const timeoutMs = params?.timeoutMs ?? GROQ_PROBE_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const startedAt = Date.now();

  try {
    const response = await fetchFn(`${GROQ_API_BASE}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        stream: false,
        max_tokens: 8,
        temperature: 0,
        messages: [{ role: 'user', content: 'Reply with OK.' }],
      }),
      signal: controller.signal,
    });

    const latencyMs = Math.max(0, Date.now() - startedAt);
    if (!response.ok) {
      const message = await readGroqErrorMessage(response);
      const err = new Error(message) as GroqApiError;
      err.status = response.status;
      err.isQuota = response.status === 429;
      recordGroqFailure(err, { latencyMs, now: params?.now });

      const snap: GroqProbeSnapshot = {
        probedAt: params?.now ?? Date.now(),
        status: response.status === 429 ? 'quota_limited' : 'error',
        latencyMs,
        model,
        detail: message,
      };
      runtimeState.lastProbe = snap;
      return snap;
    }

    const payload = await response.json().catch(() => null);
    const usage = extractUsage(payload?.usage);
    recordGroqSuccess({ latencyMs, usage, now: params?.now });

    const snap: GroqProbeSnapshot = {
      probedAt: params?.now ?? Date.now(),
      status: 'available',
      latencyMs,
      model,
      detail: 'Inference check passed.',
    };
    runtimeState.lastProbe = snap;
    return snap;
  } catch (err: unknown) {
    const latencyMs = Math.max(0, Date.now() - startedAt);
    const rawMsg =
      (err as { name?: string })?.name === 'AbortError'
        ? `Timed out after ${timeoutMs}ms`
        : redactStringSecrets(String((err as { message?: string })?.message || err));
    const safeDetail = rawMsg.slice(0, 180);
    recordGroqFailure(new Error(safeDetail), { latencyMs, now: params?.now });

    const snap: GroqProbeSnapshot = {
      probedAt: params?.now ?? Date.now(),
      status: 'error',
      latencyMs,
      model,
      detail: safeDetail,
    };
    runtimeState.lastProbe = snap;
    return snap;
  } finally {
    clearTimeout(timer);
  }
}
