import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeLineDiffStats,
  resolveSnippetDiffReplacement,
} from '../vscode-extension/src/pendingChanges';

test('computeLineDiffStats returns zero for identical content', () => {
  const sample = 'const a = 1;\nconst b = 2;\n';
  assert.deepEqual(computeLineDiffStats(sample, sample), {
    addedLines: 0,
    removedLines: 0,
  });
});

test('computeLineDiffStats counts modified, added, and removed lines accurately', () => {
  const before = [
    'export function calc(x: number) {',
    '  const discount = x * 0.5;',
    '  const free = x > 5000;',
    '  return free ? 0 : 795;',
    '}',
  ].join('\n');

  const after = [
    'export function calc(x: number) {',
    '  const discount = Math.min(x, x * 0.5);',
    '  const clamped = Math.max(0, x - discount);',
    '  const free = clamped >= 5000;',
    '  return free ? 0 : 795;',
    '}',
  ].join('\n');

  assert.deepEqual(computeLineDiffStats(before, after), {
    addedLines: 3,
    removedLines: 2,
  });
});

test('computeLineDiffStats handles new files, deleted content, and CRLF', () => {
  assert.deepEqual(computeLineDiffStats('', 'line1\nline2\n'), {
    addedLines: 2,
    removedLines: 0,
  });
  assert.deepEqual(computeLineDiffStats('line1\r\nline2\r\n', 'line1\nline2\n'), {
    addedLines: 0,
    removedLines: 0,
  });
  assert.deepEqual(computeLineDiffStats('a\nb\nc\n', ''), {
    addedLines: 0,
    removedLines: 3,
  });
});

test('resolveSnippetDiffReplacement patches small snippets surgically and refuses unsafe full-file wipes', () => {
  const pricing = [
    'export const FREE_SHIPPING_THRESHOLD_CENTS = 5000;',
    'export const FLAT_SHIPPING_CENTS = 795;',
    '',
    'export function calculateCartSummary(items: number[], discountPercent = 0) {',
    '  const subtotalCents = items.reduce((s, n) => s + n, 0);',
    '  const discountCents = Math.round(subtotalCents * (discountPercent / 100));',
    '  const afterDiscount = subtotalCents - discountCents;',
    '  const shippingCents =',
    '    afterDiscount > FREE_SHIPPING_THRESHOLD_CENTS ? 0 : FLAT_SHIPPING_CENTS;',
    '  return { subtotalCents, discountCents, shippingCents, totalCents: afterDiscount + shippingCents };',
    '}',
  ].join('\n');

  // 1-line threshold fix splices only line 9 with preserved indentation
  const oneLineFix = 'afterDiscount >= FREE_SHIPPING_THRESHOLD_CENTS ? 0 : FLAT_SHIPPING_CENTS;';
  const patchedOne = resolveSnippetDiffReplacement(pricing, oneLineFix);
  assert.equal(patchedOne.kind, 'patch');
  if (patchedOne.kind === 'patch') {
    assert.equal(patchedOne.startLine, 9);
    assert.ok(patchedOne.proposedFull.includes('export function calculateCartSummary'));
    assert.ok(patchedOne.proposedFull.includes('    afterDiscount >= FREE_SHIPPING_THRESHOLD_CENTS ? 0 : FLAT_SHIPPING_CENTS;'));
  }

  // Multi-line snippet replacing a single-line const declaration preserves surrounding file
  const multiLineFix = [
    'const discountCents = Math.min(',
    '  subtotalCents,',
    '  Math.round(subtotalCents * (discountPercent / 100))',
    ');',
  ].join('\n');
  const patchedMulti = resolveSnippetDiffReplacement(pricing, multiLineFix);
  assert.equal(patchedMulti.kind, 'patch');
  if (patchedMulti.kind === 'patch') {
    assert.equal(patchedMulti.startLine, 6);
    assert.ok(patchedMulti.proposedFull.includes('export const FREE_SHIPPING_THRESHOLD_CENTS'));
    assert.ok(patchedMulti.proposedFull.includes('  const discountCents = Math.min('));
  }

  // Already-applied snippet must NOT propose a diff
  assert.deepEqual(
    resolveSnippetDiffReplacement(
      pricing,
      'const afterDiscount = subtotalCents - discountCents;'
    ),
    { kind: 'already_present' }
  );

  // Unrelated short snippet must NOT wipe the file
  assert.deepEqual(
    resolveSnippetDiffReplacement(pricing, 'console.log("hello world");'),
    { kind: 'needs_selection' }
  );
});

test('resolveSnippetDiffReplacement parses diff fenced blocks cleanly without eating return statement or pasting +/- markers', () => {
  const pricing = [
    '  const subtotalCents = items.reduce((s, n) => s + n, 0);',
    '  const discountCents = Math.round(subtotalCents * (discountPercent / 100));',
    '  const afterDiscount = subtotalCents - discountCents;',
    '',
    '  const shippingCents =',
    '    afterDiscount > FREE_SHIPPING_THRESHOLD_CENTS ? 0 : FLAT_SHIPPING_CENTS;',
    '',
    '  return {',
    '    subtotalCents,',
    '    discountCents,',
    '    shippingCents,',
    '    totalCents: afterDiscount + shippingCents,',
    '  };',
    '}',
  ].join('\n');

  const diffSnippet = [
    '  const shippingCents =',
    '-   afterDiscount > FREE_SHIPPING_THRESHOLD_CENTS ? 0 : FLAT_SHIPPING_CENTS;',
    '+   afterDiscount >= FREE_SHIPPING_THRESHOLD_CENTS ? 0 : FLAT_SHIPPING_CENTS;',
  ].join('\n');

  const res = resolveSnippetDiffReplacement(pricing, diffSnippet, 'diff');
  assert.equal(res.kind, 'patch');
  if (res.kind === 'patch') {
    assert.equal(res.startLine, 5);
    assert.equal(res.endLine, 6);
    assert.ok(res.proposedFull.includes('    afterDiscount >= FREE_SHIPPING_THRESHOLD_CENTS ? 0 : FLAT_SHIPPING_CENTS;'));
    assert.ok(res.proposedFull.includes('return {'));
    assert.ok(res.proposedFull.includes('totalCents: afterDiscount + shippingCents,'));
    assert.ok(!res.proposedFull.includes('\n-'));
    assert.ok(!res.proposedFull.includes('\n+'));
  }

  // Already-applied diff block returns already_present instead of failing destructively
  if (res.kind === 'patch') {
    assert.deepEqual(
      resolveSnippetDiffReplacement(res.proposedFull, diffSnippet, 'diff'),
      { kind: 'already_present' }
    );
  }
});
