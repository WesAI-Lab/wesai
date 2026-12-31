import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeArtifactKey,
  getNextVersionNumber,
  hashArtifactContent,
  normalizeVersionContent,
  hasVersionContentChanged,
  selectMatchedArtifactVersions,
} from './artifactVersionUtils.ts';

describe('artifactVersionUtils', () => {
  it('computes deterministic, collision-resistant artifact keys', () => {
    const k1 = computeArtifactKey({
      id: 'a1',
      sessionId: 'sess-1',
      fileName: 'dashboard.html',
      title: 'Dashboard',
    });
    const k2 = computeArtifactKey({
      id: 'a1',
      sessionId: 'sess-1',
      fileName: 'dashboard.html',
      title: 'Dashboard',
    });
    const k3 = computeArtifactKey({
      id: 'a2',
      sessionId: 'sess-2',
      fileName: 'dashboard.html',
      title: 'Dashboard',
    });
    const kPunct1 = computeArtifactKey({ id: '1', sessionId: 's', title: 'my-app' });
    const kPunct2 = computeArtifactKey({ id: '2', sessionId: 's', title: 'my_app' });

    assert.equal(k1, k2);
    assert.ok(k1.startsWith('art_'));
    assert.notEqual(k1, k3);
    assert.notEqual(kPunct1, kPunct2);
  });

  it('falls back to workspace and id/html slug when optional fields are absent', () => {
    const key = computeArtifactKey({ id: 'only-id', title: '!!!' });
    assert.match(key, /^art_workspace_[0-9a-f]{8}$/);
  });

  it('computes the next integer version number safely', () => {
    assert.equal(getNextVersionNumber([]), 1);
    assert.equal(getNextVersionNumber([{ versionNumber: 1 }, { versionNumber: 3 }]), 4);
    assert.equal(
      getNextVersionNumber([
        { versionNumber: 2.9 },
        { versionNumber: Number.NaN },
        { versionNumber: Number.POSITIVE_INFINITY },
      ]),
      3
    );
  });

  it('normalizes CRLF/CR, trailing spaces/tabs, and trailing blank lines while keeping indentation', () => {
    const raw = '  <div>   \r\n\t<p>hi</p>\t\r<br>\n\n\n';
    assert.equal(normalizeVersionContent(raw), '  <div>\n\t<p>hi</p>\n<br>');
  });

  it('blocks duplicate saves when only line endings or trailing whitespace differ', () => {
    const v1 = '<!doctype html>\n<html>\n  <body>Hello</body>\n</html>\n';
    const sameWithNoise = '<!doctype html>\r\n<html>   \r\n  <body>Hello</body>\t\r\n</html>\n\n';
    const changed = '<!doctype html>\n<html>\n  <body>Updated</body>\n</html>\n';

    assert.equal(hasVersionContentChanged(sameWithNoise, v1), false);
    assert.equal(hasVersionContentChanged(changed, v1), true);
  });

  it('isolates identically named app.manifest.json artifacts across messages and instances', () => {
    const manifestA = JSON.stringify({
      entry: 'App.tsx',
      files: [{ path: 'App.tsx', content: 'export default function App(){return <div>Ninja Game</div>;}' }],
    });
    const manifestB = JSON.stringify({
      entry: 'App.tsx',
      files: [{ path: 'App.tsx', content: 'export default function App(){return <div>Budget Tracker</div>;}' }],
    });

    // Different messages within the same chat session
    const sameSessionMsg1 = computeArtifactKey({
      id: `code:app.manifest.json:m1:${manifestA.length}:${hashArtifactContent(manifestA)}`,
      sessionId: 'sess-chat-1',
      messageId: 'msg-1',
      fileName: 'app.manifest.json',
      title: 'app.manifest.json',
    });
    const sameSessionMsg2 = computeArtifactKey({
      id: `code:app.manifest.json:m2:${manifestB.length}:${hashArtifactContent(manifestB)}`,
      sessionId: 'sess-chat-1',
      messageId: 'msg-2',
      fileName: 'app.manifest.json',
      title: 'app.manifest.json',
    });

    // Without sessionId or messageId (e.g. standalone preview blocks)
    const noProvA = computeArtifactKey({
      id: `code:app.manifest.json:msg:${manifestA.length}:${hashArtifactContent(manifestA)}`,
      fileName: 'app.manifest.json',
      title: 'app.manifest.json',
    });
    const noProvB = computeArtifactKey({
      id: `code:app.manifest.json:msg:${manifestB.length}:${hashArtifactContent(manifestB)}`,
      fileName: 'app.manifest.json',
      title: 'app.manifest.json',
    });

    assert.notEqual(sameSessionMsg1, sameSessionMsg2);
    assert.notEqual(noProvA, noProvB);
    assert.notEqual(sameSessionMsg1, noProvA);
  });

  it('ignores mismatched legacy versions while preserving matching chat edit and Private Artifact histories', () => {
    const ninjaOriginal = '{"entry":"App.tsx","files":[{"path":"App.tsx","content":"Ninja v1"}]}';
    const ninjaEdited = '{"entry":"App.tsx","files":[{"path":"App.tsx","content":"Ninja v2"}]}';
    const newReactApp = '{"entry":"App.tsx","files":[{"path":"App.tsx","content":"Invoice App"}]}';

    const ninjaVersions = [
      { id: 'v2', versionNumber: 2, content: ninjaEdited },
      { id: 'v1', versionNumber: 1, content: ninjaOriginal },
    ];

    // Opening an unrelated React app rejects mismatched legacy Ninja versions
    assert.deepEqual(selectMatchedArtifactVersions(ninjaVersions, newReactApp), []);

    // Reopening the Ninja chat message (source === v1) or saved Private Artifact (source === v2) preserves history
    assert.equal(selectMatchedArtifactVersions(ninjaVersions, ninjaOriginal).length, 2);
    assert.equal(selectMatchedArtifactVersions(ninjaVersions, `${ninjaEdited}\r\n`).length, 2);
  });
});
