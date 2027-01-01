import { createHash } from 'node:crypto';
import type express from 'express';
import {
  createRateLimiter,
  createTokenIdentityCache,
} from '../utils/rateLimit';
import {
  applyQuotaHeaders,
  createUserQuotaStore,
} from '../utils/userQuota';
import {
  createQuotaPersistenceCoordinator,
  type QuotaSyncIdentity,
} from '../utils/userFirestoreQuota';
import {
  checkAdminAuthorization,
  type AdminAccessStatus,
} from '../utils/firebaseTokenVerifier';
import {
  looksLikeAdminApiKey,
} from '../utils/adminApiKeyUtils';
import {
  recordApiKeyUsage,
  verifyAdminApiKey,
} from '../utils/adminApiKeyServer';

export function extractBearerToken(req: express.Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() || null;
}

export interface AuthAndQuotaServiceOptions {
  quotaFetchFn?: typeof fetch;
  quotaDebounceMs?: number;
}

export function createAuthAndQuotaService(options: AuthAndQuotaServiceOptions = {}) {
  const tokenIdentityCache = createTokenIdentityCache(60_000, 1_000);
  const userQuotaStore = createUserQuotaStore();
  const quotaSync = createQuotaPersistenceCoordinator({
    quotaStore: userQuotaStore,
    fetchFn: options.quotaFetchFn,
    debounceMs: options.quotaDebounceMs,
  });

  const resolveRequestIdentity = async (req: express.Request): Promise<QuotaSyncIdentity> => {
    const ipKey = `ip:${req.ip || 'unknown'}`;
    const bearerToken = extractBearerToken(req);
    if (!bearerToken) {
      return { key: ipKey, isAdmin: false };
    }

    // Verified, non-revoked admin API keys (VS Code extension, MCP, /v1 clients)
    if (looksLikeAdminApiKey(bearerToken)) {
      const keyCheck = verifyAdminApiKey(bearerToken, 'chat');
      if (keyCheck.valid) {
        return {
          key: `admin-key:${keyCheck.keyId || 'verified'}`,
          isAdmin: true,
          isAdminApiKey: true,
          bearerToken,
        };
      }
      return { key: ipKey, isAdmin: false };
    }

    // Cache by SHA-256 digest so raw bearer tokens are never retained in memory
    const tokenHash = createHash('sha256').update(bearerToken).digest('hex');
    const cached = tokenIdentityCache.get(tokenHash);
    if (cached) {
      return {
        key: cached.uid ? `uid:${cached.uid}` : ipKey,
        uid: cached.uid,
        isAdmin: cached.isAdmin,
        bearerToken: cached.uid ? bearerToken : undefined,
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
        uid: adminStatus.uid,
        isAdmin: adminStatus.isAdmin,
        bearerToken: adminStatus.uid ? bearerToken : undefined,
      };
    } catch {
      tokenIdentityCache.set(tokenHash, { isAdmin: false });
      return { key: ipKey, isAdmin: false };
    }
  };

  const enforceEndpointQuota = async (
    req: express.Request,
    res: express.Response,
    kind: 'chat' | 'image',
    count = 1
  ): Promise<QuotaSyncIdentity | null> => {
    const identity = await resolveRequestIdentity(req);
    await quotaSync.ensureHydrated(identity);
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
    quotaSync.schedulePersist(identity);
    return identity;
  };

  const requireVerifiedAdmin = async (
    req: express.Request,
    res: express.Response
  ): Promise<AdminAccessStatus | null> => {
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
  };

  const requireAdminApiKeyScope = (
    req: express.Request,
    res: express.Response,
    scope: 'chat' | 'openai' | 'mcp'
  ): { keyId: string } | null => {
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
  };

  const rateLimiters = {
    image: createRateLimiter({
      limit: 15,
      windowMs: 60_000,
      resolveIdentity: resolveRequestIdentity,
      message: 'Too many image generation requests. Please wait a moment and try again.',
    }),
    chatStream: createRateLimiter({
      limit: 40,
      windowMs: 60_000,
      resolveIdentity: resolveRequestIdentity,
      message: 'Too many chat requests. Please wait a moment and try again.',
    }),
    geminiHelper: createRateLimiter({
      limit: 120,
      windowMs: 60_000,
      resolveIdentity: resolveRequestIdentity,
    }),
    job: createRateLimiter({
      limit: 15,
      windowMs: 60_000,
      resolveIdentity: resolveRequestIdentity,
      message: 'Too many background task requests. Please wait a moment and try again.',
    }),
    vscodeAuth: createRateLimiter({
      limit: 30,
      windowMs: 60_000,
      resolveIdentity: resolveRequestIdentity,
      message: 'Too many VS Code authentication attempts. Please wait a moment and try again.',
    }),
    openaiCompat: createRateLimiter({
      limit: 60,
      windowMs: 60_000,
      resolveIdentity: resolveRequestIdentity,
      message: 'Rate limit exceeded for /v1 API. Please wait a moment and try again.',
    }),
    mcp: createRateLimiter({
      limit: 60,
      windowMs: 60_000,
      resolveIdentity: resolveRequestIdentity,
      message: 'Rate limit exceeded for MCP endpoint. Please wait a moment and try again.',
    }),
  };

  return {
    userQuotaStore,
    quotaSync,
    resolveRequestIdentity,
    enforceEndpointQuota,
    requireVerifiedAdmin,
    requireAdminApiKeyScope,
    rateLimiters,
  };
}

export type AuthAndQuotaService = ReturnType<typeof createAuthAndQuotaService>;
