import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractAllModuleSpecifiers,
  extractManifestPackageDependencies,
  normalizeBarePackageName,
} from '../utils/artifactDependencyUtils';
import { buildMultiFileAppZipPackage } from '../utils/artifactZipUtils';
import {
  buildMultiFileReactSandboxSrcDoc,
  buildReactSandboxSrcDoc,
} from '../utils/reactSandboxUtils';

test('extractAllModuleSpecifiers captures static, side-effect, re-export, dynamic, and require imports while skipping types and comments', () => {
  const sample = `
    // import fake from 'commented-out-pkg';
    /* import alsoFake from 'block-comment-pkg'; */
    import type { Foo } from 'type-only-pkg';
    import React, { useState } from 'react';
    import 'animate.css';
    import {
      Sparkles,
    } from 'lucide-react';
    export type { Bar } from 'export-type-only';
    export { format } from 'date-fns/format';
    export * from '@tanstack/react-query';
    const mod = await import('zod');
    const cjs = require('lodash/debounce');
  `;

  const specs = extractAllModuleSpecifiers(sample);
  assert.ok(specs.includes('react'));
  assert.ok(specs.includes('animate.css'));
  assert.ok(specs.includes('lucide-react'));
  assert.ok(specs.includes('date-fns/format'));
  assert.ok(specs.includes('@tanstack/react-query'));
  assert.ok(specs.includes('zod'));
  assert.ok(specs.includes('lodash/debounce'));
  assert.ok(!specs.includes('commented-out-pkg'));
  assert.ok(!specs.includes('block-comment-pkg'));
  assert.ok(!specs.includes('type-only-pkg'));
  assert.ok(!specs.includes('export-type-only'));
});

test('normalizeBarePackageName handles scoped packages, subpaths, built-ins, and relative/url imports', () => {
  assert.equal(normalizeBarePackageName('@tanstack/react-query/devtools'), '@tanstack/react-query');
  assert.equal(normalizeBarePackageName('lodash/debounce'), 'lodash');
  assert.equal(normalizeBarePackageName('./utils'), null);
  assert.equal(normalizeBarePackageName('../shared/a'), null);
  assert.equal(normalizeBarePackageName('node:crypto'), null);
  assert.equal(normalizeBarePackageName('fs'), null);
  assert.equal(normalizeBarePackageName('https://cdn.example.com/lib.js'), null);
  assert.equal(normalizeBarePackageName('styles.css'), null);
});

test('buildMultiFileAppZipPackage extracts pinned and unpinned dependencies and warns in README', () => {
  const manifestJson = JSON.stringify({
    entry: 'src/App.tsx',
    files: [
      {
        path: 'src/App.tsx',
        content: `
          import React from 'react';
          import { Sparkles } from 'lucide-react';
          import { z } from 'zod';
          import { useQuery } from '@tanstack/react-query';
          export default function App() { return <div>{Sparkles ? 'ok' : ''}</div>; }
        `,
      },
      {
        path: 'notes.md',
        content: `import fake from 'markdown-only-pkg';`,
      },
    ],
  });

  const pkg = buildMultiFileAppZipPackage({
    title: 'Query Tool',
    content: manifestJson,
    language: 'json',
    fileName: 'app.manifest.json',
  });
  assert.ok(pkg);

  const packageJsonEntry = pkg.entries.find((e) => e.path.endsWith('/package.json'));
  assert.ok(packageJsonEntry);
  const parsedPkg = JSON.parse(String(packageJsonEntry.content)) as {
    dependencies: Record<string, string>;
  };
  assert.equal(parsedPkg.dependencies['lucide-react'], '^0.555.0');
  assert.equal(parsedPkg.dependencies.zod, 'latest');
  assert.equal(parsedPkg.dependencies['@tanstack/react-query'], 'latest');
  assert.equal(parsedPkg.dependencies['markdown-only-pkg'], undefined);

  const readmeEntry = pkg.entries.find((e) => e.path.endsWith('/README.md'));
  assert.ok(readmeEntry);
  assert.ok(String(readmeEntry.content).includes('Unpinned Dependencies to Review'));
  assert.ok(String(readmeEntry.content).includes('`zod`'));
  assert.ok(String(readmeEntry.content).includes('`@tanstack/react-query`'));

  const direct = extractManifestPackageDependencies([
    { path: 'src/index.ts', content: `const x = import('canvas-confetti');` },
  ]);
  assert.deepEqual(direct.unpinnedPackages, ['canvas-confetti']);
});

test('React sandbox single-file and multi-file srcDocs emit strict connect-src none CSP', () => {
  const single = buildReactSandboxSrcDoc(
    `export default function App() { return <h1>Hi</h1>; }`,
    true,
    'Demo',
    '',
    'dark'
  );
  assert.ok(single.includes('http-equiv="Content-Security-Policy"'));
  assert.ok(single.includes("connect-src 'none'"));
  assert.ok(single.includes('https://esm.sh'));
  assert.ok(single.includes('https://cdn.tailwindcss.com'));

  const multi = buildMultiFileReactSandboxSrcDoc(
    {
      entry: 'src/App.tsx',
      files: [
        {
          path: 'src/App.tsx',
          language: 'tsx',
          content: `import React from 'react'; export default function App() { return <h1>Hi</h1>; }`,
        },
      ],
    },
    'Multi Demo',
    '',
    'light'
  );
  assert.ok(multi.includes('http-equiv="Content-Security-Policy"'));
  assert.ok(multi.includes("connect-src 'none'"));
  assert.ok(multi.includes("object-src 'none'"));
});
