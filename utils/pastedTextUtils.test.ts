import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  composeMessageWithPastedSnippets,
  countLines,
  createPastedSnippet,
  formatTextStats,
  shouldCollapsePastedText,
  shouldCollapseUserMessage,
} from './pastedTextUtils.ts';

describe('pastedTextUtils', () => {
  it('keeps short single-line and small multi-line pastes inline', () => {
    assert.equal(shouldCollapsePastedText('Quick fix for auth middleware'), false);
    assert.equal(shouldCollapsePastedText('line 1\nline 2\nline 3'), false);
    assert.equal(shouldCollapsePastedText('   \n  \n '), false);
  });

  it('collapses long pastes exceeding character or line thresholds', () => {
    const longSingleLine = 'a'.repeat(620);
    const manyLines = Array.from({ length: 12 }, (_, idx) => `Message ${idx + 1}`).join('\n');

    assert.equal(shouldCollapsePastedText(longSingleLine), true);
    assert.equal(shouldCollapsePastedText(manyLines), true);
  });

  it('detects when sent user messages should auto-collapse', () => {
    assert.equal(shouldCollapseUserMessage('Short question?'), false);
    assert.equal(
      shouldCollapseUserMessage(Array.from({ length: 10 }, (_, idx) => `Turn ${idx}`).join('\n')),
      true
    );
    assert.equal(shouldCollapseUserMessage('x'.repeat(540)), true);
  });

  it('creates snippet metadata with normalized line counts and stats', () => {
    const snippet = createPastedSnippet('User: Hello\r\nAssistant: Hi there\r\nUser: Audit this', 'p1');
    assert.equal(snippet.id, 'p1');
    assert.equal(snippet.lineCount, 3);
    assert.equal(countLines(snippet.content), 3);
    assert.equal(snippet.preview, 'User: Hello');
    assert.equal(formatTextStats(snippet.content), '3 lines · 48 chars');
  });

  it('composes pasted snippets cleanly with optional follow-up prompt', () => {
    const snippets = [
      createPastedSnippet('Chat A line 1\nChat A line 2', 'a'),
      createPastedSnippet('Chat B line 1', 'b'),
    ];

    assert.equal(
      composeMessageWithPastedSnippets('Summarize key action items.', snippets),
      'Chat A line 1\nChat A line 2\n\nChat B line 1\n\nSummarize key action items.'
    );
    assert.equal(
      composeMessageWithPastedSnippets('   ', snippets),
      'Chat A line 1\nChat A line 2\n\nChat B line 1'
    );
    assert.equal(composeMessageWithPastedSnippets('Only prompt', []), 'Only prompt');
  });
});
