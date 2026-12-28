import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeTag,
  normalizeSessionTags,
  collectAllTags,
  partitionArchivedSessions,
  groupSessions,
  haveSessionsChanged,
  splitEmptyNewSessions,
  MAX_SESSION_TAGS,
  MAX_TAG_LENGTH,
  PINNED_GROUP_NAME,
  UNTAGGED_GROUP_NAME,
} from './sessionUtils';
import {
  computeArtifactKey,
  getNextVersionNumber,
  normalizeVersionContent,
  hasVersionContentChanged,
} from './artifactVersionUtils';
import {
  getUtcDateKey,
  mergeServerSnapshotIntoDailyRollup,
  buildDailyRollupSeries,
  summarizeLifetimeRollup,
} from './adminRollup';
import { MessageType, Role, type Session } from '../types';

function makeSession(overrides: Partial<Session> & { id: string }): Session {
  return {
    title: 'Thread',
    mode: 'chat',
    messages: [],
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000,
    ...overrides,
  };
}

describe('sessionUtils (pin, tag, archive)', () => {
  it('normalizes tags cleanly and drops empty inputs', () => {
    assert.equal(normalizeTag('  #Project-Alpha  '), 'project-alpha');
    assert.equal(normalizeTag('   ###  '), '');
    assert.equal(normalizeTag('My  Cool   Tag'), 'my-cool-tag');
    assert.equal(normalizeTag('a'.repeat(50)).length, MAX_TAG_LENGTH);
  });

  it('deduplicates tags and enforces MAX_SESSION_TAGS', () => {
    const result = normalizeSessionTags([
      'Work',
      'work',
      '#WORK',
      'Design',
      'Ops',
      'Finance',
      'Research',
      'Extra',
    ]);
    assert.equal(result.length, MAX_SESSION_TAGS);
    assert.deepEqual(result, ['work', 'design', 'ops', 'finance', 'research']);
  });

  it('collects unique tags sorted by frequency while excluding archived sessions', () => {
    const sessions = [
      makeSession({ id: '1', tags: ['alpha', 'beta'] }),
      makeSession({ id: '2', tags: ['beta', 'gamma'] }),
      makeSession({ id: '3', archived: true, tags: ['secret-archived'] }),
    ];
    assert.deepEqual(collectAllTags(sessions), ['beta', 'alpha', 'gamma']);
  });

  it('partitions archived sessions and places pinned chats first', () => {
    const now = Date.now();
    const sessions = [
      makeSession({ id: 'regular', title: 'Regular chat', updatedAt: now }),
      makeSession({ id: 'pinned', title: 'Pinned chat', pinned: true, updatedAt: now - 10_000 }),
      makeSession({ id: 'arch', title: 'Old chat', archived: true, updatedAt: now - 5_000 }),
    ];

    const { active, archived } = partitionArchivedSessions(sessions);
    assert.equal(active.length, 2);
    assert.deepEqual(
      archived.map((s) => s.id),
      ['arch']
    );

    const groups = groupSessions(sessions, '');
    assert.equal(groups[0].name, PINNED_GROUP_NAME);
    assert.equal(groups[0].isPinned, true);
    assert.deepEqual(
      groups[0].items.map((s) => s.id),
      ['pinned']
    );
    const allIds = groups.flatMap((g) => g.items.map((s) => s.id));
    assert.ok(!allIds.includes('arch'));
  });

  it('filters grouped sessions by search query and active tag', () => {
    const now = Date.now();
    const sessions = [
      makeSession({ id: '1', title: 'Budget plan', tags: ['finance'], updatedAt: now }),
      makeSession({ id: '2', title: 'Budget UI', tags: ['design'], updatedAt: now }),
    ];
    const byTag = groupSessions(sessions, '', 'date', 'finance');
    assert.deepEqual(
      byTag.flatMap((g) => g.items.map((s) => s.id)),
      ['1']
    );
    const bySearchAndTag = groupSessions(sessions, 'ui', 'date', 'design');
    assert.deepEqual(
      bySearchAndTag.flatMap((g) => g.items.map((s) => s.id)),
      ['2']
    );
  });

  it('groups chats by tag alphabetically with pinned first and untagged last', () => {
    const now = Date.now();
    const sessions = [
      makeSession({ id: 'pinned', title: 'Pinned', pinned: true, tags: ['work'], updatedAt: now }),
      makeSession({ id: 'd-old', title: 'Design old', tags: ['design'], updatedAt: now - 20_000 }),
      makeSession({ id: 'd-new', title: 'Design new', tags: ['design', 'ui'], updatedAt: now - 1_000 }),
      makeSession({ id: 'a1', title: 'Alpha', tags: ['alpha', 'beta'], updatedAt: now - 5_000 }),
      makeSession({ id: 'u1', title: 'No tag', tags: [], updatedAt: now - 2_000 }),
      makeSession({ id: 'arch', title: 'Archived', archived: true, tags: ['alpha'], updatedAt: now }),
    ];

    const groups = groupSessions(sessions, '', 'tag');
    assert.deepEqual(
      groups.map((g) => g.name),
      [PINNED_GROUP_NAME, '#alpha', '#design', UNTAGGED_GROUP_NAME]
    );
    assert.deepEqual(
      groups[2].items.map((s) => s.id),
      ['d-new', 'd-old']
    );

    const filteredBySecondary = groupSessions(sessions, '', 'tag', 'beta');
    assert.deepEqual(
      filteredBySecondary.map((g) => ({ name: g.name, ids: g.items.map((s) => s.id) })),
      [{ name: '#beta', ids: ['a1'] }]
    );
  });

  it('detects pin, archive, and tag mutations in haveSessionsChanged', () => {
    const base = makeSession({ id: 's1', pinned: false, archived: false, tags: ['a'] });
    assert.equal(haveSessionsChanged([base], [{ ...base }]), false);
    assert.equal(haveSessionsChanged([base], [{ ...base, pinned: true }]), true);
    assert.equal(haveSessionsChanged([base], [{ ...base, archived: true }]), true);
    assert.equal(haveSessionsChanged([base], [{ ...base, tags: ['a', 'b'] }]), true);
  });

  it('splits non-archived empty new chats sorted newest-first and detects emptiness changes', () => {
    const greeting = { id: 'g1', role: Role.MODEL, type: MessageType.TEXT, content: 'Hi', timestamp: 1 };
    const userMsg = { id: 'u1', role: Role.USER, type: MessageType.TEXT, content: 'Hello', timestamp: 2 };
    const emptyOld = makeSession({ id: 'empty-old', messages: [greeting], updatedAt: 100 });
    const emptyNew = makeSession({ id: 'empty-new', messages: [], updatedAt: 200 });
    const emptyArchived = makeSession({ id: 'empty-arch', messages: [], archived: true, updatedAt: 300 });
    const active = makeSession({ id: 'active', messages: [greeting, userMsg], updatedAt: 150 });

    const { emptySessions, otherSessions } = splitEmptyNewSessions([
      emptyOld,
      active,
      emptyArchived,
      emptyNew,
    ]);
    assert.deepEqual(
      emptySessions.map((s) => s.id),
      ['empty-new', 'empty-old']
    );
    assert.deepEqual(
      otherSessions.map((s) => s.id),
      ['active', 'empty-arch']
    );
    assert.equal(
      haveSessionsChanged([emptyOld], [{ ...emptyOld, messages: [greeting, userMsg] }]),
      true
    );
  });
});

