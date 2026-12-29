import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  extractArtifactsFromSessions,
  extractPrimaryPreviewableArtifact,
  updateArtifactInMessage,
} from './artifactExtractor';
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
});
