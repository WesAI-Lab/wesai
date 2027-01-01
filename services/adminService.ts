import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { auth, db, OperationType, handleFirestoreError, trackFirestoreOps } from './firebase';
import {
  getUtcDateKey,
  mergeServerSnapshotIntoDailyRollup,
  type AdminDailyMetricRecord,
} from '../utils/adminRollup';
import type { GeminiAvailableModelStatus } from '../utils/geminiModelRouting';
import type { GeminiKeyPoolSnapshot } from '../utils/geminiKeyPool';
import type {
  AdminApiKeyExpiry,
  AdminApiKeyRecord,
  AdminApiKeyScope,
  IssuedAdminApiKeyResponse,
} from '../utils/adminApiKeyUtils';

const LS_ADMIN_METRICS_KEY = 'wesai_admin_daily_metrics_v1';

export const PRIMARY_OWNER_EMAIL = 'tsumikageno@gmail.com';
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface AdminAccessResult {
  isAdmin: boolean;
  isPrimaryOwner: boolean;
  email: string;
  allowlistConfigured: boolean;
}

export interface AdminModelUsageRow {
  model: string;
  calls: number;
  successes: number;
  quotaErrors429: number;
  otherErrors: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  avgLatencyMs: number;
  lastUsedAt: number | null;
  lastStatus: 'ok' | 'quota_429' | 'error' | 'idle';
  lastError?: string;
}

export interface AdminQuotaProbeResult {
  id: string;
  label: string;
  model: string;
  tier: 'free' | 'paid_or_restricted';
  status: 'available' | 'quota_limited' | 'billing_required' | 'unavailable' | 'error';
  latencyMs: number;
  detail: string;
}

export interface AdminQuotaProbeSnapshot {
  probedAt: number;
  results: AdminQuotaProbeResult[];
}

export interface AdminGroqProbeSnapshot {
  probedAt: number;
  status: 'available' | 'quota_limited' | 'unconfigured' | 'error';
  latencyMs: number;
  model: string;
  detail: string;
}

export interface AdminGroqStatusSnapshot {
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
  lastProbe: AdminGroqProbeSnapshot | null;
}

export interface AdminOverviewResponse {
  admin: {
    email: string;
    uid: string;
    isPrimaryOwner: boolean;
    primaryOwnerEmail: string;
    allowlistEmails: string[];
    allowlistConfigured: boolean;
  };
  environment: {
    geminiConfigured: boolean;
    nodeEnv: string;
    serverStartedAt: number;
    uptimeSeconds: number;
  };
  groq?: AdminGroqStatusSnapshot;
  keyPool: GeminiKeyPoolSnapshot;
  geminiModelSelection: string | null;
  availableGeminiModels: GeminiAvailableModelStatus[];
  routingTable: Array<{
    feature: string;
    model: string;
    tier: 'free' | 'restricted' | 'paid_only';
    notes: string;
  }>;
  usage: {
    startedAt: number;
    uptimeSeconds: number;
    totals: {
      calls: number;
      successes: number;
      quotaErrors429: number;
      otherErrors: number;
      inputTokens: number;
      outputTokens: number;
      totalTokens: number;
    };
    byModel: AdminModelUsageRow[];
    byEndpoint: Array<{
      endpoint: string;
      calls: number;
      successes: number;
      quotaErrors: number;
      lastUsedAt: number | null;
    }>;
    hourlySeries: Array<{
      hourKey: string;
      label: string;
      requests: number;
      tokens: number;
      quotaErrors: number;
    }>;
    recentEvents: Array<{
      id: string;
      timestamp: number;
      endpoint: string;
      model: string;
      ok: boolean;
      statusCode?: number;
      latencyMs: number;
      totalTokens?: number;
      errorSummary?: string;
    }>;
    lastQuotaProbe: AdminQuotaProbeSnapshot | null;
  };
  firebase: {
    projectId: string;
    firestoreDatabaseId: string;
    enterpriseFreeDailyLimits: {
      readUnitsPerDay: number;
      writeUnitsPerDay: number;
      realtimeUpdatesPerDay: number;
      resetSchedule: string;
    };
    consoleUsageUrl: string | null;
  };
}

async function getBearerToken(): Promise<string> {
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Sign in required.');
  }
  return user.getIdToken();
}

