import test from 'node:test';
import assert from 'node:assert/strict';
import { createRateLimiter, createTokenIdentityCache } from './rateLimit';

async function invokeLimiter(
  limiter: ReturnType<typeof createRateLimiter>,
  ip: string,
  headers?: Record<string, string>
) {
  let status = 200;
  let passed = false;
  const responseHeaders: Record<string, string> = {};
  const res: any = {
    setHeader(name: string, value: string) {
      responseHeaders[name.toLowerCase()] = value;
    },
    status(code: number) {
      status = code;
      return this;
    },
    json() {
      return this;
    },
  };
  await limiter({ ip, headers: headers ?? {} } as any, res, () => {
    passed = true;
  });
  return { status, passed, retryAfter: responseHeaders['retry-after'] };
}

test('blocks past limit per key and resets after window with Retry-After', async () => {
  let time = 1_000;
  const limiter = createRateLimiter({ limit: 2, windowMs: 1000, now: () => time });

  const r1 = await invokeLimiter(limiter, '1.1.1.1');
  const r2 = await invokeLimiter(limiter, '1.1.1.1');
  const r3 = await invokeLimiter(limiter, '1.1.1.1');
  const rOther = await invokeLimiter(limiter, '2.2.2.2');

  assert.deepEqual(
    [r1.status, r2.status, r3.status, rOther.status],
    [200, 200, 429, 200]
  );
  assert.equal(r3.passed, false);
  assert.equal(r3.retryAfter, '1');

  time = 2_000;
  const afterReset = await invokeLimiter(limiter, '1.1.1.1');
  assert.equal(afterReset.status, 200);
  assert.equal(afterReset.passed, true);
});

test('grants verified admins full rate-limit immunity', async () => {
  let time = 0;
  const limiter = createRateLimiter({
    limit: 1,
    windowMs: 60_000,
    now: () => time,
    resolveIdentity: (req) => ({
      key: req.headers['x-role'] === 'admin' ? 'admin:owner' : `ip:${req.ip}`,
      isAdmin: req.headers['x-role'] === 'admin',
    }),
  });

  // Admin can send arbitrarily many requests without getting throttled
  for (let i = 0; i < 10; i++) {
    const res = await invokeLimiter(limiter, '9.9.9.9', { 'x-role': 'admin' });
    assert.equal(res.status, 200);
    assert.equal(res.passed, true);
  }

  // Non-admin on the exact same IP is still throttled after 1 request
  const u1 = await invokeLimiter(limiter, '9.9.9.9');
  const u2 = await invokeLimiter(limiter, '9.9.9.9');
  assert.equal(u1.status, 200);
  assert.equal(u2.status, 429);
});

test('keys signed-in users independently behind shared NAT IP', async () => {
  const limiter = createRateLimiter({
    limit: 1,
    windowMs: 60_000,
    resolveIdentity: (req) => {
      const uid = req.headers['x-uid'];
      return uid ? { key: `uid:${uid}`, isAdmin: false } : { key: `ip:${req.ip}`, isAdmin: false };
    },
  });

  const a1 = await invokeLimiter(limiter, '8.8.8.8', { 'x-uid': 'user-a' });
  const a2 = await invokeLimiter(limiter, '8.8.8.8', { 'x-uid': 'user-a' });
  const b1 = await invokeLimiter(limiter, '8.8.8.8', { 'x-uid': 'user-b' });

  assert.equal(a1.status, 200);
  assert.equal(a2.status, 429);
  assert.equal(b1.status, 200);
});

test('bounds tracked keys under distributed IP flood', async () => {
  const time = 100;
  const limiter = createRateLimiter({
    limit: 1,
    windowMs: 60_000,
    maxEntries: 100,
    now: () => time,
  });

  for (let i = 0; i < 120; i++) {
    const res = await invokeLimiter(limiter, `10.0.0.${i}`);
    assert.equal(res.status, 200);
  }
  // Oldest entry (10.0.0.0) was evicted cleanly to stay within cap
  const oldestAgain = await invokeLimiter(limiter, '10.0.0.0');
  assert.equal(oldestAgain.status, 200);
});

test('token identity cache expires and bounds entries cleanly', () => {
  const cache = createTokenIdentityCache(100, 2);
  cache.set('k1', { uid: 'u1', isAdmin: true }, 0);
  assert.deepEqual(cache.get('k1', 50), { uid: 'u1', isAdmin: true, expiresAt: 100 });
  assert.equal(cache.get('k1', 100), undefined);

  cache.set('a', { uid: 'ua', isAdmin: false }, 200);
  cache.set('b', { uid: 'ub', isAdmin: false }, 200);
  cache.set('c', { uid: 'uc', isAdmin: true }, 200);
  assert.equal(cache.get('a', 210), undefined);
  assert.equal(cache.get('c', 210)?.isAdmin, true);
});
