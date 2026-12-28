import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildArtifactPromptContext,
  extractUpdatedArtifactCode,
  buildFixErrorChatPrompt,
} from './artifactContextUtils.ts';

describe('artifactContextUtils', () => {
  it('formats artifact source code and prioritizes runtime errors in console context', () => {
    const ctx = buildArtifactPromptContext({
      artifact: {
        title: 'Revenue Dashboard',
        fileName: 'dashboard.html',
        kind: 'html',
        language: 'html',
        content: '<!doctype html><html><body><h1>Hi</h1></body></html>',
      },
      consoleLogs: [
        { level: 'log', message: 'Booted', timestamp: 1 },
        { level: 'error', message: 'ReferenceError: chart is not defined (line 42)', timestamp: 2 },
      ],
    });

    assert.ok(ctx);
    assert.ok(ctx.includes('dashboard.html'));
    assert.ok(ctx.includes('<!doctype html>'));
    assert.ok(ctx.includes('1 error'));
    assert.ok(ctx.includes('[ERROR] ReferenceError: chart is not defined (line 42)'));
    assert.ok(ctx.includes('[LOG] Booted'));
  });

  it('returns undefined for PDF or empty artifacts', () => {
    assert.equal(
      buildArtifactPromptContext({
        artifact: { title: 'Doc.pdf', kind: 'pdf', language: 'pdf', content: 'data:application/pdf;base64,...' },
      }),
      undefined
    );
    assert.equal(
      buildArtifactPromptContext({
        artifact: { title: 'Empty.html', kind: 'html', language: 'html', content: '   ' },
      }),
      undefined
    );
  });

  it('extracts the last matching fenced code block and ignores unrelated snippets', () => {
    const reply = [
      'Here is a bash command to test:',
      '```bash\nnpm run build\n```',
      'And here is the updated page:',
      '```html\n<!doctype html>\n<html><body><p>Fixed</p></body></html>\n```',
    ].join('\n\n');

    const extracted = extractUpdatedArtifactCode(reply, {
      kind: 'html',
      language: 'html',
      fileName: 'index.html',
    });
    assert.equal(extracted, '<!doctype html>\n<html><body><p>Fixed</p></body></html>');

    const unrelated = '```python\nprint("hi")\n```';
    assert.equal(
      extractUpdatedArtifactCode(unrelated, { kind: 'html', language: 'html' }),
      null
    );
  });

  it('extracts JS/TS alias fences properly', () => {
    const reply = '```javascript\nconsole.log("ok");\n```';
    assert.equal(
      extractUpdatedArtifactCode(reply, { kind: 'code', language: 'js' }),
      'console.log("ok");'
    );
  });

  it('builds a concise Fix Error prompt from deduplicated runtime errors', () => {
    const prompt = buildFixErrorChatPrompt('app.html', [
      { level: 'error', message: 'Boom', timestamp: 1 },
      { level: 'error', message: 'Boom', timestamp: 2 },
      { level: 'warn', message: 'Ignored warning', timestamp: 3 },
    ]);
    assert.equal(prompt, 'Fix the runtime error in app.html:\nBoom');
  });

  it('retains early runtime errors even when more than 40 subsequent logs occur', () => {
    const logs = [
      { level: 'error' as const, message: 'Initial boot crash', timestamp: 1 },
      ...Array.from({ length: 50 }, (_, i) => ({
        level: 'log' as const,
        message: `Heartbeat ${i + 1}`,
        timestamp: i + 2,
      })),
    ];

    const ctx = buildArtifactPromptContext({
      artifact: {
        title: 'Monitor',
        fileName: 'monitor.html',
        kind: 'html',
        language: 'html',
        content: '<!doctype html><html><body>OK</body></html>',
      },
      consoleLogs: logs,
    });

    assert.ok(ctx);
    assert.ok(ctx.includes('1 error, 51 total entries'));
    assert.ok(ctx.includes('[ERROR] Initial boot crash'));
  });

  it('respects tight maxChars budgets while preserving console errors', () => {
    const ctx = buildArtifactPromptContext({
      artifact: {
        title: 'Huge App',
        fileName: 'huge.html',
        kind: 'html',
        language: 'html',
        content: '<!doctype html><html><body>' + 'x'.repeat(5000) + '</body></html>',
      },
      consoleLogs: [{ level: 'error', message: 'TypeError: nope', timestamp: 1 }],
      maxChars: 900,
    });

    assert.ok(ctx);
    assert.ok(ctx.length <= 900);
    assert.ok(ctx.includes('[ERROR] TypeError: nope'));
  });

  it('infers accepted fence language from fileName when language is empty or generic', () => {
    const reply = '```ts\nexport const total = 42;\n```';
    assert.equal(
      extractUpdatedArtifactCode(reply, {
        kind: 'code',
        language: '',
        fileName: 'calc.ts',
      }),
      'export const total = 42;'
    );
    assert.equal(
      extractUpdatedArtifactCode(reply, {
        kind: 'code',
        language: 'text',
        fileName: 'calc.ts',
      }),
      'export const total = 42;'
    );
  });

  it('extracts markdown wrapped in 4-backtick fences containing nested code blocks', () => {
    const reply = [
      'Here is the updated guide:',
      '````markdown',
      '# Setup Guide',
      '',
      '```bash',
      'npm install',
      '```',
      '',
      'Done.',
      '````',
    ].join('\n');

    const extracted = extractUpdatedArtifactCode(reply, {
      kind: 'markdown',
      language: 'markdown',
      fileName: 'README.md',
    });

    assert.equal(extracted, '# Setup Guide\n\n```bash\nnpm install\n```\n\nDone.');
  });

  it('rejects malformed HTML or SVG blocks and handles untagged full docs safely', () => {
    assert.equal(
      extractUpdatedArtifactCode('```html\nnot actually html\n```', { kind: 'html', language: 'html' }),
      null
    );
    assert.equal(
      extractUpdatedArtifactCode('```svg\n<div>not svg</div>\n```', { kind: 'svg', language: 'svg' }),
      null
    );
    assert.equal(
      extractUpdatedArtifactCode('```\n<!DOCTYPE html><html></html>\n```', { kind: 'html', language: 'html' }),
      '<!DOCTYPE html><html></html>'
    );
    assert.equal(
      extractUpdatedArtifactCode('```\n<svg viewBox="0 0 10 10"></svg>\n```', { kind: 'svg', language: 'svg' }),
      '<svg viewBox="0 0 10 10"></svg>'
    );
  });

  it('builds a fallback Fix Error prompt when no error entries exist', () => {
    assert.equal(
      buildFixErrorChatPrompt('widget.html', [{ level: 'warn', message: 'Slow frame', timestamp: 1 }]),
      'Please check widget.html for runtime issues and return the fixed file.'
    );
  });
});
