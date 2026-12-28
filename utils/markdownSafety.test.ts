import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { MarkdownRenderers } from '../components/MarkdownRenderers';

describe('MarkdownRenderers XSS & URL safety', () => {
  it('escapes raw HTML scripts and event handlers without executing active markup', () => {
    const payload = [
      'Hello world',
      '',
      '<script>alert("xss")</script>',
      '',
      '<img src="x" onerror="alert(1)" />',
      '',
      '<svg onload="alert(2)"></svg>',
    ].join('\n');

    const html = renderToStaticMarkup(
      React.createElement(
        ReactMarkdown,
        { remarkPlugins: [remarkGfm], components: MarkdownRenderers as any },
        payload
      )
    );

    assert.doesNotMatch(html, /<script[\s>]/i);
    assert.doesNotMatch(html, /<img[\s>]/i);
    assert.doesNotMatch(html, /<svg[\s>]/i);
    assert.match(html, /&lt;script&gt;/i);
    assert.match(html, /&lt;img src=&quot;x&quot;/i);
    assert.match(html, /&lt;svg onload=&quot;alert\(2\)&quot;&gt;/i);
    assert.match(html, /Hello world/);
  });

  it('neutralizes javascript: links rendered inside markdown', () => {
    const payload = '[Click me](javascript:alert(1)) and [Safe](https://example.com)';

    const html = renderToStaticMarkup(
      React.createElement(
        ReactMarkdown,
        { remarkPlugins: [remarkGfm], components: MarkdownRenderers as any },
        payload
      )
    );

    assert.doesNotMatch(html, /href="javascript:/i);
    assert.match(html, /href="https:\/\/example\.com"/);
  });
});
