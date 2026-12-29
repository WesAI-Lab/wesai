import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computeLibraryInsights, formatByteSize } from './libraryInsights';
import type { LibraryArtifactItem } from './artifactExtractor';

const NOW = 1_700_000_000_000;
const DAY = 24 * 60 * 60 * 1000;

const ITEMS: LibraryArtifactItem[] = [
  {
    id: '1',
    title: 'KPI Dashboard',
    kind: 'html',
    language: 'html',
    content: 'a'.repeat(4000),
    sessionId: 's1',
    sessionTitle: 'Revenue Ops',
    messageId: 'm1',
    timestamp: NOW - 2 * 60 * 60 * 1000,
  },
  {
    id: '2',
    title: 'Summary Doc',
    kind: 'markdown',
    language: 'markdown',
    content: 'b'.repeat(1200),
    sessionId: 's1',
    sessionTitle: 'Revenue Ops',
    messageId: 'm2',
    timestamp: NOW - 3 * DAY,
  },
  {
    id: '3',
    title: 'Export Table',
    kind: 'csv',
    language: 'csv',
    content: 'c'.repeat(500),
    sessionId: 's2',
    sessionTitle: 'Data Export',
    messageId: 'm3',
    timestamp: NOW - 14 * DAY,
  },
  {
    id: '4',
    title: 'Hero Image',
    kind: 'image',
    language: 'image',
    content: 'data:image/png;base64,' + 'x'.repeat(50000),
    sessionId: 's2',
    sessionTitle: 'Data Export',
    messageId: 'm4',
    timestamp: NOW - 10 * DAY,
  },
];

describe('libraryInsights', () => {
  it('formats byte sizes cleanly', () => {
    assert.equal(formatByteSize(0), '0 B');
    assert.equal(formatByteSize(512), '512 B');
    assert.equal(formatByteSize(2048), '2.0 KB');
    assert.equal(formatByteSize(15 * 1024), '15 KB');
    assert.equal(formatByteSize(2 * 1024 * 1024), '2.0 MB');
  });

  it('computes totals, format breakdown, top threads, largest outputs, and activity excluding image base64 bloat', () => {
    const favorites = new Set(['1', '3']);
    const result = computeLibraryInsights(ITEMS, favorites, NOW);

    assert.equal(result.totalCount, 4);
    assert.equal(result.favoriteCount, 2);
    assert.equal(result.totalBytes, 5700);
    assert.deepEqual(result.recentActivity, {
      last24h: 1,
      last7d: 2,
      older: 2,
    });

    assert.equal(result.kindBreakdown.length, 4);
    assert.equal(result.kindBreakdown[0].kind, 'html');
    assert.equal(result.kindBreakdown[0].percentage, 25);

    assert.equal(result.topThreads.length, 2);
    assert.equal(result.topThreads[0].sessionId, 's1');
    assert.equal(result.topThreads[0].count, 2);

    assert.equal(result.largestItems.length, 3);
    assert.equal(result.largestItems[0].id, '1');
    assert.equal(result.largestItems[1].id, '2');
    assert.equal(result.largestItems[2].id, '3');
  });

  it('handles empty libraries safely', () => {
    const result = computeLibraryInsights([], new Set(), NOW);
    assert.equal(result.totalCount, 0);
    assert.equal(result.totalBytes, 0);
    assert.deepEqual(result.kindBreakdown, []);
    assert.deepEqual(result.topThreads, []);
    assert.deepEqual(result.largestItems, []);
  });
});
