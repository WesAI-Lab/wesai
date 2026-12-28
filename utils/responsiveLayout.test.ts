import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ARTIFACT_DEFAULT_WIDTH_RATIO,
  ARTIFACT_MIN_CHAT_WIDTH_PX,
  ARTIFACT_MIN_WIDTH_PX,
  DESKTOP_SIDEBAR_BREAKPOINT_PX,
  MOBILE_BREAKPOINT_PX,
  clampArtifactSplitWidth,
  getArtifactWidthBounds,
  isCompactNavigationWidth,
  isMobileViewportWidth,
} from './responsiveLayout';

describe('responsiveLayout', () => {
  it('distinguishes mobile (<768px), tablet drawer (768-1023px), and docked desktop (>=1024px)', () => {
    assert.equal(MOBILE_BREAKPOINT_PX, 768);
    assert.equal(DESKTOP_SIDEBAR_BREAKPOINT_PX, 1024);

    // Mobile phone (375px)
    assert.equal(isMobileViewportWidth(375), true);
    assert.equal(isCompactNavigationWidth(375), true);

    // Upper bound mobile (767px)
    assert.equal(isMobileViewportWidth(767), true);
    assert.equal(isCompactNavigationWidth(767), true);

    // Portrait tablet (768px): not full-screen mobile sheet, still uses drawer navigation
    assert.equal(isMobileViewportWidth(768), false);
    assert.equal(isCompactNavigationWidth(768), true);

    // Landscape / large tablet boundary (1023px)
    assert.equal(isMobileViewportWidth(1023), false);
    assert.equal(isCompactNavigationWidth(1023), true);

    // Desktop (>=1024px): docked sidebar
    assert.equal(isMobileViewportWidth(1024), false);
    assert.equal(isCompactNavigationWidth(1024), false);
    assert.equal(isCompactNavigationWidth(1440), false);
  });

  it('guarantees minimum readable chat width alongside split artifact pane on tablet', () => {
    // At 768px tablet width, chat keeps at least ARTIFACT_MIN_CHAT_WIDTH_PX (340px), leaving max 428px
    const tabletBounds = getArtifactWidthBounds(768);
    assert.equal(tabletBounds.minWidth, ARTIFACT_MIN_WIDTH_PX);
    assert.equal(tabletBounds.maxWidth, 768 - ARTIFACT_MIN_CHAT_WIDTH_PX);
    assert.ok(768 - tabletBounds.maxWidth >= ARTIFACT_MIN_CHAT_WIDTH_PX);

    // Even if user previously dragged artifact to 900px on desktop, resizing down to 768px clamps safely
    const clampedOnTablet = clampArtifactSplitWidth(768, 900);
    assert.equal(clampedOnTablet, 768 - ARTIFACT_MIN_CHAT_WIDTH_PX);

    // Default ratio width at 768px fits cleanly inside bounds
    const defaultTabletWidth = clampArtifactSplitWidth(768);
    assert.equal(defaultTabletWidth, Math.round(768 * ARTIFACT_DEFAULT_WIDTH_RATIO));
    assert.ok(defaultTabletWidth >= tabletBounds.minWidth);
    assert.ok(defaultTabletWidth <= tabletBounds.maxWidth);
  });

  it('scales and clamps artifact width sensibly on desktop and handles invalid viewports', () => {
    const desktopBounds = getArtifactWidthBounds(1440);
    assert.equal(desktopBounds.minWidth, ARTIFACT_MIN_WIDTH_PX);
    assert.equal(desktopBounds.maxWidth, Math.round(1440 * 0.72));

    assert.equal(clampArtifactSplitWidth(1440, 200), ARTIFACT_MIN_WIDTH_PX);
    assert.equal(clampArtifactSplitWidth(1440, 1400), desktopBounds.maxWidth);
    assert.equal(clampArtifactSplitWidth(1440, 680), 680);

    // Non-positive or NaN viewport widths fall back safely
    assert.deepEqual(getArtifactWidthBounds(0), { minWidth: ARTIFACT_MIN_WIDTH_PX, maxWidth: 960 });
    assert.deepEqual(getArtifactWidthBounds(Number.NaN), {
      minWidth: ARTIFACT_MIN_WIDTH_PX,
      maxWidth: 960,
    });
  });
});
