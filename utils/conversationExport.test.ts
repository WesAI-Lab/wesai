import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildConversationExportFilename,
  formatSessionAsJson,
  formatSessionAsMarkdown,
} from './conversationExport';
import { AppMode, MessageType, Role, type Session } from '../types';

const SAMPLE_SESSION: Session = {
  id: 'sess-42',
  title: 'Q4 Launch Plan & Risks!',
  mode: AppMode.THINKING,
  tags: ['launch', 'ops'],
  createdAt: 1700000000000,
  updatedAt: 1700003600000,
  messages: [
    {
      id: 'm1',
      role: Role.USER,
      type: MessageType.TEXT,
      content: 'Outline top 3 launch risks.',
      timestamp: 1700000100000,
    },
    {
      id: 'm2',
      role: Role.MODEL,
      type: MessageType.TEXT,
      content: '1. Traffic spike\n2. Migration rollback\n3. Webhook retries',
      timestamp: 1700000200000,
    },
  ],
};

describe('conversationExport', () => {
  it('builds safe slugged export filenames with extension and ISO date', () => {
    const fixedDate = new Date('2026-06-15T12:00:00.000Z');
    assert.equal(
      buildConversationExportFilename(SAMPLE_SESSION.title, 'md', fixedDate),
      'q4-launch-plan-risks_2026-06-15.md'
    );
    assert.equal(
      buildConversationExportFilename('   ', 'json', fixedDate),
      'conversation_2026-06-15.json'
    );
  });

  it('formats conversation cleanly as Markdown with project and tags metadata', () => {
    const md = formatSessionAsMarkdown(SAMPLE_SESSION, { id: 'p1', name: 'Launch HQ' });
    assert.ok(md.startsWith('# Q4 Launch Plan & Risks!\n'));
    assert.ok(md.includes('Project: Launch HQ'));
    assert.ok(md.includes('#launch #ops'));
    assert.ok(md.includes('## User'));
    assert.ok(md.includes('## WesAI'));
    assert.ok(md.includes('Migration rollback'));
  });

  it('formats structured JSON preserving messages, mode, project, and tags', () => {
    const raw = formatSessionAsJson(SAMPLE_SESSION, { id: 'p1', name: 'Launch HQ' });
    const parsed = JSON.parse(raw);
    assert.equal(parsed.version, 1);
    assert.equal(parsed.id, 'sess-42');
    assert.equal(parsed.title, 'Q4 Launch Plan & Risks!');
    assert.deepEqual(parsed.tags, ['launch', 'ops']);
    assert.deepEqual(parsed.project, { id: 'p1', name: 'Launch HQ' });
    assert.equal(parsed.messages.length, 2);
    assert.equal(parsed.messages[1].content, '1. Traffic spike\n2. Migration rollback\n3. Webhook retries');
  });
});
