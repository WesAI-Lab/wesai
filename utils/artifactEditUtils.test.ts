import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildArtifactEditPrompts,
  formatAiEditVersionLabel,
  isAiEditableArtifactKind,
  stripCodeFenceFromArtifactEdit,
  validateArtifactEditRequest,
} from './artifactEditUtils';

describe('artifactEditUtils', () => {
  it('recognizes editable vs non-editable artifact kinds', () => {
    assert.equal(isAiEditableArtifactKind('html'), true);
    assert.equal(isAiEditableArtifactKind('svg'), true);
    assert.equal(isAiEditableArtifactKind('csv'), true);
    assert.equal(isAiEditableArtifactKind('markdown'), true);
    assert.equal(isAiEditableArtifactKind('code'), true);
    assert.equal(isAiEditableArtifactKind('pdf'), false);
    assert.equal(isAiEditableArtifactKind('image'), false);
  });

  it('validates edit requests and rejects missing instruction or PDF kind', () => {
    const missingInstr = validateArtifactEditRequest({
      instruction: '   ',
      content: '<h1>Hi</h1>',
      kind: 'html',
    });
    assert.equal(missingInstr.ok, false);

    const pdfRejected = validateArtifactEditRequest({
      instruction: 'Make text bigger',
      content: 'data:application/pdf;base64,AAA',
      kind: 'pdf',
    });
    assert.equal(pdfRejected.ok, false);

    const valid = validateArtifactEditRequest({
      instruction: '  Add a dark mode toggle  ',
      content: '<!DOCTYPE html><html><body>Hi</body></html>',
      kind: 'html',
      language: 'html',
      title: 'Dashboard',
    });
    assert.equal(valid.ok, true);
    if (valid.ok) {
      assert.equal(valid.data.instruction, 'Add a dark mode toggle');
      assert.equal(valid.data.kind, 'html');
      assert.equal(valid.data.title, 'Dashboard');
    }
  });

  it('builds structured system and user prompts containing artifact boundaries', () => {
    const { systemInstruction, prompt } = buildArtifactEditPrompts({
      instruction: 'Sort table rows by revenue descending',
      content: 'name,revenue\nAcme,100\nBeta,250',
      kind: 'csv',
      language: 'csv',
      title: 'Q1 Revenue',
    });

    assert.match(systemInstruction, /CSV dataset/i);
    assert.match(systemInstruction, /Return ONLY the complete, updated artifact content/i);
    assert.match(prompt, /<<<WESAI_ARTIFACT_START>>>/);
    assert.match(prompt, /Sort table rows by revenue descending/);
    assert.match(prompt, /<<<WESAI_ARTIFACT_END>>>/);
  });

  it('strips accidental outer markdown fences around HTML, SVG, and code', () => {
    const htmlWrapped = 'Here is the updated file:\n```html\n<!DOCTYPE html>\n<html><body>Updated</body></html>\n```';
    assert.equal(
      stripCodeFenceFromArtifactEdit(htmlWrapped, 'html', 'html'),
      '<!DOCTYPE html>\n<html><body>Updated</body></html>'
    );

    const svgWrapped = '```svg\n<svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="4" /></svg>\n```';
    assert.equal(
      stripCodeFenceFromArtifactEdit(svgWrapped, 'svg', 'svg'),
      '<svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="4" /></svg>'
    );
  });

  it('preserves inner code blocks inside Markdown documents while unwrapping explicit markdown wrappers', () => {
    const mdWithCodeBlock = '# Guide\n\n```ts\nconst x = 1;\n```\n\nDone.';
    assert.equal(
      stripCodeFenceFromArtifactEdit(mdWithCodeBlock, 'markdown', 'markdown'),
      mdWithCodeBlock
    );

    const mdOuterWrapped = '```markdown\n# Title\n\nBody text.\n```';
    assert.equal(
      stripCodeFenceFromArtifactEdit(mdOuterWrapped, 'markdown', 'markdown'),
      '# Title\n\nBody text.'
    );
  });

  it('strips echoed sentinel wrappers from local model outputs', () => {
    const echoed = '<<<WESAI_ARTIFACT_START>>>\n<h1>Hello</h1>\n<<<WESAI_ARTIFACT_END>>>';
    assert.equal(stripCodeFenceFromArtifactEdit(echoed, 'html', 'html'), '<h1>Hello</h1>');
  });

  it('formats concise AI edit version labels', () => {
    assert.equal(formatAiEditVersionLabel('  Add   export CSV button '), 'AI: Add export CSV button');
    const longLabel = formatAiEditVersionLabel('A'.repeat(100));
    assert.ok(longLabel.startsWith('AI: '));
    assert.ok(longLabel.endsWith('…'));
    assert.ok(longLabel.length <= 69);
  });
});
