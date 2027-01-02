import { timingSafeEqual } from 'node:crypto';
import express from 'express';
import { resolvePublicAppUrl } from '../config';
import { extractBearerToken, type AuthAndQuotaService } from '../authAndQuota';
import {
  AuthRefreshError,
  createVscodeAuthHandoffStore,
  refreshFirebaseIdTokenWithApiKey,
} from '../../utils/vscodeAuthHandoff';
import { isValidAuthState } from '../../utils/vscodeAuthUrl';
import { verifyFirebaseIdToken } from '../../utils/firebaseTokenVerifier';
import {
  FirestoreUserContextError,
  fetchUserFirestoreWorkspaceContext,
  readFirebaseRuntimeConfig,
} from '../../utils/userFirestoreContext';
import {
  isValidFirestoreDocId,
  listUserFirestoreSessionMessages,
  listUserFirestoreSessions,
  saveUserFirestoreChatTurn,
} from '../../utils/userFirestoreSessions';
import {
  buildExtensionBundleZip,
  collectExtensionBundleFiles,
} from '../../utils/vscodeExtensionBundle';
import { looksLikeAdminApiKey } from '../../utils/adminApiKeyUtils';

function safeTimingEqual(a: string, b: string): boolean {
  const aBuf = Buffer.from(a, 'utf8');
  const bBuf = Buffer.from(b, 'utf8');
  if (aBuf.length !== bBuf.length) return false;
  return timingSafeEqual(aBuf, bBuf);
}

/**
 * Prevents crafted bundle/download links from embedding an attacker-controlled serverUrl
 * that would exfiltrate Firebase tokens or editor context when installed.
 */
export function resolveAllowedExtensionServerUrl(
  rawRequested: unknown,
  defaultOrigin: string
): string {
  const candidate = typeof rawRequested === 'string' ? rawRequested.trim() : '';
  if (!candidate) return defaultOrigin;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return defaultOrigin;
    }
    const candidateOrigin = `${parsed.protocol}//${parsed.host}`;
    const hostname = parsed.hostname.toLowerCase();
    if (hostname === 'localhost' || hostname === '127.0.0.1') {
      return candidateOrigin;
    }
    if (defaultOrigin) {
      const def = new URL(defaultOrigin);
      if (parsed.origin.toLowerCase() === def.origin.toLowerCase()) {
        return candidateOrigin;
      }
    }
    return defaultOrigin;
  } catch {
    return defaultOrigin;
  }
}

