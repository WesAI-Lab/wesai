import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildReactImportMap,
  buildReactSandboxSrcDoc,
  extractImportSpecifiers,
  findUnsupportedImports,
  isJsxOrTsxLanguage,
  isReactRunnableCode,
  prepareReactModuleCode,
  transpileReactCode,
} from './reactSandboxUtils';
import { buildArtifactSrcDoc } from './sandboxUtils';

describe('reactSandboxUtils', () => {
  it('detects JSX/TSX files and React JS/TS snippets accurately without catching plain JS', () => {
    assert.equal(isJsxOrTsxLanguage('tsx'), true);
    assert.equal(isJsxOrTsxLanguage('jsx'), true);
    assert.equal(isJsxOrTsxLanguage('', 'App.tsx'), true);
    assert.equal(isJsxOrTsxLanguage('js'), false);

    assert.equal(isReactRunnableCode('const x = 1;', 'tsx', 'App.tsx'), true);
    assert.equal(
      isReactRunnableCode(
        `import React from 'react'; export default function App() { return <div>Hi</div>; }`,
        'ts',
        'App.ts'
      ),
      true
    );
    assert.equal(isReactRunnableCode('console.log(42);', 'js', 'run.js'), false);
    assert.equal(isReactRunnableCode('print("hi")', 'python', 'app.py'), false);
  });

  it('flags unsupported local, CSS, and Node built-in imports clearly', () => {
    const src = [
      `import React from 'react';`,
      `import { Trophy } from 'lucide-react';`,
      `import Helper from './Helper';`,
      `import './styles.css';`,
      `import fs from 'node:fs';`,
    ].join('\n');

    const specs = extractImportSpecifiers(src);
    assert.ok(specs.includes('lucide-react'));
    assert.ok(specs.includes('./Helper'));

    const unsupported = findUnsupportedImports(src);
    assert.deepEqual(unsupported.relativeImports, ['./Helper']);
    assert.deepEqual(unsupported.cssImports, ['./styles.css']);
    assert.deepEqual(unsupported.nodeBuiltins, ['node:fs']);

    const doc = buildReactSandboxSrcDoc(src, true, 'App.tsx', '<script></script>', 'dark');
    assert.ok(doc.includes('React Sandbox Notice'));
    assert.ok(doc.includes('Local import: ./Helper'));
    assert.ok(doc.includes('CSS import: ./styles.css'));
    assert.ok(doc.includes('Node module: node:fs'));
  });

  it('builds import maps pinned to React 19 and esm.sh for bare packages', () => {
    const map = buildReactImportMap([
      'react',
      'lucide-react',
      'recharts',
      'date-fns',
      'date-fns/locale',
      'framer-motion',
      'zod',
      './local',
      'fs',
    ]);
    assert.ok(map.react.includes('esm.sh/react@19'));
    assert.ok(map['react-dom/client'].includes('esm.sh/react-dom@19'));
    assert.ok(map['lucide-react'].includes('esm.sh/lucide-react@0.555.0?external=react,react-dom'));
    assert.ok(map.recharts.includes('esm.sh/recharts@2.15.3?external=react,react-dom'));
    assert.ok(map['date-fns'].includes('esm.sh/date-fns@4.1.0?external=react,react-dom'));
    assert.ok(map['date-fns/locale'].includes('esm.sh/date-fns@4.1.0/locale?external=react,react-dom'));
    assert.ok(map['framer-motion'].includes('esm.sh/framer-motion@12.15.0?external=react,react-dom'));
    assert.ok(map.zod.includes('esm.sh/zod?external=react,react-dom'));
    assert.equal('./local' in map, false);
    assert.equal('fs' in map, false);
  });

  it('transpiles TSX with named and default exports and mounts the default component', () => {
    const tsx = `
import React, { useState } from 'react';
import { Sparkles } from 'lucide-react';

export function Badge({ label }: { label: string }) {
  return <span className="text-xs">{label}</span>;
}

export default function CounterApp() {
  const [count, setCount] = useState<number>(0);
  return (
    <div className="p-4">
      <Sparkles size={16} />
      <Badge label="Clicks" />
      <button onClick={() => setCount((c) => c + 1)}>{count}</button>
    </div>
  );
}
`;
    const transpiled = transpileReactCode(tsx, true);
    assert.equal(transpiled.ok, true);
    if (!transpiled.ok) return;

    const prepared = prepareReactModuleCode(transpiled.code);
    assert.equal(prepared.mountTarget, 'CounterApp');
    assert.equal(prepared.selfMounts, false);
    assert.equal(prepared.code.includes('export default'), false);
    assert.equal(prepared.code.includes('export function Badge'), false);

    const srcDoc = buildArtifactSrcDoc(tsx, 'tsx', 'CounterApp.tsx', {
      scriptsEnabled: true,
      theme: 'dark',
    });
    assert.ok(srcDoc.includes('class="dark"'));
    assert.ok(srcDoc.includes('cdn.tailwindcss.com'));
    const importMapIdx = srcDoc.indexOf('<script type="importmap">');
    const moduleScriptIdx = srcDoc.indexOf('<script type="module">');
    const firstScriptIdx = srcDoc.indexOf('<script');
    assert.notEqual(importMapIdx, -1);
    assert.notEqual(moduleScriptIdx, -1);
    assert.equal(importMapIdx, firstScriptIdx);
    assert.ok(importMapIdx < moduleScriptIdx);

    const mapMatch = srcDoc.match(/<script type="importmap">([\s\S]*?)<\/script>/);
    assert.ok(mapMatch, 'importmap script tag should exist');
    const parsedMap = JSON.parse(mapMatch[1]) as { imports?: Record<string, string> };
    assert.ok(parsedMap.imports, 'importmap must contain top-level "imports" object');
    assert.ok(parsedMap.imports.react?.startsWith('https://'));
    assert.ok(parsedMap.imports['react/jsx-runtime']?.startsWith('https://'));
    assert.ok(parsedMap.imports['react-dom']?.startsWith('https://'));
    assert.ok(parsedMap.imports['react-dom/client']?.startsWith('https://'));

    assert.ok(srcDoc.includes('React.createElement(CounterApp)'));
    assert.ok(srcDoc.includes('__WesAIErrorBoundary'));
    assert.ok(srcDoc.includes('WESAI_CONSOLE'));
  });

  it('prepends React import when omitted and handles syntax errors gracefully', () => {
    const jsxNoImport = `export default function Hello() { return <h1>Hi</h1>; }`;
    const transpiled = transpileReactCode(jsxNoImport, false);
    assert.equal(transpiled.ok, true);
    if (transpiled.ok) {
      const prepared = prepareReactModuleCode(transpiled.code);
      assert.ok(prepared.code.startsWith("import * as React from 'react';"));
      assert.equal(prepared.mountTarget, 'Hello');
    }

    const broken = `export default function Broken() { return <div><span>; }`;
    const errDoc = buildReactSandboxSrcDoc(broken, true, 'Broken.tsx', '<script></script>', 'light');
    assert.ok(errDoc.includes('Could not compile React/JSX snippet'));
  });
});
