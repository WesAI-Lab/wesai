import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  ADMIN_API_KEY_PREFIX,
  computeExpiryTimestamp,
  formatApiKeyMask,
  normalizeApiKeyScopes,
  type AdminApiKeyExpiry,
  type AdminApiKeyRecord,
  type AdminApiKeyScope,
} from './adminApiKeyUtils';
import {
  decodeFirestoreFields,
  readFirebaseRuntimeConfig,
} from './userFirestoreContext';

interface SignedKeyPayload {
  kid: string;
  scopes: AdminApiKeyScope[];
  iat: number;
  exp: number | null;
}

export type RevocationSyncSource =
  | 'boot_firestore'
  | 'disk_ledger'
  | 'admin_sync'
  | 'unsynced';

export interface RevocationStatusSnapshot {
  source: RevocationSyncSource;
  syncedAt: number | null;
  revokedCount: number;
  failClosedActive: boolean;
}

export interface VerifyAdminApiKeyResult {
  valid: boolean;
  reason?: string;
  statusCode?: 401 | 403 | 503;
  keyId?: string;
  scopes?: AdminApiKeyScope[];
  source?: 'signed' | 'env';
}

const MAX_TRACKED_KEYS = 500;
const KEY_ID_RE = /^ak_[a-f0-9]{12,32}$/;
const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');
const revokedKeyIds = new Set<string>();
const lastUsedByKeyId = new Map<string, number>();

let revocationSource: RevocationSyncSource = 'unsynced';
let revocationSyncedAt: number | null = null;
let activeLedgerPath: string | null = null;

function resolveLedgerPath(overridePath?: string): string {
  if (overridePath && overridePath.trim()) {
    return path.resolve(overridePath.trim());
  }
  const envPath = (process.env.WESAI_REVOKED_KEYS_FILE || '').trim();
  if (envPath) {
    return path.resolve(envPath);
  }
  return path.resolve(process.cwd(), '.data', 'revoked-api-keys.json');
}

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

export function getRevocationStatusSnapshot(): RevocationStatusSnapshot {
  return {
    source: revocationSource,
    syncedAt: revocationSyncedAt,
    revokedCount: revokedKeyIds.size,
    failClosedActive: isApiKeySecretConfigured() && revocationSource === 'unsynced',
  };
}

function persistRevokedLedger(ledgerPath?: string): boolean {
  const target = ledgerPath ? path.resolve(ledgerPath) : activeLedgerPath || resolveLedgerPath();
  try {
    const dir = path.dirname(target);
    fs.mkdirSync(dir, { recursive: true });
    const tmpPath = `${target}.${process.pid}.${Date.now()}.tmp`;
    const payload = {
      version: 1,
      updatedAt: revocationSyncedAt ?? Date.now(),
      source: revocationSource,
      ids: Array.from(revokedKeyIds).slice(-MAX_TRACKED_KEYS),
    };
    fs.writeFileSync(tmpPath, `${JSON.stringify(payload, null, 2)}\n`, {
      encoding: 'utf8',
      mode: 0o600,
    });
    fs.renameSync(tmpPath, target);
    activeLedgerPath = target;
    return true;
  } catch {
    return false;
  }
}

export function loadRevokedLedgerFromDisk(ledgerPathOverride?: string): {
  loaded: boolean;
  count: number;
  path: string;
} {
  const target = resolveLedgerPath(ledgerPathOverride);
  activeLedgerPath = target;
  try {
    if (!fs.existsSync(target)) {
      return { loaded: false, count: 0, path: target };
    }
    const raw = JSON.parse(fs.readFileSync(target, 'utf8')) as {
      ids?: unknown;
      updatedAt?: unknown;
    };
    const rawIds = Array.isArray(raw?.ids) ? raw.ids : [];
    let added = 0;
    for (const id of rawIds) {
      if (typeof id === 'string') {
        const clean = id.trim();
        if (KEY_ID_RE.test(clean) && !revokedKeyIds.has(clean)) {
          addRevokedIdToMemory(clean);
          added += 1;
        }
      }
    }
    revocationSource = 'disk_ledger';
    revocationSyncedAt =
      typeof raw?.updatedAt === 'number' && Number.isFinite(raw.updatedAt)
        ? raw.updatedAt
        : Date.now();
    return { loaded: true, count: added, path: target };
  } catch {
    return { loaded: false, count: 0, path: target };
  }
}

