export interface RetryOptions {
  maxRetries: number;
  baseDelayMs: number;
  maxDelayMs?: number;
  jitterRatio?: number;
  signal?: AbortSignal;
  isRetryable: (err: unknown) => boolean;
  onRetry?: (info: { attempt: number; delayMs: number; error: unknown }) => void;
  sleepFn?: (ms: number, signal?: AbortSignal) => Promise<void>;
  randomFn?: () => number;
}

export function createAbortError(): Error {
  const err = new Error('Aborted by client');
  err.name = 'AbortError';
  return err;
}

export function isAbortError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: string; message?: string };
  return e.name === 'AbortError' || String(e.message || '').toLowerCase().includes('aborted');
}

export function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(createAbortError());
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, Math.max(0, ms));
    const onAbort = () => {
      clearTimeout(timer);
      reject(createAbortError());
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Classifies Gemini errors that are safe to retry with exponential backoff.
 * Never retries auth, billing, project, or invalid-argument errors.
 */
export function isTransientGeminiError(err: unknown): boolean {
  const e = err as { status?: unknown; code?: unknown; message?: string } | null | undefined;
  const msg = String(e?.message || '').toLowerCase();

  if (
    msg.includes('protocol_error') ||
    msg.includes('project_error') ||
    msg.includes('billing_error') ||
    msg.includes('api_key_invalid') ||
    msg.includes('invalid_argument') ||
    msg.includes('permission_denied')
  ) {
    return false;
  }

  const status = typeof e?.status === 'number' ? e.status : undefined;
  if (status === 400 || status === 401 || status === 403 || status === 404) {
    return false;
  }
  if (status === 429 || status === 503 || status === 500 || status === 502 || status === 504) {
    return true;
  }

  return (
    msg.includes('network') ||
    msg.includes('fetch failed') ||
    msg.includes('timeout') ||
    msg.includes('429') ||
    msg.includes('quota') ||
    msg.includes('resource_exhausted') ||
    msg.includes('rate limit') ||
    msg.includes('overloaded') ||
    msg.includes('unavailable') ||
    msg.includes('econnreset')
  );
}

export async function retryWithBackoff<T>(
  operation: (attempt: number) => Promise<T>,
  options: RetryOptions
): Promise<{ value: T; attempts: number }> {
  const sleepFn = options.sleepFn ?? sleepWithAbort;
  const randomFn = options.randomFn ?? Math.random;
  const maxDelayMs = options.maxDelayMs ?? 2000;
  const jitterRatio = Math.max(0, Math.min(0.5, options.jitterRatio ?? 0));

  let attempt = 0;
  while (true) {
    if (options.signal?.aborted) {
      throw createAbortError();
    }
    try {
      const value = await operation(attempt + 1);
      return { value, attempts: attempt + 1 };
    } catch (err) {
      attempt += 1;
      if (
        options.signal?.aborted ||
        isAbortError(err) ||
        attempt > options.maxRetries ||
        !options.isRetryable(err)
      ) {
        throw err;
      }
      const rawDelay = Math.min(maxDelayMs, options.baseDelayMs * Math.pow(2, attempt - 1));
      const jitter = jitterRatio > 0 ? Math.round(rawDelay * jitterRatio * randomFn()) : 0;
      const delayMs = Math.min(maxDelayMs, rawDelay + jitter);
      options.onRetry?.({ attempt, delayMs, error: err });
      await sleepFn(delayMs, options.signal);
    }
  }
}

/**
 * Executes async tasks with a strict upper bound on concurrency while preserving input order.
 */
export async function runWithConcurrency<TItem, TResult>(
  items: readonly TItem[],
  maxConcurrency: number,
  workerFn: (item: TItem, index: number) => Promise<TResult>,
  signal?: AbortSignal
): Promise<TResult[]> {
  if (items.length === 0) return [];
  const results = new Array<TResult>(items.length);
  const workerCount = Math.max(1, Math.min(Math.floor(maxConcurrency), items.length));
  let cursor = 0;

  const worker = async () => {
    while (true) {
      if (signal?.aborted) return;
      const idx = cursor;
      cursor += 1;
      if (idx >= items.length) return;
      results[idx] = await workerFn(items[idx], idx);
    }
  };

  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return results;
}

export interface StreamFallbackResult {
  completed: boolean;
  aborted: boolean;
  modelUsed?: string;
  lastError?: unknown;
}

/**
 * Shared SSE streaming loop with model fallback, bounded retry, and immediate abort cleanup.
 * Guarantees no trailing `done`, `error`, or success telemetry fires after client abort.
 */
export async function runStreamWithFallback<TChunk>(params: {
  models: readonly string[];
  signal: AbortSignal;
  openStream: (model: string) => Promise<AsyncIterable<TChunk>>;
  onChunk: (chunk: TChunk) => void;
  onComplete: (model: string, latencyMs: number) => void;
  onError: (model: string, err: unknown, latencyMs: number) => void;
  onFallback?: (info: { fromModel: string; toModel: string; error: unknown }) => void;
  onFatalError: (err: unknown) => void;
  isNonFallbackError?: (err: unknown) => boolean;
  isRetryable?: (err: unknown, hasNextTarget: boolean) => boolean;
  retry?: {
    maxRetries: number;
    baseDelayMs: number;
    maxDelayMs?: number;
    sleepFn?: (ms: number, signal?: AbortSignal) => Promise<void>;
  };
  now?: () => number;
}): Promise<StreamFallbackResult> {
  const now = params.now ?? Date.now;
  let lastError: unknown;

  for (let i = 0; i < params.models.length; i += 1) {
    const model = params.models[i];
    const hasNextTarget = i + 1 < params.models.length;
    if (params.signal.aborted) {
      return { completed: false, aborted: true };
    }
    const startedAt = now();
    try {
      const { value: stream } = await retryWithBackoff(
        () => params.openStream(model),
        {
          maxRetries: params.retry?.maxRetries ?? 2,
          baseDelayMs: params.retry?.baseDelayMs ?? 1000,
          maxDelayMs: params.retry?.maxDelayMs ?? 4000,
          signal: params.signal,
          isRetryable: (err) =>
            params.isRetryable
              ? params.isRetryable(err, hasNextTarget)
              : isTransientGeminiError(err),
          sleepFn: params.retry?.sleepFn,
        }
      );

      for await (const chunk of stream) {
        if (params.signal.aborted) {
          return { completed: false, aborted: true, modelUsed: model };
        }
        try {
          params.onChunk(chunk);
        } catch {
          // Skip malformed chunks without aborting the stream
        }
      }

      if (params.signal.aborted) {
        return { completed: false, aborted: true, modelUsed: model };
      }

      params.onComplete(model, Math.max(0, now() - startedAt));
      return { completed: true, aborted: false, modelUsed: model };
    } catch (err) {
      if (params.signal.aborted || isAbortError(err)) {
        return { completed: false, aborted: true, modelUsed: model };
      }
      lastError = err;
      params.onError(model, err, Math.max(0, now() - startedAt));
      if (params.isNonFallbackError?.(err)) {
        break;
      }
      const nextModel = params.models[i + 1];
      if (nextModel) {
        params.onFallback?.({ fromModel: model, toModel: nextModel, error: err });
      }
    }
  }

  if (!params.signal.aborted) {
    params.onFatalError(lastError);
  }
  return { completed: false, aborted: params.signal.aborted, lastError };
}

export interface LiveClientSocketLike {
  readyState: number;
  send(data: string): void;
  close(): void;
  on(event: 'close' | 'error' | 'message', listener: (...args: any[]) => void): unknown;
}

export interface LiveUpstreamSessionLike {
  sendRealtimeInput(input: Record<string, unknown>): void;
  close(): void;
}

export interface LiveBridgeCallbacks {
  onopen?: () => void;
  onmessage?: (msg: any) => void;
  onclose?: () => void;
  onerror?: (err: unknown) => void;
}

export interface LiveBridgeResult {
  cleanup: () => void;
  isClosed: () => boolean;
}

const WS_OPEN_STATE = 1;

/**
 * Attaches a Gemini Live WebSocket bridge with idempotent single-fire cleanup,
 * pre-open disconnect protection, and safe client frame parsing.
 */
export async function attachLiveBridge(params: {
  clientWs: LiveClientSocketLike;
  connectUpstream: (callbacks: LiveBridgeCallbacks) => Promise<LiveUpstreamSessionLike>;
  onUpstreamError?: (err: unknown) => void;
  formatError?: (err: unknown) => string;
  extractChunks?: (msg: any) => { audioChunks: string[]; interrupted: boolean };
}): Promise<LiveBridgeResult> {
  const sendToClient = (payload: Record<string, unknown>) => {
    if (params.clientWs.readyState === WS_OPEN_STATE) {
      params.clientWs.send(JSON.stringify(payload));
    }
  };

  let liveSession: LiveUpstreamSessionLike | null = null;
  let closed = false;

  const cleanup = () => {
    if (closed) return;
    closed = true;
    const session = liveSession;
    liveSession = null;
    if (session) {
      try {
        session.close();
      } catch {
        // Ignore teardown errors from upstream session
      }
    }
  };

  params.clientWs.on('close', cleanup);
  params.clientWs.on('error', cleanup);

  try {
    const session = await params.connectUpstream({
      onopen: () => {
        if (!closed) {
          sendToClient({ type: 'status', status: 'connected' });
        }
      },
      onmessage: (msg: any) => {
        if (closed) return;
        const extracted = params.extractChunks
          ? params.extractChunks(msg)
          : {
              audioChunks: (msg?.serverContent?.modelTurn?.parts ?? [])
                .map((p: any) => p?.inlineData?.data)
                .filter((d: unknown): d is string => typeof d === 'string' && d.length > 0),
              interrupted: Boolean(msg?.serverContent?.interrupted),
            };
        for (const audio of extracted.audioChunks) {
          sendToClient({ type: 'audio', audio });
        }
        if (extracted.interrupted) {
          sendToClient({ type: 'interrupted' });
        }
      },
      onclose: () => {
        sendToClient({ type: 'status', status: 'disconnected' });
        cleanup();
      },
      onerror: (err: unknown) => {
        params.onUpstreamError?.(err);
        sendToClient({ type: 'error', error: 'Connection error occurred' });
        cleanup();
      },
    });

    if (closed) {
      try {
        session.close();
      } catch {
        // Ignore close errors when client left before connect resolved
      }
      return { cleanup, isClosed: () => closed };
    }

    liveSession = session;
    sendToClient({ type: 'status', status: 'connected' });

    params.clientWs.on('message', (rawData: unknown) => {
      if (closed || !liveSession) return;
      try {
        const text =
          typeof rawData === 'string'
            ? rawData
            : rawData instanceof Buffer || rawData instanceof Uint8Array
              ? Buffer.from(rawData).toString('utf8')
              : String(rawData ?? '');
        const parsed = JSON.parse(text);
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
        // Ignore malformed client frames
      }
    });
  } catch (err) {
    const message = params.formatError
      ? params.formatError(err)
      : err instanceof Error
        ? err.message
        : String(err);
    sendToClient({ type: 'error', error: message });
    cleanup();
    if (params.clientWs.readyState === WS_OPEN_STATE) {
      params.clientWs.close();
    }
  }

  return { cleanup, isClosed: () => closed };
}
