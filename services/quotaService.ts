import { getCurrentUserIdToken } from './authService';

export interface ClientUserQuotaSnapshot {
  dateKey: string;
  resetAt: number;
  secondsUntilReset: number;
  unlimited: boolean;
  persisted?: boolean;
  limits: {
    chatRequests: number;
    imageRequests: number;
    tokens: number;
  };
  usage: {
    chatRequests: number;
    imageRequests: number;
    tokens: number;
  };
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

export const QUOTA_UPDATED_EVENT = 'wesai:quota-updated';

export function emitQuotaUpdated(snapshot?: ClientUserQuotaSnapshot | null): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(QUOTA_UPDATED_EVENT, { detail: snapshot ?? null }));
}

export async function fetchCurrentUserQuota(): Promise<ClientUserQuotaSnapshot> {
  const idToken = await getCurrentUserIdToken();
  const response = await fetch('/api/user/quota', {
    method: 'GET',
    headers: {
      ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
    },
    cache: 'no-store',
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data?.quota) {
    throw new Error(data?.error || 'Could not load daily usage quota.');
  }
  return data.quota as ClientUserQuotaSnapshot;
}
