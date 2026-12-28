import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  WESAI_MEMORY_EXPORT_FORMAT,
  WESAI_MEMORY_EXPORT_VERSION,
  buildWesAiMemoryExport,
  formatMemoriesAsBullets,
  getMemoryExportFilename,
  parseWesAiMemoryExportJson,
} from './memoryExportUtils';

describe('memoryExportUtils', () => {
  it('builds a clean, deduplicated, PII-free WesAI memory export payload', () => {
    const payload = buildWesAiMemoryExport({
      enabled: true,
      summary: '  Prefers concise TypeScript answers.  ',
      customInstruction: '  Skip fluff.  ',
      exportedAt: '2026-12-27T18:00:00.000Z',
      memories: [
        { id: '1', content: 'Uses React and Vite', source: 'manual', tag: 'Context', createdAt: 1000, updatedAt: 2000 },
        { id: '2', content: 'uses react and vite', source: 'chat', tag: 'Context', createdAt: 3000, updatedAt: 4000 },
        { id: '3', content: '   ', source: 'import', tag: 'Context', createdAt: 5000, updatedAt: 6000 },
        { id: '4', content: 'Deploys on Firebase', source: 'import', tag: 'Context', createdAt: 7000, updatedAt: 8000 },
      ],
    });

    assert.equal(payload.format, WESAI_MEMORY_EXPORT_FORMAT);
    assert.equal(payload.version, WESAI_MEMORY_EXPORT_VERSION);
    assert.equal(payload.app, 'WesAI');
    assert.equal(payload.exportedAt, '2026-12-27T18:00:00.000Z');
    assert.equal(payload.enabled, true);
    assert.equal(payload.summary, 'Prefers concise TypeScript answers.');
    assert.equal(payload.customInstruction, 'Skip fluff.');
    assert.equal(payload.memories.length, 2);
    assert.deepEqual(payload.memories[0], {
      content: 'Uses React and Vite',
      source: 'manual',
      createdAt: 1000,
      updatedAt: 2000,
    });
    assert.equal('id' in payload.memories[0], false);
    assert.equal('userId' in payload, false);
    assert.equal('email' in payload, false);
  });

  it('round-trips through parseWesAiMemoryExportJson cleanly', () => {
    const exported = buildWesAiMemoryExport({
      enabled: false,
      summary: 'Building WesAI.',
      customInstruction: 'Use bullet points.',
      memories: [
        { id: 'a', content: 'Likes concise code reviews', source: 'chat', tag: 'Preference', createdAt: 100, updatedAt: 200 },
      ],
    });

    const parsed = parseWesAiMemoryExportJson(JSON.stringify(exported));
    assert.ok(parsed);
    assert.equal(parsed.enabled, false);
    assert.equal(parsed.summary, 'Building WesAI.');
    assert.equal(parsed.customInstruction, 'Use bullet points.');
    assert.equal(parsed.memories.length, 1);
    assert.equal(parsed.memories[0].content, 'Likes concise code reviews');
    assert.equal(parsed.memories[0].source, 'chat');
  });

  it('returns null for invalid or non-WesAI JSON inputs', () => {
    assert.equal(parseWesAiMemoryExportJson('not-json'), null);
    assert.equal(parseWesAiMemoryExportJson(JSON.stringify({ sessions: [] })), null);
    assert.equal(parseWesAiMemoryExportJson(JSON.stringify({ format: 'wesai-memory' })), null);
  });

  it('formats memories, summary, and instructions as markdown bullets', () => {
    const text = formatMemoriesAsBullets({
      summary: 'Senior engineer.',
      customInstruction: 'Be direct.',
      memories: [
        { id: '1', content: 'Prefers TypeScript', source: 'manual', tag: 'Preference', createdAt: 1, updatedAt: 1 },
        { id: '2', content: 'Builds with Tailwind', source: 'import', tag: 'Work', createdAt: 2, updatedAt: 2 },
      ],
    });
    assert.match(text, /# WesAI Memory Summary\nSenior engineer\./);
    assert.match(text, /- Prefers TypeScript\n- Builds with Tailwind/);
    assert.match(text, /# Instructions for WesAI\nBe direct\./);
  });

  it('formats export filenames with ISO date stamp', () => {
    assert.equal(
      getMemoryExportFilename(new Date('2026-12-27T18:21:35.000Z')),
      'wesai-memory-2026-12-27.json'
    );
  });
});