describe('artifactVersionUtils', () => {
  it('computes deterministic, Firestore-safe artifact keys under 120 chars', () => {
    const k1 = computeArtifactKey({
      id: 'id-1',
      sessionId: 'sess/123',
      fileName: 'My Cool Tool (v1).html',
      title: 'My Cool Tool',
    });
    const k2 = computeArtifactKey({
      id: 'id-1',
      sessionId: 'sess/123',
      fileName: 'My Cool Tool (v1).html',
      title: 'My Cool Tool',
    });
    const k3 = computeArtifactKey({
      id: 'id-2',
      sessionId: 'sess/123',
      fileName: 'My Cool Tool [v1].html',
      title: 'My Cool Tool',
    });

    assert.equal(k1, k2);
    assert.notEqual(k1, k3);
    assert.ok(/^[a-zA-Z0-9_\-]+$/.test(k1));
    assert.ok(k1.length <= 120);
  });

  it('computes the next sequential version number', () => {
    assert.equal(getNextVersionNumber([]), 1);
    assert.equal(getNextVersionNumber([{ versionNumber: 1 }, { versionNumber: 4 }]), 5);
  });

  it('normalizes line endings and trailing whitespace while preserving leading indentation', () => {
    const a = '<div>  \r\n  <p>Hello</p>\t \r\n</div>\r\n\r\n';
    const b = '<div>\n  <p>Hello</p>\n</div>';
    assert.equal(normalizeVersionContent(a), b);
    assert.equal(hasVersionContentChanged(a, b), false);
    assert.equal(hasVersionContentChanged('  <p>Hello</p>', '<p>Hello</p>'), true);
    assert.equal(hasVersionContentChanged('<p>Hello!</p>', '<p>Hello</p>'), true);
  });
});

