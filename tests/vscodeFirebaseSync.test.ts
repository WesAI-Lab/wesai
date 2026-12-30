import test from 'node:test';
import assert from 'node:assert/strict';
import { isValidAuthState, validateLoopbackCallbackUrl } from '../utils/vscodeAuthUrl';
import {
  AuthRefreshError,
  createVscodeAuthHandoffStore,
  refreshFirebaseIdTokenWithApiKey,
} from '../utils/vscodeAuthHandoff';
import {
  buildWorkspacePromptInjections,
  clearUserFirestoreContextCache,
  fetchUserFirestoreWorkspaceContext,
} from '../utils/userFirestoreContext';

test('validateLoopbackCallbackUrl accepts only strict loopback HTTP /callback URLs', () => {
  const validUrls = [
    'http://127.0.0.1:54321/callback',
    'http://localhost:31337/callback',
    'http://[::1]:4000/callback',
  ];
  for (const url of validUrls) {
    const parsed = validateLoopbackCallbackUrl(url);
    assert.ok(parsed, `Expected ${url} to be valid`);
  }

  const invalidUrls = [
    '',
    'https://127.0.0.1:54321/callback',
    'http://evil.com:54321/callback',
    'http://127.0.0.1.evil.com:54321/callback',
    'http://127.0.0.1:54321/other',
    'http://127.0.0.1/callback',
    'http://user:pass@127.0.0.1:54321/callback',
    'javascript:alert(1)',
  ];
  for (const url of invalidUrls) {
    assert.equal(validateLoopbackCallbackUrl(url), null, `Expected ${url} to be rejected`);
  }
});

test('isValidAuthState enforces safe length and character set', () => {
  assert.equal(isValidAuthState('a1b2c3d4e5f6g7h8i9j0'), true);
  assert.equal(isValidAuthState('state_with-dashes_123456'), true);
  assert.equal(isValidAuthState('short'), false);
  assert.equal(isValidAuthState('invalid state with spaces 123456'), false);
  assert.equal(isValidAuthState(null), false);
});

test('createVscodeAuthHandoffStore issues single-use codes and expires stale records', () => {
  let currentTime = 1_000_000;
  const store = createVscodeAuthHandoffStore({
    ttlMs: 60_000,
    now: () => currentTime,
  });

  const { code } = store.issue({
    uid: 'user-123',
    email: 'dev@example.com',
    displayName: 'Dev User',
    idToken: 'id-tok-1',
    refreshToken: 'ref-tok-1',
    expiresAt: currentTime + 3_600_000,
    state: 'state_abcdefghijklmnop',
  });

  assert.equal(store.size(), 1);
  const firstConsume = store.consume(code);
  assert.ok(firstConsume);
  assert.equal(firstConsume.uid, 'user-123');
  assert.equal(store.consume(code), null, 'Handoff code must be single-use');

  const { code: expiredCode } = store.issue({
    uid: 'user-456',
    email: 'dev2@example.com',
    idToken: 'id-tok-2',
    refreshToken: 'ref-tok-2',
    expiresAt: currentTime + 3_600_000,
    state: 'state_qrstuvwxyz123456',
  });
  currentTime += 61_000;
  assert.equal(store.consume(expiredCode), null, 'Expired handoff code must be rejected');
});

