import type { Response } from 'express';
import type { RateLimitIdentity } from './rateLimit';

export interface UserQuotaLimits {
  chatRequests: number;
  imageRequests: number;
  tokens: number;
}

export interface UserQuotaUsage {
  chatRequests: number;
  imageRequests: number;
  tokens: number;
}

export interface UserQuotaSnapshot {
  dateKey: string;
  resetAt: number;
  secondsUntilReset: number;
  unlimited: boolean;
  persisted?: boolean;
  limits: UserQuotaLimits;
  usage: UserQuotaUsage;
  remaining: {
    chatRequests: number | null;
    imageRequests: number | null;
    tokens: number | null;
  };
  percentUsed: {
    chatRequests: number;
    imageRequests: number;
    tokens: number;
  };
}

export interface QuotaCheckResult {
  allowed: boolean;
  exceededKind?: 'chat' | 'image' | 'tokens';
  message?: string;
  snapshot: UserQuotaSnapshot;
}

export interface UserQuotaStoreOptions {
  limits?: UserQuotaLimits;
  maxEntries?: number;
  now?: () => number;
}

export const DEFAULT_USER_QUOTA_LIMITS: UserQuotaLimits = {
  chatRequests: 100,
  imageRequests: 20,
  tokens: 500_000,
};

function parsePositiveInt(raw: string | undefined, fallback: number, min: number, max: number): number {
  if (!raw || !raw.trim()) return fallback;
  const parsed = Number.parseInt(raw.trim(), 10);
  if (!Number.isFinite(parsed) || parsed < min) return fallback;
  return Math.min(max, parsed);
}

export function loadUserQuotaLimitsFromEnv(
  env: Record<string, string | undefined> = process.env
): UserQuotaLimits {
  return {
    chatRequests: parsePositiveInt(
      env.USER_DAILY_CHAT_LIMIT,
      DEFAULT_USER_QUOTA_LIMITS.chatRequests,
      1,
      100_000
    ),
    imageRequests: parsePositiveInt(
      env.USER_DAILY_IMAGE_LIMIT,
      DEFAULT_USER_QUOTA_LIMITS.imageRequests,
      1,
      100_000
    ),
    tokens: parsePositiveInt(
      env.USER_DAILY_TOKEN_LIMIT,
      DEFAULT_USER_QUOTA_LIMITS.tokens,
      1_000,
      50_000_000
    ),
  };
}

export function getQuotaUtcDateKey(time = Date.now()): string {
  return new Date(time).toISOString().slice(0, 10);
}

export function getNextUtcMidnightMs(time = Date.now()): number {
  const d = new Date(time);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 0, 0, 0, 0);
}

interface QuotaBucket {
  dateKey: string;
  chatRequests: number;
  imageRequests: number;
  tokens: number;
  persisted: boolean;
}

function clampNonNegInt(value: unknown, max: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.min(max, Math.floor(num));
}

function toPercent(used: number, limit: number): number {
  if (limit <= 0) return 0;
  return Math.min(100, Math.round((used / limit) * 1000) / 10);
}

export const MAX_STORED_QUOTA_CHAT_REQUESTS = 100_000;
export const MAX_STORED_QUOTA_IMAGE_REQUESTS = 100_000;
export const MAX_STORED_QUOTA_TOKENS = 50_000_000;

