import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import express from 'express';
import { createGeminiCore } from '../server/geminiCore';
import { createAuthAndQuotaService } from '../server/authAndQuota';
import { createGeminiRouter } from '../server/routes/geminiRoutes';
import { createAdminRouter } from '../server/routes/adminRoutes';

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

test('429 rate-limit fallback path switches to backup model, places primary model in cooldown, and emits SSE fallback event', async () => {
  const geminiCore = createGeminiCore();
  const authQuota = createAuthAndQuotaService();
  const attemptedModels: string[] = [];

  const mockSlot = {
    slotId: 'key-1',
    label: 'Primary Test Key',
    envVar: 'GEMINI_API_KEY',
    apiKey: 'test-key-placeholder-001',
  };

  const mockAi = {
    chats: {
      create: ({ model }: { model: string }) => ({
        sendMessageStream: async () => {
          attemptedModels.push(model);
          if (model === 'gemini-helium') {
            const quotaErr: any = new Error(
              JSON.stringify({
                error: {
                  code: 429,
                  status: 'RESOURCE_EXHAUSTED',
                  message: 'Quota exceeded for gemini-helium',
                },
              })
            );
            quotaErr.status = 429;
            throw quotaErr;
          }

          async function* backupChunks() {
            yield { text: 'Recovered via backup model' };
          }
          return backupChunks();
        },
      }),
    },
  };

  const stubGeminiCore = {
    ...geminiCore,
    getConfiguredClientBundles: () => [
      {
        slot: mockSlot,
        ai: mockAi as any,
        liveAi: mockAi as any,
        decisionsAi: mockAi as any,
      },
    ],
  };

  await withServer(
    (app) => {
      app.set('trust proxy', 1);
      app.use('/api/gemini', createGeminiRouter(stubGeminiCore, authQuota));
    },
    async (baseUrl) => {
      const resp = await fetch(`${baseUrl}/api/gemini/chat/stream`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-forwarded-for': '203.0.113.77',
        },
        body: JSON.stringify({
          newMessage: 'Test 429 fallback routing',
          mode: 'chat',
          history: [],
        }),
      });

      assert.equal(resp.status, 200);
      const rawSse = await resp.text();
      const events = rawSse
        .split('\n\n')
        .map((frame) => frame.trim())
        .filter((frame) => frame.startsWith('data:'))
        .map((frame) => JSON.parse(frame.slice(5).trim()));

      const fallbackEvent = events.find((e) => e.type === 'fallback');
      assert.ok(fallbackEvent, 'Expected an SSE fallback event after 429 on primary model');
      assert.equal(fallbackEvent.reason, 'quota_cooldown');
      assert.equal(fallbackEvent.fromModel, 'gemini-helium');
      assert.equal(fallbackEvent.toModel, 'gemini-3.5-flash-lite');

      const doneEvent = events.find((e) => e.type === 'done');
      assert.ok(doneEvent, 'Expected an SSE done event after backup model completes');
      assert.equal(doneEvent.text, 'Recovered via backup model');
      assert.ok(attemptedModels.includes('gemini-helium'));
      assert.ok(attemptedModels.includes('gemini-3.5-flash-lite'));

      const poolSnapshot = geminiCore.geminiKeyPool.getSnapshot([mockSlot]);
      assert.equal(
        poolSnapshot.activeModelCooldowns.some((c) => c.model === 'gemini-helium'),
        true
      );
      assert.equal(
        poolSnapshot.activeModelCooldowns.some((c) => c.model === 'gemini-3.5-flash-lite'),
        false
      );
      assert.ok((poolSnapshot.slots[0]?.quotaErrors429 ?? 0) >= 1);
      assert.ok((poolSnapshot.slots[0]?.successes ?? 0) >= 1);
    }
  );
});

