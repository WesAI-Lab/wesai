import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  clearRevokedApiKeyIdsForTest,
  hashApiKey,
  issueSignedAdminApiKey,
  markApiKeyRevoked,
  recordApiKeyUsage,
  getApiKeyLastUsedSnapshot,
  syncRevokedApiKeyIds,
  verifyAdminApiKey,
} from './adminApiKeyServer';
import {
  deriveApiKeyStatus,
  formatApiKeyMask,
  looksLikeAdminApiKey,
  normalizeApiKeyScopes,
  validateApiKeyLabel,
} from './adminApiKeyUtils';

const TEST_SECRET = 'test-signing-secret-0123456789abcdef';

describe('adminApiKeyUtils & adminApiKeyServer', () => {
  beforeEach(() => {
    clearRevokedApiKeyIdsForTest();
  });

  it('validates labels, normalizes scopes, masks keys, and derives status', () => {
    assert.deepEqual(validateApiKeyLabel('  VS Code   Laptop  '), {
      valid: true,
      label: 'VS Code Laptop',
    });
    assert.equal(validateApiKeyLabel('   ').valid, false);
    assert.equal(validateApiKeyLabel('a'.repeat(65)).valid, false);

    assert.deepEqual(normalizeApiKeyScopes(['chat', 'invalid', 'mcp', 'chat']), ['chat', 'mcp']);
    assert.equal(looksLikeAdminApiKey('wesai_sk_abc.def'), true);
    assert.equal(looksLikeAdminApiKey('eyJhbGciOiJSUzI1NiJ9'), false);
    assert.equal(formatApiKeyMask('wesai_sk_payload.sig1234'), 'wesai_sk_••••1234');

    const now = 1_700_000_000_000;
    assert.equal(deriveApiKeyStatus({ revokedAt: null, expiresAt: null }, now), 'active');
    assert.equal(deriveApiKeyStatus({ revokedAt: null, expiresAt: now - 1 }, now), 'expired');
    assert.equal(deriveApiKeyStatus({ revokedAt: now, expiresAt: null }, now), 'revoked');
  });

  it('issues, verifies, rejects tampering, enforces scopes and expiry, and blocks revoked keys', () => {
    const issuedAt = 1_700_000_000_000;
    const { key, record } = issueSignedAdminApiKey({
      label: 'VS Code',
      scopes: ['chat', 'mcp'],
      expiry: '30d',
      createdByEmail: 'Admin@Example.com',
      nowMs: issuedAt,
      secretOverride: TEST_SECRET,
    });

    assert.ok(key.startsWith('wesai_sk_'));
    assert.equal(record.keyHash, hashApiKey(key));
    assert.equal(record.createdByEmail, 'admin@example.com');
    assert.match(record.keyHash, /^[a-f0-9]{64}$/);
    assert.match(record.id, /^ak_[a-f0-9]{18}$/);
    assert.equal(record.prefix.includes('.'), false);

    // Valid scope checks
    const okChat = verifyAdminApiKey(key, 'chat', {
      nowMs: issuedAt + 1000,
      secretOverride: TEST_SECRET,
    });
    assert.equal(okChat.valid, true);
    assert.equal(okChat.keyId, record.id);

    // Missing scope returns 403
    const deniedOpenAi = verifyAdminApiKey(key, 'openai', {
      nowMs: issuedAt + 1000,
      secretOverride: TEST_SECRET,
    });
    assert.equal(deniedOpenAi.valid, false);
    assert.equal(deniedOpenAi.statusCode, 403);

    // Tampered signature returns 401
    const tampered = `${key.slice(0, -1)}${key.endsWith('a') ? 'b' : 'a'}`;
    assert.equal(
      verifyAdminApiKey(tampered, 'chat', { nowMs: issuedAt + 1000, secretOverride: TEST_SECRET }).valid,
      false
    );

    // Expired key returns 401
    const expired = verifyAdminApiKey(key, 'chat', {
      nowMs: issuedAt + 31 * 24 * 60 * 60 * 1000,
      secretOverride: TEST_SECRET,
    });
    assert.equal(expired.valid, false);
    assert.equal(expired.statusCode, 401);

    // Usage tracking
    recordApiKeyUsage(record.id, issuedAt + 5000);
    assert.equal(getApiKeyLastUsedSnapshot()[record.id], issuedAt + 5000);

    // Revocation blocks immediately
    markApiKeyRevoked(record.id);
    const revoked = verifyAdminApiKey(key, 'chat', {
      nowMs: issuedAt + 1000,
      secretOverride: TEST_SECRET,
    });
    assert.equal(revoked.valid, false);
    assert.equal(revoked.statusCode, 401);

    // Sync deduplicates and ignores malformed IDs
    clearRevokedApiKeyIdsForTest();
    assert.equal(syncRevokedApiKeyIds([record.id, record.id, 'bad-id']), 1);
  });
});
