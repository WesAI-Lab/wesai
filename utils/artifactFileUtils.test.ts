import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildArtifactFileInfo,
  defaultExtensionForArtifact,
  getExtensionMeta,
  normalizeExtension,
  sanitizeArtifactBaseName,
  splitArtifactFileName,
} from './artifactFileUtils.ts';

describe('artifactFileUtils', () => {
  it('normalizes extensions by stripping leading dots, whitespace, and punctuation', () => {
    assert.equal(normalizeExtension('  .MD '), 'md');
    assert.equal(normalizeExtension('..tsx!'), 'tsx');
    assert.equal(normalizeExtension('PY'), 'py');
    assert.equal(normalizeExtension('...'), '');
  });

  it('sanitizes unsafe path characters from base names', () => {
    assert.equal(sanitizeArtifactBaseName('my/report:*?"<>|v2'), 'my report v2');
    assert.equal(sanitizeArtifactBaseName('..draft..'), 'draft');
    assert.equal(sanitizeArtifactBaseName('   '), '');
  });

  it('resolves extension metadata including aliases', () => {
    assert.equal(getExtensionMeta('htm')?.kind, 'html');
    assert.equal(getExtensionMeta('markdown')?.ext, 'md');
    assert.equal(getExtensionMeta('yml')?.language, 'yaml');
    assert.equal(getExtensionMeta('py')?.language, 'python');
    assert.equal(getExtensionMeta('customext'), null);
  });

  it('returns sensible default extensions for artifact kinds and languages', () => {
    assert.equal(defaultExtensionForArtifact('html'), 'html');
    assert.equal(defaultExtensionForArtifact('svg'), 'svg');
    assert.equal(defaultExtensionForArtifact('csv'), 'csv');
    assert.equal(defaultExtensionForArtifact('markdown'), 'md');
    assert.equal(defaultExtensionForArtifact('code', 'typescript'), 'ts');
    assert.equal(defaultExtensionForArtifact('code', 'python'), 'py');
    assert.equal(defaultExtensionForArtifact('code', 'unknown'), 'txt');
  });

  it('splits existing filenames accurately and falls back cleanly', () => {
    assert.deepEqual(splitArtifactFileName('sales_report.csv', 'Sales', 'csv'), {
      baseName: 'sales_report',
      ext: 'csv',
    });
    assert.deepEqual(splitArtifactFileName(null, 'Product Spec', 'markdown'), {
      baseName: 'Product Spec',
      ext: 'md',
    });
    assert.deepEqual(splitArtifactFileName('archive.v1.ts', 'Archive', 'code', 'typescript'), {
      baseName: 'archive.v1',
      ext: 'ts',
    });
  });

  it('builds validated file info and handles custom extensions and errors', () => {
    const htmlRes = buildArtifactFileInfo({
      baseName: 'kpi-board',
      ext: '.HTML',
    });
    assert.equal(htmlRes.ok, true);
    if (htmlRes.ok) {
      assert.equal(htmlRes.fileName, 'kpi-board.html');
      assert.equal(htmlRes.kind, 'html');
      assert.equal(htmlRes.language, 'html');
    }

    const customRes = buildArtifactFileInfo({
      baseName: 'notes',
      ext: 'mdx',
      fallbackLanguage: 'markdown',
      fallbackKind: 'markdown',
    });
    assert.equal(customRes.ok, true);
    if (customRes.ok) {
      assert.equal(customRes.fileName, 'notes.mdx');
      assert.equal(customRes.kind, 'markdown');
      assert.equal(customRes.language, 'markdown');
    }

    assert.equal(buildArtifactFileInfo({ baseName: '///', ext: 'md' }).ok, false);
    assert.equal(buildArtifactFileInfo({ baseName: 'doc', ext: '!!' }).ok, false);
  });
});
