import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {
  applyArtifactStorageMutation,
  buildStorageSeedScript,
  clearArtifactStorage,
  hasArtifactStorageData,
  isValidStorageBridgeMessage,
  readArtifactStorageSnapshot,
} from './artifactStorageBridge';
import {
  clearManifestSrcDocCache,
  getManifestSrcDocCacheSize,
} from './reactSandboxUtils';
import { buildArtifactSrcDoc, SAFE_STORAGE_SHIM_BODY } from './sandboxUtils';

function createFakeBackend(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
}

describe('artifactStorageBridge', () => {
  it('validates bridge messages and isolates persisted data per artifact key', () => {
    assert.equal(isValidStorageBridgeMessage({ type: 'WESAI_STORAGE_SET', key: 'k', value: 'v' }), true);
    assert.equal(isValidStorageBridgeMessage({ type: 'WESAI_STORAGE_REMOVE', key: 'k' }), true);
    assert.equal(isValidStorageBridgeMessage({ type: 'WESAI_STORAGE_CLEAR' }), true);
    assert.equal(isValidStorageBridgeMessage({ type: 'WESAI_STORAGE_SET', key: '', value: 'v' }), false);
    assert.equal(isValidStorageBridgeMessage({ type: 'WESAI_STORAGE_SET', key: 'k', value: 123 }), false);
    assert.equal(isValidStorageBridgeMessage({ type: 'OTHER' }), false);

    const backend = createFakeBackend();
    assert.equal(hasArtifactStorageData('art_a', backend), false);

    assert.equal(
      applyArtifactStorageMutation('art_a', { type: 'WESAI_STORAGE_SET', key: 'tasks', value: '[1,2]' }, backend),
      true
    );
    assert.equal(
      applyArtifactStorageMutation('art_b', { type: 'WESAI_STORAGE_SET', key: 'tasks', value: '[9]' }, backend),
      true
    );

    assert.deepEqual(readArtifactStorageSnapshot('art_a', backend), { tasks: '[1,2]' });
    assert.deepEqual(readArtifactStorageSnapshot('art_b', backend), { tasks: '[9]' });
    assert.equal(hasArtifactStorageData('art_a', backend), true);

    applyArtifactStorageMutation('art_a', { type: 'WESAI_STORAGE_REMOVE', key: 'tasks' }, backend);
    assert.equal(hasArtifactStorageData('art_a', backend), false);
    assert.deepEqual(readArtifactStorageSnapshot('art_b', backend), { tasks: '[9]' });

    clearArtifactStorage('art_b', backend);
    assert.equal(hasArtifactStorageData('art_b', backend), false);
  });

  it('isolates persisted data across user accounts and guest sessions for the same artifact key', () => {
    const backend = createFakeBackend();

    assert.equal(
      applyArtifactStorageMutation('shared_art', { type: 'WESAI_STORAGE_SET', key: 'mode', value: 'user-a' }, { backend, userId: 'uid_a' }),
      true
    );
    assert.equal(
      applyArtifactStorageMutation('shared_art', { type: 'WESAI_STORAGE_SET', key: 'mode', value: 'user-b' }, { backend, userId: 'uid_b' }),
      true
    );
    assert.equal(
      applyArtifactStorageMutation('shared_art', { type: 'WESAI_STORAGE_SET', key: 'mode', value: 'guest' }, { backend, userId: null }),
      true
    );

    assert.deepEqual(readArtifactStorageSnapshot('shared_art', { backend, userId: 'uid_a' }), { mode: 'user-a' });
    assert.deepEqual(readArtifactStorageSnapshot('shared_art', { backend, userId: 'uid_b' }), { mode: 'user-b' });
    assert.deepEqual(readArtifactStorageSnapshot('shared_art', { backend }), { mode: 'guest' });

    clearArtifactStorage('shared_art', { backend, userId: 'uid_a' });
    assert.equal(hasArtifactStorageData('shared_art', { backend, userId: 'uid_a' }), false);
    assert.equal(hasArtifactStorageData('shared_art', { backend, userId: 'uid_b' }), true);
    assert.equal(hasArtifactStorageData('shared_art', { backend }), true);
  });

  it('seeds localStorage synchronously and forwards mutations via postMessage when bridged', () => {
    const posted: unknown[] = [];
    const mockParent = {
      postMessage(payload: unknown) {
        posted.push(payload);
      },
    };
    const mockWindow: Record<string, unknown> = {
      parent: mockParent,
      __WESAI_STORAGE_SEED__: { theme: 'dark', note: 'hello' },
      __WESAI_STORAGE_BRIDGED__: true,
    };
    Object.defineProperty(mockWindow, 'localStorage', {
      configurable: true,
      get() {
        throw new Error('Blocked');
      },
    });

    vm.runInNewContext(SAFE_STORAGE_SHIM_BODY, { window: mockWindow, Object });
    const ls = mockWindow.localStorage as Storage;
    assert.equal(ls.getItem('theme'), 'dark');
    assert.equal(ls.getItem('note'), 'hello');

    ls.setItem('count', '3');
    ls.removeItem('note');
    ls.clear();

    assert.deepEqual(JSON.parse(JSON.stringify(posted)), [
      { type: 'WESAI_STORAGE_SET', key: 'count', value: '3' },
      { type: 'WESAI_STORAGE_REMOVE', key: 'note' },
      { type: 'WESAI_STORAGE_CLEAR' },
    ]);

    const seedScript = buildStorageSeedScript({ x: '</script><script>alert(1)</script>' });
    assert.equal(seedScript.includes('</script><script>alert'), false);
    assert.ok(seedScript.includes('__WESAI_STORAGE_SEED__'));
  });

  it('caches compiled multi-file manifest srcDoc across different storage seeds and keeps importmap first', () => {
    clearManifestSrcDocCache();
    assert.equal(getManifestSrcDocCacheSize(), 0);

    const manifestJson = JSON.stringify({
      entry: 'App.tsx',
      files: [
        { path: 'App.tsx', content: `import React from 'react'; export default function App() { return <div>Hi</div>; }` },
      ],
    });

    const doc1 = buildArtifactSrcDoc(manifestJson, 'json', 'app.manifest.json', {
      scriptsEnabled: true,
      theme: 'dark',
      storageBridgeEnabled: true,
      storageSeed: { tasks: '["a"]' },
    });
    assert.equal(getManifestSrcDocCacheSize(), 1);

    const doc2 = buildArtifactSrcDoc(manifestJson, 'json', 'app.manifest.json', {
      scriptsEnabled: true,
      theme: 'dark',
      storageBridgeEnabled: true,
      storageSeed: { tasks: '["a","b"]' },
    });
    // Still 1 cached compiled bundle even though seed data changed!
    assert.equal(getManifestSrcDocCacheSize(), 1);
    assert.ok(doc1.includes('\\"a\\"'));
    assert.ok(doc2.includes('\\"a\\",\\"b\\"'));
    assert.equal(doc2.indexOf('<script type="importmap">'), doc2.indexOf('<script'));
    assert.ok(doc2.indexOf('__WESAI_STORAGE_SEED__') < doc2.indexOf('<script type="module">'));
  });
});