export async function checkCurrentUserAdminAccess(): Promise<AdminAccessResult> {
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user || !user.email) {
    return {
      isAdmin: false,
      isPrimaryOwner: false,
      email: '',
      allowlistConfigured: false,
    };
  }

  try {
    const token = await user.getIdToken();
    const res = await fetch('/api/admin/access', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      return {
        isAdmin: false,
        isPrimaryOwner: false,
        email: user.email,
        allowlistConfigured: false,
      };
    }
    return (await res.json()) as AdminAccessResult;
  } catch {
    return {
      isAdmin: false,
      isPrimaryOwner: false,
      email: user.email || '',
      allowlistConfigured: false,
    };
  }
}

export async function fetchAdminOverview(): Promise<AdminOverviewResponse> {
  const token = await getBearerToken();
  const res = await fetch('/api/admin/overview', {
    headers: { Authorization: `Bearer ${token}` },
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      typeof payload?.error === 'string' && payload.error
        ? payload.error
        : `Failed to load admin overview (${res.status}).`
    );
  }
  return payload as AdminOverviewResponse;
}

export async function runLiveQuotaProbe(): Promise<AdminQuotaProbeSnapshot> {
  const token = await getBearerToken();
  const res = await fetch('/api/admin/probe-quotas', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      typeof payload?.error === 'string' && payload.error
        ? payload.error
        : `Live quota probe failed (${res.status}).`
    );
  }
  return payload as AdminQuotaProbeSnapshot;
}

export async function runGroqHealthProbe(): Promise<AdminGroqStatusSnapshot> {
  const token = await getBearerToken();
  const res = await fetch('/api/admin/probe-groq', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok || !payload?.groq) {
    throw new Error(
      typeof payload?.error === 'string' && payload.error
        ? payload.error
        : `Groq health check failed (${res.status}).`
    );
  }
  return payload.groq as AdminGroqStatusSnapshot;
}

export async function updateAdminGeminiModel(model: string | null): Promise<{
  selectedModel: string | null;
  availableGeminiModels: GeminiAvailableModelStatus[];
}> {
  const token = await getBearerToken();
  const res = await fetch('/api/admin/gemini-model', {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ model }),
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      typeof payload?.error === 'string' && payload.error
        ? payload.error
        : `Failed to update Gemini model selection (${res.status}).`
    );
  }
  return payload as {
    selectedModel: string | null;
    availableGeminiModels: GeminiAvailableModelStatus[];
  };
}

export async function loadAdminAllowlistFromFirestore(): Promise<string[]> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Verified sign-in required.');
  }
  const allowlistPath = 'adminConfig/allowlist';
  const ref = doc(db, 'adminConfig', 'allowlist');
  try {
    trackFirestoreOps('read', 1);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      return [PRIMARY_OWNER_EMAIL];
    }
    const rawEmails: unknown[] = Array.isArray(snap.data()?.emails) ? snap.data().emails : [];
    const normalized = rawEmails
      .filter((e): e is string => typeof e === 'string')
      .map((e) => e.trim().toLowerCase())
      .filter((e) => EMAIL_REGEX.test(e));
    return Array.from(new Set([PRIMARY_OWNER_EMAIL, ...normalized])).slice(0, 25);
  } catch (err) {
    trackFirestoreOps('error', 1);
    handleFirestoreError(err, OperationType.GET, allowlistPath);
  }
}

export async function saveAdminAllowlistToFirestore(emails: string[]): Promise<string[]> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified || !user.email) {
    throw new Error('Verified admin sign-in required.');
  }

  const cleaned = Array.from(
    new Set([
      PRIMARY_OWNER_EMAIL,
      ...emails
        .map((e) => e.trim().toLowerCase())
        .filter((e) => e.length >= 3 && e.length <= 320 && EMAIL_REGEX.test(e)),
    ])
  ).slice(0, 25);

  const allowlistPath = 'adminConfig/allowlist';
  const ref = doc(db, 'adminConfig', 'allowlist');
  let opType: OperationType = OperationType.GET;

  try {
    await runTransaction(db, async (tx) => {
      opType = OperationType.GET;
      trackFirestoreOps('read', 1);
      const snap = await tx.get(ref);
      if (!snap.exists()) {
        opType = OperationType.CREATE;
        trackFirestoreOps('write', 1);
        tx.set(ref, {
          id: 'allowlist',
          emails: cleaned,
          updatedByUid: user.uid,
          updatedByEmail: user.email!.toLowerCase().slice(0, 320),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        opType = OperationType.UPDATE;
        trackFirestoreOps('write', 1);
        tx.update(ref, {
          emails: cleaned,
          updatedByUid: user.uid,
          updatedByEmail: user.email!.toLowerCase().slice(0, 320),
          updatedAt: serverTimestamp(),
        });
      }
    });
    return cleaned;
  } catch (err) {
    trackFirestoreOps('error', 1);
    handleFirestoreError(err, opType, allowlistPath);
  }
}

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  return Date.now();
}