test('refreshFirebaseIdTokenWithApiKey rotates tokens and maps expired refresh errors to 401', async () => {
  let capturedUrl = '';
  const successResult = await refreshFirebaseIdTokenWithApiKey({
    refreshToken: 'refresh-old',
    apiKey: 'web-api-key',
    fetchFn: async (url) => {
      capturedUrl = String(url);
      return new Response(
        JSON.stringify({
          id_token: 'new-id-token',
          refresh_token: 'refresh-new',
          expires_in: '3600',
          user_id: 'uid-abc',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    },
  });

  assert.ok(capturedUrl.includes('securetoken.googleapis.com/v1/token?key=web-api-key'));
  assert.equal(successResult.idToken, 'new-id-token');
  assert.equal(successResult.refreshToken, 'refresh-new');
  assert.equal(successResult.uid, 'uid-abc');

  await assert.rejects(
    () =>
      refreshFirebaseIdTokenWithApiKey({
        refreshToken: 'refresh-revoked',
        apiKey: 'web-api-key',
        fetchFn: async () =>
          new Response(JSON.stringify({ error: { message: 'INVALID_REFRESH_TOKEN' } }), {
            status: 400,
            headers: { 'Content-Type': 'application/json' },
          }),
      }),
    (err: unknown) => err instanceof AuthRefreshError && err.statusCode === 401
  );
});

test('fetchUserFirestoreWorkspaceContext enforces userId == uid queries and handles 404 profile', async () => {
  clearUserFirestoreContextCache();
  const seenRequests: Array<{ url: string; auth: string | null; body: any }> = [];

  const mockFetch: typeof fetch = async (url, init) => {
    const urlStr = String(url);
    const auth =
      init?.headers && !Array.isArray(init.headers)
        ? ((init.headers as Record<string, string>).Authorization ?? null)
        : null;
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : null;
    seenRequests.push({ url: urlStr, auth, body });

    if (urlStr.endsWith('/documents/users/uid-test')) {
      return new Response('Not Found', { status: 404 });
    }

    if (urlStr.endsWith(':runQuery') && body?.structuredQuery?.from?.[0]?.collectionId === 'projects') {
      return new Response(
        JSON.stringify([
          {
            document: {
              name: 'projects/p/databases/d/documents/users/uid-test/projects/proj-1',
              fields: {
                name: { stringValue: 'WesAI Extension' },
                description: { stringValue: 'VS Code sidebar client' },
                instructions: { stringValue: 'Prefer TypeScript strict types' },
                presetTags: { arrayValue: { values: [{ stringValue: 'vscode' }] } },
                updatedAt: { integerValue: '100' },
              },
            },
          },
          {
            document: {
              name: 'projects/p/databases/d/documents/users/uid-test/projects/proj-2',
              fields: {
                name: { stringValue: 'Mobile App' },
                description: { stringValue: 'React Native client' },
                updatedAt: { integerValue: '200' },
              },
            },
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (urlStr.endsWith(':runQuery') && body?.structuredQuery?.from?.[0]?.collectionId === 'memories') {
      return new Response(
        JSON.stringify([
          {
            document: {
              name: 'projects/p/databases/d/documents/users/uid-test/memories/mem-1',
              fields: {
                content: { stringValue: 'Extension avoids innerHTML for CSP safety.' },
                contextTags: { arrayValue: { values: [{ stringValue: 'vscode' }] } },
                updatedAt: { integerValue: '150' },
              },
            },
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    return new Response('Unexpected URL', { status: 500 });
  };

  const ctx = await fetchUserFirestoreWorkspaceContext({
    idToken: 'fb-id-token',
    uid: 'uid-test',
    projectId: 'proj-gcp',
    firestoreDatabaseId: 'db-main',
    forceRefresh: true,
    fetchFn: mockFetch,
  });

  assert.equal(ctx.uid, 'uid-test');
  assert.equal(ctx.memoryEnabled, true);
  assert.equal(ctx.projects.length, 2);
  assert.equal(ctx.projects[0].id, 'proj-2', 'Projects should sort descending by updatedAt');
  assert.equal(ctx.memories.length, 1);

  const queryBodies = seenRequests
    .filter((r) => r.url.endsWith(':runQuery'))
    .map((r) => r.body.structuredQuery);
  assert.equal(queryBodies.length, 2);
  for (const q of queryBodies) {
    assert.equal(q.where.fieldFilter.field.fieldPath, 'userId');
    assert.equal(q.where.fieldFilter.op, 'EQUAL');
    assert.equal(q.where.fieldFilter.value.stringValue, 'uid-test');
  }

  const scoped = buildWorkspacePromptInjections(ctx, {
    selectedProjectId: 'proj-1',
    messageQuery: 'sidebar CSP',
  });
  assert.equal(scoped.selectedProject?.id, 'proj-1');
  assert.ok(scoped.projectContext?.includes('Active Project: WesAI Extension'));
  assert.ok(scoped.memoryContext?.includes('Extension avoids innerHTML'));

  const pausedInjections = buildWorkspacePromptInjections(
    { ...ctx, memoryEnabled: false },
    { messageQuery: 'sidebar' }
  );
  assert.equal(pausedInjections.memoryContext, undefined, 'Must honor memoryEnabled = false');
  clearUserFirestoreContextCache();
});