export function createUserQuotaStore(opts: UserQuotaStoreOptions = {}) {
  const now = opts.now ?? Date.now;
  const limits = opts.limits ?? loadUserQuotaLimitsFromEnv();
  const maxEntries = Math.max(100, opts.maxEntries ?? 5_000);
  const buckets = new Map<string, QuotaBucket>();

  const sweepStaleBuckets = (todayKey: string) => {
    for (const [key, bucket] of buckets) {
      if (bucket.dateKey !== todayKey) {
        buckets.delete(key);
      }
    }
  };

  const getOrCreateBucket = (identityKey: string, todayKey: string): QuotaBucket => {
    const safeKey = identityKey || 'ip:unknown';
    let entry = buckets.get(safeKey);
    if (!entry || entry.dateKey !== todayKey) {
      if (!entry && buckets.size >= maxEntries) {
        sweepStaleBuckets(todayKey);
        if (buckets.size >= maxEntries) {
          const oldestKey = buckets.keys().next().value;
          if (oldestKey !== undefined) {
            buckets.delete(oldestKey);
          }
        }
      }
      entry = {
        dateKey: todayKey,
        chatRequests: 0,
        imageRequests: 0,
        tokens: 0,
        persisted: false,
      };
      buckets.set(safeKey, entry);
    }
    return entry;
  };

  const buildSnapshot = (
    bucket: QuotaBucket,
    unlimited: boolean,
    time: number
  ): UserQuotaSnapshot => {
    const resetAt = getNextUtcMidnightMs(time);
    const secondsUntilReset = Math.max(1, Math.ceil((resetAt - time) / 1000));
    return {
      dateKey: bucket.dateKey,
      resetAt,
      secondsUntilReset,
      unlimited,
      ...(bucket.persisted ? { persisted: true } : {}),
      limits: { ...limits },
      usage: {
        chatRequests: bucket.chatRequests,
        imageRequests: bucket.imageRequests,
        tokens: bucket.tokens,
      },
      remaining: {
        chatRequests: unlimited ? null : Math.max(0, limits.chatRequests - bucket.chatRequests),
        imageRequests: unlimited ? null : Math.max(0, limits.imageRequests - bucket.imageRequests),
        tokens: unlimited ? null : Math.max(0, limits.tokens - bucket.tokens),
      },
      percentUsed: {
        chatRequests: toPercent(bucket.chatRequests, limits.chatRequests),
        imageRequests: toPercent(bucket.imageRequests, limits.imageRequests),
        tokens: toPercent(bucket.tokens, limits.tokens),
      },
    };
  };

  return {
    getCurrentDateKey(): string {
      return getQuotaUtcDateKey(now());
    },

    hasBucket(identity: RateLimitIdentity, dateKey?: string): boolean {
      const targetDate = dateKey ?? getQuotaUtcDateKey(now());
      const bucket = buckets.get(identity.key || 'ip:unknown');
      return Boolean(bucket && bucket.dateKey === targetDate);
    },

    getBucketUsage(identity: RateLimitIdentity, dateKey?: string): UserQuotaUsage | null {
      const targetDate = dateKey ?? getQuotaUtcDateKey(now());
      const bucket = buckets.get(identity.key || 'ip:unknown');
      if (!bucket || bucket.dateKey !== targetDate) return null;
      return {
        chatRequests: bucket.chatRequests,
        imageRequests: bucket.imageRequests,
        tokens: bucket.tokens,
      };
    },

    hydrateUsage(
      identity: RateLimitIdentity,
      usage: Partial<UserQuotaUsage>,
      options?: { dateKey?: string; persisted?: boolean }
    ): UserQuotaSnapshot {
      const time = now();
      const todayKey = getQuotaUtcDateKey(time);
      const targetDate = options?.dateKey ?? todayKey;
      const bucket = getOrCreateBucket(identity.key, todayKey);
      if (targetDate === todayKey) {
        bucket.chatRequests = Math.max(
          bucket.chatRequests,
          clampNonNegInt(usage.chatRequests, MAX_STORED_QUOTA_CHAT_REQUESTS)
        );
        bucket.imageRequests = Math.max(
          bucket.imageRequests,
          clampNonNegInt(usage.imageRequests, MAX_STORED_QUOTA_IMAGE_REQUESTS)
        );
        bucket.tokens = Math.max(
          bucket.tokens,
          clampNonNegInt(usage.tokens, MAX_STORED_QUOTA_TOKENS)
        );
        if (options?.persisted) {
          bucket.persisted = true;
        }
      }
      return buildSnapshot(bucket, identity.isAdmin, time);
    },

    markPersisted(identity: RateLimitIdentity, dateKey?: string): void {
      const targetDate = dateKey ?? getQuotaUtcDateKey(now());
      const bucket = buckets.get(identity.key || 'ip:unknown');
      if (bucket && bucket.dateKey === targetDate) {
        bucket.persisted = true;
      }
    },

    peek(identity: RateLimitIdentity): UserQuotaSnapshot {
      const time = now();
      const todayKey = getQuotaUtcDateKey(time);
      const bucket = buckets.get(identity.key || 'ip:unknown');
      const activeBucket =
        bucket && bucket.dateKey === todayKey
          ? bucket
          : { dateKey: todayKey, chatRequests: 0, imageRequests: 0, tokens: 0, persisted: false };
      return buildSnapshot(activeBucket, identity.isAdmin, time);
    },

    checkAndConsume(
      identity: RateLimitIdentity,
      kind: 'chat' | 'image',
      count = 1
    ): QuotaCheckResult {
      const time = now();
      const todayKey = getQuotaUtcDateKey(time);
      const bucket = getOrCreateBucket(identity.key, todayKey);
      const safeCount = Math.max(1, Math.floor(count));

      if (!identity.isAdmin) {
        if (bucket.tokens >= limits.tokens) {
          return {
            allowed: false,
            exceededKind: 'tokens',
            message: `Daily token quota reached (${limits.tokens.toLocaleString()} tokens). Resets at 00:00 UTC.`,
            snapshot: buildSnapshot(bucket, false, time),
          };
        }
        if (kind === 'image' && bucket.imageRequests + safeCount > limits.imageRequests) {
          return {
            allowed: false,
            exceededKind: 'image',
            message: `Daily image generation quota reached (${limits.imageRequests} images/day). Resets at 00:00 UTC.`,
            snapshot: buildSnapshot(bucket, false, time),
          };
        }
        if (kind === 'chat' && bucket.chatRequests + safeCount > limits.chatRequests) {
          return {
            allowed: false,
            exceededKind: 'chat',
            message: `Daily AI request quota reached (${limits.chatRequests} requests/day). Resets at 00:00 UTC.`,
            snapshot: buildSnapshot(bucket, false, time),
          };
        }
      }

      if (kind === 'image') {
        bucket.imageRequests = Math.min(
          MAX_STORED_QUOTA_IMAGE_REQUESTS,
          bucket.imageRequests + safeCount
        );
      } else {
        bucket.chatRequests = Math.min(
          MAX_STORED_QUOTA_CHAT_REQUESTS,
          bucket.chatRequests + safeCount
        );
      }

      return {
        allowed: true,
        snapshot: buildSnapshot(bucket, identity.isAdmin, time),
      };
    },

    recordTokens(identity: RateLimitIdentity, totalTokens: number): UserQuotaSnapshot {
      const time = now();
      const todayKey = getQuotaUtcDateKey(time);
      const bucket = getOrCreateBucket(identity.key, todayKey);
      const safeTokens = Number.isFinite(totalTokens) ? Math.max(0, Math.floor(totalTokens)) : 0;
      if (safeTokens > 0) {
        bucket.tokens = Math.min(MAX_STORED_QUOTA_TOKENS, bucket.tokens + safeTokens);
      }
      return buildSnapshot(bucket, identity.isAdmin, time);
    },

    getLimits(): UserQuotaLimits {
      return { ...limits };
    },
  };
}

export type UserQuotaStore = ReturnType<typeof createUserQuotaStore>;

export function applyQuotaHeaders(
  res: Response,
  snapshot: UserQuotaSnapshot,
  kind: 'chat' | 'image' = 'chat'
): void {
  if (res.headersSent) return;
  const limit = kind === 'image' ? snapshot.limits.imageRequests : snapshot.limits.chatRequests;
  const remaining = kind === 'image' ? snapshot.remaining.imageRequests : snapshot.remaining.chatRequests;
  res.setHeader('X-Quota-Limit', snapshot.unlimited ? 'unlimited' : String(limit));
  res.setHeader('X-Quota-Remaining', remaining === null ? 'unlimited' : String(remaining));
  res.setHeader('X-Quota-Reset', String(Math.floor(snapshot.resetAt / 1000)));
}
