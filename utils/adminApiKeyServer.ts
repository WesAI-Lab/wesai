import crypto from 'node:crypto';
import {
  ADMIN_API_KEY_PREFIX,
  computeExpiryTimestamp,
  formatApiKeyMask,
  normalizeApiKeyScopes,
  type AdminApiKeyExpiry,
  type AdminApiKeyRecord,
  type AdminApiKeyScope,
} from './adminApiKeyUtils';

interface SignedKeyPayload {
  kid: string;
  scopes: AdminApiKeyScope[];
  iat: number;
  exp: number | null;
}

export interface VerifyAdminApiKeyResult {
  valid: boolean;
  reason?: string;
  statusCode?: 401 | 403;
  keyId?: string;
  scopes?: AdminApiKeyScope[];
  source?: 'signed' | 'env';
}

const MAX_TRACKED_KEYS = 500;
const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');
const revokedKeyIds = new Set<string>();
const lastUsedByKeyId = new Map<string, number>();

function getSigningSecret(): string {
  const envSecret = (process.env.WESAI_API_KEY_SECRET || '').trim();
  return envSecret.length >= 16 ? envSecret : EPHEMERAL_FALLBACK_SECRET;
}

export function isApiKeySecretConfigured(): boolean {
  const envSecret = (process.env.WESAI_API_KEY_SECRET || '').trim();
  return envSecret.length >= 16;
}

function getStaticEnvKeys(): string[] {
  const raw = (process.env.WESAI_ADMIN_API_KEYS || '').trim();
  if (!raw) return [];
  return raw
    .split(/[\r\n,;]+/)
    .map((entry) => entry.trim())
    .filter((entry) => entry.length >= 12);
}

export function hasStaticEnvKeysConfigured(): boolean {
  return getStaticEnvKeys().length > 0;
}

function toBase64Url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function fromBase64Url(input: string): Buffer | null {
  if (!input || !/^[A-Za-z0-9\-_]+$/.test(input)) return null;
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

function signPayload(payloadB64: string, secret: string): string {
  return toBase64Url(
    crypto.createHmac('sha256', secret).update(payloadB64).digest()
  );
}

function timingSafeEqualsText(a: string, b: string): boolean {
  const aBuf = Buffer.from(a, 'utf8');
  const bBuf = Buffer.from(b, 'utf8');
  if (aBuf.length !== bBuf.length) return false;
  return crypto.timingSafeEqual(aBuf, bBuf);
}

export function hashApiKey(rawKey: string): string {
  return crypto.createHash('sha256').update(rawKey, 'utf8').digest('hex');
}

export function issueSignedAdminApiKey(params: {
  label: string;
  scopes: AdminApiKeyScope[];
  expiry: AdminApiKeyExpiry;
  createdByEmail: string;
  nowMs?: number;
  secretOverride?: string;
}): { key: string; record: AdminApiKeyRecord } {
  const nowMs = params.nowMs ?? Date.now();
  const kid = `ak_${crypto.randomBytes(9).toString('hex')}`;
  const scopes = normalizeApiKeyScopes(params.scopes);
  const effectiveScopes: AdminApiKeyScope[] =
    scopes.length > 0 ? scopes : ['chat'];
  const exp = computeExpiryTimestamp(params.expiry, nowMs);

  const payload: SignedKeyPayload = {
    kid,
    scopes: effectiveScopes,
    iat: nowMs,
    exp,
  };
  const payloadB64 = toBase64Url(JSON.stringify(payload));
  const secret = params.secretOverride ?? getSigningSecret();
  const sigB64 = signPayload(payloadB64, secret);
  const key = `${ADMIN_API_KEY_PREFIX}${payloadB64}.${sigB64}`;

  const record: AdminApiKeyRecord = {
    id: kid,
    label: params.label.trim().slice(0, 64),
    prefix: formatApiKeyMask(key),
    keyHash: hashApiKey(key),
    scopes: effectiveScopes,
    createdAt: nowMs,
    expiresAt: exp,
    revokedAt: null,
    lastUsedAt: null,
    createdByEmail: params.createdByEmail.trim().toLowerCase().slice(0, 320),
  };

  return { key, record };
}

export function markApiKeyRevoked(keyId: string): void {
  const clean = keyId.trim();
  if (!clean) return;
  if (revokedKeyIds.size >= MAX_TRACKED_KEYS) {
    const oldest = revokedKeyIds.values().next().value;
    if (oldest) revokedKeyIds.delete(oldest);
  }
  revokedKeyIds.add(clean);
}

export function syncRevokedApiKeyIds(ids: string[]): number {
  let added = 0;
  for (const id of ids) {
    if (typeof id === 'string') {
      const clean = id.trim();
      if (/^ak_[a-f0-9]{12,32}$/.test(clean) && !revokedKeyIds.has(clean)) {
        markApiKeyRevoked(clean);
        added += 1;
      }
    }
  }
  return added;
}

export function isApiKeyRevoked(keyId: string): boolean {
  return revokedKeyIds.has(keyId);
}

export function clearRevokedApiKeyIdsForTest(): void {
  revokedKeyIds.clear();
  lastUsedByKeyId.clear();
}

export function recordApiKeyUsage(keyId: string, nowMs: number = Date.now()): void {
  if (!keyId || keyId === 'env_static') return;
  if (lastUsedByKeyId.size >= MAX_TRACKED_KEYS && !lastUsedByKeyId.has(keyId)) {
    const oldest = lastUsedByKeyId.keys().next().value;
    if (oldest) lastUsedByKeyId.delete(oldest);
  }
  lastUsedByKeyId.set(keyId, nowMs);
}

export function getApiKeyLastUsedSnapshot(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of lastUsedByKeyId.entries()) {
    out[k] = v;
  }
  return out;
}

