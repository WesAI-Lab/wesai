import * as crypto from 'node:crypto';
import * as http from 'node:http';
import * as vscode from 'vscode';

export const AUTH_TOKEN_SECRET_KEY = 'wesai.authToken';
export const FIREBASE_SESSION_SECRET_KEY = 'wesai.firebaseSession';

export interface FirebaseExtensionSession {
  uid: string;
  email: string;
  displayName?: string;
  idToken: string;
  refreshToken: string;
  expiresAt: number;
}

export interface WorkspaceProjectSummary {
  id: string;
  name: string;
  description: string;
  color: string;
  presetTags: string[];
  updatedAt: number;
}

export interface CloudQuotaSnapshot {
  dateKey: string;
  resetAt: number;
  secondsUntilReset: number;
  unlimited: boolean;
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

export interface WorkspaceContextSnapshot {
  user: {
    uid: string;
    email: string;
    displayName: string;
  };
  projects: WorkspaceProjectSummary[];
  memoryCount: number;
  memoryEnabled: boolean;
  hasMemorySummary: boolean;
  hasProfileInstruction: boolean;
  fetchedAt: number;
  quota?: CloudQuotaSnapshot;
}

export interface CloudSessionItem {
  id: string;
  title: string;
  mode: 'chat' | 'image' | 'video' | 'thinking' | 'search' | 'fast' | 'live';
  projectId?: string;
  tags: string[];
  createdAt: number;
  updatedAt: number;
}

export interface CloudMessageItem {
  id: string;
  sessionId: string;
  role: 'user' | 'model' | 'system';
  type: 'text' | 'image' | 'error';
  content: string;
  timestamp: number;
}

const REFRESH_BUFFER_MS = 5 * 60 * 1000;
const SIGN_IN_TIMEOUT_MS = 3 * 60 * 1000;

let inFlightRefreshPromise: Promise<FirebaseExtensionSession | null> | null = null;

export async function getStoredFirebaseSession(
  secrets: vscode.SecretStorage
): Promise<FirebaseExtensionSession | null> {
  const raw = await secrets.get(FIREBASE_SESSION_SECRET_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<FirebaseExtensionSession>;
    if (
      typeof parsed?.uid === 'string' &&
      typeof parsed?.email === 'string' &&
      typeof parsed?.idToken === 'string' &&
      typeof parsed?.refreshToken === 'string' &&
      typeof parsed?.expiresAt === 'number'
    ) {
      return {
        uid: parsed.uid,
        email: parsed.email,
        displayName: typeof parsed.displayName === 'string' ? parsed.displayName : undefined,
        idToken: parsed.idToken,
        refreshToken: parsed.refreshToken,
        expiresAt: parsed.expiresAt,
      };
    }
  } catch {
    // Ignore malformed stored session
  }
  await secrets.delete(FIREBASE_SESSION_SECRET_KEY);
  return null;
}

export async function saveFirebaseSession(
  secrets: vscode.SecretStorage,
  session: FirebaseExtensionSession
): Promise<void> {
  await secrets.store(FIREBASE_SESSION_SECRET_KEY, JSON.stringify(session));
}

export async function clearFirebaseSession(secrets: vscode.SecretStorage): Promise<void> {
  await secrets.delete(FIREBASE_SESSION_SECRET_KEY);
}

export async function getValidFirebaseSession(
  secrets: vscode.SecretStorage,
  serverUrl: string,
  forceRefresh = false
): Promise<FirebaseExtensionSession | null> {
  const current = await getStoredFirebaseSession(secrets);
  if (!current) return null;

  if (!forceRefresh && Date.now() < current.expiresAt - REFRESH_BUFFER_MS) {
    return current;
  }

  if (inFlightRefreshPromise) {
    return inFlightRefreshPromise;
  }

  inFlightRefreshPromise = (async () => {
    try {
      const resp = await fetch(`${serverUrl}/api/vscode-extension/auth/refresh`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          refreshToken: current.refreshToken,
        }),
      });

      if (resp.status === 400 || resp.status === 401) {
        await clearFirebaseSession(secrets);
        return null;
      }
      if (!resp.ok) {
        // Return current token if still technically valid; otherwise fail cleanly
        return Date.now() < current.expiresAt ? current : null;
      }

      const data = (await resp.json()) as {
        idToken?: string;
        refreshToken?: string;
        expiresAt?: number;
      };
      if (!data?.idToken || !data?.expiresAt) {
        return Date.now() < current.expiresAt ? current : null;
      }

      const updated: FirebaseExtensionSession = {
        ...current,
        idToken: data.idToken,
        refreshToken:
          typeof data.refreshToken === 'string' && data.refreshToken
            ? data.refreshToken
            : current.refreshToken,
        expiresAt: data.expiresAt,
      };
      await saveFirebaseSession(secrets, updated);
      return updated;
    } catch {
      return Date.now() < current.expiresAt ? current : null;
    } finally {
      inFlightRefreshPromise = null;
    }
  })();

  return inFlightRefreshPromise;
}

