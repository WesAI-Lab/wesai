import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMultiFileAppZipPackage,
  isMultiFileManifestArtifact,
} from './artifactZipUtils';
import { buildZipBytes, computeCrc32 } from './zipBuilder';

describe('artifactZipUtils', () => {
  it('returns null for non-manifest artifacts and detects multi-file manifests', () => {
    assert.equal(isMultiFileManifestArtifact('<html><body>Hi</body></html>', 'html', 'page.html'), false);
    assert.equal(
      buildMultiFileAppZipPackage({
        title: 'Plain HTML',
        content: '<html><body>Hi</body></html>',
        language: 'html',
        fileName: 'page.html',
      }),
      null
    );

    const manifestContent = JSON.stringify({
      entry: 'App.tsx',
      files: [
        {
          path: 'App.tsx',
          content: "import { Rocket } from 'lucide-react'; export default function App() { return <Rocket />; }",
        },
        {
          path: 'index.css',
          content: 'body { margin: 0; }',
        },
      ],
    });
    assert.equal(isMultiFileManifestArtifact(manifestContent, 'json', 'app.manifest.json'), true);

    const pkg = buildMultiFileAppZipPackage({
      title: 'Rocket Launcher Demo',
      content: manifestContent,
      language: 'json',
      fileName: 'app.manifest.json',
    });
    assert.ok(pkg);
    assert.equal(pkg.slug, 'rocket-launcher-demo');
    assert.equal(pkg.zipFileName, 'rocket-launcher-demo.zip');
    assert.equal(pkg.fileCount, 2);

    const entryPaths = pkg.entries.map((e) => e.path);
    assert.ok(entryPaths.includes('rocket-launcher-demo/App.tsx'));
    assert.ok(entryPaths.includes('rocket-launcher-demo/index.css'));
    assert.ok(entryPaths.includes('rocket-launcher-demo/package.json'));
    assert.ok(entryPaths.includes('rocket-launcher-demo/index.html'));
    assert.ok(entryPaths.includes('rocket-launcher-demo/README.md'));

    const pkgJsonEntry = pkg.entries.find((e) => e.path === 'rocket-launcher-demo/package.json');
    assert.ok(pkgJsonEntry && typeof pkgJsonEntry.content === 'string');
    const parsedPkg = JSON.parse(pkgJsonEntry.content) as { dependencies: Record<string, string> };
    assert.ok(parsedPkg.dependencies.react);
    assert.ok(parsedPkg.dependencies['lucide-react']);

    const bytes = buildZipBytes(pkg.entries);
    assert.ok(bytes instanceof Uint8Array);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    assert.equal(view.getUint32(0, true), 0x04034b50);
    assert.equal(view.getUint32(bytes.length - 22, true), 0x06054b50);
    assert.equal(view.getUint16(bytes.length - 14, true), pkg.entries.length);
  });

  it('does not overwrite user-provided package.json, index.html, or README.md', () => {
    const manifestContent = JSON.stringify({
      entry: 'src/App.tsx',
      files: [
        { path: 'src/App.tsx', content: 'export default function App() { return <div>Custom</div>; }' },
        { path: 'package.json', content: '{"name":"custom-user-pkg"}' },
        { path: 'README.md', content: '# Custom Readme' },
      ],
    });
    const pkg = buildMultiFileAppZipPackage({
      title: 'Custom App',
      content: manifestContent,
      language: 'json',
      fileName: 'app.manifest.json',
    });
    assert.ok(pkg);
    const pkgFiles = pkg.entries.filter((e) => e.path === 'custom-app/package.json');
    assert.equal(pkgFiles.length, 1);
    assert.equal(pkgFiles[0].content, '{"name":"custom-user-pkg"}');

    const readmeFiles = pkg.entries.filter((e) => e.path === 'custom-app/README.md');
    assert.equal(readmeFiles.length, 1);
    assert.equal(readmeFiles[0].content, '# Custom Readme');

    // Also sanity-check CRC32 output stays identical
    assert.equal(computeCrc32(new TextEncoder().encode('123456789')), 0xcbf43926);
  });
});