function readCachedDailyMetrics(): AdminDailyMetricRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(LS_ADMIN_METRICS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((r): r is AdminDailyMetricRecord => Boolean(r && typeof r.dateKey === 'string'))
      .sort((a, b) => b.dateKey.localeCompare(a.dateKey));
  } catch {
    return [];
  }
}

function writeCachedDailyMetrics(records: AdminDailyMetricRecord[]) {
  if (typeof window === 'undefined') return;
  try {
    const sorted = [...records]
      .sort((a, b) => b.dateKey.localeCompare(a.dateKey))
      .slice(0, 30);
    localStorage.setItem(LS_ADMIN_METRICS_KEY, JSON.stringify(sorted));
  } catch {
    // Ignore localStorage quota issues
  }
}

export function getCachedAdminDailyMetrics(): AdminDailyMetricRecord[] {
  return readCachedDailyMetrics();
}

export async function loadAdminDailyMetrics(days = 14): Promise<AdminDailyMetricRecord[]> {
  await auth.authStateReady();
  const cached = readCachedDailyMetrics();
  if (!auth.currentUser || !auth.currentUser.emailVerified) {
    return cached;
  }

  try {
    const q = query(
      collection(db, 'adminMetrics'),
      orderBy('dateKey', 'desc'),
      limit(Math.max(1, Math.min(30, days)))
    );
    const snap = await getDocs(q);
    trackFirestoreOps('read', Math.max(1, snap.docs.length));

    const records: AdminDailyMetricRecord[] = snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        dateKey: String(d.dateKey || docSnap.id),
        calls: Number(d.calls) || 0,
        successes: Number(d.successes) || 0,
        quotaErrors429: Number(d.quotaErrors429) || 0,
        otherErrors: Number(d.otherErrors) || 0,
        inputTokens: Number(d.inputTokens) || 0,
        outputTokens: Number(d.outputTokens) || 0,
        totalTokens: Number(d.totalTokens) || 0,
        firestoreReads: Number(d.firestoreReads) || 0,
        firestoreWrites: Number(d.firestoreWrites) || 0,
        lastServerStartedAt: Number(d.lastServerStartedAt) || 0,
        lastServerCalls: Number(d.lastServerCalls) || 0,
        lastServerSuccesses: Number(d.lastServerSuccesses) || 0,
        lastServerQuotaErrors: Number(d.lastServerQuotaErrors) || 0,
        lastServerOtherErrors: Number(d.lastServerOtherErrors) || 0,
        lastServerInputTokens: Number(d.lastServerInputTokens) || 0,
        lastServerOutputTokens: Number(d.lastServerOutputTokens) || 0,
        lastServerTokens: Number(d.lastServerTokens) || 0,
        modelSummary: Array.isArray(d.modelSummary) ? d.modelSummary : [],
        updatedByUid: String(d.updatedByUid || ''),
        updatedAt: toMillis(d.updatedAt),
      };
    });

    writeCachedDailyMetrics(records);
    return records;
  } catch (err) {
    if (cached.length > 0) return cached;
    console.warn('Failed to load persisted admin daily metrics:', err);
    return cached;
  }
}

