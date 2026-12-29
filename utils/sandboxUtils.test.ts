import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  isRunnableLanguage,
  isScriptRunnableLanguage,
  isTypeScriptLanguage,
  escapeInlineScriptContent,
  stripBasicTypeScriptTypes,
  stripScriptTagsForStaticPreview,
  buildArtifactSrcDoc,
} from './sandboxUtils.ts';

describe('sandboxUtils', () => {
  it('identifies runnable languages from language tag or filename', () => {
    assert.equal(isRunnableLanguage('html'), true);
    assert.equal(isRunnableLanguage('svg'), true);
    assert.equal(isRunnableLanguage('javascript'), true);
    assert.equal(isRunnableLanguage('js'), true);
    assert.equal(isRunnableLanguage('typescript'), true);
    assert.equal(isRunnableLanguage('ts'), true);
    assert.equal(isRunnableLanguage('', 'dashboard.html'), true);
    assert.equal(isRunnableLanguage('', 'helper.ts'), true);

    assert.equal(isRunnableLanguage('python'), false);
    assert.equal(isRunnableLanguage('bash'), false);
    assert.equal(isRunnableLanguage('json'), false);
    assert.equal(isRunnableLanguage('markdown'), false);
    assert.equal(isRunnableLanguage('csv'), false);
    assert.equal(isRunnableLanguage('text'), false);
  });

  it('distinguishes JS/TS script runners and TypeScript files', () => {
    assert.equal(isScriptRunnableLanguage('js'), true);
    assert.equal(isScriptRunnableLanguage('typescript'), true);
    assert.equal(isScriptRunnableLanguage('html'), false);
    assert.equal(isScriptRunnableLanguage('svg'), false);

    assert.equal(isTypeScriptLanguage('ts'), true);
    assert.equal(isTypeScriptLanguage('', 'index.tsx'), true);
    assert.equal(isTypeScriptLanguage('js'), false);
  });

  it('escapes closing script tags to avoid breaking iframe wrappers', () => {
    const input = 'const s = "</script><script>alert(1)</script>";';
    const escaped = escapeInlineScriptContent(input);
    assert.equal(escaped.includes('</script>'), false);
    assert.equal(escaped.includes('<\\/script>'), true);
  });

  it('strips basic TypeScript annotations while preserving runtime logic', () => {
    const ts = [
      'interface User {',
      '  name: string;',
      '  age: number;',
      '}',
      'type ID = string | number;',
      'const greeting: string = "Hello";',
      'function format(user: User, prefix: string = "Hi"): string {',
      '  return `${prefix} ${user.name}`;',
      '}',
      'const result = format({ name: "Ada", age: 36 });',
      'console.log(greeting, result);',
    ].join('\n');

    const js = stripBasicTypeScriptTypes(ts);
    assert.equal(js.includes('interface User'), false);
    assert.equal(js.includes('type ID'), false);
    assert.equal(js.includes(': string'), false);
    assert.equal(js.includes(': User'), false);
    assert.equal(js.includes('console.log(greeting, result);'), true);

    // Ensure stripped JS parses and executes cleanly
    const fn = new Function('console', js);
    const logs: unknown[] = [];
    fn({ log: (...args: unknown[]) => logs.push(args.join(' ')) });
    assert.deepEqual(logs, ['Hello Hi Ada']);
  });

  it('escapes mixed-case closing script tags', () => {
    const escaped = escapeInlineScriptContent('const x = "</SCRIPT>";');
    assert.equal(escaped.toLowerCase().includes('</script>'), false);
    assert.ok(escaped.includes('<\\/SCRIPT>'));
  });

  it('preserves string literals and following code around TypeScript-only syntax', () => {
    const ts = [
      'interface Weird { brace: "a}b"; }',
      'type Status = "open" | "closed"',
      'type Point = {',
      '  x: number;',
      '  y: number;',
      '};',
      'const label: string = "save as const";',
      'const shout: string = "Hello! World";',
      'const p = { x: 1, y: 2 } as const;',
      'console.log(label, shout, p.x + p.y);',
    ].join('\n');

    const js = stripBasicTypeScriptTypes(ts);
    assert.equal(js.includes('interface Weird'), false);
    assert.equal(js.includes('type Status'), false);
    assert.equal(js.includes('type Point'), false);
    assert.ok(js.includes('"save as const"'));
    assert.ok(js.includes('"Hello! World"'));

    const fn = new Function('console', js);
    const logs: unknown[] = [];
    fn({ log: (...args: unknown[]) => logs.push(args.join(' | ')) });
    assert.deepEqual(logs, ['save as const | Hello! World | 3']);
  });

  it('strips script tags and inline event handlers for static card previews', () => {
    const dirty = '<div><h1 onclick="alert(1)">Hello</h1><script>evil()</script><script src="x.js"></script><p>Safe</p></div>';
    const clean = stripScriptTagsForStaticPreview(dirty);
    assert.equal(clean.toLowerCase().includes('<script'), false);
    assert.equal(clean.toLowerCase().includes('onclick='), false);
    assert.ok(clean.includes('<h1>Hello</h1>'));
    assert.ok(clean.includes('<p>Safe</p>'));

    const unclosed = '<div>OK<script>alert(1)';
    assert.equal(stripScriptTagsForStaticPreview(unclosed), '<div>OK');
  });

  it('builds static scripts-off srcDoc with theme sync and no console interceptor', () => {
    const fullDoc = '<!DOCTYPE html><html lang="en"><head><title>KPI</title></head><body><h1>Dash</h1><script>console.log(1)</script></body></html>';
    const staticDoc = buildArtifactSrcDoc(fullDoc, 'html', 'kpi.html', {
      scriptsEnabled: false,
      theme: 'dark',
    });

    assert.equal(staticDoc.toLowerCase().includes('<script'), false);
    assert.equal(staticDoc.includes('WESAI_CONSOLE'), false);
    assert.ok(staticDoc.includes('class="dark"'));
    assert.ok(staticDoc.includes('<h1>Dash</h1>'));
    assert.ok(staticDoc.includes('pointer-events: none'));

    const interactiveDoc = buildArtifactSrcDoc(fullDoc, 'html', 'kpi.html', {
      scriptsEnabled: true,
    });
    assert.ok(interactiveDoc.includes('WESAI_CONSOLE'));
    assert.ok(interactiveDoc.includes('<script>'));
  });

  it('wraps HTML fragments and SVGs cleanly in static and interactive modes', () => {
    const svgDoc = buildArtifactSrcDoc('<svg><circle r="10"/><script>x()</script></svg>', 'svg', 'dot.svg', {
      scriptsEnabled: false,
      theme: 'light',
    });
    assert.equal(svgDoc.toLowerCase().includes('<script'), false);
    assert.ok(svgDoc.includes('<circle r="10"/>'));

    const jsInteractive = buildArtifactSrcDoc('console.log(42)', 'js', 'run.js', {
      scriptsEnabled: true,
    });
    assert.ok(jsInteractive.includes('WESAI_CONSOLE'));
    assert.ok(jsInteractive.includes('console.log(42)'));
  });
});
