import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  addManifestFile,
  createManifestStarterContent,
  isArtifactManifest,
  isManifestLanguageOrName,
  normalizeManifestPath,
  parseArtifactManifest,
  removeManifestFile,
  renameManifestFile,
  resolveRelativeModulePath,
  serializeArtifactManifest,
  updateManifestFileContent,
} from './artifactManifestUtils';
import { buildArtifactSrcDoc, isRunnableLanguage } from './sandboxUtils';
import { extractSandboxArtifactFromText } from './sandboxModeUtils';

describe('artifactManifestUtils', () => {
  it('normalizes paths and rejects traversal attempts', () => {
    assert.equal(normalizeManifestPath('./src/components/Card.tsx'), 'src/components/Card.tsx');
    assert.equal(normalizeManifestPath('/App.tsx'), 'App.tsx');
    assert.equal(normalizeManifestPath('components\\Button.tsx'), 'components/Button.tsx');
    assert.equal(normalizeManifestPath('../secret.ts'), null);
    assert.equal(normalizeManifestPath('src/../../etc/passwd'), null);
    assert.equal(normalizeManifestPath(''), null);
  });

  it('parses both { entry, files } objects and bare arrays, selecting a sensible default entry', () => {
    const objJson = JSON.stringify({
      entry: 'src/App.tsx',
      files: [
        { path: 'src/index.css', content: '.card { padding: 12px; }' },
        { path: 'src/App.tsx', content: 'export default function App() { return <div className="card">Hi</div>; }' },
      ],
    });
    const parsedObj = parseArtifactManifest(objJson, 'json', 'app.manifest.json');
    assert.ok(parsedObj);
    assert.equal(parsedObj.entry, 'src/App.tsx');
    assert.equal(parsedObj.files.length, 2);
    assert.equal(parsedObj.files[0].language, 'css');
    assert.equal(parsedObj.files[1].language, 'tsx');

    const bareArray = JSON.stringify([
      { path: './components/Header.tsx', content: 'export function Header() { return <header>Yo</header>; }' },
      { path: 'App.tsx', content: "import { Header } from './components/Header'; export default function App() { return <Header />; }" },
    ]);
    const parsedArr = parseArtifactManifest(bareArray, 'json', null);
    assert.ok(parsedArr);
    assert.equal(parsedArr.entry, 'App.tsx');
    assert.equal(parsedArr.files[0].path, 'components/Header.tsx');

    // Reject path traversal inside manifest
    const badTraversal = JSON.stringify({
      files: [{ path: '../evil.tsx', content: 'export default () => null;' }],
    });
    assert.equal(parseArtifactManifest(badTraversal, 'json', 'app.manifest.json'), null);

    // Reject legacy /mnt/data BASE64 handle manifests without plain content strings
    const legacyHandle = JSON.stringify([
      { path: 'App.tsx', file: { file_name: '/mnt/data/src/App.tsx', storage_type: 'BASE64' } },
    ]);
    assert.equal(isArtifactManifest(legacyHandle, 'json', 'app.manifest.json'), false);

    // Do not misclassify plain JSON doc arrays with no code/css files
    const docsOnly = JSON.stringify([{ path: 'notes.md', content: '# hello' }]);
    assert.equal(parseArtifactManifest(docsOnly, 'json', 'data.json'), null);
    // Explicit manifest filename still accepts it
    assert.ok(parseArtifactManifest(docsOnly, 'json', 'app.manifest.json'));
  });

  it('resolves relative module imports including extensionless and index files', () => {
    const files = new Set([
      'src/App.tsx',
      'src/components/Card.tsx',
      'src/utils/index.ts',
      'src/index.css',
      'src/data/items.json',
    ]);
    assert.equal(resolveRelativeModulePath('src/App.tsx', './components/Card', files), 'src/components/Card.tsx');
    assert.equal(resolveRelativeModulePath('src/App.tsx', './utils', files), 'src/utils/index.ts');
    assert.equal(resolveRelativeModulePath('src/components/Card.tsx', '../index.css', files), 'src/index.css');
    assert.equal(resolveRelativeModulePath('src/components/Card.tsx', '../data/items', files), 'src/data/items.json');
    assert.equal(resolveRelativeModulePath('src/components/Card.tsx', '../../outside', files), null);
    assert.equal(resolveRelativeModulePath('src/App.tsx', './Missing', files), null);
  });

  it('updates and serializes manifest file contents cleanly', () => {
    const original = parseArtifactManifest(
      JSON.stringify({
        entry: 'App.tsx',
        files: [
          { path: 'App.tsx', content: 'old' },
          { path: 'index.css', content: 'body {}' },
        ],
      }),
      'json',
      'app.manifest.json'
    );
    assert.ok(original);
    const updated = updateManifestFileContent(original, 'App.tsx', 'new');
    assert.equal(updated.files[0].content, 'new');
    assert.equal(updated.files[1].content, 'body {}');
    const serialized = serializeArtifactManifest(updated);
    const reparsed = JSON.parse(serialized) as { entry: string; files: Array<{ path: string; content: string }> };
    assert.equal(reparsed.entry, 'App.tsx');
    assert.equal(reparsed.files[0].content, 'new');
  });

  it('routes multi-file manifests through buildArtifactSrcDoc with valid importmap first and injected CSS', () => {
    assert.equal(isManifestLanguageOrName('json', 'app.manifest.json'), true);
    assert.equal(isManifestLanguageOrName('manifest', null), true);
    assert.equal(isRunnableLanguage('json', 'app.manifest.json'), true);

    const manifestJson = JSON.stringify({
      entry: 'App.tsx',
      files: [
        {
          path: 'index.css',
          content: '@tailwind base;\n@tailwind utilities;\n.hero-card { border-radius: 12px; }',
        },
        {
          path: 'data/config.json',
          content: JSON.stringify({ title: 'Manifest Demo' }),
        },
        {
          path: 'components/Greeting.tsx',
          content: `
import React from 'react';
import { Sparkles } from 'lucide-react';
export function Greeting({ text }: { text: string }) {
  return <h1 className="hero-card"><Sparkles size={16} />{text}</h1>;
}
`,
        },
        {
          path: 'App.tsx',
          content: `
import React from 'react';
import './index.css';
import config from './data/config.json';
import { Greeting } from './components/Greeting';
export default function App() {
  return <Greeting text={config.title} />;
}
`,
        },
      ],
    });

    const srcDoc = buildArtifactSrcDoc(manifestJson, 'json', 'app.manifest.json', {
      scriptsEnabled: true,
      theme: 'dark',
    });

    const importMapIdx = srcDoc.indexOf('<script type="importmap">');
    const moduleScriptIdx = srcDoc.indexOf('<script type="module">');
    const firstScriptIdx = srcDoc.indexOf('<script');
    assert.notEqual(importMapIdx, -1);
    assert.equal(importMapIdx, firstScriptIdx);
    assert.ok(importMapIdx < moduleScriptIdx);

    const mapMatch = srcDoc.match(/<script type="importmap">([\s\S]*?)<\/script>/);
    assert.ok(mapMatch);
    const parsedMap = JSON.parse(mapMatch[1]) as { imports?: Record<string, string> };
    assert.ok(parsedMap.imports?.react?.startsWith('https://'));
    assert.ok(parsedMap.imports?.['react-dom/client']?.startsWith('https://'));
    assert.ok(parsedMap.imports?.['lucide-react']?.includes('esm.sh/lucide-react'));

    assert.ok(srcDoc.includes('<style data-wesai-file="index.css">'));
    assert.equal(srcDoc.includes('@tailwind base;'), false);
    assert.ok(srcDoc.includes('.hero-card { border-radius: 12px; }'));
    assert.ok(srcDoc.includes('__moduleFactories'));
    assert.ok(srcDoc.includes('__WesAIErrorBoundary'));
    assert.ok(srcDoc.includes('"components/Greeting.tsx"'));
    assert.ok(srcDoc.includes('"data/config.json"'));
    assert.ok(srcDoc.includes('class="dark"'));

    // Missing relative file triggers clean notice card
    const missingFileJson = JSON.stringify({
      entry: 'App.tsx',
      files: [{ path: 'App.tsx', content: `import { Nope } from './Nope'; export default function App() { return <Nope />; }` }],
    });
    const missingDoc = buildArtifactSrcDoc(missingFileJson, 'json', 'app.manifest.json', {
      scriptsEnabled: true,
      theme: 'light',
    });
    assert.ok(missingDoc.includes('React Sandbox Notice'));
    assert.ok(missingDoc.includes('Missing file for import &quot;./Nope&quot;'));

    // Compile error triggers clean notice card
    const brokenJson = JSON.stringify({
      entry: 'App.tsx',
      files: [{ path: 'App.tsx', content: `export default function App() { return <div><span>; }` }],
    });
    const brokenDoc = buildArtifactSrcDoc(brokenJson, 'json', 'app.manifest.json', {
      scriptsEnabled: true,
      theme: 'light',
    });
    assert.ok(brokenDoc.includes('Could not compile one or more files in the manifest'));
  });

  it('detects fenced and raw manifest artifacts in sandboxModeUtils with preview initialView', () => {
    const manifestJson = JSON.stringify({
      entry: 'App.tsx',
      files: [{ path: 'App.tsx', content: 'export default function App() { return <div>Ok</div>; }' }],
    });

    const fenced = extractSandboxArtifactFromText(`\`\`\`json:app.manifest.json\n${manifestJson}\n\`\`\``);
    assert.ok(fenced);
    assert.equal(fenced.initialView, 'preview');
    assert.equal(fenced.fileName, 'app.manifest.json');

    const raw = extractSandboxArtifactFromText(manifestJson);
    assert.ok(raw);
    assert.equal(raw.initialView, 'preview');
    assert.equal(raw.fileName, 'app.manifest.json');
  });

  it('adds, renames (preserving entry and rejecting collisions), and removes manifest files cleanly', () => {
    const base = parseArtifactManifest(
      JSON.stringify({
        entry: 'App.tsx',
        files: [
          { path: 'App.tsx', content: 'export default function App() { return null; }' },
          { path: 'styles.css', content: 'body {}' },
        ],
      }),
      'json',
      'app.manifest.json'
    );
    assert.ok(base);

    const starter = createManifestStarterContent('components/stat-card.tsx');
    assert.ok(starter.includes('export function StatCard'));

    const added = addManifestFile(base, './components/stat-card.tsx', starter);
    assert.ok(added);
    assert.equal(added.addedPath, 'components/stat-card.tsx');
    assert.equal(added.manifest.files.length, 3);
    assert.equal(addManifestFile(added.manifest, 'components/stat-card.tsx', ''), null);

    // Renaming a non-entry file updates path + inferred language
    const renamedHelper = renameManifestFile(added.manifest, 'styles.css', 'styles/main.css');
    assert.ok(renamedHelper);
    assert.equal(renamedHelper.renamedPath, 'styles/main.css');
    assert.equal(renamedHelper.manifest.entry, 'App.tsx');

    // Renaming the entry file updates entry pointer cleanly
    const renamedEntry = renameManifestFile(renamedHelper.manifest, 'App.tsx', 'src/MainApp.tsx');
    assert.ok(renamedEntry);
    assert.equal(renamedEntry.manifest.entry, 'src/MainApp.tsx');

    // Reject renaming into an existing sibling path or traversal path
    assert.equal(renameManifestFile(renamedEntry.manifest, 'src/MainApp.tsx', 'styles/main.css'), null);
    assert.equal(renameManifestFile(renamedEntry.manifest, 'src/MainApp.tsx', '../evil.tsx'), null);

    // Removing the entry file selects a sensible replacement entry, and refuses removing the final file
    const afterRemoveEntry = removeManifestFile(renamedEntry.manifest, 'src/MainApp.tsx');
    assert.ok(afterRemoveEntry);
    assert.equal(afterRemoveEntry.entry, 'components/stat-card.tsx');
    const downToOne = removeManifestFile(afterRemoveEntry, 'styles/main.css');
    assert.ok(downToOne);
    assert.equal(removeManifestFile(downToOne, 'components/stat-card.tsx'), null);
  });
});
