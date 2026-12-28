import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyHashtagSuggestion,
  filterHashtagSuggestions,
  findActiveHashtagToken,
} from './hashtagUtils.ts';
import type { TagSearchEntry } from './globalSearchUtils.ts';

const TAGS: TagSearchEntry[] = [
  { tag: 'coding', count: 6, archivedCount: 1 },
  { tag: 'sandbox', count: 4, archivedCount: 0 },
  { tag: 'bug', count: 3, archivedCount: 0 },
  { tag: 'bugfix', count: 2, archivedCount: 0 },
  { tag: 'code-review', count: 1, archivedCount: 0 },
];

describe('hashtagUtils', () => {
  it('detects active #tag tokens at the start of input or after whitespace/delimiters', () => {
    assert.deepEqual(findActiveHashtagToken('#', 1), { start: 0, end: 1, query: '' });
    assert.deepEqual(findActiveHashtagToken('check #bug', 10), { start: 6, end: 10, query: 'bug' });
    assert.deepEqual(findActiveHashtagToken('(#san) box', 5), { start: 1, end: 5, query: 'san' });
    assert.deepEqual(findActiveHashtagToken('edit #cod now', 9), { start: 5, end: 9, query: 'cod' });
    // Caret inside existing token covers trailing token chars
    assert.deepEqual(findActiveHashtagToken('fix #coding', 7), { start: 4, end: 11, query: 'co' });
  });

  it('ignores URL anchors, mid-word hashes like C#, and completed tokens after whitespace', () => {
    assert.equal(findActiveHashtagToken('https://example.com#section', 27), null);
    assert.equal(findActiveHashtagToken('learning C#', 11), null);
    assert.equal(findActiveHashtagToken('check #bug tomorrow', 19), null);
    assert.equal(findActiveHashtagToken('check #bug!', 11), null);
  });

  it('ranks exact, prefix, and substring tag matches ahead of usage count', () => {
    assert.deepEqual(
      filterHashtagSuggestions(TAGS, '').map((t) => t.tag),
      ['coding', 'sandbox', 'bug', 'bugfix', 'code-review']
    );
    assert.deepEqual(
      filterHashtagSuggestions(TAGS, 'bug').map((t) => t.tag),
      ['bug', 'bugfix']
    );
    assert.deepEqual(
      filterHashtagSuggestions(TAGS, 'cod').map((t) => t.tag),
      ['coding', 'code-review']
    );
    assert.deepEqual(
      filterHashtagSuggestions(TAGS, 'box').map((t) => t.tag),
      ['sandbox']
    );
  });

  it('replaces the active #token and places the caret after a single trailing space', () => {
    const startToken = findActiveHashtagToken('#bu', 3)!;
    assert.deepEqual(applyHashtagSuggestion('#bu', startToken, 'bugfix'), {
      nextText: '#bugfix ',
      nextCaret: 8,
    });

    const midToken = findActiveHashtagToken('review #cod please', 11)!;
    assert.deepEqual(applyHashtagSuggestion('review #cod please', midToken, 'code-review'), {
      nextText: 'review #code-review please',
      nextCaret: 19,
    });
  });
});