export function createVscodeRouter(
  authQuota: AuthAndQuotaService,
  projectRootDir: string
): express.Router {
  const router = express.Router();
  const vscodeAuthHandoffStore = createVscodeAuthHandoffStore();
  const { resolveRequestIdentity, userQuotaStore, quotaSync } = authQuota;

  router.get('/bundle', (req, res) => {
    try {
      const defaultOrigin = resolvePublicAppUrl(req);
      const safeServerUrl = resolveAllowedExtensionServerUrl(
        req.query.serverUrl,
        defaultOrigin
      );
      const bundle = collectExtensionBundleFiles(projectRootDir, safeServerUrl);
      res.status(200).json({
        name: bundle.name,
        version: bundle.version,
        archiveName: 'wesai-vscode-extension.zip',
        serverUrl: bundle.serverUrl,
        files: bundle.files,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to read extension starter bundle.',
      });
    }
  });

  router.post('/auth/handoff', async (req, res) => {
    const idToken = extractBearerToken(req);
    if (!idToken || looksLikeAdminApiKey(idToken)) {
      res.status(401).json({ error: 'Sign in with Google/Firebase first.' });
      return;
    }

    const refreshToken =
      typeof req.body?.refreshToken === 'string' ? req.body.refreshToken.trim() : '';
    const state = typeof req.body?.state === 'string' ? req.body.state.trim() : '';

    if (!refreshToken || refreshToken.length > 4096) {
      res.status(400).json({ error: 'Missing or invalid Firebase refresh token.' });
      return;
    }
    if (!isValidAuthState(state)) {
      res.status(400).json({ error: 'Missing or invalid VS Code auth state parameter.' });
      return;
    }

    try {
      const claims = await verifyFirebaseIdToken(idToken);
      const expiresAt =
        typeof claims.exp === 'number' ? claims.exp * 1000 : Date.now() + 3_600_000;
      const { code, codeExpiresAt } = vscodeAuthHandoffStore.issue({
        uid: claims.uid,
        email: claims.email,
        displayName: claims.name,
        idToken,
        refreshToken,
        expiresAt,
        state,
      });
      res.status(200).json({ code, codeExpiresAt });
    } catch (err) {
      res.status(401).json({
        error: err instanceof Error ? err.message : 'Unable to verify Firebase session.',
      });
    }
  });

  // Require matching auth state on exchange using constant-time comparison
  router.post('/auth/exchange', (req, res) => {
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    const state = typeof req.body?.state === 'string' ? req.body.state.trim() : '';
    if (!code) {
      res.status(400).json({ error: 'Authorization code is required.' });
      return;
    }
    if (!isValidAuthState(state)) {
      res.status(400).json({ error: 'Authorization state parameter is required.' });
      return;
    }

    const record = vscodeAuthHandoffStore.consume(code);
    if (!record) {
      res.status(400).json({
        error: 'Authorization code is invalid or expired. Please start Google sign-in again.',
      });
      return;
    }
    if (!safeTimingEqual(record.state, state)) {
      res.status(400).json({ error: 'Authorization state mismatch.' });
      return;
    }

    res.status(200).json({
      uid: record.uid,
      email: record.email,
      displayName: record.displayName,
      idToken: record.idToken,
      refreshToken: record.refreshToken,
      expiresAt: record.expiresAt,
    });
  });

  router.post('/auth/refresh', async (req, res) => {
    const refreshToken =
      typeof req.body?.refreshToken === 'string' ? req.body.refreshToken.trim() : '';
    try {
      const { apiKey } = readFirebaseRuntimeConfig();
      const refreshed = await refreshFirebaseIdTokenWithApiKey({
        refreshToken,
        apiKey,
      });
      res.status(200).json(refreshed);
    } catch (err) {
      if (err instanceof AuthRefreshError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Failed to refresh Firebase session.',
      });
    }
  });

  router.get('/context', async (req, res) => {
    const idToken = extractBearerToken(req);
    if (!idToken || looksLikeAdminApiKey(idToken)) {
      res.status(401).json({
        error: 'Firebase authentication required to read saved projects and memories.',
      });
      return;
    }

    try {
      const claims = await verifyFirebaseIdToken(idToken);
      const fbConfig = readFirebaseRuntimeConfig();
      const workspaceCtx = await fetchUserFirestoreWorkspaceContext({
        idToken,
        uid: claims.uid,
        projectId: fbConfig.projectId,
        firestoreDatabaseId: fbConfig.firestoreDatabaseId,
        forceRefresh: req.query.refresh === '1',
      });

      const rateIdentity = await resolveRequestIdentity(req);
      await quotaSync.ensureHydrated(rateIdentity);
      const quota = userQuotaStore.peek(rateIdentity);

      res.status(200).json({
        user: {
          uid: claims.uid,
          email: claims.email,
          displayName: workspaceCtx.displayName || claims.name || claims.email,
        },
        projects: workspaceCtx.projects.map((p) => ({
          id: p.id,
          name: p.name,
          description: p.description,
          color: p.color,
          presetTags: p.presetTags,
          updatedAt: p.updatedAt,
        })),
        memoryCount: workspaceCtx.memories.length,
        memoryEnabled: workspaceCtx.memoryEnabled,
        hasMemorySummary: Boolean(workspaceCtx.memorySummary),
        hasProfileInstruction: Boolean(workspaceCtx.customInstruction),
        fetchedAt: workspaceCtx.fetchedAt,
        quota,
      });
    } catch (err) {
      if (err instanceof FirestoreUserContextError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(401).json({
        error: err instanceof Error ? err.message : 'Could not verify Firebase session.',
      });
    }
  });

  router.get('/sessions', async (req, res) => {
    const idToken = extractBearerToken(req);
    if (!idToken || looksLikeAdminApiKey(idToken)) {
      res.status(401).json({
        error: 'Firebase authentication required to read cloud chat sessions.',
      });
      return;
    }

    try {
      const claims = await verifyFirebaseIdToken(idToken);
      const fbConfig = readFirebaseRuntimeConfig();
      const rawLimit =
        typeof req.query.limit === 'string' ? Number.parseInt(req.query.limit, 10) : 25;
      const sessions = await listUserFirestoreSessions({
        idToken,
        uid: claims.uid,
        projectId: fbConfig.projectId,
        firestoreDatabaseId: fbConfig.firestoreDatabaseId,
        limit: Number.isFinite(rawLimit) ? rawLimit : 25,
      });
      res.status(200).json({ sessions });
    } catch (err) {
      if (err instanceof FirestoreUserContextError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(401).json({
        error: err instanceof Error ? err.message : 'Could not verify Firebase session.',
      });
    }
  });

  router.get('/sessions/:sessionId/messages', async (req, res) => {
    const idToken = extractBearerToken(req);
    if (!idToken || looksLikeAdminApiKey(idToken)) {
      res.status(401).json({
        error: 'Firebase authentication required to read cloud chat messages.',
      });
      return;
    }

    const sessionId = typeof req.params.sessionId === 'string' ? req.params.sessionId.trim() : '';
    if (!isValidFirestoreDocId(sessionId)) {
      res.status(400).json({ error: 'Invalid session ID.' });
      return;
    }

    try {
      const claims = await verifyFirebaseIdToken(idToken);
      const fbConfig = readFirebaseRuntimeConfig();
      const messages = await listUserFirestoreSessionMessages({
        idToken,
        uid: claims.uid,
        sessionId,
        projectId: fbConfig.projectId,
        firestoreDatabaseId: fbConfig.firestoreDatabaseId,
      });
      res.status(200).json({ sessionId, messages });
    } catch (err) {
      if (err instanceof FirestoreUserContextError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(401).json({
        error: err instanceof Error ? err.message : 'Could not verify Firebase session.',
      });
    }
  });

  router.post('/sessions/:sessionId/turn', async (req, res) => {
    const idToken = extractBearerToken(req);
    if (!idToken || looksLikeAdminApiKey(idToken)) {
      res.status(401).json({
        error: 'Firebase authentication required to save VS Code chat history.',
      });
      return;
    }

    const rawSessionId = typeof req.params.sessionId === 'string' ? req.params.sessionId.trim() : '';
    const sessionId = rawSessionId && rawSessionId !== 'new' ? rawSessionId : undefined;
    if (sessionId && !isValidFirestoreDocId(sessionId)) {
      res.status(400).json({ error: 'Invalid session ID.' });
      return;
    }

    const userMessage =
      typeof req.body?.userMessage === 'string' ? req.body.userMessage.trim() : '';
    const assistantMessage =
      typeof req.body?.assistantMessage === 'string' ? req.body.assistantMessage.trim() : '';

    if (!userMessage || !assistantMessage) {
      res.status(400).json({ error: 'Both userMessage and assistantMessage are required.' });
      return;
    }

    try {
      const claims = await verifyFirebaseIdToken(idToken);
      const fbConfig = readFirebaseRuntimeConfig();
      const result = await saveUserFirestoreChatTurn({
        idToken,
        uid: claims.uid,
        projectId: fbConfig.projectId,
        firestoreDatabaseId: fbConfig.firestoreDatabaseId,
        sessionId,
        title: typeof req.body?.title === 'string' ? req.body.title : undefined,
        mode: req.body?.mode,
        projectIdValue:
          typeof req.body?.projectId === 'string' ? req.body.projectId.trim() : undefined,
        userMessage,
        assistantMessage,
        timestamp: typeof req.body?.timestamp === 'number' ? req.body.timestamp : undefined,
      });
      res.status(200).json(result);
    } catch (err) {
      if (err instanceof FirestoreUserContextError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(401).json({
        error: err instanceof Error ? err.message : 'Could not verify Firebase session.',
      });
    }
  });

  router.get('/download', (req, res) => {
    try {
      const defaultOrigin = resolvePublicAppUrl(req);
      const safeServerUrl = resolveAllowedExtensionServerUrl(
        req.query.serverUrl,
        defaultOrigin
      );
      const { archive } = buildExtensionBundleZip(projectRootDir, safeServerUrl);
      res
        .status(200)
        .set({
          'Content-Type': 'application/zip',
          'Content-Disposition': 'attachment; filename="wesai-vscode-extension.zip"',
          'Content-Length': String(archive.length),
          'Cache-Control': 'no-store',
        })
        .send(archive);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to build VS Code extension archive.',
      });
    }
  });

  return router;
}
