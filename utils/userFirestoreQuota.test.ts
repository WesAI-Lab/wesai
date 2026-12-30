import test from 'node:test';
import assert from 'node:assert/strict';
import { createUserQuotaStore } from './userQuota';
import {
  buildUserDailyQuotaCommitWrites,
  clampQuotaUsage,
  createQuotaPersistenceCoordinator,
  fetchUserDailyQuota,
  upsertUserDailyQuota,
} from './userFirestoreQuota';

test('clampQuotaUsage floors integers and clamps negatives and huge overflows', () => {
  assert.deepEqual(
    clampQuotaUsage({ chatRequests: -4, imageRequests: 2.9, tokens: 999_999_999 }),
    { chatRequests: 0, imageRequests: 2, tokens: 50_000_000 }
  );
  assert.deepEqual(
    clampQuotaUsage({ chatRequests: Number.NaN, imageRequests: Infinity, tokens: 1200.5 }),
    { chatRequests: 0, imageRequests: 0, tokens: 1200 }
  );
});

test('buildUserDailyQuotaCommitWrites builds valid create and patch Firestore commit payloads', () => {
  const createWrites = buildUserDailyQuotaCommitWrites({
    projectId: 'proj-1',
    firestoreDatabaseId: 'db-1',
    uid: 'user_123',
    dateKey: '2026-12-30',
    usage: { chatRequests: 3, imageRequests: 1, tokens: 4500 },
    isCreate: true,
  });

  assert.equal(createWrites.length, 1);
  assert.deepEqual(createWrites[0].currentDocument, { exists: false });
  assert.deepEqual(createWrites[0].updateTransforms, [
    { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
    { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
  ]);
  const createFields = (createWrites[0].update as any).fields;
  assert.deepEqual(createFields.dateKey, { stringValue: '2026-12-30' });
  assert.deepEqual(createFields.userId, { stringValue: 'user_123' });
  assert.deepEqual(createFields.chatRequests, { integerValue: '3' });
  assert.deepEqual(createFields.imageRequests, { integerValue: '1' });
  assert.deepEqual(createFields.tokens, { integerValue: '4500' });

  const patchWrites = buildUserDailyQuotaCommitWrites({
    projectId: 'proj-1',
    firestoreDatabaseId: 'db-1',
    uid: 'user_123',
    dateKey: '2026-12-30',
    usage: { chatRequests: 4, imageRequests: 1, tokens: 5200 },
    isCreate: false,
  });
  assert.deepEqual(patchWrites[0].currentDocument, { exists: true });
  assert.deepEqual(patchWrites[0].updateMask, {
    fieldPaths: ['chatRequests', 'imageRequests', 'tokens'],
  });
  assert.deepEqual(patchWrites[0].updateTransforms, [
    { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
  ]);

  assert.throws(() =>
    buildUserDailyQuotaCommitWrites({
      projectId: 'proj-1',
      firestoreDatabaseId: 'db-1',
      uid: 'bad/uid',
      dateKey: '2026-12-30',
      usage: { chatRequests: 1, imageRequests: 0, tokens: 0 },
      isCreate: true,
    })
  );
  assert.throws(() =>
    buildUserDailyQuotaCommitWrites({
      projectId: 'proj-1',
      firestoreDatabaseId: 'db-1',
      uid: 'user_123',
      dateKey: 'not-a-date',
      usage: { chatRequests: 1, imageRequests: 0, tokens: 0 },
      isCreate: true,
    })
  );
});

test('fetchUserDailyQuota and upsertUserDailyQuota handle 404, existing docs, and create/update race recovery', async () => {
  const calls: Array<{ url: string; method: string; body?: any }> = [];
  let remoteDoc: { chatRequests: number; imageRequests: number; tokens: number } | null = null;
  let forceFirstConflict = false;

  const mockFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method || 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ url, method, body });

    if (method === 'GET') {
      if (!remoteDoc) {
        return new Response('{}', { status: 404 });
      }
      return new Response(
        JSON.stringify({
          fields: {
            chatRequests: { integerValue: String(remoteDoc.chatRequests) },
            imageRequests: { integerValue: String(remoteDoc.imageRequests) },
            tokens: { integerValue: String(remoteDoc.tokens) },
          },
        }),
        { status: 200 }
      );
    }

    if (method === 'POST' && url.endsWith(':commit')) {
      if (forceFirstConflict) {
        forceFirstConflict = false;
        remoteDoc = { chatRequests: 5, imageRequests: 2, tokens: 9000 };
        return new Response('conflict', { status: 409 });
      }
      const f = body.writes[0].update.fields;
      remoteDoc = {
        chatRequests: Number(f.chatRequests.integerValue),
        imageRequests: Number(f.imageRequests.integerValue),
        tokens: Number(f.tokens.integerValue),
      };
      return new Response('{}', { status: 200 });
    }

    return new Response('unexpected', { status: 500 });
  }) as typeof fetch;

  const missing = await fetchUserDailyQuota({
    idToken: 'tok-1',
    uid: 'alice',
    dateKey: '2026-12-30',
    projectId: 'p',
    firestoreDatabaseId: 'd',
    fetchFn: mockFetch,
  });
  assert.equal(missing.exists, false);
  assert.deepEqual(missing.usage, { chatRequests: 0, imageRequests: 0, tokens: 0 });

  // Simulate another instance already writing higher counts before our create lands
  forceFirstConflict = true;
  const result = await upsertUserDailyQuota({
    idToken: 'tok-1',
    uid: 'alice',
    dateKey: '2026-12-30',
    projectId: 'p',
    firestoreDatabaseId: 'd',
    usage: { chatRequests: 2, imageRequests: 1, tokens: 1200 },
    knownExists: false,
    fetchFn: mockFetch,
  });
  assert.equal(result.ok, true);
  assert.equal(result.exists, true);
  assert.deepEqual(result.remoteUsage, { chatRequests: 5, imageRequests: 2, tokens: 9000 });
  assert.deepEqual(remoteDoc, { chatRequests: 5, imageRequests: 2, tokens: 9000 });
});

