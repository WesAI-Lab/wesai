import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import { applySecurityHeaders, resolvePublicAppUrl } from '../server/config';
import { createGeminiCore } from '../server/geminiCore';
import { createAuthAndQuotaService } from '../server/authAndQuota';
import { createGeminiRouter } from '../server/routes/geminiRoutes';
import { createJobRouter } from '../server/routes/jobRoutes';
import {
  createVscodeRouter,
  resolveAllowedExtensionServerUrl,
} from '../server/routes/vscodeRoutes';

async function withServer(
  setup: (app: express.Express) => void,
  fn: (baseUrl: string) => Promise<void>
) {
  const app = express();
  app.use(express.json());
  setup(app);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

test('resolveAllowedExtensionServerUrl blocks attacker origins and allows own origin or localhost', () => {
  const own = 'https://wesai.onrender.com';
  assert.equal(resolveAllowedExtensionServerUrl('', own), own);
  assert.equal(resolveAllowedExtensionServerUrl('https://evil.example/steal', own), own);
  assert.equal(resolveAllowedExtensionServerUrl('javascript:alert(1)', own), own);
  assert.equal(resolveAllowedExtensionServerUrl('https://wesai.onrender.com/path', own), own);
  assert.equal(
    resolveAllowedExtensionServerUrl('http://localhost:3000/api', own),
    'http://localhost:3000'
  );
  assert.equal(
    resolveAllowedExtensionServerUrl('http://127.0.0.1:4173', own),
    'http://127.0.0.1:4173'
  );
});

test('resolvePublicAppUrl ignores malformed forwarded headers and applySecurityHeaders sets hardened defaults without X-Frame-Options', async () => {
  const req = {
    protocol: 'https',
    headers: {
      'x-forwarded-proto': 'javascript',
      'x-forwarded-host': 'evil.com\r\nInjected: yes',
      host: 'localhost:3000',
    },
  } as unknown as express.Request;
  const origAppUrl = process.env.APP_URL;
  delete process.env.APP_URL;
  try {
    assert.equal(resolvePublicAppUrl(req), '');
  } finally {
    if (origAppUrl !== undefined) process.env.APP_URL = origAppUrl;
  }

  await withServer(
    (app) => {
      app.use(applySecurityHeaders(true));
      app.get('/ping', (_req, res) => res.json({ ok: true }));
    },
    async (baseUrl) => {
      const resp = await fetch(`${baseUrl}/ping`, {
        headers: { 'x-forwarded-proto': 'https' },
      });
      assert.equal(resp.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(resp.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
      assert.equal(resp.headers.get('x-frame-options'), null);
      assert.match(resp.headers.get('strict-transport-security') || '', /max-age=31536000/);
    }
  );
});

test('background job GET and cancel enforce owner-only isolation', async () => {
  const geminiCore = createGeminiCore();
  const authQuota = createAuthAndQuotaService();
  // Create two distinct simulated IP owners using trusted x-forwarded-for with trust proxy enabled
  await withServer(
    (app) => {
      app.set('trust proxy', 1);
      app.use('/api/jobs', createJobRouter(geminiCore, authQuota));
    },
    async (baseUrl) => {
      const createResp = await fetch(`${baseUrl}/api/jobs`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-forwarded-for': '203.0.113.10',
        },
        body: JSON.stringify({
          title: 'Private report',
          prompt: 'Summarize confidential notes',
          preset: 'research-brief',
          delayMs: 60_000,
        }),
      });
      assert.equal(createResp.status, 202);
      const { job } = (await createResp.json()) as { job: { id: string } };
      assert.ok(job.id);

      // Different caller cannot read or cancel Alice's job
      const foreignGet = await fetch(`${baseUrl}/api/jobs/${job.id}`, {
        headers: { 'x-forwarded-for': '203.0.113.99' },
      });
      assert.equal(foreignGet.status, 404);

      const foreignCancel = await fetch(`${baseUrl}/api/jobs/${job.id}/cancel`, {
        method: 'POST',
        headers: { 'x-forwarded-for': '203.0.113.99' },
      });
      assert.equal(foreignCancel.status, 404);

      // Owner can read and cancel their own job
      const ownerGet = await fetch(`${baseUrl}/api/jobs/${job.id}`, {
        headers: { 'x-forwarded-for': '203.0.113.10' },
      });
      assert.equal(ownerGet.status, 200);

      const ownerCancel = await fetch(`${baseUrl}/api/jobs/${job.id}/cancel`, {
        method: 'POST',
        headers: { 'x-forwarded-for': '203.0.113.10' },
      });
      assert.equal(ownerCancel.status, 200);
      const cancelled = (await ownerCancel.json()) as { job: { status: string } };
      assert.equal(cancelled.job.status, 'cancelled');
    }
  );
});

test('vscode auth exchange requires a valid state parameter', async () => {
  const authQuota = createAuthAndQuotaService();
  await withServer(
    (app) => {
      app.use('/api/vscode-extension', createVscodeRouter(authQuota, process.cwd()));
    },
    async (baseUrl) => {
      const resp = await fetch(`${baseUrl}/api/vscode-extension/auth/exchange`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: 'a'.repeat(48) }),
      });
      assert.equal(resp.status, 400);
      const body = (await resp.json()) as { error: string };
      assert.match(body.error, /state/i);
    }
  );
});

test('gemini helper endpoints (/title, /memory/extract, /skills/route) enforce daily quota limits', async () => {
  const geminiCore = createGeminiCore();
  const authQuota = createAuthAndQuotaService();
  // Exhaust the IP quota bucket directly before hitting the routes
  const ipIdentity = { key: 'ip:203.0.113.55', isAdmin: false };
  const chatLimit = authQuota.userQuotaStore.getLimits().chatRequests;
  authQuota.userQuotaStore.hydrateUsage(ipIdentity, { chatRequests: chatLimit });

  await withServer(
    (app) => {
      app.set('trust proxy', 1);
      app.use('/api/gemini', createGeminiRouter(geminiCore, authQuota));
    },
    async (baseUrl) => {
      const headers = {
        'Content-Type': 'application/json',
        'x-forwarded-for': '203.0.113.55',
      };

      const titleResp = await fetch(`${baseUrl}/api/gemini/title`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ userMessage: 'Plan my sprint backlog' }),
      });
      assert.equal(titleResp.status, 429);
      assert.equal(titleResp.headers.get('x-quota-remaining'), '0');

      const extractResp = await fetch(`${baseUrl}/api/gemini/memory/extract`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          userMessage: 'I prefer TypeScript with Vite and Tailwind CSS.',
          assistantMessage: 'Got it, I will remember your stack.',
        }),
      });
      assert.equal(extractResp.status, 429);

      const routeResp = await fetch(`${baseUrl}/api/gemini/skills/route`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          prompt: 'Write a unit test for this hook',
          candidates: [
            { id: 'coder', name: 'Coder', description: 'Helps write code' },
          ],
        }),
      });
      assert.equal(routeResp.status, 429);
    }
  );
});