describe('adminRollup', () => {
  it('formats UTC date keys', () => {
    const ts = Date.UTC(2026, 11, 26, 23, 59, 0);
    assert.equal(getUtcDateKey(ts), '2026-12-26');
  });

  it('merges same-uptime snapshots idempotently and adds deltas across restarts', () => {
    const dateKey = '2026-12-26';
    // Initial snapshot on run 1
    const first = mergeServerSnapshotIntoDailyRollup({
      existing: null,
      dateKey,
      serverStartedAt: 1000,
      liveTotals: {
        calls: 5,
        successes: 4,
        quotaErrors429: 1,
        otherErrors: 0,
        inputTokens: 500,
        outputTokens: 300,
        totalTokens: 800,
      },
      liveModels: [{ model: 'gemini-flash', calls: 5, totalTokens: 800, quotaErrors429: 1 }],
      firestoreReads: 12,
      firestoreWrites: 4,
      updatedByUid: 'admin-1',
      nowMs: 2000,
    });
    assert.equal(first.changed, true);
    assert.equal(first.record.calls, 5);
    assert.equal(first.record.totalTokens, 800);

    // Reload with identical snapshot -> zero double-count and changed = false
    const same = mergeServerSnapshotIntoDailyRollup({
      existing: first.record,
      dateKey,
      serverStartedAt: 1000,
      liveTotals: {
        calls: 5,
        successes: 4,
        quotaErrors429: 1,
        otherErrors: 0,
        inputTokens: 500,
        outputTokens: 300,
        totalTokens: 800,
      },
      liveModels: [{ model: 'gemini-flash', calls: 5, totalTokens: 800, quotaErrors429: 1 }],
      firestoreReads: 12,
      firestoreWrites: 4,
      updatedByUid: 'admin-1',
      nowMs: 2500,
    });
    assert.equal(same.changed, false);
    assert.equal(same.record.calls, 5);
    assert.equal(same.record.totalTokens, 800);

    // Same uptime grows -> adds exact delta only
    const delta = mergeServerSnapshotIntoDailyRollup({
      existing: same.record,
      dateKey,
      serverStartedAt: 1000,
      liveTotals: {
        calls: 8,
        successes: 7,
        quotaErrors429: 1,
        otherErrors: 0,
        inputTokens: 900,
        outputTokens: 500,
        totalTokens: 1400,
      },
      liveModels: [{ model: 'gemini-flash', calls: 8, totalTokens: 1400, quotaErrors429: 1 }],
      firestoreReads: 15,
      firestoreWrites: 6,
      updatedByUid: 'admin-1',
      nowMs: 3000,
    });
    assert.equal(delta.changed, true);
    assert.equal(delta.record.calls, 8);
    assert.equal(delta.record.totalTokens, 1400);

    // Server restart (new serverStartedAt) -> adds full new run counters
    const afterRestart = mergeServerSnapshotIntoDailyRollup({
      existing: delta.record,
      dateKey,
      serverStartedAt: 9999,
      liveTotals: {
        calls: 3,
        successes: 3,
        quotaErrors429: 0,
        otherErrors: 0,
        inputTokens: 200,
        outputTokens: 100,
        totalTokens: 300,
      },
      liveModels: [{ model: 'gemini-flash', calls: 3, totalTokens: 300, quotaErrors429: 0 }],
      firestoreReads: 4,
      firestoreWrites: 2,
      updatedByUid: 'admin-1',
      nowMs: 4000,
    });
    assert.equal(afterRestart.changed, true);
    assert.equal(afterRestart.record.calls, 11);
    assert.equal(afterRestart.record.totalTokens, 1700);
    assert.equal(afterRestart.record.quotaErrors429, 1);
    assert.equal(afterRestart.record.firestoreReads, 15);
    assert.equal(afterRestart.record.modelSummary?.[0].calls, 11);
  });

  it('builds a contiguous 14-day chart series and lifetime summary', () => {
    const nowMs = Date.UTC(2026, 11, 26, 12, 0, 0);
    const today = mergeServerSnapshotIntoDailyRollup({
      existing: null,
      dateKey: '2026-12-26',
      serverStartedAt: 100,
      liveTotals: {
        calls: 10,
        successes: 9,
        quotaErrors429: 1,
        otherErrors: 0,
        inputTokens: 1000,
        outputTokens: 500,
        totalTokens: 1500,
      },
      liveModels: [],
      firestoreReads: 10,
      firestoreWrites: 5,
      updatedByUid: 'u1',
      nowMs,
    }).record;

    const series = buildDailyRollupSeries([today], 14, nowMs);
    assert.equal(series.length, 14);
    assert.equal(series[0].dateKey, '2026-12-13');
    assert.equal(series[13].dateKey, '2026-12-26');
    assert.equal(series[13].calls, 10);
    assert.equal(series[12].calls, 0);

    const summary = summarizeLifetimeRollup([today]);
    assert.equal(summary.daysTracked, 1);
    assert.equal(summary.calls, 10);
    assert.equal(summary.totalTokens, 1500);
    assert.equal(summary.quotaErrors429, 1);
  });
});
