import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';

export const REQUEST_ID_HEADER = 'x-request-id';

const SAFE_REQUEST_ID_RE = /^[a-zA-Z0-9._\-]{1,64}$/;

const SENSITIVE_KEY_RE =
  /^(authorization|proxy-authorization|cookie|set-cookie|password|passwd|secret|client_secret|apikey|api_key|api-key|x-api-key|token|idtoken|id_token|accesstoken|access_token|refreshtoken|refresh_token|credential|credentials|private_key|gemini_api_key(?:_[0-9]+|s)?|groq_api_key)$/i;

const BEARER_VALUE_RE = /\bBearer\s+[A-Za-z0-9\-._~+/]+=*/gi;
const GOOGLE_API_KEY_RE = /\bAIza[0-9A-Za-z\-_]{20,}/g;
const GROQ_API_KEY_RE = /\bgsk_[A-Za-z0-9]{20,}/g;

const SKIP_PREFIXES = ['/@vite', '/@fs', '/@id', '/node_modules/', '/assets/'];
const SKIP_EXTENSIONS_RE = /\.(?:js|mjs|cjs|ts|tsx|jsx|css|map|png|jpe?g|gif|webp|svg|ico|woff2?|ttf|eot|webmanifest)$/i;

export type LogLevel = 'info' | 'warn' | 'error';

export interface RequestLogEntry {
  ts: string;
  level: LogLevel;
  event: 'http_request';
  requestId: string;
  method: string;
  path: string;
  status: number;
  durationMs: number;
  aborted?: boolean;
  userAgent?: string;
}

/**
 * Accepts a safe client-supplied correlation ID or generates a fresh UUID.
 * Rejects control characters, whitespace, and oversized values to prevent log injection.
 */
export function resolveRequestId(raw: unknown): string {
  const candidate = Array.isArray(raw) ? raw[0] : raw;
  if (typeof candidate === 'string') {
    const trimmed = candidate.trim();
    if (SAFE_REQUEST_ID_RE.test(trimmed)) {
      return trimmed;
    }
  }
  return crypto.randomUUID();
}

/**
 * Strips query parameters and clamps path length so query tokens never land in logs.
 */
export function sanitizeLogPath(rawUrl: string): string {
  const base = rawUrl.split('?')[0]?.split('#')[0] || '/';
  return base.slice(0, 200);
}

/**
 * Masks Bearer tokens and Google API keys inside arbitrary strings.
 */
export function redactStringSecrets(input: string): string {
  return input
    .replace(BEARER_VALUE_RE, 'Bearer [REDACTED]')
    .replace(GOOGLE_API_KEY_RE, '[REDACTED_API_KEY]')
    .replace(GROQ_API_KEY_RE, '[REDACTED_API_KEY]');
}

/**
 * Recursively redacts sensitive object keys and inline secret patterns.
 */
export function redactSensitiveData(value: unknown, depth = 0): unknown {
  if (depth > 6) return '[TRUNCATED]';
  if (typeof value === 'string') return redactStringSecrets(value);
  if (value === null || value === undefined || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.slice(0, 50).map((item) => redactSensitiveData(item, depth + 1));
  }

  const out: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_KEY_RE.test(key)) {
      out[key] = '[REDACTED]';
    } else {
      out[key] = redactSensitiveData(entry, depth + 1);
    }
  }
  return out;
}

/**
 * Returns false for high-noise dev/static asset requests.
 */
export function shouldLogRequestPath(pathname: string): boolean {
  if (pathname === '/healthz' || pathname.startsWith('/api/')) return true;
  if (SKIP_PREFIXES.some((prefix) => pathname.startsWith(prefix))) return false;
  if (SKIP_EXTENSIONS_RE.test(pathname)) return false;
  return true;
}

export function formatRequestLogEntry(entry: RequestLogEntry): string {
  const safe = redactSensitiveData(entry) as RequestLogEntry;
  return JSON.stringify(safe);
}

export interface RequestLoggerOptions {
  write?: (line: string) => void;
  now?: () => number;
  shouldLog?: (pathname: string) => boolean;
}

export function createRequestLoggerMiddleware(options: RequestLoggerOptions = {}) {
  const write = options.write ?? ((line: string) => process.stdout.write(`${line}\n`));
  const now = options.now ?? (() => Date.now());
  const shouldLog = options.shouldLog ?? shouldLogRequestPath;

  return (req: Request, res: Response, next: NextFunction): void => {
    const requestId = resolveRequestId(req.headers[REQUEST_ID_HEADER]);
    res.locals.requestId = requestId;
    res.setHeader(REQUEST_ID_HEADER, requestId);

    const cleanPath = sanitizeLogPath(req.originalUrl || req.url || '/');
    if (!shouldLog(cleanPath)) {
      next();
      return;
    }

    const startedAt = now();
    let logged = false;

    const emit = (aborted: boolean) => {
      if (logged) return;
      logged = true;
      const status = res.statusCode || 200;
      const level: LogLevel = status >= 500 ? 'error' : status >= 400 || aborted ? 'warn' : 'info';
      const entry: RequestLogEntry = {
        ts: new Date(now()).toISOString(),
        level,
        event: 'http_request',
        requestId,
        method: req.method,
        path: cleanPath,
        status,
        durationMs: Math.max(0, now() - startedAt),
        ...(aborted ? { aborted: true } : {}),
      };
      write(formatRequestLogEntry(entry));
    };

    res.on('finish', () => emit(false));
    res.on('close', () => {
      if (!res.writableEnded) emit(true);
    });

    next();
  };
}
