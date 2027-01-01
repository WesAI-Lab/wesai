import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCompactedHistoryPrefix,
  buildCompactionPrompt,
  buildLocalFallbackSummary,
  compactAttachedFileBlocks,
  computeContextUsage,
  estimateTokens,
  formatCompactTokenCount,
  normalizeContextBudgetTokens,
  splitHistoryForCompaction,
} from '../vscode-extension/src/contextCompaction';

test('estimateTokens and normalizeContextBudgetTokens clamp safely', () => {
  assert.equal(estimateTokens(''), 0);
  assert.equal(estimateTokens('abcdefgh'), 2);
  assert.equal(normalizeContextBudgetTokens(undefined), 32000);
  assert.equal(normalizeContextBudgetTokens(100), 8000);
  assert.equal(normalizeContextBudgetTokens(999999), 128000);
  assert.equal(normalizeContextBudgetTokens(48000.9), 48000);
});

test('computeContextUsage transitions cleanly through ok, warn (50%), and high (75%) levels', () => {
  const mkMsg = (chars: number, role: 'user' | 'model' = 'user') => ({
    role,
    content: 'a'.repeat(chars),
  });

  // 16k chars = 4k tokens on a 10k budget => 40% (ok)
  const okSnap = computeContextUsage({
    history: [mkMsg(8000), mkMsg(8000, 'model')],
    budgetTokens: 10000,
  });
  assert.equal(okSnap.level, 'ok');
  assert.equal(okSnap.shouldSuggestCompact, false);
  assert.equal(okSnap.shouldAutoCompact, false);

  // 22k chars = 5.5k tokens on a 10k budget => 55% (warn, suggests compact)
  const warnSnap = computeContextUsage({
    history: [mkMsg(8000), mkMsg(8000, 'model'), mkMsg(6000)],
    budgetTokens: 10000,
  });
  assert.equal(warnSnap.level, 'warn');
  assert.equal(warnSnap.shouldSuggestCompact, true);
  assert.equal(warnSnap.shouldAutoCompact, false);

  // 32k chars = 8k tokens on a 10k budget with >6 messages => 80% (high, auto-compact)
  const highSnap = computeContextUsage({
    history: Array.from({ length: 8 }, (_, i) => mkMsg(4000, i % 2 === 0 ? 'user' : 'model')),
    budgetTokens: 10000,
    keepRecentCount: 6,
  });
  assert.equal(highSnap.level, 'high');
  assert.equal(highSnap.shouldAutoCompact, true);
});

test('splitHistoryForCompaction preserves recent turns verbatim and allows compacting short threads', () => {
  const msgs = Array.from({ length: 8 }, (_, i) => ({
    role: i % 2 === 0 ? ('user' as const) : ('model' as const),
    content: `msg-${i}`,
  }));
  const split = splitHistoryForCompaction(msgs, 6);
  assert.equal(split.toSummarize.length, 2);
  assert.equal(split.toKeep.length, 6);
  assert.equal(split.toKeep[0].content, 'msg-2');

  const shortSplit = splitHistoryForCompaction(msgs.slice(0, 4), 6);
  assert.equal(shortSplit.toSummarize.length, 2);
  assert.equal(shortSplit.toKeep.length, 2);
});

test('compaction prompt, fallback summary, and history prefix format clearly', () => {
  const sample = [
    { role: 'user' as const, content: 'Fix TypeScript error in server.ts' },
    { role: 'model' as const, content: 'Updated port handling in server.ts line 36.' },
  ];
  const prompt = buildCompactionPrompt('Goal: deploy WesAI', sample);
  assert.ok(prompt.includes('Goal: deploy WesAI'));
  assert.ok(prompt.includes('server.ts'));

  const fallback = buildLocalFallbackSummary('', sample);
  assert.ok(fallback.includes('Earlier turns (local summary):'));
  assert.ok(fallback.includes('server.ts'));

  const prefix = buildCompactedHistoryPrefix(fallback);
  assert.equal(prefix.length, 2);
  assert.equal(prefix[0].role, 'user');
  assert.equal(prefix[1].role, 'model');

  assert.equal(formatCompactTokenCount(950), '950');
  assert.equal(formatCompactTokenCount(3400), '3.4k');
  assert.equal(formatCompactTokenCount(14200), '14k');
});

test('compactAttachedFileBlocks replaces giant embedded active-file and open-tab dumps with stubs', () => {
  const giantFile = `Intro\n\`\`\`ts\nconst nested = 1;\n\`\`\`\n${'x'.repeat(20000)}`;
  const msg = [
    'Review this audit',
    '',
    `Active VS Code file (accessibility-audit.md, lines 1-744, truncated):\n\`\`\`markdown\n${giantFile}\n\`\`\``,
    '',
    `Open tab file 1/1 (components/Toast.tsx, lines 1-109):\n\`\`\`tsx\nexport const Toast = () => null;\n\`\`\``,
  ].join('\n');

  const compacted = compactAttachedFileBlocks(msg);
  assert.ok(!compacted.includes('const nested = 1;'));
  assert.ok(!compacted.includes('xxxxx'));
  assert.ok(compacted.includes('[Previously attached file: accessibility-audit.md (lines 1-744)'));
  assert.ok(compacted.includes('[Previously attached open tab: components/Toast.tsx (lines 1-109)'));
  assert.ok(compacted.includes('Review this audit'));
  assert.ok(compacted.length < 400);
});
