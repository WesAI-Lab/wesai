import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatToolCallSummary,
  formatToolResultsMessage,
  isIgnoredWorkspaceRelativePath,
  normalizeSafeRelativePath,
  parseToolCalls,
  pruneOlderToolResults,
  sliceLinesWithNumbers,
  stripToolBlocksForDisplay,
  truncateWithNotice,
} from '../vscode-extension/src/workspaceToolProtocol';

test('parseToolCalls parses valid XML tool calls, unwraps fences, and ignores unknown or malformed tools', () => {
  const sample = [
    'Let me inspect those files first.',
    '<wesai_tool>{"tool":"read_file","args":{"path":"src/App.tsx","startLine":1,"endLine":120}}</wesai_tool>',
    '<wesai_tool>```json\n{"tool":"search_text","args":{"query":"useState"}}\n```</wesai_tool>',
    '<wesai_tool>{"tool":"delete_everything","args":{}}</wesai_tool>',
    '<wesai_tool>{not valid json}</wesai_tool>',
  ].join('\n');

  const calls = parseToolCalls(sample);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].tool, 'read_file');
  assert.equal(calls[0].args.path, 'src/App.tsx');
  assert.equal(calls[0].args.startLine, 1);
  assert.equal(calls[1].tool, 'search_text');
  assert.equal(calls[1].args.query, 'useState');
});

test('stripToolBlocksForDisplay removes completed blocks and hides partial streaming tags', () => {
  const completed =
    'Checking repo...\n<wesai_tool>{"tool":"list_files","args":{}}</wesai_tool>\nDone.';
  assert.equal(stripToolBlocksForDisplay(completed, false), 'Checking repo...\n\nDone.');

  const partial = 'One sec\n<wesai_tool>{"tool":"read_file","args":{"path":"sr';
  assert.equal(stripToolBlocksForDisplay(partial, true), 'One sec');
  assert.ok(stripToolBlocksForDisplay(partial, false).includes('<wesai_tool>'));
});

test('normalizeSafeRelativePath rejects traversal, drive letters, and null bytes', () => {
  assert.equal(normalizeSafeRelativePath('src/App.tsx'), 'src/App.tsx');
  assert.equal(normalizeSafeRelativePath('./src\\utils/a.ts'), 'src/utils/a.ts');
  assert.equal(normalizeSafeRelativePath('.'), '.');
  assert.equal(normalizeSafeRelativePath('../etc/passwd'), null);
  assert.equal(normalizeSafeRelativePath('src/../../secret.txt'), null);
  assert.equal(normalizeSafeRelativePath('C:\\Windows\\System32'), null);
  assert.equal(normalizeSafeRelativePath('bad\0path.ts'), null);
});

test('isIgnoredWorkspaceRelativePath filters build and dependency folders', () => {
  assert.equal(isIgnoredWorkspaceRelativePath('node_modules/react/index.js'), true);
  assert.equal(isIgnoredWorkspaceRelativePath('apps/web/dist/main.js'), true);
  assert.equal(isIgnoredWorkspaceRelativePath('.git/config'), true);
  assert.equal(isIgnoredWorkspaceRelativePath('src/components/App.tsx'), false);
});

test('sliceLinesWithNumbers returns numbered ranges and reports truncation cleanly', () => {
  const content = ['line one', 'line two', 'line three', 'line four'].join('\n');
  const range = sliceLinesWithNumbers(content, { startLine: 2, endLine: 3 });
  assert.equal(range.formatted, '2: line two\n3: line three');
  assert.equal(range.startLine, 2);
  assert.equal(range.endLine, 3);
  assert.equal(range.totalLines, 4);
  assert.equal(range.truncated, false);

  const capped = sliceLinesWithNumbers('x'.repeat(800), { maxChars: 500 });
  assert.equal(capped.truncated, true);

  const full = sliceLinesWithNumbers(content, {});
  assert.equal(full.startLine, 1);
  assert.equal(full.endLine, 4);
  assert.equal(full.truncated, false);
});

test('formatToolCallSummary, formatToolResultsMessage, and truncateWithNotice format clearly', () => {
  const summary = formatToolCallSummary({
    tool: 'read_file',
    args: { path: 'src/index.ts', startLine: 10, endLine: 50 },
    raw: '',
  });
  assert.equal(summary, 'read_file src/index.ts (L10–L50)');

  const msg = formatToolResultsMessage([
    {
      tool: 'git_status',
      ok: true,
      summary: '1 changed',
      output: 'M src/index.ts',
    },
  ]);
  assert.ok(msg.includes('<wesai_tool_result tool="git_status" status="ok" summary="1 changed">'));
  assert.ok(msg.includes('M src/index.ts'));

  const capped = truncateWithNotice('abcdefghij', 4, 'capped');
  assert.equal(capped.truncated, true);
  assert.ok(capped.text.startsWith('abcd'));
  assert.ok(capped.text.includes('[capped]'));
});

test('pruneOlderToolResults trims earlier tool dumps while preserving the latest round', () => {
  const history = [
    { role: 'user' as const, content: 'Fix bug', type: 'text' as const },
    { role: 'model' as const, content: '<wesai_tool>{"tool":"read_file","args":{"path":"a.ts"}}</wesai_tool>', type: 'text' as const },
    {
      role: 'user' as const,
      content: '<wesai_tool_result tool="read_file" status="ok" summary="L1-L200/200">\nVERY_LONG_OLD_DUMP\n</wesai_tool_result>',
      type: 'text' as const,
    },
    { role: 'model' as const, content: '<wesai_tool>{"tool":"read_file","args":{"path":"b.ts"}}</wesai_tool>', type: 'text' as const },
    {
      role: 'user' as const,
      content: '<wesai_tool_result tool="read_file" status="ok" summary="L1-L50/50">\nFRESH_LATEST_DUMP\n</wesai_tool_result>',
      type: 'text' as const,
    },
  ];

  const pruned = pruneOlderToolResults(history, 1);
  assert.ok(!pruned[2].content.includes('VERY_LONG_OLD_DUMP'));
  assert.ok(pruned[2].content.includes('Output pruned from earlier round'));
  assert.ok(pruned[4].content.includes('FRESH_LATEST_DUMP'));
  // Original array must stay immutable
  assert.ok(history[2].content.includes('VERY_LONG_OLD_DUMP'));
});

test('parseToolCalls and formatToolCallSummary support replace_in_file and write_file', () => {
  const raw = [
    '<wesai_tool>{"tool":"replace_in_file","args":{"path":"src/App.tsx","search":"old","replace":"new"}}</wesai_tool>',
    '<wesai_tool>{"tool":"write_file","args":{"path":"src/NewTool.tsx","content":"export const x = 1;"}}</wesai_tool>',
  ].join('\n');

  const calls = parseToolCalls(raw);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].tool, 'replace_in_file');
  assert.equal(calls[0].args.path, 'src/App.tsx');
  assert.equal(calls[1].tool, 'write_file');
  assert.equal(calls[1].args.path, 'src/NewTool.tsx');

  assert.equal(formatToolCallSummary(calls[0]), 'replace_in_file src/App.tsx');
  assert.equal(formatToolCallSummary(calls[1]), 'write_file src/NewTool.tsx');
});

