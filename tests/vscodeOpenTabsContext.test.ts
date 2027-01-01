import test from 'node:test';
import assert from 'node:assert/strict';
import {
  capOpenTabContent,
  formatCombinedContextLabel,
  formatOpenTabsPayloadBlock,
  MAX_OPEN_TAB_FILE_CHARS,
  type OpenTabFilePayload,
} from '../vscode-extension/src/openTabsContext';

test('capOpenTabContent slices cleanly to per-file and remaining total budgets', () => {
  const shortRes = capOpenTabContent('const x = 1;', 1000);
  assert.deepEqual(shortRes, { text: 'const x = 1;', truncated: false });

  const perFileCapped = capOpenTabContent('a'.repeat(MAX_OPEN_TAB_FILE_CHARS + 50), 150000);
  assert.equal(perFileCapped.text.length, MAX_OPEN_TAB_FILE_CHARS);
  assert.equal(perFileCapped.truncated, true);

  const remainingCapped = capOpenTabContent('abcdefghij', 4);
  assert.deepEqual(remainingCapped, { text: 'abcd', truncated: true });

  const zeroBudget = capOpenTabContent('abc', 0);
  assert.deepEqual(zeroBudget, { text: '', truncated: true });
});

test('formatOpenTabsPayloadBlock skips excluded files and formats numbered fenced blocks', () => {
  const tabs: OpenTabFilePayload[] = [
    {
      uri: 'file:///app/.env',
      fileName: '.env',
      languageId: 'dotenv',
      startLine: 1,
      endLine: 3,
      truncated: false,
      code: 'SECRET=123',
      excludedByFilter: true,
      matchedPattern: '.env',
    },
    {
      uri: 'file:///app/src/a.ts',
      fileName: 'src/a.ts',
      languageId: 'typescript',
      startLine: 1,
      endLine: 10,
      truncated: false,
      code: 'export const a = 1;',
    },
    {
      uri: 'file:///app/src/b.ts',
      fileName: 'src/b.ts',
      languageId: 'typescript',
      startLine: 1,
      endLine: 400,
      truncated: true,
      code: 'export const b = 2;',
    },
  ];

  const block = formatOpenTabsPayloadBlock(tabs);
  assert.ok(!block.includes('SECRET=123'));
  assert.ok(!block.includes('(.env,'));
  assert.ok(block.includes('Open tab file 1/2 (src/a.ts, lines 1-10):'));
  assert.ok(block.includes('```typescript\nexport const a = 1;\n```'));
  assert.ok(block.includes('Open tab file 2/2 (src/b.ts, lines 1-400, truncated):'));
});

test('formatCombinedContextLabel combines active file and additional open tabs cleanly', () => {
  const twoTabs: OpenTabFilePayload[] = [
    {
      uri: 'file:///app/src/a.ts',
      fileName: 'src/a.ts',
      languageId: 'typescript',
      startLine: 1,
      endLine: 12,
      truncated: false,
      code: 'a',
    },
    {
      uri: 'file:///app/src/b.ts',
      fileName: 'src/b.ts',
      languageId: 'typescript',
      startLine: 1,
      endLine: 25,
      truncated: false,
      code: 'b',
    },
  ];

  assert.equal(formatCombinedContextLabel('server.ts · 40 lines', []), 'server.ts · 40 lines');
  assert.equal(
    formatCombinedContextLabel('server.ts · 40 lines', [twoTabs[0]]),
    'server.ts · 40 lines (+1 open tab)'
  );
  assert.equal(
    formatCombinedContextLabel('server.ts · 40 lines', twoTabs),
    'server.ts · 40 lines (+2 open tabs)'
  );
  assert.equal(formatCombinedContextLabel(undefined, [twoTabs[0]]), 'a.ts · 12 lines');
  assert.equal(formatCombinedContextLabel(undefined, twoTabs), '2 open tabs (a.ts +1)');
  assert.equal(formatCombinedContextLabel(undefined, []), undefined);
});
