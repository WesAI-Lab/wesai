import { doc, getDoc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { auth, db, OperationType, handleFirestoreError, trackFirestoreOps } from './firebase';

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