function renderCallbackPageHtml(success: boolean, title: string, detail: string): string {
  const safeTitle = title.replace(/[<>&"]/g, '');
  const safeDetail = detail.replace(/[<>&"]/g, '');
  const accent = success ? '#14b8a6' : '#e11d48';
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle} — WesAI for VS Code</title>
  <style>
    :root { color-scheme: light dark; }
    body {
      margin: 0;
      min-height: 100vh;
      display: grid;
      place-items: center;
      font-family: system-ui, -apple-system, sans-serif;
      background: #0b0b0e;
      color: #f4f4f6;
    }
    @media (prefers-color-scheme: light) {
      body { background: #f4f5f8; color: #111827; }
      .card { background: #ffffff !important; border-color: #e5e7eb !important; }
      p { color: #4b5563 !important; }
    }
    .card {
      max-width: 420px;
      margin: 24px;
      padding: 28px;
      border-radius: 14px;
      border: 1px solid rgba(255,255,255,0.12);
      background: #141418;
      text-align: center;
    }
    .badge {
      display: inline-block;
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 600;
      color: ${accent};
      border: 1px solid ${accent};
      margin-bottom: 12px;
    }
    h1 { margin: 0 0 8px; font-size: 19px; }
    p { margin: 0; font-size: 14px; line-height: 1.5; color: #a1a1aa; }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">WesAI for VS Code</div>
    <h1>${safeTitle}</h1>
    <p>${safeDetail}</p>
  </div>
</body>
</html>`;
}

export async function signInWithGoogleLoopback(
  secrets: vscode.SecretStorage,
  serverUrl: string
): Promise<FirebaseExtensionSession> {
  const expectedState = crypto.randomBytes(24).toString('hex');

  return new Promise<FirebaseExtensionSession>((resolve, reject) => {
    let settled = false;
    let timeoutHandle: NodeJS.Timeout | undefined;
    const sockets = new Set<import('node:net').Socket>();

    const cleanup = () => {
      if (timeoutHandle) clearTimeout(timeoutHandle);
      for (const sock of sockets) {
        try {
          sock.destroy();
        } catch {
          // Ignore socket destroy error
        }
      }
      try {
        server.close();
      } catch {
        // Ignore close error
      }
    };

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    const succeed = (session: FirebaseExtensionSession) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(session);
    };

    const server = http.createServer(async (req, res) => {
      const reqUrl = req.url || '/';
      let parsed: URL;
      try {
        parsed = new URL(reqUrl, 'http://127.0.0.1');
      } catch {
        res.writeHead(400, { 'Content-Type': 'text/plain' });
        res.end('Bad request');
        return;
      }

      if (parsed.pathname !== '/callback') {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('Not found');
        return;
      }

      const code = parsed.searchParams.get('code')?.trim() || '';
      const returnedState = parsed.searchParams.get('state')?.trim() || '';

      if (!code || returnedState !== expectedState) {
        res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(
          renderCallbackPageHtml(
            false,
            'Sign-In Could Not Be Verified',
            'State mismatch or missing authorization code. Return to VS Code and try signing in again.'
          )
        );
        fail(new Error('Google sign-in callback state mismatch or missing authorization code.'));
        return;
      }

      try {
        const exchangeResp = await fetch(`${serverUrl}/api/vscode-extension/auth/exchange`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ code, state: expectedState }),
        });

        const payload = (await exchangeResp.json().catch(() => ({}))) as Partial<
          FirebaseExtensionSession & { error?: string }
        >;

        if (
          !exchangeResp.ok ||
          !payload.uid ||
          !payload.email ||
          !payload.idToken ||
          !payload.refreshToken ||
          !payload.expiresAt
        ) {
          throw new Error(
            payload?.error || `Failed to complete VS Code sign-in (${exchangeResp.status}).`
          );
        }

        const session: FirebaseExtensionSession = {
          uid: payload.uid,
          email: payload.email,
          displayName: payload.displayName,
          idToken: payload.idToken,
          refreshToken: payload.refreshToken,
          expiresAt: payload.expiresAt,
        };

        await saveFirebaseSession(secrets, session);

        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(
          renderCallbackPageHtml(
            true,
            'Connected to WesAI',
            `Signed in as ${session.email}. You can close this tab and return to VS Code.`
          )
        );
        succeed(session);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to complete sign-in.';
        res.writeHead(500, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(renderCallbackPageHtml(false, 'Connection Failed', message));
        fail(new Error(message));
      }
    });

    server.on('connection', (socket) => {
      sockets.add(socket);
      socket.on('close', () => sockets.delete(socket));
    });

    server.on('error', (err) => {
      fail(err instanceof Error ? err : new Error(String(err)));
    });

    server.listen(0, '127.0.0.1', async () => {
      try {
        const address = server.address();
        if (!address || typeof address === 'string') {
          throw new Error('Could not bind local loopback callback port.');
        }

        const localCallback = vscode.Uri.parse(`http://127.0.0.1:${address.port}/callback`);
        const externalCallback = await vscode.env.asExternalUri(localCallback);
        const authUrl = `${serverUrl}/vscode-extension?vscodeAuth=1&callback=${encodeURIComponent(
          externalCallback.toString()
        )}&state=${encodeURIComponent(expectedState)}`;

        timeoutHandle = setTimeout(() => {
          fail(new Error('Google sign-in timed out. Return to VS Code and try again.'));
        }, SIGN_IN_TIMEOUT_MS);

        const launched = await vscode.env.openExternal(vscode.Uri.parse(authUrl));
        if (!launched) {
          fail(new Error('Could not open browser for Google sign-in.'));
        }
      } catch (err) {
        fail(err instanceof Error ? err : new Error(String(err)));
      }
    });
  });
}

export async function fetchWorkspaceContextSummary(
  secrets: vscode.SecretStorage,
  serverUrl: string,
  forceRefresh = false
): Promise<WorkspaceContextSnapshot | null> {
  let session = await getValidFirebaseSession(secrets, serverUrl);
  if (!session) return null;

  const requestOnce = async (token: string) =>
    fetch(`${serverUrl}/api/vscode-extension/context${forceRefresh ? '?refresh=1' : ''}`, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

  let resp = await requestOnce(session.idToken);
  if (resp.status === 401) {
    session = await getValidFirebaseSession(secrets, serverUrl, true);
    if (!session) return null;
    resp = await requestOnce(session.idToken);
  }

  if (!resp.ok) {
    const errBody = (await resp.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody?.error || `Failed to load Firebase context (${resp.status}).`);
  }

  return (await resp.json()) as WorkspaceContextSnapshot;
}

async function fetchWithFirebaseRefresh(
  secrets: vscode.SecretStorage,
  serverUrl: string,
  pathAndQuery: string,
  init?: RequestInit
): Promise<Response | null> {
  let session = await getValidFirebaseSession(secrets, serverUrl);
  if (!session) return null;

  const send = (token: string) =>
    fetch(`${serverUrl}${pathAndQuery}`, {
      ...init,
      headers: {
        ...(init?.headers ?? {}),
        Authorization: `Bearer ${token}`,
      },
    });

  let resp = await send(session.idToken);
  if (resp.status === 401) {
    session = await getValidFirebaseSession(secrets, serverUrl, true);
    if (!session) return null;
    resp = await send(session.idToken);
  }
  return resp;
}

export async function fetchUserQuota(
  secrets: vscode.SecretStorage,
  serverUrl: string
): Promise<CloudQuotaSnapshot | null> {
  const resp = await fetchWithFirebaseRefresh(secrets, serverUrl, '/api/user/quota');
  if (!resp || !resp.ok) return null;
  const data = (await resp.json().catch(() => ({}))) as { quota?: CloudQuotaSnapshot };
  return data.quota ?? null;
}

export async function fetchCloudSessions(
  secrets: vscode.SecretStorage,
  serverUrl: string,
  limit = 20
): Promise<CloudSessionItem[]> {
  const resp = await fetchWithFirebaseRefresh(
    secrets,
    serverUrl,
    `/api/vscode-extension/sessions?limit=${encodeURIComponent(String(limit))}`
  );
  if (!resp) return [];
  if (!resp.ok) {
    const errBody = (await resp.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody?.error || `Failed to load cloud chats (${resp.status}).`);
  }
  const data = (await resp.json()) as { sessions?: CloudSessionItem[] };
  return Array.isArray(data?.sessions) ? data.sessions : [];
}

export async function fetchCloudSessionMessages(
  secrets: vscode.SecretStorage,
  serverUrl: string,
  sessionId: string
): Promise<CloudMessageItem[]> {
  const resp = await fetchWithFirebaseRefresh(
    secrets,
    serverUrl,
    `/api/vscode-extension/sessions/${encodeURIComponent(sessionId)}/messages`
  );
  if (!resp) return [];
  if (!resp.ok) {
    const errBody = (await resp.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody?.error || `Failed to load session messages (${resp.status}).`);
  }
  const data = (await resp.json()) as { messages?: CloudMessageItem[] };
  return Array.isArray(data?.messages) ? data.messages : [];
}

export async function saveCloudChatTurn(
  secrets: vscode.SecretStorage,
  serverUrl: string,
  params: {
    sessionId?: string;
    title?: string;
    mode: string;
    projectId?: string;
    userMessage: string;
    assistantMessage: string;
    timestamp?: number;
  }
): Promise<{ session: CloudSessionItem; createdSession: boolean } | null> {
  const targetSession = params.sessionId ? encodeURIComponent(params.sessionId) : 'new';
  const resp = await fetchWithFirebaseRefresh(
    secrets,
    serverUrl,
    `/api/vscode-extension/sessions/${targetSession}/turn`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        title: params.title,
        mode: params.mode,
        projectId: params.projectId,
        userMessage: params.userMessage,
        assistantMessage: params.assistantMessage,
        timestamp: params.timestamp,
      }),
    }
  );
  if (!resp) return null;
  if (!resp.ok) {
    const errBody = (await resp.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody?.error || `Failed to save chat turn (${resp.status}).`);
  }
  return (await resp.json()) as { session: CloudSessionItem; createdSession: boolean };
}