export async function syncRevokedKeysFromFirestoreRest(params: {
  idToken: string;
  projectId?: string;
  firestoreDatabaseId?: string;
  fetchFn?: typeof fetch;
  source?: RevocationSyncSource;
  persistToDisk?: boolean;
  ledgerPath?: string;
}): Promise<{ ok: boolean; synced: number; totalRevoked: number; error?: string }> {
  const idToken = (params.idToken || '').trim();
  if (!idToken) {
    return { ok: false, synced: 0, totalRevoked: revokedKeyIds.size, error: 'Missing bearer token.' };
  }

  let projectId = (params.projectId || '').trim();
  let firestoreDatabaseId = (params.firestoreDatabaseId || '').trim();
  if (!projectId || !firestoreDatabaseId) {
    try {
      const cfg = readFirebaseRuntimeConfig();
      projectId = projectId || cfg.projectId;
      firestoreDatabaseId = firestoreDatabaseId || cfg.firestoreDatabaseId;
    } catch (err) {
      return {
        ok: false,
        synced: 0,
        totalRevoked: revokedKeyIds.size,
        error: err instanceof Error ? err.message : 'Firebase config missing.',
      };
    }
  }

  const doFetch = params.fetchFn ?? fetch;
  const queryUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${encodeURIComponent(firestoreDatabaseId)}/documents:runQuery`;

  try {
    const resp = await doFetch(queryUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${idToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'adminApiKeys' }],
          select: { fields: [{ fieldPath: 'id' }, { fieldPath: 'revokedAt' }] },
          limit: MAX_TRACKED_KEYS,
        },
      }),
    });

    if (!resp.ok) {
      return {
        ok: false,
        synced: 0,
        totalRevoked: revokedKeyIds.size,
        error: `Firestore revocation sync returned HTTP ${resp.status}.`,
      };
    }

    const rows = (await resp.json().catch(() => [])) as Array<{
      document?: { name?: string; fields?: Record<string, any> };
    }>;
    const ids: string[] = [];
    if (Array.isArray(rows)) {
      for (const row of rows) {
        if (!row?.document?.fields) continue;
        const decoded = decodeFirestoreFields(row.document.fields);
        const docId =
          typeof decoded.id === 'string' && decoded.id
            ? decoded.id
            : String(row.document.name || '').split('/').pop() || '';
        const isRevoked =
          typeof decoded.revokedAt === 'number' && Number.isFinite(decoded.revokedAt) && decoded.revokedAt > 0;
        if (isRevoked && KEY_ID_RE.test(docId)) {
          ids.push(docId);
        }
      }
    }

    const added = syncRevokedApiKeyIds(ids, {
      source: params.source ?? 'admin_sync',
      persistToDisk: params.persistToDisk ?? true,
      ledgerPath: params.ledgerPath,
    });
    return { ok: true, synced: added, totalRevoked: revokedKeyIds.size };
  } catch (err) {
    return {
      ok: false,
      synced: 0,
      totalRevoked: revokedKeyIds.size,
      error: err instanceof Error ? err.message : 'Firestore revocation sync failed.',
    };
  }
}

export async function initializeRevocationStore(options?: {
  ledgerPath?: string;
  fetchFn?: typeof fetch;
}): Promise<RevocationStatusSnapshot> {
  loadRevokedLedgerFromDisk(options?.ledgerPath);

  const bootToken = (process.env.WESAI_FIRESTORE_SYNC_TOKEN || '').trim();
  if (bootToken) {
    await syncRevokedKeysFromFirestoreRest({
      idToken: bootToken,
      fetchFn: options?.fetchFn,
      source: 'boot_firestore',
      persistToDisk: true,
      ledgerPath: options?.ledgerPath,
    });
  }

  return getRevocationStatusSnapshot();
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

function addRevokedIdToMemory(clean: string): void {
  if (revokedKeyIds.size >= MAX_TRACKED_KEYS) {
    const oldest = revokedKeyIds.values().next().value;
    if (oldest) revokedKeyIds.delete(oldest);
  }
  revokedKeyIds.add(clean);
}

export function markApiKeyRevoked(
  keyId: string,
  options?: { persistToDisk?: boolean; ledgerPath?: string }
): void {
  const clean = keyId.trim();
  if (!clean) return;
  addRevokedIdToMemory(clean);
  revocationSource = 'admin_sync';
  revocationSyncedAt = Date.now();
  if (options?.persistToDisk !== false) {
    persistRevokedLedger(options?.ledgerPath);
  }
}

export function syncRevokedApiKeyIds(
  ids: string[],
  options?: {
    source?: RevocationSyncSource;
    persistToDisk?: boolean;
    ledgerPath?: string;
  }
): number {
  let added = 0;
  for (const id of ids) {
    if (typeof id === 'string') {
      const clean = id.trim();
      if (KEY_ID_RE.test(clean) && !revokedKeyIds.has(clean)) {
        addRevokedIdToMemory(clean);
        added += 1;
      }
    }
  }
  revocationSource = options?.source ?? 'admin_sync';
  revocationSyncedAt = Date.now();
  if (options?.persistToDisk !== false) {
    persistRevokedLedger(options?.ledgerPath);
  }
  return added;
}

export function isApiKeyRevoked(keyId: string): boolean {
  return revokedKeyIds.has(keyId);
}

export function clearRevokedApiKeyIdsForTest(): void {
  revokedKeyIds.clear();
  lastUsedByKeyId.clear();
  revocationSource = 'unsynced';
  revocationSyncedAt = null;
  activeLedgerPath = null;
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
  options?: {
    nowMs?: number;
    secretOverride?: string;
    enforceRevocationSync?: boolean;
  }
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

  // Fail closed when a persistent secret is configured and revocation state has not been synced yet
  const mustCheckSync =
    options?.enforceRevocationSync ?? (options?.secretOverride === undefined && isApiKeySecretConfigured());
  if (mustCheckSync && revocationSource === 'unsynced') {
    return {
      valid: false,
      statusCode: 503,
      reason:
        'API key revocation state is not yet synced after restart. Open Admin → API Keys to sync or configure WESAI_FIRESTORE_SYNC_TOKEN.',
    };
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
