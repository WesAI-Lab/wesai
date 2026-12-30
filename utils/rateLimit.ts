import type { NextFunction, Request, Response } from 'express';

export interface RateLimitIdentity {
  key: string;
  isAdmin: boolean;
}

export interface RateLimiterOptions {
  /** Maximum number of allowed requests per window per non-admin key. */
  limit: number;
  /** Fixed window duration in milliseconds. */
  windowMs: number;
  /** Maximum tracked keys in memory to guard against distributed-IP memory growth. */
  maxEntries?: number;
  /** Optional clock override for deterministic tests. */
  now?: () => number;
  /** Optional custom identity resolver (e.g. verified uid/admin status vs client IP). */
  resolveIdentity?: (req: Request) => RateLimitIdentity | Promise<RateLimitIdentity>;
  /** Optional message returned on HTTP 429 responses. */
  message?: string;
}

interface HitEntry {
  count: number;
  resetAt: number;
}

const DEFAULT_MAX_ENTRIES = 5_000;

/**
 * In-memory fixed-window rate limiter with bounded memory, optional per-user
 * identity keying, and verified-admin bypass immunity.
 */
export function createRateLimiter(opts: RateLimiterOptions) {
  const now = opts.now ?? Date.now;
  const maxEntries = Math.max(100, opts.maxEntries ?? DEFAULT_MAX_ENTRIES);
  const message = opts.message ?? 'Too many requests. Please wait a moment and try again.';
  const hits = new Map<string, HitEntry>();
  let nextSweep = 0;

  const sweepExpired = (time: number) => {
    for (const [key, entry] of hits) {
      if (entry.resetAt <= time) {
        hits.delete(key);
      }
    }
  };

  return async (req: Request, res: Response, next: NextFunction) => {
    let identity: RateLimitIdentity;
    try {
      identity = opts.resolveIdentity
        ? await opts.resolveIdentity(req)
        : { key: `ip:${req.ip || 'unknown'}`, isAdmin: false };
    } catch {
      identity = { key: `ip:${req.ip || 'unknown'}`, isAdmin: false };
    }

    if (identity.isAdmin) {
      next();
      return;
    }

    const time = now();
    if (time >= nextSweep || hits.size >= maxEntries) {
      sweepExpired(time);
      nextSweep = time + opts.windowMs;
    }

    const key = identity.key || `ip:${req.ip || 'unknown'}`;
    let entry = hits.get(key);
    if (!entry || entry.resetAt <= time) {
      if (!entry && hits.size >= maxEntries) {
        const oldestKey = hits.keys().next().value;
        if (oldestKey !== undefined) {
          hits.delete(oldestKey);
        }
      }
      entry = { count: 0, resetAt: time + opts.windowMs };
      hits.set(key, entry);
    }

    entry.count += 1;
    if (entry.count > opts.limit) {
      const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - time) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({ error: message });
      return;
    }

    next();
  };
}

export interface TokenIdentityCacheEntry {
  uid?: string;
  isAdmin: boolean;
  expiresAt: number;
}

/**
 * Tiny bounded TTL cache keyed by a hashed bearer token (never stores raw tokens)
 * so verified admin immunity doesn't trigger a Firestore allowlist call on every request.
 */
export function createTokenIdentityCache(ttlMs = 60_000, maxEntries = 1_000) {
  const store = new Map<string, TokenIdentityCacheEntry>();

  return {
    get(hashKey: string, time = Date.now()): TokenIdentityCacheEntry | undefined {
      const found = store.get(hashKey);
      if (!found) return undefined;
      if (found.expiresAt <= time) {
        store.delete(hashKey);
        return undefined;
      }
      return found;
    },
    set(hashKey: string, value: { uid?: string; isAdmin: boolean }, time = Date.now()): void {
      if (store.size >= maxEntries) {
        for (const [k, v] of store) {
          if (v.expiresAt <= time) store.delete(k);
        }
        if (store.size >= maxEntries) {
          const oldest = store.keys().next().value;
          if (oldest !== undefined) store.delete(oldest);
        }
      }
      store.set(hashKey, {
        uid: value.uid,
        isAdmin: value.isAdmin,
        expiresAt: time + ttlMs,
      });
    },
    clear(): void {
      store.clear();
    },
  };
}
