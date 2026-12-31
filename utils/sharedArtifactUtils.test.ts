import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildShareUrl,
  isShareableArtifactKind,
  isValidShareId,
  MAX_SHARED_CONTENT_LEN,
  MAX_SHARED_TITLE_LEN,
  parseShareIdFromPathname,
  sanitizeSharedArtifactInput,
} from './sharedArtifactUtils';

describe('sharedArtifactUtils', () => {
  it('validates share IDs against Firestore ID constraints', () => {
    assert.equal(isValidShareId('sh_1234-abcd_XYZ'), true);
    assert.equal(isValidShareId(''), false);
    assert.equal(isValidShareId('bad/id'), false);
    assert.equal(isValidShareId('bad$id'), false);
    assert.equal(isValidShareId('a'.repeat(129)), false);
  });

  it('parses share IDs from /share/:id pathnames cleanly', () => {
    assert.equal(parseShareIdFromPathname('/share/sh_abc-123'), 'sh_abc-123');
    assert.equal(parseShareIdFromPathname('/share/sh_abc-123/'), 'sh_abc-123');
    assert.equal(parseShareIdFromPathname('/share/'), null);
    assert.equal(parseShareIdFromPathname('/share/a/b'), null);
    assert.equal(parseShareIdFromPathname('/share/bad%20id'), null);
    assert.equal(parseShareIdFromPathname('/privacy'), null);
  });

  it('builds canonical share URLs and rejects invalid IDs', () => {
    assert.equal(
      buildShareUrl('https://example.com/', 'sh_test-1'),
      'https://example.com/share/sh_test-1'
    );
    assert.throws(() => buildShareUrl('https://example.com', '../escape'));
  });

  it('allows only supported shareable artifact kinds', () => {
    for (const kind of ['html', 'svg', 'markdown', 'csv', 'code']) {
      assert.equal(isShareableArtifactKind(kind), true);
    }
    assert.equal(isShareableArtifactKind('pdf'), false);
    assert.equal(isShareableArtifactKind('unknown'), false);
  });

  it('sanitizes and bounds shared artifact payloads', () => {
    const clean = sanitizeSharedArtifactInput({
      title: 'T'.repeat(250),
      kind: 'html',
      language: 'html',
      fileName: '  dashboard.html  ',
      content: '<h1>Hello</h1>',
    });
    assert.equal(clean.title.length, MAX_SHARED_TITLE_LEN);
    assert.equal(clean.fileName, 'dashboard.html');
    assert.equal(clean.content, '<h1>Hello</h1>');

    assert.throws(() =>
      sanitizeSharedArtifactInput({ kind: 'pdf', content: 'data:application/pdf;base64,...' })
    );
    assert.throws(() =>
      sanitizeSharedArtifactInput({ kind: 'html', content: '   ' })
    );
    assert.throws(() =>
      sanitizeSharedArtifactInput({
        kind: 'html',
        content: 'x'.repeat(MAX_SHARED_CONTENT_LEN + 1),
      })
    );
  });

  it('applies safe fallbacks for missing optional metadata and ignores query/hash on share URL parsing', () => {
    const defaults = sanitizeSharedArtifactInput({
      title: '   ',
      kind: 'markdown',
      language: '',
      fileName: 'a'.repeat(200),
      content: '# Summary',
    });
    assert.equal(defaults.title, 'Shared Artifact');
    assert.equal(defaults.language, 'markdown');
    assert.equal(defaults.fileName?.length, 160);

    assert.equal(parseShareIdFromPathname('/share/sh_valid-99'), 'sh_valid-99');
    assert.equal(parseShareIdFromPathname('/share/sh_../escape'), null);
    assert.equal(isValidShareId('sh_abc.123'), false);
  });

  it('produces an isolated snapshot decoupled from later source draft mutations', () => {
    const liveDraft = {
      title: 'Original Snapshot',
      kind: 'html',
      language: 'html',
      fileName: 'index.html',
      content: '<div>Snapshot v1</div>',
      sessionId: 'private-session-123',
      ownerEmail: 'secret@example.com',
    } as Record<string, string>;

    const snapshot = sanitizeSharedArtifactInput(liveDraft);

    // Mutate live workspace draft after snapshot capture
    liveDraft.title = 'Edited Private Title';
    liveDraft.content = '<div>Private Edit</div>';

    assert.equal(snapshot.title, 'Original Snapshot');
    assert.equal(snapshot.content, '<div>Snapshot v1</div>');
    assert.equal('sessionId' in snapshot, false);
    assert.equal('ownerEmail' in snapshot, false);
  });
});
