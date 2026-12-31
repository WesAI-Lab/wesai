import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  PREVIEW_VIEWPORT_ORDER,
  PREVIEW_VIEWPORT_PRESETS,
  getPreviewViewportPreset,
  normalizePreviewViewportMode,
} from './previewViewportUtils';

describe('previewViewportUtils', () => {
  it('defines desktop, tablet (768px), and mobile (390px) presets in order', () => {
    assert.deepEqual(PREVIEW_VIEWPORT_ORDER, ['desktop', 'tablet', 'mobile']);
    assert.equal(PREVIEW_VIEWPORT_PRESETS.desktop.widthPx, null);
    assert.equal(PREVIEW_VIEWPORT_PRESETS.tablet.widthPx, 768);
    assert.equal(PREVIEW_VIEWPORT_PRESETS.mobile.widthPx, 390);
  });

  it('normalizes unknown viewport values cleanly back to desktop', () => {
    assert.equal(normalizePreviewViewportMode('tablet'), 'tablet');
    assert.equal(normalizePreviewViewportMode('mobile'), 'mobile');
    assert.equal(normalizePreviewViewportMode('desktop'), 'desktop');
    assert.equal(normalizePreviewViewportMode('watch'), 'desktop');
    assert.equal(normalizePreviewViewportMode(null), 'desktop');
  });

  it('resolves preset objects safely from optional modes', () => {
    assert.equal(getPreviewViewportPreset(undefined).id, 'desktop');
    assert.equal(getPreviewViewportPreset('mobile').widthLabel, '390px');
    assert.equal(getPreviewViewportPreset('tablet').label, 'Tablet');
  });
});
