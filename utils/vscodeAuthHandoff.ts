import { randomBytes } from 'node:crypto';

export interface VscodeAuthHandoffInput {
  uid: string;
  email: string;
  displayName?: string;
  idToken: string;
  refreshToken: string;
  expiresAt: number;
  state: string;
}

export interface VscodeAuthHandoffRecord extends VscodeAuthHandoffInput {
  createdAt: number;
  codeExpiresAt: number;
}

export class AuthRefreshError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number
  ) {
    super(message);
    this.name = 'AuthRefreshError';
  }
}

export function createVscodeAuthHandoffStore(options?: {
  ttlMs?: number;
  maxEntries?: number;
  now?: () => number;
}) {
  const ttlMs = options?.ttlMs ?? 120_000;
  const maxEntries = Math.max(20, options?.maxEntries ?? 200);
  const now = options?.now ?? Date.now;
  const store = new Map<string, VscodeAuthHandoffRecord>();

  const sweepExpired = (time: number) => {
    for (const [key, entry] of store) {
      if (entry.codeExpiresAt <= time) {
        store.delete(key);
      }
    }
  };

  return {
    issue(input: VscodeAuthHandoffInput): { code: string; codeExpiresAt: number } {
      const time = now();
      sweepExpired(time);
      if (store.size >= maxEntries) {
        const oldestKey = store.keys().next().value;
        if (oldestKey !== undefined) store.delete(oldestKey);
      }
      const code = randomBytes(24).toString('hex');
      const codeExpiresAt = time + ttlMs;
      store.set(code, {
        ...input,
        createdAt: time,
        codeExpiresAt,
      });
      return { code, codeExpiresAt };
    },

    consume(code: string): VscodeAuthHandoffRecord | null {
      const trimmed = String(code || '').trim();
      if (!/^[a-f0-9]{32,128}$/i.test(trimmed)) return null;
      const entry = store.get(trimmed);
      store.delete(trimmed);
      if (!entry) return null;
      if (entry.codeExpiresAt <= now()) return null;
      return entry;
    },

    size(): number {
      sweepExpired(now());
      return store.size;
    },
  };
}

export async function refreshFirebaseIdTokenWithApiKey(params: {
  refreshToken: string;
  apiKey: string;
  fetchFn?: typeof fetch;
}): Promise<{
  idToken: string;
  refreshToken: string;
  expiresAt: number;
  uid: string;
}> {
  const refreshToken = String(params.refreshToken || '').trim();
  const apiKey = String(params.apiKey || '').trim();
  if (!refreshToken || refreshToken.length > 4096) {
    throw new AuthRefreshError('Refresh token is missing or invalid.', 400);
  }
  if (!apiKey) {
    throw new AuthRefreshError('Firebase Web API key is not configured on the server.', 500);
  }

  const doFetch = params.fetchFn ?? fetch;
  const resp = await doFetch(
    `https://securetoken.googleapis.com/v1/token?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
      }),
    }
  );

  const data = (await resp.json().catch(() => ({}))) as Record<string, any>;
  if (!resp.ok) {
    const fbError = String(data?.error?.message || '').toUpperCase();
    if (
      fbError.includes('TOKEN_EXPIRED') ||
      fbError.includes('INVALID_REFRESH_TOKEN') ||
      fbError.includes('USER_DISABLED') ||
      fbError.includes('USER_NOT_FOUND')
    ) {
      throw new AuthRefreshError('Firebase session expired. Please sign in again from VS Code.', 401);
    }
    throw new AuthRefreshError(
      data?.error?.message
        ? `Could not refresh Firebase session: ${data.error.message}`
        : `Could not refresh Firebase session (${resp.status}).`,
      resp.status >= 400 && resp.status < 500 ? 401 : 502
    );
  }

  const idToken = typeof data.id_token === 'string' ? data.id_token : '';
  const nextRefreshToken =
    typeof data.refresh_token === 'string' && data.refresh_token
      ? data.refresh_token
      : refreshToken;
  const expiresInSec = Number.parseInt(String(data.expires_in ?? '3600'), 10);
  const uid = typeof data.user_id === 'string' ? data.user_id : '';

  if (!idToken || !uid) {
    throw new AuthRefreshError('Firebase token refresh returned an incomplete response.', 502);
  }

  return {
    idToken,
    refreshToken: nextRefreshToken,
    expiresAt: Date.now() + (Number.isFinite(expiresInSec) && expiresInSec > 0 ? expiresInSec : 3600) * 1000,
    uid,
  };
}
