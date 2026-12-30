import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createUserQuotaStore,
  DEFAULT_USER_QUOTA_LIMITS,
  loadUserQuotaLimitsFromEnv,
} from './userQuota';

test('loadUserQuotaLimitsFromEnv uses defaults and clamps invalid overrides safely', () => {
  assert.deepEqual(loadUserQuotaLimitsFromEnv({}), DEFAULT_USER_QUOTA_LIMITS);
  assert.deepEqual(
    loadUserQuotaLimitsFromEnv({
      USER_DAILY_CHAT_LIMIT: '250',
      USER_DAILY_IMAGE_LIMIT: '10',
      USER_DAILY_TOKEN_LIMIT: '900000',
    }),
    { chatRequests: 250, imageRequests: 10, tokens: 900_000 }
  );
  assert.deepEqual(
    loadUserQuotaLimitsFromEnv({
      USER_DAILY_CHAT_LIMIT: '-5',
      USER_DAILY_IMAGE_LIMIT: 'not-a-number',
      USER_DAILY_TOKEN_LIMIT: '50',
    }),
    DEFAULT_USER_QUOTA_LIMITS
  );
});

test('userQuotaStore enforces chat, image, and token limits and resets cleanly at UTC midnight', () => {
  let currentMs = Date.UTC(2026, 11, 30, 23, 50, 0);
  const store = createUserQuotaStore({
    now: () => currentMs,
    limits: { chatRequests: 2, imageRequests: 1, tokens: 100 },
  });

  const user = { key: 'uid:user-1', isAdmin: false };
  const admin = { key: 'uid:admin-1', isAdmin: true };

  // 2 chat calls allowed, 3rd blocked
  assert.equal(store.checkAndConsume(user, 'chat').allowed, true);
  const second = store.checkAndConsume(user, 'chat');
  assert.equal(second.allowed, true);
  assert.equal(second.snapshot.remaining.chatRequests, 0);

  const third = store.checkAndConsume(user, 'chat');
  assert.equal(third.allowed, false);
  assert.equal(third.exceededKind, 'chat');
  assert.equal(third.snapshot.secondsUntilReset, 600);

  // Image quota separate from chat quota
  assert.equal(store.checkAndConsume(user, 'image').allowed, true);
  const secondImage = store.checkAndConsume(user, 'image');
  assert.equal(secondImage.allowed, false);
  assert.equal(secondImage.exceededKind, 'image');

  // Admin usage is tracked without blocking
  for (let i = 0; i < 5; i++) {
    const res = store.checkAndConsume(admin, 'chat');
    assert.equal(res.allowed, true);
    assert.equal(res.snapshot.unlimited, true);
    assert.equal(res.snapshot.remaining.chatRequests, null);
  }
  assert.equal(store.peek(admin).usage.chatRequests, 5);

  // Advance past 00:00 UTC -> resets all daily usage for non-admin user
  currentMs = Date.UTC(2026, 11, 31, 0, 1, 0);
  const nextDayPeek = store.peek(user);
  assert.equal(nextDayPeek.dateKey, '2026-12-31');
  assert.equal(nextDayPeek.usage.chatRequests, 0);

  // Reaching token budget blocks subsequent chat and image calls
  store.recordTokens(user, 120);
  const tokenBlocked = store.checkAndConsume(user, 'chat');
  assert.equal(tokenBlocked.allowed, false);
  assert.equal(tokenBlocked.exceededKind, 'tokens');
});

test('hydrateUsage merges persisted counts monotonically and marks snapshots persisted', () => {
  const fixedNow = Date.UTC(2026, 11, 30, 10, 0, 0);
  const store = createUserQuotaStore({
    now: () => fixedNow,
    limits: { chatRequests: 20, imageRequests: 5, tokens: 10_000 },
  });
  const user = { key: 'uid:alice', isAdmin: false };

  store.checkAndConsume(user, 'chat');
  const hydrated = store.hydrateUsage(
    user,
    { chatRequests: 8, imageRequests: 2, tokens: 4200 },
    { dateKey: '2026-12-30', persisted: true }
  );
  assert.equal(hydrated.persisted, true);
  assert.equal(hydrated.usage.chatRequests, 8);
  assert.equal(hydrated.usage.imageRequests, 2);
  assert.equal(hydrated.usage.tokens, 4200);

  // Lower or stale hydration never wipes higher in-memory usage
  const lower = store.hydrateUsage(
    user,
    { chatRequests: 2, imageRequests: 0, tokens: 500 },
    { dateKey: '2026-12-30', persisted: true }
  );
  assert.equal(lower.usage.chatRequests, 8);
  assert.equal(lower.usage.imageRequests, 2);
  assert.equal(lower.usage.tokens, 4200);

  const stale = store.hydrateUsage(
    user,
    { chatRequests: 19, imageRequests: 5, tokens: 9999 },
    { dateKey: '2026-12-29', persisted: true }
  );
  assert.equal(stale.usage.chatRequests, 8);
});