export async function syncAdminDailyMetric(
  overview: AdminOverviewResponse,
  firestoreOps: { reads: number; writes: number }
): Promise<AdminDailyMetricRecord[]> {
  await auth.authStateReady();
  const user = auth.currentUser;
  const dateKey = getUtcDateKey(Date.now());
  const cached = readCachedDailyMetrics();

  if (!user || !user.emailVerified) {
    return cached;
  }

  const metricPath = `adminMetrics/${dateKey}`;
  const ref = doc(db, 'adminMetrics', dateKey);

  try {
    let savedRecord: AdminDailyMetricRecord | null = null;
    await runTransaction(db, async (tx) => {
      trackFirestoreOps('read', 1);
      const snap = await tx.get(ref);
      const existing: AdminDailyMetricRecord | null = snap.exists()
        ? {
            dateKey,
            calls: Number(snap.data().calls) || 0,
            successes: Number(snap.data().successes) || 0,
            quotaErrors429: Number(snap.data().quotaErrors429) || 0,
            otherErrors: Number(snap.data().otherErrors) || 0,
            inputTokens: Number(snap.data().inputTokens) || 0,
            outputTokens: Number(snap.data().outputTokens) || 0,
            totalTokens: Number(snap.data().totalTokens) || 0,
            firestoreReads: Number(snap.data().firestoreReads) || 0,
            firestoreWrites: Number(snap.data().firestoreWrites) || 0,
            lastServerStartedAt: Number(snap.data().lastServerStartedAt) || 0,
            lastServerCalls: Number(snap.data().lastServerCalls) || 0,
            lastServerSuccesses: Number(snap.data().lastServerSuccesses) || 0,
            lastServerQuotaErrors: Number(snap.data().lastServerQuotaErrors) || 0,
            lastServerOtherErrors: Number(snap.data().lastServerOtherErrors) || 0,
            lastServerInputTokens: Number(snap.data().lastServerInputTokens) || 0,
            lastServerOutputTokens: Number(snap.data().lastServerOutputTokens) || 0,
            lastServerTokens: Number(snap.data().lastServerTokens) || 0,
            modelSummary: Array.isArray(snap.data().modelSummary) ? snap.data().modelSummary : [],
            updatedByUid: String(snap.data().updatedByUid || user.uid),
            updatedAt: toMillis(snap.data().updatedAt),
          }
        : null;

      const { record, changed } = mergeServerSnapshotIntoDailyRollup({
        existing,
        dateKey,
        serverStartedAt: overview.environment.serverStartedAt,
        liveTotals: overview.usage.totals,
        liveModels: overview.usage.byModel,
        firestoreReads: firestoreOps.reads,
        firestoreWrites: firestoreOps.writes,
        updatedByUid: user.uid,
      });

      savedRecord = record;
      if (!changed && snap.exists()) return;

      const payload = {
        dateKey: record.dateKey,
        calls: record.calls,
        successes: record.successes,
        quotaErrors429: record.quotaErrors429,
        otherErrors: record.otherErrors,
        inputTokens: record.inputTokens,
        outputTokens: record.outputTokens,
        totalTokens: record.totalTokens,
        firestoreReads: record.firestoreReads,
        firestoreWrites: record.firestoreWrites,
        lastServerStartedAt: record.lastServerStartedAt,
        lastServerCalls: record.lastServerCalls,
        lastServerSuccesses: record.lastServerSuccesses,
        lastServerQuotaErrors: record.lastServerQuotaErrors,
        lastServerOtherErrors: record.lastServerOtherErrors,
        lastServerInputTokens: record.lastServerInputTokens,
        lastServerOutputTokens: record.lastServerOutputTokens,
        lastServerTokens: record.lastServerTokens,
        modelSummary: record.modelSummary || [],
        updatedByUid: user.uid,
        updatedAt: serverTimestamp(),
      };

      trackFirestoreOps('write', 1);
      if (!snap.exists()) {
        tx.set(ref, { ...payload, createdAt: serverTimestamp() });
      } else {
        tx.update(ref, payload);
      }
    });

    if (cached.length > 0 && savedRecord) {
      const merged = [savedRecord, ...cached.filter((r) => r.dateKey !== dateKey)]
        .sort((a, b) => b.dateKey.localeCompare(a.dateKey))
        .slice(0, 30);
      writeCachedDailyMetrics(merged);
      return merged;
    }

    const refreshed = await loadAdminDailyMetrics(14);
    if (savedRecord && !refreshed.some((r) => r.dateKey === dateKey)) {
      const merged = [savedRecord, ...refreshed.filter((r) => r.dateKey !== dateKey)];
      writeCachedDailyMetrics(merged);
      return merged;
    }
    return refreshed;
  } catch (err) {
    console.warn('Admin daily metric sync skipped:', metricPath, err);
    return cached;
  }
}

export interface AdminApiKeyRevocationStatus {
  source: 'boot_firestore' | 'disk_ledger' | 'admin_sync' | 'unsynced';
  syncedAt: number | null;
  revokedCount: number;
  failClosedActive: boolean;
}

export interface AdminApiKeyServerStatus {
  secretConfigured: boolean;
  staticEnvKeysConfigured: boolean;
  lastUsedByKeyId: Record<string, number>;
  revocationStatus?: AdminApiKeyRevocationStatus;
}

