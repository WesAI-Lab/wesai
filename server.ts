import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import {
  applySecurityHeaders,
  getServerConfig,
  loadServerEnv,
} from './server/config';
import { createGeminiCore } from './server/geminiCore';
import { createAuthAndQuotaService } from './server/authAndQuota';
import { createGeminiRouter } from './server/routes/geminiRoutes';
import { createJobRouter } from './server/routes/jobRoutes';
import { createAdminRouter } from './server/routes/adminRoutes';
import { createCompatRoutes } from './server/routes/compatRoutes';
import { createVscodeRouter } from './server/routes/vscodeRoutes';
import { attachLiveWebSocketServer } from './server/liveWs';
import {
  createGlobalErrorHandler,
  mountSeoAndSpaRoutes,
} from './server/spaRoutes';
import { loadGeminiKeySlotsFromEnv } from './utils/geminiKeyPool';
import { applyQuotaHeaders } from './utils/userQuota';
import { resolveServerRedirect } from './utils/redirectUtils';
import {
  createRequestLoggerMiddleware,
  redactStringSecrets,
} from './utils/requestLogger';
import { initializeRevocationStore } from './utils/adminApiKeyServer';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load local development secrets before reading any environment-backed config.
loadServerEnv();

const { port: PORT, host: HOST, isProduction } = getServerConfig();

const geminiCore = createGeminiCore();
const authQuota = createAuthAndQuotaService();
const { rateLimiters, resolveRequestIdentity, userQuotaStore, quotaSync } = authQuota;

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(applySecurityHeaders(isProduction));
app.use(createRequestLoggerMiddleware());

// Tiered pre-body-parser rate limits
app.post('/api/gemini/image', rateLimiters.image);
app.post('/api/gemini/chat/stream', rateLimiters.chatStream);
app.use('/api/gemini', rateLimiters.geminiHelper);
app.post('/api/jobs', rateLimiters.job);
app.use('/api/jobs', rateLimiters.geminiHelper);
app.use('/api/vscode-extension/auth', rateLimiters.vscodeAuth);
app.get('/api/vscode-extension/context', rateLimiters.geminiHelper);
app.use('/api/vscode-extension/sessions', rateLimiters.geminiHelper);
app.use('/v1', rateLimiters.openaiCompat);
app.post('/api/mcp', rateLimiters.mcp);
app.use(express.json({ limit: '50mb' }));

// Read current caller's daily quota usage (hydrated from Firestore for signed-in users)
app.get('/api/user/quota', async (req, res) => {
  const identity = await resolveRequestIdentity(req);
  await quotaSync.ensureHydrated(identity);
  const snapshot = userQuotaStore.peek(identity);
  applyQuotaHeaders(res, snapshot, 'chat');
  res.setHeader('Cache-Control', 'no-store');
  res.json({ quota: snapshot });
});

// Platform health check (configuration state only; zero paid Gemini requests)
app.get('/healthz', (_req, res) => {
  res.json({
    status: 'ok',
    geminiConfigured: loadGeminiKeySlotsFromEnv(process.env).length > 0,
  });
});

// Canonical HTTPS / apex-vs-www / trailing-slash / legacy alias redirects
app.use((req, res, next) => {
  const decision = resolveServerRedirect({
    isProduction,
    method: req.method,
    originalUrl: req.originalUrl || req.url || '/',
    pathname: req.path || '/',
    protocol: req.protocol,
    host: req.headers.host,
    forwardedProto:
      typeof req.headers['x-forwarded-proto'] === 'string'
        ? req.headers['x-forwarded-proto']
        : undefined,
    forwardedHost:
      typeof req.headers['x-forwarded-host'] === 'string'
        ? req.headers['x-forwarded-host']
        : undefined,
    appUrl: process.env.APP_URL,
  });

  if (decision) {
    res.redirect(decision.status, decision.location);
    return;
  }
  next();
});

// Domain API Routers
app.use('/api/gemini', createGeminiRouter(geminiCore, authQuota));
app.use('/api/jobs', createJobRouter(geminiCore, authQuota));
app.use('/api/admin', createAdminRouter(geminiCore, authQuota, __dirname));

const { openaiRouter, mcpHandler } = createCompatRoutes(geminiCore, authQuota);
app.use('/v1', openaiRouter);
app.post('/api/mcp', mcpHandler);

app.use('/api/vscode-extension', createVscodeRouter(authQuota, __dirname));

async function startServer() {
  if (loadGeminiKeySlotsFromEnv(process.env).length === 0) {
    console.warn(
      JSON.stringify({
        ts: new Date().toISOString(),
        level: 'warn',
        event: 'gemini_api_key_missing',
        message:
          'GEMINI_API_KEY is not configured; Gemini API routes will return an error until it is set.',
      })
    );
  }

  const revocationStatus = await initializeRevocationStore();
  if (revocationStatus.failClosedActive) {
    console.warn(
      JSON.stringify({
        ts: new Date().toISOString(),
        level: 'warn',
        event: 'api_key_revocation_unsynced',
        message:
          'WESAI_API_KEY_SECRET is set but no revocation ledger or WESAI_FIRESTORE_SYNC_TOKEN was loaded at startup; signed API keys will fail closed (503) until synced via Admin -> API Keys.',
      })
    );
  }

  const httpServer = http.createServer(app);
  attachLiveWebSocketServer(httpServer, geminiCore);
  await mountSeoAndSpaRoutes(app, { isProduction, projectRootDir: __dirname });
  app.use(createGlobalErrorHandler(isProduction));

  httpServer.listen(PORT, HOST, () => {
    console.log(
      JSON.stringify({
        ts: new Date().toISOString(),
        level: 'info',
        event: 'server_started',
        host: HOST,
        port: PORT,
        nodeEnv: process.env.NODE_ENV || 'development',
      })
    );
  });
}

startServer().catch((err) => {
  console.error(
    JSON.stringify({
      ts: new Date().toISOString(),
      level: 'error',
      event: 'server_start_failed',
      error: redactStringSecrets(String(err?.message || err)),
    })
  );
  process.exit(1);
});
