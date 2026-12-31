import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  extractArtifactsFromSessions,
  extractPrimaryPreviewableArtifact,
  updateArtifactInMessage,
} from './artifactExtractor';
import { computeArtifactKey } from './artifactVersionUtils';
import { Session, Role, MessageType } from '../types';

describe('artifactExtractor', () => {
  it('extracts artifacts from sessions accurately', () => {
    const session: Session = {
      id: 'sess-1',
      title: 'Coding Session',
      mode: 'chat',
      tags: [],
      createdAt: 1000,
      updatedAt: 2000,
      messages: [
        {
          id: 'msg-1',
          role: Role.MODEL,
          type: MessageType.TEXT,
          content: 'Here is your calculator:\n\n```html:calc.html\n<div id="calc"></div>\n```\nEnjoy!',
          timestamp: 1500,
        },
      ],
    };

    const artifacts = extractArtifactsFromSessions([session]);
    assert.equal(artifacts.length, 1);
    assert.equal(artifacts[0].kind, 'html');
    assert.equal(artifacts[0].title, 'calc.html');
    assert.equal(artifacts[0].content, '<div id="calc"></div>');
    assert.equal(artifacts[0].sessionId, 'sess-1');
    assert.equal(artifacts[0].messageId, 'msg-1');
  });

  it('updates an artifact inside code fences preserving surrounding prose', () => {
    const originalMsg =
      'Here is the updated tool:\n\n```html:dashboard.html\n<div>Version 1</div>\n```\nLet me know if you need tweaks.';
    const originalArtifact = '<div>Version 1</div>';
    const newArtifact = '<div>Version 2 with analytics</div>';

    const updated = updateArtifactInMessage(
      originalMsg,
      originalArtifact,
      newArtifact,
      'html',
      'dashboard.html'
    );

    assert.ok(updated.startsWith('Here is the updated tool:\n\n```html:dashboard.html\n'));
    assert.ok(updated.includes('<div>Version 2 with analytics</div>'));
    assert.ok(updated.endsWith('\n```\nLet me know if you need tweaks.'));
  });

  it('updates standalone documents in place', () => {
    const originalDoc = '# My Product Spec\n\n- Feature A\n- Feature B';
    const newDoc = '# My Product Spec\n\n- Feature A\n- Feature B\n- Feature C';

    const updated = updateArtifactInMessage(originalDoc, originalDoc, newDoc);
    assert.equal(updated, newDoc);
  });

  it('renames fenced code header metadata when newFileName and newLanguage are provided', () => {
    const originalMsg = 'Draft:\n\n```js:script.js\nconsole.log(1);\n```\nDone.';
    const updated = updateArtifactInMessage(
      originalMsg,
      'console.log(1);',
      'console.log(2);',
      'javascript',
      'script.js',
      'app.ts',
      'typescript'
    );

    assert.equal(updated, 'Draft:\n\n```typescript:app.ts\nconsole.log(2);\n```\nDone.');
  });

  it('auto-opens multi-file React app.manifest.json in preview mode with message provenance', () => {
    const manifestJson = JSON.stringify(
      {
        entry: 'App.tsx',
        files: [
          {
            path: 'App.tsx',
            content: 'import React from "react";\nexport default function App() { return <h1>Dashboard</h1>; }',
          },
        ],
      },
      null,
      2
    );
    const md = [
      'Here is a tiny icon:',
      '```svg:icon.svg',
      '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/></svg>',
      '```',
      '',
      'And here is the React app:',
      '```json:app.manifest.json',
      manifestJson,
      '```',
    ].join('\n');

    const extracted = extractPrimaryPreviewableArtifact(md, {
      sessionId: 'sess-react-1',
      messageId: 'msg-react-1',
    });
    assert.ok(extracted);
    assert.equal(extracted.kind, 'code');
    assert.equal(extracted.fileName, 'app.manifest.json');
    assert.equal(extracted.initialView, 'preview');
    assert.equal(extracted.sessionId, 'sess-react-1');
    assert.equal(extracted.messageId, 'msg-react-1');

    // A second message with a different manifest produces a distinct ID and artifactKey
    const secondManifestJson = JSON.stringify(
      {
        entry: 'App.tsx',
        files: [
          {
            path: 'App.tsx',
            content: 'import React from "react";\nexport default function App() { return <h1>Notes App</h1>; }',
          },
        ],
      },
      null,
      2
    );
    const second = extractPrimaryPreviewableArtifact(
      `\`\`\`json:app.manifest.json\n${secondManifestJson}\n\`\`\``,
      { sessionId: 'sess-react-1', messageId: 'msg-react-2' }
    );
    assert.ok(second);
    assert.notEqual(computeArtifactKey(extracted), computeArtifactKey(second));
  });

  it('auto-opens single-file runnable React TSX blocks in preview mode', () => {
    const md = [
      '```tsx:Counter.tsx',
      'import React, { useState } from "react";',
      'export default function Counter() {',
      '  const [count, setCount] = useState(0);',
      '  return <button onClick={() => setCount(c => c + 1)}>{count}</button>;',
      '}',
      '```',
    ].join('\n');

    const extracted = extractPrimaryPreviewableArtifact(md, {
      sessionId: 'sess-tsx',
      messageId: 'msg-tsx',
    });
    assert.ok(extracted);
    assert.equal(extracted.fileName, 'Counter.tsx');
    assert.equal(extracted.initialView, 'preview');
    assert.equal(extracted.sessionId, 'sess-tsx');
    assert.equal(extracted.messageId, 'msg-tsx');
  });
});
