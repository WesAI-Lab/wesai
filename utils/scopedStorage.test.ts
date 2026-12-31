import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  SCOPED_STORAGE_KEYS,
  buildScopedStorageKey,
  clearAllAccountScopedStorage,
  readScopedStorageItem,
  removeScopedStorageItem,
  writeScopedStorageItem,
  type StorageLike,
} from './scopedStorage';

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike & {
  dump: () => Record<string, string>;
} {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => {
      store.set(key, value);
    },
    removeItem: (key) => {
      store.delete(key);
    },
    dump: () => Object.fromEntries(store.entries()),
  };
}

describe('scopedStorage', () => {
  it('requires a non-empty uid and never falls back to legacy unscoped keys', () => {
    const storage = createMemoryStorage({
      [SCOPED_STORAGE_KEYS.customInstruction]: 'Legacy global instruction',
      [SCOPED_STORAGE_KEYS.memories]: '[{"id":"old","content":"secret"}]',
      [`${SCOPED_STORAGE_KEYS.customInstruction}_userA`]: 'User A instruction',
    });

    assert.equal(buildScopedStorageKey(SCOPED_STORAGE_KEYS.customInstruction, null), null);
    assert.equal(buildScopedStorageKey(SCOPED_STORAGE_KEYS.customInstruction, '   '), null);
    assert.equal(
      readScopedStorageItem(storage, SCOPED_STORAGE_KEYS.customInstruction, null),
      null
    );
    assert.equal(
      readScopedStorageItem(storage, SCOPED_STORAGE_KEYS.customInstruction, 'userB'),
      null
    );
    assert.equal(readScopedStorageItem(storage, SCOPED_STORAGE_KEYS.memories, 'userB'), null);
    assert.equal(
      readScopedStorageItem(storage, SCOPED_STORAGE_KEYS.customInstruction, 'userA'),
      'User A instruction'
    );
  });

  it('isolates writes per uid and ignores writes when uid is missing', () => {
    const storage = createMemoryStorage();

    assert.equal(
      writeScopedStorageItem(storage, SCOPED_STORAGE_KEYS.customInstruction, undefined, 'Leak'),
      false
    );
    assert.deepEqual(storage.dump(), {});

    assert.equal(
      writeScopedStorageItem(storage, SCOPED_STORAGE_KEYS.customInstruction, 'userA', 'Alpha'),
      true
    );
    assert.equal(
      writeScopedStorageItem(storage, SCOPED_STORAGE_KEYS.customInstruction, 'userB', 'Beta'),
      true
    );

    assert.equal(
      readScopedStorageItem(storage, SCOPED_STORAGE_KEYS.customInstruction, 'userA'),
      'Alpha'
    );
    assert.equal(
      readScopedStorageItem(storage, SCOPED_STORAGE_KEYS.customInstruction, 'userB'),
      'Beta'
    );
    assert.equal(storage.getItem(SCOPED_STORAGE_KEYS.customInstruction), null);
  });

  it('clears all scoped keys for the signing-out user plus legacy unscoped keys without wiping other users', () => {
    const storage = createMemoryStorage({
      [SCOPED_STORAGE_KEYS.customInstruction]: 'legacy',
      [SCOPED_STORAGE_KEYS.memoryAutoExtract]: 'false',
      [`${SCOPED_STORAGE_KEYS.customInstruction}_userA`]: 'A instr',
      [`${SCOPED_STORAGE_KEYS.memories}_userA`]: '["A mem"]',
      [`${SCOPED_STORAGE_KEYS.projects}_userA`]: '["A proj"]',
      [`${SCOPED_STORAGE_KEYS.customSkills}_userA`]: '["A skill"]',
      [`${SCOPED_STORAGE_KEYS.workspaceRecallEnabled}_userA`]: 'false',
      [`${SCOPED_STORAGE_KEYS.customInstruction}_userB`]: 'B instr',
      [`${SCOPED_STORAGE_KEYS.memories}_userB`]: '["B mem"]',
    });

    clearAllAccountScopedStorage(storage, 'userA');

    assert.deepEqual(storage.dump(), {
      [`${SCOPED_STORAGE_KEYS.customInstruction}_userB`]: 'B instr',
      [`${SCOPED_STORAGE_KEYS.memories}_userB`]: '["B mem"]',
    });
  });

  it('removes a single scoped key with optional legacy unscoped cleanup', () => {
    const storage = createMemoryStorage({
      [SCOPED_STORAGE_KEYS.defaultSkill]: 'legacy_skill',
      [`${SCOPED_STORAGE_KEYS.defaultSkill}_userA`]: 'skill_a',
      [`${SCOPED_STORAGE_KEYS.defaultSkill}_userB`]: 'skill_b',
    });

    removeScopedStorageItem(storage, SCOPED_STORAGE_KEYS.defaultSkill, 'userA', {
      removeLegacyUnscoped: true,
    });

    assert.deepEqual(storage.dump(), {
      [`${SCOPED_STORAGE_KEYS.defaultSkill}_userB`]: 'skill_b',
    });
  });
});
