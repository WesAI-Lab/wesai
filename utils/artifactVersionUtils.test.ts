import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeArtifactKey,
  getNextVersionNumber,
  normalizeVersionContent,
  hasVersionContentChanged,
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
});
