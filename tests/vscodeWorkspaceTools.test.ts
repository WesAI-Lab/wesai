import test from 'node:test';
import assert from 'node:assert/strict';
import {
  containsToolCallTag,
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

test('stripToolBlocksForDisplay strips hallucinated/mismatched wesai_tool_result tags while keeping code fences', () => {
  const spam = [
    'Intro line',
    '<wesai_tool_result>{"tool":"read_file","result":"[...]"}</wesai_tool>',
    '<wesai_tool_result tool="read_file" status="ok" summary="L1">dump</wesai_tool_result>',
    '</wesai_tool>',
    '```xml',
    '<wesai_tool>{"tool":"list_files","args":{}}</wesai_tool>',
    '```',
    'Outro line',
  ].join('\n');

  const cleaned = stripToolBlocksForDisplay(spam, false);
  assert.ok(cleaned.includes('Intro line'));
  assert.ok(cleaned.includes('Outro line'));
  assert.ok(cleaned.includes('```xml\n<wesai_tool>{"tool":"list_files","args":{}}</wesai_tool>\n```'));
  const outsideFences = cleaned.replace(/```xml\n[\s\S]*?\n```/, '');
  assert.ok(!outsideFences.includes('<wesai_tool_result'));
  assert.ok(!outsideFences.includes('</wesai_tool>'));

  // Hallucinated tool results must not be treated as executable tool calls
  assert.equal(containsToolCallTag('<wesai_tool_result>{"tool":"read_file"}</wesai_tool>'), false);
  assert.equal(containsToolCallTag('<wesai_tool>{"tool":"read_file"}</wesai_tool>'), true);
  assert.equal(parseToolCalls('<wesai_tool_result>{"tool":"read_file","args":{"path":"a.ts"}}</wesai_tool>').length, 0);
  assert.equal(stripToolBlocksForDisplay('Thinking\n<wesai_tool_result>{"tool":"read', true), 'Thinking');

  // Inline prose mention must NOT swallow text up to the next real closing tag
  const inlineMention = [
    "Confirm in 1 sentence that you won't emit <wesai_tool_result> tags yourself.",
    '',
    '<wesai_tool_result>{"tool":"read_file","result":"[...]"}</wesai_tool>',
    '<wesai_tool_result>{"tool":"read_file","result":"[...]"}</wesai_tool>',
  ].join('\n');
  const cleanedInline = stripToolBlocksForDisplay(inlineMention, false);
  assert.equal(cleanedInline, "Confirm in 1 sentence that you won't emit <wesai_tool_result> tags yourself.");

  // Real tool call following an inline prose mention must still parse cleanly
  const withProseCall =
    'Stop emitting <wesai_tool> in text.\n<wesai_tool>{"tool":"read_file","args":{"path":"a.ts"}}</wesai_tool>';
  const parsed = parseToolCalls(withProseCall);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].tool, 'read_file');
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

  const msg = formatToolResultsMessage(
    [
      {
        tool: 'git_status',
        ok: true,
        summary: '1 changed',
        output: 'M src/index.ts',
      },
    ],
    { pendingFiles: ['package.json', 'src/index.css'] }
  );
  assert.ok(msg.includes('<wesai_tool_result tool="git_status" status="ok" summary="1 changed">'));
  assert.ok(msg.includes('M src/index.ts'));
  assert.ok(msg.includes('Current Pending Changes bar (2): package.json, src/index.css.'));

  const emptyPendingMsg = formatToolResultsMessage(
    [{ tool: 'list_files', ok: true, summary: '1 file', output: 'App.tsx' }],
    { pendingFiles: [] }
  );
  assert.ok(emptyPendingMsg.includes('Current Pending Changes bar (0): none.'));

  const capped = truncateWithNotice('abcdefghij', 4, 'capped');
  assert.equal(capped.truncated, true);
  assert.ok(capped.text.startsWith('abcd'));
  assert.ok(capped.text.includes('[capped]'));
});

test('pruneOlderToolResults keeps small older results and trims large older dumps', () => {
  const hugeOldDump = `VERY_LONG_OLD_DUMP_${'x'.repeat(4500)}`;
  const history = [
    { role: 'user' as const, content: 'Fix bug', type: 'text' as const },
    { role: 'model' as const, content: '<wesai_tool>{"tool":"read_file","args":{"path":"a.ts"}}</wesai_tool>', type: 'text' as const },
    {
      role: 'user' as const,
      content: [
        '<wesai_tool_result tool="list_files" status="ok" summary="3 files">\nApp.tsx\nindex.css\n</wesai_tool_result>',
        `<wesai_tool_result tool="read_file" status="ok" summary="L1-L200/200">\n${hugeOldDump}\n</wesai_tool_result>`,
      ].join('\n\n'),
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
  assert.ok(pruned[2].content.includes('App.tsx\nindex.css'));
  assert.ok(!pruned[2].content.includes('VERY_LONG_OLD_DUMP_'));
  assert.ok(pruned[2].content.includes('Output pruned from earlier round'));
  assert.ok(pruned[4].content.includes('FRESH_LATEST_DUMP'));
  // Original array must stay immutable
  assert.ok(history[2].content.includes('VERY_LONG_OLD_DUMP_'));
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

test('parseToolCalls normalizes flat top-level args and common field aliases', () => {
  const raw = [
    '<wesai_tool>{"tool":"search_text","query":"api("}</wesai_tool>',
    '<wesai_tool>{"tool":"search_text","args":{"pattern":"fetch("}}</wesai_tool>',
    '<wesai_tool>{"tool":"replace_in_file","file":"vite.config.ts","old":"a","new":"b"}</wesai_tool>',
    '<wesai_tool>{"tool":"run_command","cmd":"npm test"}</wesai_tool>',
    '<wesai_tool>{"tool":"replace_in_file","args":{"path":"x.ts","search":"drop","replace":""}}</wesai_tool>',
  ].join('\n');

  const calls = parseToolCalls(raw);
  assert.equal(calls.length, 5);
  assert.equal(calls[0].args.query, 'api(');
  assert.equal(calls[1].args.query, 'fetch(');
  assert.equal(calls[2].args.path, 'vite.config.ts');
  assert.equal(calls[2].args.search, 'a');
  assert.equal(calls[2].args.replace, 'b');
  assert.equal(calls[3].args.command, 'npm test');
  assert.equal(calls[4].args.replace, '');
});

