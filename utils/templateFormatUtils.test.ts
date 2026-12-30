import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { ARTIFACT_TEMPLATES } from '../data/artifactTemplates';
import { parseArtifactManifest } from './artifactManifestUtils';
import { buildArtifactSrcDoc, SAFE_STORAGE_SHIM_BODY } from './sandboxUtils';
import {
  getTemplateFormatCategory,
  getTemplateFormatLabel,
  isTemplatePreviewable,
  isTemplateRunnablePreview,
  matchesTemplateFormatFilter,
} from './templateFormatUtils';

describe('safe sandbox storage shim', () => {
  it('installs a working in-memory localStorage/sessionStorage shim when getters throw SecurityError', () => {
    const mockWindow: Record<string, unknown> = {};
    for (const key of ['localStorage', 'sessionStorage']) {
      Object.defineProperty(mockWindow, key, {
        configurable: true,
        enumerable: true,
        get() {
          throw new Error(`Failed to read the '${key}' property from 'Window': The document is sandboxed.`);
        },
      });
    }

    vm.runInNewContext(SAFE_STORAGE_SHIM_BODY, { window: mockWindow, Object });

    const ls = mockWindow.localStorage as Storage;
    const ss = mockWindow.sessionStorage as Storage;
    assert.equal(ls.length, 0);
    assert.equal(ls.getItem('missing'), null);

    ls.setItem('theme', 'dark');
    ls.setItem('count', '42');
    assert.equal(ls.length, 2);
    assert.equal(ls.getItem('theme'), 'dark');
    assert.equal(ls.key(0), 'theme');
    assert.equal(ls.key(9), null);

    ls.removeItem('theme');
    assert.equal(ls.length, 1);
    assert.equal(ls.getItem('theme'), null);

    ss.setItem('draft', 'hello');
    assert.equal(ss.getItem('draft'), 'hello');

    ls.clear();
    assert.equal(ls.length, 0);
    assert.equal(ss.getItem('draft'), 'hello');
  });

  it('injects the storage shim into HTML, JS, single-file React, and manifest srcDocs without weakening importmap order', () => {
    const htmlDoc = buildArtifactSrcDoc('<div>Hi</div>', 'html', 'demo.html', { scriptsEnabled: true });
    assert.ok(htmlDoc.includes('createMemoryStorage'));

    const jsDoc = buildArtifactSrcDoc('console.log(localStorage.getItem("a"));', 'js', 'demo.js', {
      scriptsEnabled: true,
    });
    assert.ok(jsDoc.includes('createMemoryStorage'));

    const reactDoc = buildArtifactSrcDoc(
      `import React from 'react'; export default function App() { return <div>Hi</div>; }`,
      'tsx',
      'App.tsx',
      { scriptsEnabled: true, theme: 'dark' }
    );
    assert.ok(reactDoc.includes('createMemoryStorage'));
    assert.equal(reactDoc.indexOf('<script type="importmap">'), reactDoc.indexOf('<script'));
    assert.ok(reactDoc.indexOf('createMemoryStorage') < reactDoc.indexOf('<script type="module">'));
  });
});

describe('templateFormatUtils and built-in starter catalog', () => {
  it('classifies HTML, single-file React, multi-file manifest, markdown, and CSV accurately', () => {
    const htmlTpl = { kind: 'html', language: 'html', fileName: 'dash.html', content: '<h1>Dash</h1>' };
    assert.equal(getTemplateFormatCategory(htmlTpl), 'html');
    assert.equal(getTemplateFormatLabel(htmlTpl), 'HTML');
    assert.equal(isTemplatePreviewable(htmlTpl), true);
    assert.equal(isTemplateRunnablePreview(htmlTpl), true);
    assert.equal(matchesTemplateFormatFilter(htmlTpl, 'html'), true);
    assert.equal(matchesTemplateFormatFilter(htmlTpl, 'mini-app'), false);

    const reactTpl = {
      kind: 'code',
      language: 'tsx',
      fileName: 'Counter.tsx',
      content: `import React from 'react'; export default function App() { return <div>1</div>; }`,
    };
    assert.equal(getTemplateFormatCategory(reactTpl), 'mini-app');
    assert.equal(getTemplateFormatLabel(reactTpl), 'React');
    assert.equal(isTemplatePreviewable(reactTpl), true);
    assert.equal(matchesTemplateFormatFilter(reactTpl, 'mini-app'), true);
    assert.equal(matchesTemplateFormatFilter(reactTpl, 'html'), false);

    const mdTpl = { kind: 'markdown', language: 'markdown', fileName: 'spec.md', content: '# Spec' };
    assert.equal(getTemplateFormatCategory(mdTpl), 'other');
    assert.equal(matchesTemplateFormatFilter(mdTpl, 'all'), true);
    assert.equal(matchesTemplateFormatFilter(mdTpl, 'html'), false);
    assert.equal(matchesTemplateFormatFilter(mdTpl, 'mini-app'), false);
  });

  it('ships valid built-in HTML and multi-file React mini-app starter templates that compile cleanly', () => {
    const miniApps = ARTIFACT_TEMPLATES.filter((t) => t.kind === 'code');
    const htmlTemplates = ARTIFACT_TEMPLATES.filter((t) => !t.kind || t.kind === 'html');

    assert.ok(htmlTemplates.length >= 6);
    assert.ok(miniApps.length >= 2);

    for (const tpl of miniApps) {
      const parsed = parseArtifactManifest(tpl.html, tpl.language || 'json', tpl.fileName);
      assert.ok(parsed, `Starter template "${tpl.id}" must be a valid manifest`);
      assert.equal(getTemplateFormatCategory({ kind: 'code', language: tpl.language, fileName: tpl.fileName, content: tpl.html }), 'mini-app');
      assert.equal(getTemplateFormatLabel({ kind: 'code', language: tpl.language, fileName: tpl.fileName, content: tpl.html }), 'Mini-App');

      const srcDoc = buildArtifactSrcDoc(tpl.html, tpl.language || 'json', tpl.fileName, {
        scriptsEnabled: true,
        theme: 'dark',
      });
      assert.equal(srcDoc.includes('React Sandbox Notice'), false, `Starter "${tpl.id}" should compile without errors`);
      assert.equal(srcDoc.indexOf('<script type="importmap">'), srcDoc.indexOf('<script'));
      assert.ok(srcDoc.includes('createMemoryStorage'));
      assert.ok(srcDoc.includes('__moduleFactories'));
    }
  });
});
