import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeWorkspaceInsights,
  formatDuration,
  validateAllowlistCandidate,
} from './adminDashboardUtils';
import { AppMode, MessageType, Role, type Session } from '../types';

describe('adminDashboardUtils', () => {
  it('formats durations cleanly across seconds, minutes, and hours', () => {
    assert.equal(formatDuration(-5), '0s');
    assert.equal(formatDuration(42.9), '42s');
    assert.equal(formatDuration(125), '2m');
    assert.equal(formatDuration(3725), '1h 2m');
  });

  it('validates allowlist email candidates with deduplication and max cap', () => {
    const existing = ['owner@example.com'];
    assert.deepEqual(validateAllowlistCandidate('  New.Admin@Example.com ', existing), {
      valid: true,
      email: 'new.admin@example.com',
    });
    assert.equal(validateAllowlistCandidate('not-an-email', existing).valid, false);
    assert.equal(validateAllowlistCandidate('OWNER@example.com', existing).valid, false);
    assert.equal(validateAllowlistCandidate('extra@example.com', ['a@b.co'], 1).valid, false);
  });

  it('computes workspace insights across sessions, modes, artifacts, memories, and 14-day buckets', () => {
    const now = new Date('2026-12-28T12:00:00Z');
    const sessions: Session[] = [
      {
        id: 's1',
        title: 'Dashboard Build',
        mode: AppMode.CHAT,
        createdAt: now.getTime() - 1000,
        updatedAt: now.getTime(),
        messages: [
          {
            id: 'm1',
            role: Role.USER,
            type: MessageType.TEXT,
            content: 'Build an HTML counter tool',
            timestamp: now.getTime() - 1000,
          },
          {
            id: 'm2',
            role: Role.MODEL,
            type: MessageType.TEXT,
            content: '```html:counter.html\n<h1>0</h1>\n```',
            timestamp: now.getTime(),
          },
        ],
      },
      {
        id: 's2',
        title: 'Deep Research',
        mode: AppMode.THINKING,
        createdAt: now.getTime() - 86_400_000,
        updatedAt: now.getTime() - 86_400_000,
        messages: [
          {
            id: 'm3',
            role: Role.USER,
            type: MessageType.TEXT,
            content: 'Analyze options',
            timestamp: now.getTime() - 86_400_000,
          },
        ],
      },
    ];

    const summary = computeWorkspaceInsights({
      sessions,
      memories: [{ source: 'manual' }, { source: 'chat' }, { source: 'import' }],
      firestoreMetrics: { reads: 12, writes: 4 },
      now,
    });

    assert.equal(summary.sessionCount, 2);
    assert.equal(summary.totalMessages, 3);
    assert.equal(summary.userMessages, 2);
    assert.equal(summary.modelMessages, 1);
    assert.equal(summary.topThreads[0].id, 's1');
    assert.equal(summary.artifactBreakdown.htmlTools, 1);
    assert.deepEqual(summary.memoryBreakdown, {
      total: 3,
      manual: 1,
      chat: 1,
      imported: 1,
    });
    assert.equal(summary.dailyActivity.length, 14);
    assert.equal(summary.dailyActivity[13].count, 2);
    assert.equal(summary.dailyActivity[12].count, 1);
    assert.equal(summary.maxDaily, 2);
  });
});