test('share snapshot isolation rules prevent public listing, lock immutable snapshot metadata, and isolate client pointer caches per user', () => {
  const rulesText = readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  const shareMatch = rulesText.match(/match \/sharedArtifacts\/\{shareId\} \{[\s\S]*?\n    \}/);
  assert.ok(shareMatch, 'Expected sharedArtifacts security rule block in firestore.rules');
  const shareBlock = shareMatch[0];

  assert.match(shareBlock, /allow get: if isValidId\(shareId\);/);
  assert.match(shareBlock, /allow list: if isSignedIn\(\) && resource\.data\.ownerId == request\.auth\.uid;/);
  assert.match(shareBlock, /incoming\(\)\.id == existing\(\)\.id/);
  assert.match(shareBlock, /incoming\(\)\.ownerId == existing\(\)\.ownerId/);
  assert.match(shareBlock, /incoming\(\)\.createdAt == existing\(\)\.createdAt/);
  assert.match(
    shareBlock,
    /affectedKeys\(\)\.hasOnly\(\['title', 'kind', 'language', 'fileName', 'content', 'updatedAt'\]\)/
  );

  const serviceText = readFileSync(
    path.resolve(process.cwd(), 'services/sharedArtifactService.ts'),
    'utf8'
  );
  assert.match(serviceText, /'wesai_shared_artifact_'/);
  assert.match(serviceText, /`\$\{LS_PREFIX\}\$\{userId\}_\$\{artifactKey\}`/);
});

test('admin routes reject missing, malformed, and unauthorized Bearer tokens across all protected endpoints', async () => {
  const geminiCore = createGeminiCore();
  const authQuota = createAuthAndQuotaService();

  await withServer(
    (app) => {
      app.use('/api/admin', createAdminRouter(geminiCore, authQuota, process.cwd()));
    },
    async (baseUrl) => {
      const protectedEndpoints: Array<{ method: string; path: string; body?: unknown }> = [
        { method: 'GET', path: '/api/admin/access' },
        { method: 'GET', path: '/api/admin/overview' },
        { method: 'PUT', path: '/api/admin/gemini-model', body: { model: 'gemini-3.5-flash-lite' } },
        { method: 'POST', path: '/api/admin/probe-groq' },
        { method: 'GET', path: '/api/admin/api-keys/status' },
        {
          method: 'POST',
          path: '/api/admin/api-keys',
          body: { label: 'Unauthorized Key', scopes: ['chat'], expiry: '30d' },
        },
        { method: 'POST', path: '/api/admin/api-keys/ak_1234567890ab/revoke' },
        { method: 'POST', path: '/api/admin/probe-quotas' },
      ];

      for (const endpoint of protectedEndpoints) {
        // 1. Missing Authorization header
        const unauthResp = await fetch(`${baseUrl}${endpoint.path}`, {
          method: endpoint.method,
          headers: endpoint.body ? { 'Content-Type': 'application/json' } : undefined,
          body: endpoint.body ? JSON.stringify(endpoint.body) : undefined,
        });
        assert.equal(
          unauthResp.status,
          401,
          `Expected 401 for unauthenticated ${endpoint.method} ${endpoint.path}`
        );

        // 2. Malformed/forged Bearer token
        const forgedResp = await fetch(`${baseUrl}${endpoint.path}`, {
          method: endpoint.method,
          headers: {
            Authorization: 'Bearer forged.invalid.token',
            ...(endpoint.body ? { 'Content-Type': 'application/json' } : {}),
          },
          body: endpoint.body ? JSON.stringify(endpoint.body) : undefined,
        });
        assert.equal(
          forgedResp.status,
          401,
          `Expected 401 for forged Bearer token on ${endpoint.method} ${endpoint.path}`
        );
        const text = await forgedResp.text();
        assert.doesNotMatch(text, /allowlistEmails|keyPool|secretConfigured/);
      }

      // Ensure unauthorized PUT did not mutate pinned model state
      assert.equal(geminiCore.getAdminSelectedModel(), null);
    }
  );
});