export function verifyAdminApiKey(
  rawToken: string | null | undefined,
  requiredScope?: AdminApiKeyScope,
  options?: { nowMs?: number; secretOverride?: string }
): VerifyAdminApiKeyResult {
  const token = typeof rawToken === 'string' ? rawToken.trim() : '';
  if (!token) {
    return { valid: false, statusCode: 401, reason: 'API key required.' };
  }

  // 1. Optional static env keys (full admin API scopes)
  const staticKeys = getStaticEnvKeys();
  for (const candidate of staticKeys) {
    if (timingSafeEqualsText(token, candidate)) {
      return {
        valid: true,
        keyId: 'env_static',
        scopes: ['chat', 'openai', 'mcp'],
        source: 'env',
      };
    }
  }

  // 2. Signed WesAI admin key
  if (!token.startsWith(ADMIN_API_KEY_PREFIX)) {
    return { valid: false, statusCode: 401, reason: 'Invalid API key format.' };
  }

  const body = token.slice(ADMIN_API_KEY_PREFIX.length);
  const dotIdx = body.indexOf('.');
  if (dotIdx <= 0 || dotIdx !== body.lastIndexOf('.')) {
    return { valid: false, statusCode: 401, reason: 'Malformed API key.' };
  }

  const payloadB64 = body.slice(0, dotIdx);
  const sigB64 = body.slice(dotIdx + 1);
  if (!payloadB64 || !sigB64) {
    return { valid: false, statusCode: 401, reason: 'Malformed API key.' };
  }

  const secret = options?.secretOverride ?? getSigningSecret();
  const expectedSig = signPayload(payloadB64, secret);
  if (!timingSafeEqualsText(sigB64, expectedSig)) {
    return { valid: false, statusCode: 401, reason: 'Invalid API key signature.' };
  }

  const decodedBuf = fromBase64Url(payloadB64);
  if (!decodedBuf) {
    return { valid: false, statusCode: 401, reason: 'Invalid API key payload.' };
  }

  let payload: Partial<SignedKeyPayload>;
  try {
    payload = JSON.parse(decodedBuf.toString('utf8'));
  } catch {
    return { valid: false, statusCode: 401, reason: 'Corrupted API key payload.' };
  }

  if (typeof payload.kid !== 'string' || !payload.kid) {
    return { valid: false, statusCode: 401, reason: 'Missing API key identifier.' };
  }

  if (revokedKeyIds.has(payload.kid)) {
    return { valid: false, statusCode: 401, reason: 'This API key has been revoked.' };
  }

  const nowMs = options?.nowMs ?? Date.now();
  if (payload.exp !== null && payload.exp !== undefined) {
    if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp) || payload.exp <= nowMs) {
      return { valid: false, statusCode: 401, reason: 'This API key has expired.' };
    }
  }

  const scopes = normalizeApiKeyScopes(payload.scopes);
  if (scopes.length === 0) {
    return { valid: false, statusCode: 403, reason: 'API key has no valid scopes.' };
  }

  if (requiredScope && !scopes.includes(requiredScope)) {
    return {
      valid: false,
      statusCode: 403,
      reason: `API key is missing the "${requiredScope}" scope.`,
    };
  }

  return {
    valid: true,
    keyId: payload.kid,
    scopes,
    source: 'signed',
  };
}