export async function fetchAdminApiKeyStatus(): Promise<AdminApiKeyServerStatus> {
  const token = await getBearerToken();
  const res = await fetch('/api/admin/api-keys/status', {
    headers: { Authorization: `Bearer ${token}` },
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      typeof payload?.error === 'string' && payload.error
        ? payload.error
        : `Failed to check API key status (${res.status}).`
    );
  }
  const rs = payload?.revocationStatus;
  const revocationStatus: AdminApiKeyRevocationStatus | undefined =
    rs && typeof rs === 'object' && typeof rs.source === 'string'
      ? {
          source: rs.source as AdminApiKeyRevocationStatus['source'],
          syncedAt: typeof rs.syncedAt === 'number' ? rs.syncedAt : null,
          revokedCount: typeof rs.revokedCount === 'number' ? rs.revokedCount : 0,
          failClosedActive: Boolean(rs.failClosedActive),
        }
      : undefined;
  return {
    secretConfigured: Boolean(payload?.secretConfigured),
    staticEnvKeysConfigured: Boolean(payload?.staticEnvKeysConfigured),
    lastUsedByKeyId:
      payload?.lastUsedByKeyId && typeof payload.lastUsedByKeyId === 'object'
        ? (payload.lastUsedByKeyId as Record<string, number>)
        : {},
    revocationStatus,
  };
}

export async function loadAdminApiKeysFromFirestore(): Promise<AdminApiKeyRecord[]> {
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Verified admin sign-in required.');
  }
  const colPath = 'adminApiKeys';
  try {
    const q = query(
      collection(db, 'adminApiKeys'),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    trackFirestoreOps('read', Math.max(1, snap.docs.length));
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        id: String(d.id || docSnap.id),
        label: String(d.label || 'Untitled key'),
        prefix: String(d.prefix || 'wesai_sk_••••'),
        keyHash: String(d.keyHash || ''),
        scopes: Array.isArray(d.scopes)
          ? (d.scopes.filter((s) => s === 'chat' || s === 'openai' || s === 'mcp') as AdminApiKeyScope[])
          : ['chat'],
        createdAt: Number(d.createdAt) || 0,
        expiresAt: typeof d.expiresAt === 'number' ? d.expiresAt : null,
        revokedAt: typeof d.revokedAt === 'number' ? d.revokedAt : null,
        lastUsedAt: typeof d.lastUsedAt === 'number' ? d.lastUsedAt : null,
        createdByEmail: String(d.createdByEmail || ''),
      };
    });
  } catch (err) {
    trackFirestoreOps('error', 1);
    handleFirestoreError(err, OperationType.LIST, colPath);
  }
}

export async function syncRevokedAdminApiKeys(ids: string[]): Promise<Record<string, number>> {
  const token = await getBearerToken();
  const res = await fetch('/api/admin/api-keys/sync-revoked', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ ids }),
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) return {};
  return payload?.lastUsedByKeyId && typeof payload.lastUsedByKeyId === 'object'
    ? (payload.lastUsedByKeyId as Record<string, number>)
    : {};
}

export async function createAdminApiKey(params: {
  label: string;
  scopes: AdminApiKeyScope[];
  expiry: AdminApiKeyExpiry;
}): Promise<IssuedAdminApiKeyResponse> {
  const token = await getBearerToken();
  const res = await fetch('/api/admin/api-keys', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(params),
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok || !payload?.key || !payload?.record) {
    throw new Error(
      typeof payload?.error === 'string' && payload.error
        ? payload.error
        : `Failed to create API key (${res.status}).`
    );
  }

  const record = payload.record as AdminApiKeyRecord;
  const docPath = `adminApiKeys/${record.id}`;
  try {
    trackFirestoreOps('write', 1);
    await setDoc(doc(db, 'adminApiKeys', record.id), {
      id: record.id,
      label: record.label,
      prefix: record.prefix,
      keyHash: record.keyHash,
      scopes: record.scopes,
      createdAt: record.createdAt,
      expiresAt: record.expiresAt,
      revokedAt: null,
      lastUsedAt: null,
      createdByEmail: record.createdByEmail,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    trackFirestoreOps('error', 1);
    handleFirestoreError(err, OperationType.CREATE, docPath);
  }

  return payload as IssuedAdminApiKeyResponse;
}

export async function revokeAdminApiKey(keyId: string): Promise<number> {
  const token = await getBearerToken();
  const res = await fetch(`/api/admin/api-keys/${encodeURIComponent(keyId)}/revoke`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      typeof payload?.error === 'string' && payload.error
        ? payload.error
        : `Failed to revoke API key (${res.status}).`
    );
  }

  const revokedAt = typeof payload?.revokedAt === 'number' ? payload.revokedAt : Date.now();
  const docPath = `adminApiKeys/${keyId}`;
  try {
    trackFirestoreOps('write', 1);
    await updateDoc(doc(db, 'adminApiKeys', keyId), {
      revokedAt,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    trackFirestoreOps('error', 1);
    handleFirestoreError(err, OperationType.UPDATE, docPath);
  }

  return revokedAt;
}