test('createQuotaPersistenceCoordinator hydrates once across concurrent calls, persists turns, and degrades safely on network errors', async () => {
  let getCount = 0;
  let commitCount = 0;
  let stored = { chatRequests: 4, imageRequests: 1, tokens: 1500 };

  const mockFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method || 'GET';
    if (method === 'GET') {
      getCount += 1;
      await new Promise((r) => setTimeout(r, 15));
      return new Response(
        JSON.stringify({
          fields: {
            chatRequests: { integerValue: String(stored.chatRequests) },
            imageRequests: { integerValue: String(stored.imageRequests) },
            tokens: { integerValue: String(stored.tokens) },
          },
        }),
        { status: 200 }
      );
    }
    if (method === 'POST' && url.endsWith(':commit')) {
      commitCount += 1;
      const body = JSON.parse(String(init?.body));
      const f = body.writes[0].update.fields;
      stored = {
        chatRequests: Number(f.chatRequests.integerValue),
        imageRequests: Number(f.imageRequests.integerValue),
        tokens: Number(f.tokens.integerValue),
      };
      return new Response('{}', { status: 200 });
    }
    return new Response('err', { status: 500 });
  }) as typeof fetch;

  const store = createUserQuotaStore({
    now: () => Date.UTC(2026, 11, 30, 12, 0, 0),
    limits: { chatRequests: 50, imageRequests: 10, tokens: 100_000 },
  });
  const coordinator = createQuotaPersistenceCoordinator({
    quotaStore: store,
    readConfig: () => ({ projectId: 'proj', firestoreDatabaseId: 'db', apiKey: 'k' }),
    fetchFn: mockFetch,
    debounceMs: 0,
  });

  const user = { key: 'uid:alice', uid: 'alice', bearerToken: 'token-a', isAdmin: false };
  await Promise.all([coordinator.ensureHydrated(user), coordinator.ensureHydrated(user)]);
  assert.equal(getCount, 1);

  const afterHydrate = store.peek(user);
  assert.equal(afterHydrate.usage.chatRequests, 4);
  assert.equal(afterHydrate.usage.imageRequests, 1);
  assert.equal(afterHydrate.usage.tokens, 1500);
  assert.equal(afterHydrate.persisted, true);

  store.checkAndConsume(user, 'chat');
  coordinator.recordTokensAndPersist(user, 500);
  await coordinator.flushNow(user);
  assert.ok(commitCount >= 1);
  assert.deepEqual(stored, { chatRequests: 5, imageRequests: 1, tokens: 2000 });

  // Network hiccup degrades cleanly without throwing
  const warnings: string[] = [];
  const failingCoordinator = createQuotaPersistenceCoordinator({
    quotaStore: createUserQuotaStore({ now: () => Date.UTC(2026, 11, 30, 12, 0, 0) }),
    readConfig: () => ({ projectId: 'proj', firestoreDatabaseId: 'db', apiKey: 'k' }),
    fetchFn: (async () => {
      throw new Error('network down');
    }) as typeof fetch,
    onWarning: (msg) => warnings.push(msg),
  });
  await failingCoordinator.ensureHydrated(user);
  assert.equal(warnings.length, 1);
});
