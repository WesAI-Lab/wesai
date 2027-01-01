import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  clearRevokedApiKeyIdsForTest,
  getRevocationStatusSnapshot,
  hashApiKey,
  initializeRevocationStore,
  issueSignedAdminApiKey,
  loadRevokedLedgerFromDisk,
  markApiKeyRevoked,
  recordApiKeyUsage,
  getApiKeyLastUsedSnapshot,
  syncRevokedApiKeyIds,
  syncRevokedKeysFromFirestoreRest,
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
    markApiKeyRevoked(record.id, { persistToDisk: false });
    const revoked = verifyAdminApiKey(key, 'chat', {
      nowMs: issuedAt + 1000,
      secretOverride: TEST_SECRET,
    });
    assert.equal(revoked.valid, false);
    assert.equal(revoked.statusCode, 401);

    // Sync deduplicates and ignores malformed IDs
    clearRevokedApiKeyIdsForTest();
    assert.equal(
      syncRevokedApiKeyIds([record.id, record.id, 'bad-id'], { persistToDisk: false }),
      1
    );
  });

  it('persists revoked IDs to disk ledger, reloads on restart, and fails closed when unsynced', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wesai-revocation-'));
    const ledgerPath = path.join(tmpDir, 'revoked.json');
    try {
      const issuedAt = 1_700_000_000_000;
      const { key, record } = issueSignedAdminApiKey({
        label: 'Restart Test',
        scopes: ['openai'],
        expiry: '30d',
        createdByEmail: 'admin@example.com',
        nowMs: issuedAt,
        secretOverride: TEST_SECRET,
      });

      // Unsynced state fails closed with 503 when enforced
      const blocked = verifyAdminApiKey(key, 'openai', {
        nowMs: issuedAt + 1000,
        secretOverride: TEST_SECRET,
        enforceRevocationSync: true,
      });
      assert.equal(blocked.valid, false);
      assert.equal(blocked.statusCode, 503);

      // Persist revocation to ledger, wipe memory, reload from disk
      markApiKeyRevoked(record.id, { ledgerPath });
      clearRevokedApiKeyIdsForTest();
      const loaded = loadRevokedLedgerFromDisk(ledgerPath);
      assert.equal(loaded.loaded, true);
      assert.equal(loaded.count, 1);
      assert.equal(getRevocationStatusSnapshot().source, 'disk_ledger');

      const afterRestart = verifyAdminApiKey(key, 'openai', {
        nowMs: issuedAt + 1000,
        secretOverride: TEST_SECRET,
        enforceRevocationSync: true,
      });
      assert.equal(afterRestart.valid, false);
      assert.equal(afterRestart.statusCode, 401);

      // Firestore REST sync decodes revokedAt fields safely
      clearRevokedApiKeyIdsForTest();
      const secondId = 'ak_0123456789abcdef';
      const syncRes = await syncRevokedKeysFromFirestoreRest({
        idToken: 'fake-admin-token',
        projectId: 'proj',
        firestoreDatabaseId: 'db',
        source: 'boot_firestore',
        ledgerPath,
        fetchFn: async () =>
          new Response(
            JSON.stringify([
              {
                document: {
                  name: `projects/proj/databases/db/documents/adminApiKeys/${secondId}`,
                  fields: {
                    id: { stringValue: secondId },
                    revokedAt: { integerValue: String(issuedAt + 5000) },
                  },
                },
              },
              {
                document: {
                  name: 'projects/proj/databases/db/documents/adminApiKeys/ak_aaaaaaaaaaaaaaaa',
                  fields: {
                    id: { stringValue: 'ak_aaaaaaaaaaaaaaaa' },
                    revokedAt: { nullValue: null },
                  },
                },
              },
            ]),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          ),
      });
      assert.equal(syncRes.ok, true);
      assert.equal(syncRes.synced, 1);
      assert.equal(getRevocationStatusSnapshot().source, 'boot_firestore');

      // initializeRevocationStore loads persisted ledger when no boot token is set
      clearRevokedApiKeyIdsForTest();
      const initSnap = await initializeRevocationStore({ ledgerPath });
      assert.equal(initSnap.source, 'disk_ledger');
      assert.equal(initSnap.revokedCount, 1);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
