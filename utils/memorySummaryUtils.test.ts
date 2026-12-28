import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMemorySummaryPrompts,
  cleanGeneratedMemorySummary,
  MAX_MEMORY_SUMMARY_CHARS,
  normalizeSummaryMemories,
} from './memorySummaryUtils';

describe('memorySummaryUtils', () => {
  it('normalizes string and object memories, sorts newest-first, and deduplicates case-insensitively', () => {
    const normalized = normalizeSummaryMemories([
      { content: 'Uses TypeScript', source: 'manual', updatedAt: 100 },
      'uses typescript',
      { content: 'Building WesAI SaaS', source: 'chat', updatedAt: 500 },
      '   ',
      { content: '' },
    ]);

    assert.equal(normalized.length, 2);
    assert.equal(normalized[0].content, 'Building WesAI SaaS');
    assert.equal(normalized[0].source, 'chat');
    assert.equal(normalized[1].content, 'Uses TypeScript');
  });

  it('builds structured system and user prompts including name, custom instructions, and previous summary', () => {
    const { systemInstruction, prompt } = buildMemorySummaryPrompts({
      userName: 'Wesley',
      customInstruction: 'Be direct and use TypeScript examples.',
      previousSummary: 'You are building web apps.',
      memories: [{ content: 'Builds full-stack React + Express apps', source: 'manual' }],
    });

    assert.match(systemInstruction, /Current Focus & Projects/);
    assert.match(systemInstruction, /prefer newer entries/i);
    assert.match(prompt, /User Name: Wesley/);
    assert.match(prompt, /Saved Style \/ Custom Instructions:/);
    assert.match(prompt, /Previous Summary/);
    assert.match(prompt, /\[manual\] Builds full-stack React \+ Express apps/);
  });

  it('cleans wrapped fences and conversational lead-ins and clamps to 4000 chars', () => {
    const wrapped =
      "Here's your updated memory summary:\n\n```markdown\nYou build AI tools.\n\n### Stack, Tools & Workflow\n- React and TypeScript\n```";
    assert.equal(
      cleanGeneratedMemorySummary(wrapped),
      'You build AI tools.\n\n### Stack, Tools & Workflow\n- React and TypeScript'
    );

    assert.equal(
      cleanGeneratedMemorySummary('```markdown\nYou ship fast.\n\n### Style & Preferences\n- Concise replies\n```'),
      'You ship fast.\n\n### Style & Preferences\n- Concise replies'
    );

    assert.equal(
      cleanGeneratedMemorySummary("Sure, here is a summary of your memories:\n\nYou build web apps."),
      'You build web apps.'
    );

    const oversized = cleanGeneratedMemorySummary('A'.repeat(MAX_MEMORY_SUMMARY_CHARS + 500));
    assert.equal(oversized.length, MAX_MEMORY_SUMMARY_CHARS);
  });
});
