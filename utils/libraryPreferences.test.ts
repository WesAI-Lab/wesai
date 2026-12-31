import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  TEMPLATE_SORT_OPTIONS,
  LIBRARY_SORT_OPTIONS,
  sortLibraryItems,
  toggleFavoriteId,
  loadLibraryFavorites,
  saveLibraryFavorites,
  type SortableLibraryEntry,
} from './libraryPreferences';

const SAMPLE: SortableLibraryEntry[] = [
  { id: 'a', title: 'Zebra Report', kind: 'markdown', timestamp: 200 },
  { id: 'b', title: 'Alpha Dashboard', kind: 'html', timestamp: 100 },
  { id: 'c', title: 'Middle Script', kind: 'code', timestamp: 300 },
  { id: 'd', title: 'Beta Sheet', kind: 'csv', timestamp: 200 },
];

describe('libraryPreferences', () => {
  it('sorts by newest with title tie-breaker', () => {
    const result = sortLibraryItems(SAMPLE, 'newest').map((i) => i.id);
    assert.deepEqual(result, ['c', 'd', 'a', 'b']);
  });

  it('sorts by oldest with title tie-breaker', () => {
    const result = sortLibraryItems(SAMPLE, 'oldest').map((i) => i.id);
    assert.deepEqual(result, ['b', 'd', 'a', 'c']);
  });

  it('sorts alphabetically by name A-Z', () => {
    const result = sortLibraryItems(SAMPLE, 'name').map((i) => i.id);
    assert.deepEqual(result, ['b', 'd', 'c', 'a']);
  });

  it('sorts by kind then title', () => {
    const result = sortLibraryItems(SAMPLE, 'kind').map((i) => i.id);
    assert.deepEqual(result, ['c', 'd', 'b', 'a']);
  });

  it('pins favorites to the top while preserving sort order inside groups', () => {
    const favorites = new Set(['b', 'a']);
    const newestResult = sortLibraryItems(SAMPLE, 'newest', favorites).map((i) => i.id);
    assert.deepEqual(newestResult, ['a', 'b', 'c', 'd']);

    const nameResult = sortLibraryItems(SAMPLE, 'name', favorites).map((i) => i.id);
    assert.deepEqual(nameResult, ['b', 'a', 'd', 'c']);
  });

  it('exposes popularity sorts only on template sort options', () => {
    assert.deepEqual(
      LIBRARY_SORT_OPTIONS.map((o) => o.id),
      ['newest', 'oldest', 'name', 'kind']
    );
    assert.deepEqual(
      TEMPLATE_SORT_OPTIONS.map((o) => o.id),
      ['newest', 'most-starred', 'most-forked', 'oldest', 'name', 'kind']
    );
  });

  it('sorts by most-starred and most-forked without pinning favorites or dropping legacy entries', () => {
    const community: SortableLibraryEntry[] = [
      { id: 'legacy', title: 'Legacy Template', kind: 'html', timestamp: 500 },
      { id: 'low', title: 'Low Popularity', kind: 'html', timestamp: 400, starCount: 2, forkCount: 8 },
      { id: 'mid', title: 'Mid Popularity', kind: 'code', timestamp: 300, starCount: 10, forkCount: 3 },
      { id: 'top', title: 'Top Starred', kind: 'html', timestamp: 100, starCount: 10, forkCount: 5 },
    ];
    const favorites = new Set(['legacy']);

    assert.deepEqual(
      sortLibraryItems(community, 'most-starred', favorites).map((i) => i.id),
      ['top', 'mid', 'low', 'legacy']
    );
    assert.deepEqual(
      sortLibraryItems(community, 'most-forked', favorites).map((i) => i.id),
      ['low', 'top', 'mid', 'legacy']
    );
  });

  it('does not mutate the input array', () => {
    const original = [...SAMPLE];
    sortLibraryItems(SAMPLE, 'name');
    assert.deepEqual(SAMPLE, original);
  });

  it('toggles favorite ids immutably', () => {
    const initial = new Set(['a']);
    const added = toggleFavoriteId(initial, 'b');
    assert.equal(initial.has('b'), false);
    assert.deepEqual(Array.from(added), ['a', 'b']);

    const removed = toggleFavoriteId(added, 'a');
    assert.deepEqual(Array.from(removed), ['b']);
  });

  it('safely handles load/save when window is unavailable', () => {
    assert.equal(loadLibraryFavorites('templates', 'u1').size, 0);
    assert.doesNotThrow(() => saveLibraryFavorites('templates', new Set(['a']), 'u1'));
  });
});
