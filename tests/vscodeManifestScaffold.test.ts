import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyExactSearchReplace,
  buildManifestScaffoldPlan,
  parseAppManifestJson,
} from '../vscode-extension/src/manifestScaffold';

test('parseAppManifestJson validates entries, blocks path traversal, deduplicates, and picks entry fallback', () => {
  const valid = JSON.stringify({
    entry: 'src/main.tsx',
    files: [
      { path: 'src/main.tsx', content: 'console.log("hi");' },
      { path: 'SRC/MAIN.TSX', content: 'console.log("dup");' },
      { path: '../evil.ts', content: 'hack' },
      { path: 'src/App.tsx', content: 'export default function App() { return null; }' },
    ],
  });

  const parsed = parseAppManifestJson(valid);
  assert.ok(parsed);
  assert.equal(parsed.entry, 'src/main.tsx');
  assert.equal(parsed.files.length, 2);
  assert.equal(parsed.files[0].path, 'src/main.tsx');
  assert.equal(parsed.files[0].content, 'console.log("hi");');
  assert.equal(parsed.files[1].path, 'src/App.tsx');

  const fallbackEntry = parseAppManifestJson(
    JSON.stringify({
      entry: 'missing.tsx',
      files: [
        { path: 'src/helper.ts', content: 'export const x = 1;' },
        { path: 'src/index.tsx', content: 'export {};' },
      ],
    })
  );
  assert.ok(fallbackEntry);
  assert.equal(fallbackEntry.entry, 'src/index.tsx');

  assert.equal(parseAppManifestJson('not json'), null);
  assert.equal(parseAppManifestJson('{"files":[]}'), null);
  assert.equal(
    parseAppManifestJson(JSON.stringify({ files: [{ path: '../outside.ts', content: 'nope' }] })),
    null
  );
});

test('buildManifestScaffoldPlan auto-generates package.json, index.html, README.md and detects deps', () => {
  const rawJson = JSON.stringify({
    entry: 'src/main.tsx',
    files: [
      {
        path: 'src/main.tsx',
        content: `import { Sparkles } from 'lucide-react';
import { LineChart } from 'recharts';
import clsx from 'clsx';
import { format } from 'date-fns';
export const ok = [Sparkles, LineChart, clsx, format];`,
      },
    ],
  });

  const plan = buildManifestScaffoldPlan({
    rawJson,
    title: 'My Timer App',
    targetFolder: 'tools/timer',
  });
  assert.ok(plan);
  assert.equal(plan.slug, 'my-timer-app');
  assert.equal(plan.entry, 'tools/timer/src/main.tsx');

  const pkg = plan.files.find((f) => f.relativePath === 'tools/timer/package.json');
  assert.ok(pkg);
  assert.equal(pkg.generated, true);
  const pkgObj = JSON.parse(pkg.content) as { dependencies: Record<string, string> };
  assert.ok(pkgObj.dependencies['lucide-react']);
  assert.ok(pkgObj.dependencies.recharts);
  assert.ok(pkgObj.dependencies.clsx);
  assert.ok(pkgObj.dependencies['date-fns']);

  const html = plan.files.find((f) => f.relativePath === 'tools/timer/index.html');
  assert.ok(html);
  assert.ok(html.content.includes('/src/main.tsx'));
  assert.ok(html.content.includes('<title>My Timer App</title>'));

  const readme = plan.files.find((f) => f.relativePath === 'tools/timer/README.md');
  assert.ok(readme);
  assert.ok(readme.content.includes('`src/main.tsx`'));

  assert.equal(
    buildManifestScaffoldPlan({ rawJson, title: 'Bad', targetFolder: '../escape' }),
    null
  );
});

test('applyExactSearchReplace enforces unique verbatim match and preserves CRLF line endings', () => {
  const crlf = 'const a = 1;\r\nconst b = 2;\r\nconst c = 3;\r\n';
  const updated = applyExactSearchReplace(crlf, 'const b = 2;', 'const b = 20;');
  assert.equal(updated.ok, true);
  if (updated.ok) {
    assert.equal(updated.occurrences, 1);
    assert.equal(updated.nextText, 'const a = 1;\r\nconst b = 20;\r\nconst c = 3;\r\n');
  }

  const missing = applyExactSearchReplace(crlf, 'const z = 9;', 'const z = 10;');
  assert.equal(missing.ok, false);

  const dup = 'item\nitem\n';
  const ambiguous = applyExactSearchReplace(dup, 'item', 'changed');
  assert.equal(ambiguous.ok, false);

  const empty = applyExactSearchReplace(crlf, '', 'x');
  assert.equal(empty.ok, false);
});
