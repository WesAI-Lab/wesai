import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createBlankSandboxArtifact,
  extractSandboxArtifactFromText,
  getAiEnabledPreference,
  setAiEnabledPreference,
} from './sandboxModeUtils';

describe('sandboxModeUtils', () => {
  it('defaults AI preference to true when window is unavailable and respects stored values', () => {
    assert.equal(getAiEnabledPreference('user-1'), true);

    const store = new Map<string, string>();
    const prevWindow = (globalThis as { window?: unknown }).window;
    (globalThis as { window: unknown }).window = {
      localStorage: {
        getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
      },
    };

    try {
      assert.equal(getAiEnabledPreference('user-1'), true);
      setAiEnabledPreference(false, 'user-1');
      assert.equal(getAiEnabledPreference('user-1'), false);
      assert.equal(getAiEnabledPreference('user-2'), true);
      setAiEnabledPreference(true, 'user-1');
      assert.equal(getAiEnabledPreference('user-1'), true);
    } finally {
      if (prevWindow === undefined) {
        delete (globalThis as { window?: unknown }).window;
      } else {
        (globalThis as { window?: unknown }).window = prevWindow;
      }
    }
  });

  it('extracts fenced artifacts, raw HTML, SVG, CSV, and markdown notes in Sandbox mode', () => {
    const fenced = extractSandboxArtifactFromText(
      'Check this:\n```csv:leads.csv\nname,tier\nAcme,Pro\n```',
      { sessionId: 's1', messageId: 'm1' }
    );
    assert.equal(fenced?.kind, 'csv');
    assert.equal(fenced?.fileName, 'leads.csv');
    assert.equal(fenced?.content, 'name,tier\nAcme,Pro');
    assert.equal(fenced?.sessionId, 's1');

    const html = extractSandboxArtifactFromText('<!DOCTYPE html><html><body><h1>Hi</h1></body></html>');
    assert.equal(html?.kind, 'html');
    assert.equal(html?.fileName, 'sandbox.html');

    const svg = extractSandboxArtifactFromText('<svg viewBox="0 0 24 24"><rect width="24" height="24"/></svg>');
    assert.equal(svg?.kind, 'svg');
    assert.equal(svg?.fileName, 'sandbox.svg');

    const csv = extractSandboxArtifactFromText('item,qty\napples,4\nbananas,2');
    assert.equal(csv?.kind, 'csv');
    assert.equal(csv?.fileName, 'sandbox.csv');

    const headingMd = extractSandboxArtifactFromText('# Meeting Notes\n\nFollow up next week.');
    assert.equal(headingMd?.kind, 'markdown');

    const shortText = extractSandboxArtifactFromText('just saving a quick reminder');
    assert.equal(shortText, null);
  });

  it('creates blank editable sandbox artifacts for csv, markdown, and html presets', () => {
    const csvBlank = createBlankSandboxArtifact('csv');
    assert.equal(csvBlank.kind, 'csv');
    assert.equal(csvBlank.fileName, 'sheet.csv');
    assert.equal(csvBlank.initialView, 'code');

    const mdBlank = createBlankSandboxArtifact('markdown');
    assert.equal(mdBlank.kind, 'markdown');
    assert.equal(mdBlank.fileName, 'notes.md');

    const htmlBlank = createBlankSandboxArtifact('html');
    assert.equal(htmlBlank.kind, 'html');
    assert.equal(htmlBlank.fileName, 'sandbox.html');
    assert.equal(htmlBlank.initialView, 'preview');
  });
});
