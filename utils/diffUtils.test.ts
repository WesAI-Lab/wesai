import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computeLineDiff } from './diffUtils';

describe('diffUtils', () => {
  it('identifies identical text with no additions or deletions', () => {
    const text = 'line 1\nline 2\nline 3';
    const result = computeLineDiff(text, text);

    assert.equal(result.hasChanges, false);
    assert.equal(result.summary.additions, 0);
    assert.equal(result.summary.deletions, 0);
    assert.equal(result.lines.length, 3);
    assert.ok(result.lines.every((l) => l.type === 'unchanged'));
  });

  it('detects single line modifications as deletion and addition', () => {
    const oldText = 'const x = 1;\nconst y = 2;';
    const newText = 'const x = 1;\nconst y = 3;';
    const result = computeLineDiff(oldText, newText);

    assert.equal(result.hasChanges, true);
    assert.equal(result.summary.additions, 1);
    assert.equal(result.summary.deletions, 1);
    assert.equal(result.lines.length, 3);

    assert.equal(result.lines[0].type, 'unchanged');
    assert.equal(result.lines[0].value, 'const x = 1;');
    assert.equal(result.lines[1].type, 'removed');
    assert.equal(result.lines[1].value, 'const y = 2;');
    assert.equal(result.lines[2].type, 'added');
    assert.equal(result.lines[2].value, 'const y = 3;');
  });

  it('detects pure insertions', () => {
    const oldText = 'line 1\nline 3';
    const newText = 'line 1\nline 2\nline 3';
    const result = computeLineDiff(oldText, newText);

    assert.equal(result.hasChanges, true);
    assert.equal(result.summary.additions, 1);
    assert.equal(result.summary.deletions, 0);
    assert.equal(result.lines[1].type, 'added');
    assert.equal(result.lines[1].value, 'line 2');
    assert.equal(result.lines[1].newLineNumber, 2);
  });

  it('detects pure deletions', () => {
    const oldText = 'line 1\nline 2\nline 3';
    const newText = 'line 1\nline 3';
    const result = computeLineDiff(oldText, newText);

    assert.equal(result.hasChanges, true);
    assert.equal(result.summary.additions, 0);
    assert.equal(result.summary.deletions, 1);
    assert.equal(result.lines[1].type, 'removed');
    assert.equal(result.lines[1].value, 'line 2');
    assert.equal(result.lines[1].oldLineNumber, 2);
  });

  it('handles empty inputs cleanly', () => {
    const emptyResult = computeLineDiff('', '');
    assert.equal(emptyResult.hasChanges, false);
    assert.equal(emptyResult.lines.length, 0);

    const fromEmpty = computeLineDiff('', 'new line');
    assert.equal(fromEmpty.hasChanges, true);
    assert.equal(fromEmpty.summary.additions, 1);
  });

  it('normalizes CRLF and CR line endings so identical content reports no changes', () => {
    const crlf = 'line 1\r\nline 2\rline 3';
    const lf = 'line 1\nline 2\nline 3';
    const result = computeLineDiff(crlf, lf);

    assert.equal(result.hasChanges, false);
    assert.equal(result.summary.additions, 0);
    assert.equal(result.summary.deletions, 0);
    assert.equal(result.lines.length, 3);
  });

  it('uses chunk diff fallback accurately for files exceeding 1500 lines', () => {
    const base = Array.from({ length: 1505 }, (_, i) => `row-${i + 1}`);
    const next = [...base];
    next[500] = 'row-501-updated';
    next.splice(1200, 0, 'row-inserted');

    const result = computeLineDiff(base.join('\n'), next.join('\n'));
    assert.equal(result.hasChanges, true);
    assert.equal(result.summary.deletions, 1);
    assert.equal(result.summary.additions, 2);
    assert.ok(result.lines.some((l) => l.type === 'removed' && l.value === 'row-501'));
    assert.ok(result.lines.some((l) => l.type === 'added' && l.value === 'row-501-updated'));
    assert.ok(result.lines.some((l) => l.type === 'added' && l.value === 'row-inserted'));
  });
});
