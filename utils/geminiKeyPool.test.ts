import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GeminiKeyPoolManager,
  decodeAttemptTarget,
  encodeAttemptTarget,
  loadGeminiKeySlotsFromEnv,
} from './geminiKeyPool';

test('loadGeminiKeySlotsFromEnv loads and deduplicates up to 5 keys across Render env vars', () => {
  const slots = loadGeminiKeySlotsFromEnv({
    GEMINI_API_KEY: 'key-alpha',
    GEMINI_API_KEY_2: 'key-beta',
    GEMINI_API_KEY_3: 'key-gamma',
    GEMINI_API_KEYS: 'key-beta, key-delta',
  });

  assert.equal(slots.length, 4);
  assert.deepEqual(
    slots.map((s) => ({ slotId: s.slotId, label: s.label, envVar: s.envVar })),
    [
      { slotId: 'key-1', label: 'Key 1', envVar: 'GEMINI_API_KEY' },
      { slotId: 'key-2', label: 'Key 2', envVar: 'GEMINI_API_KEY_2' },
      { slotId: 'key-3', label: 'Key 3', envVar: 'GEMINI_API_KEY_3' },
      { slotId: 'key-4', label: 'Key 4', envVar: 'GEMINI_API_KEYS' },
    ]
  );
});

test('GeminiKeyPoolManager rotates healthy keys, isolates 429 cooldowns, and auto-recovers after reset', () => {
  let now = 1_000_000;
  const pool = new GeminiKeyPoolManager({
    now: () => now,
    quotaCooldownMs: 60_000,
    authCooldownMs: 300_000,
  });

  const slots = loadGeminiKeySlotsFromEnv({
    GEMINI_API_KEY: 'secret-key-one',
    GEMINI_API_KEY_2: 'secret-key-two',
    GEMINI_API_KEY_3: 'secret-key-three',
  });
  const models = ['gemini-helium', 'gemini-3.5-flash-lite'];

  // Initial round-robin starts on Key 1 for gemini-helium
  const firstPlan = pool.planAttempts(slots, models);
  assert.equal(firstPlan[0].slot.slotId, 'key-1');
  assert.equal(firstPlan[0].model, 'gemini-helium');
  assert.equal(firstPlan[0].inCooldown, false);

  // Key 1 hits 429 on gemini-helium -> pool skips (key-1, gemini-helium) and prioritizes healthy keys on gemini-helium
  pool.recordFailure({
    slotId: 'key-1',
    model: 'gemini-helium',
    isQuotaError: true,
    errorSummary: '429 RESOURCE_EXHAUSTED',
  });

  const secondPlan = pool.planAttempts(slots, models);
  assert.equal(secondPlan[0].model, 'gemini-helium');
  assert.notEqual(secondPlan[0].slot.slotId, 'key-1');
  const firstKey1HeliumIdx = secondPlan.findIndex(
    (a) => a.slot.slotId === 'key-1' && a.model === 'gemini-helium'
  );
  // Cooled-down (key-1, gemini-helium) is deferred to the end after ready fallback attempts
  assert.equal(firstKey1HeliumIdx, secondPlan.length - 1);
  assert.equal(secondPlan[firstKey1HeliumIdx].inCooldown, true);

  // If all keys hit 429 on gemini-helium, plan immediately skips to ready gemini-3.5-flash-lite first
  pool.recordFailure({ slotId: 'key-2', model: 'gemini-helium', isQuotaError: true });
  pool.recordFailure({ slotId: 'key-3', model: 'gemini-helium', isQuotaError: true });

  const fallbackPlan = pool.planAttempts(slots, models);
  assert.equal(fallbackPlan[0].model, 'gemini-3.5-flash-lite');
  assert.equal(fallbackPlan[0].inCooldown, false);

  // Snapshot never leaks raw API keys and reports active cooldowns
  const snapDuringCooldown = pool.getSnapshot(slots);
  const serialized = JSON.stringify(snapDuringCooldown);
  assert.equal(serialized.includes('secret-key-one'), false);
  assert.equal(serialized.includes('secret-key-two'), false);
  assert.equal(serialized.includes('secret-key-three'), false);
  assert.equal(snapDuringCooldown.configuredCount, 3);
  assert.equal(snapDuringCooldown.readyCount, 0);
  assert.equal(snapDuringCooldown.activeModelCooldowns[0].model, 'gemini-helium');

  // Advance clock past 60s cooldown -> Key 1..3 + gemini-helium automatically recover
  now += 61_000;
  const recoveredPlan = pool.planAttempts(slots, models);
  assert.equal(recoveredPlan[0].model, 'gemini-helium');
  assert.equal(recoveredPlan[0].inCooldown, false);

  const snapAfterRecovery = pool.getSnapshot(slots);
  assert.equal(snapAfterRecovery.readyCount, 3);
  assert.equal(snapAfterRecovery.activeModelCooldowns.length, 0);
});

test('GeminiKeyPoolManager cools down auth/billing failing keys and encodes/decodes targets cleanly', () => {
  let now = 2_000_000;
  const pool = new GeminiKeyPoolManager({ now: () => now, authCooldownMs: 300_000 });
  const slots = loadGeminiKeySlotsFromEnv({
    GEMINI_API_KEY: 'bad-key',
    GEMINI_API_KEY_2: 'good-key',
  });

  pool.recordFailure({
    slotId: 'key-1',
    model: 'gemini-helium',
    isAuthOrBillingError: true,
    errorSummary: 'API_KEY_INVALID',
  });

  const best = pool.pickBestSlot(slots, 'gemini-helium');
  assert.equal(best?.slotId, 'key-2');

  const encoded = encodeAttemptTarget('key-2', 'gemini-3.5-flash-lite');
  assert.deepEqual(decodeAttemptTarget(encoded), {
    slotId: 'key-2',
    model: 'gemini-3.5-flash-lite',
  });
});

test('GeminiKeyPoolManager escalates consecutive 429 cooldowns, honors cooldownMs hints, and resets on success', () => {
  let now = 5_000_000;
  const pool = new GeminiKeyPoolManager({ now: () => now, quotaCooldownMs: 60_000 });
  const slots = loadGeminiKeySlotsFromEnv({ GEMINI_API_KEY: 'key-one' });

  // 1st 429 -> 60s
  pool.recordFailure({ slotId: 'key-1', model: 'gemini-helium', isQuotaError: true });
  assert.equal(pool.getSnapshot(slots).activeModelCooldowns[0].cooldownRemainingSec, 60);

  // 2nd consecutive 429 -> 120s
  pool.recordFailure({ slotId: 'key-1', model: 'gemini-helium', isQuotaError: true });
  assert.equal(pool.getSnapshot(slots).activeModelCooldowns[0].cooldownRemainingSec, 120);

  // Explicit hint (e.g. RetryInfo 25s) overrides default escalation
  pool.recordFailure({
    slotId: 'key-1',
    model: 'gemini-helium',
    isQuotaError: true,
    cooldownMs: 25_000,
  });
  assert.equal(pool.getSnapshot(slots).activeModelCooldowns[0].cooldownRemainingSec, 25);

  // Success resets consecutive streak back to 60s
  pool.recordSuccess('key-1', 'gemini-helium');
  pool.recordFailure({ slotId: 'key-1', model: 'gemini-helium', isQuotaError: true });
  assert.equal(pool.getSnapshot(slots).activeModelCooldowns[0].cooldownRemainingSec, 60);
});
