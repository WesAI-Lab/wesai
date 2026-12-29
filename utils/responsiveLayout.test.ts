import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ARTIFACT_AUTO_COLLAPSE_SIDEBAR_MAX_WIDTH_PX,
  ARTIFACT_BALANCED_HEADER_WIDTH_PX,
  ARTIFACT_COMPACT_HEADER_WIDTH_PX,
  ARTIFACT_DEFAULT_WIDTH_RATIO,
  ARTIFACT_MIN_CHAT_WIDTH_PX,
  ARTIFACT_MIN_WIDTH_PX,
  ARTIFACT_SPLIT_BREAKPOINT_PX,
  DESKTOP_SIDEBAR_BREAKPOINT_PX,
  MOBILE_BREAKPOINT_PX,
  SHORT_VIEWPORT_HEIGHT_PX,
  SIDEBAR_COLLAPSED_WIDTH_PX,
  WORKSPACE_COMPACT_WIDTH_PX,
  WORKSPACE_MEDIUM_WIDTH_PX,
  clampArtifactSplitWidth,
  getArtifactHeaderTier,
  getArtifactWidthBounds,
  getWorkspaceLayoutTier,
  isArtifactSplitViewportWidth,
  isCompactNavigationWidth,
  isMobileViewportWidth,
  isShortViewportHeight,
  isSplitLayoutEligible,
  resolveWorkspaceLayoutTier,
  shouldAutoCollapseSidebarForArtifact,
  shouldUseCompactArtifactHeader,
} from './responsiveLayout';

describe('responsiveLayout', () => {
  it('distinguishes mobile (<768px), compact nav (<1024px), compact PC overlay (1024-1179px), and split (>=1180px)', () => {
    assert.equal(MOBILE_BREAKPOINT_PX, 768);
    assert.equal(DESKTOP_SIDEBAR_BREAKPOINT_PX, 1024);
    assert.equal(ARTIFACT_SPLIT_BREAKPOINT_PX, 1180);
    assert.equal(ARTIFACT_AUTO_COLLAPSE_SIDEBAR_MAX_WIDTH_PX, 1366);
    assert.equal(SIDEBAR_COLLAPSED_WIDTH_PX, 64);

    // Mobile / half-screen split window (<768px)
    assert.equal(isMobileViewportWidth(640), true);
    assert.equal(isCompactNavigationWidth(640), true);
    assert.equal(isArtifactSplitViewportWidth(640), false);

    // Upper bound mobile (767px)
    assert.equal(isMobileViewportWidth(767), true);
    assert.equal(isCompactNavigationWidth(767), true);
    assert.equal(isArtifactSplitViewportWidth(767), false);

    // Tablet / split desktop window (768-1023px): overlay sidebar + overlay artifact
    assert.equal(isMobileViewportWidth(768), false);
    assert.equal(isCompactNavigationWidth(768), true);
    assert.equal(isArtifactSplitViewportWidth(768), false);
    assert.equal(isCompactNavigationWidth(1023), true);
    assert.equal(isArtifactSplitViewportWidth(1023), false);

    // Small PC / 1024-1179px: docked sidebar, but overlay artifact avoids 3-pane squeeze
    assert.equal(isCompactNavigationWidth(1024), false);
    assert.equal(isArtifactSplitViewportWidth(1024), false);
    assert.equal(isArtifactSplitViewportWidth(1179), false);
    assert.equal(isSplitLayoutEligible(1179, 64), false);

    // Compact laptop / desktop split (>=1180px)
    assert.equal(isArtifactSplitViewportWidth(1180), true);
    assert.equal(isSplitLayoutEligible(1180, 64), true);
    assert.equal(isSplitLayoutEligible(1440, 272), true);
  });

  it('guarantees minimum readable chat width alongside split artifact pane considering sidebar width', () => {
    // At 1180px with collapsed sidebar (64px), remaining width is 1116px
    const compactLaptopBounds = getArtifactWidthBounds(1180, 64);
    const availableAt1180 = 1180 - 64;
    assert.equal(compactLaptopBounds.minWidth, ARTIFACT_MIN_WIDTH_PX);
    assert.equal(compactLaptopBounds.maxWidth, availableAt1180 - ARTIFACT_MIN_CHAT_WIDTH_PX);
    assert.ok(availableAt1180 - compactLaptopBounds.maxWidth >= ARTIFACT_MIN_CHAT_WIDTH_PX);

    // Clamping a large previous width respects remaining space after sidebar
    const clampedAt1280 = clampArtifactSplitWidth(1280, 1000, 64);
    assert.equal(clampedAt1280, 1280 - 64 - ARTIFACT_MIN_CHAT_WIDTH_PX);
    assert.ok(1280 - 64 - clampedAt1280 >= ARTIFACT_MIN_CHAT_WIDTH_PX);

    // Default ratio width uses remaining space cleanly
    const defaultAt1280 = clampArtifactSplitWidth(1280, undefined, 64);
    assert.equal(defaultAt1280, Math.round((1280 - 64) * ARTIFACT_DEFAULT_WIDTH_RATIO));
    assert.ok(defaultAt1280 >= compactLaptopBounds.minWidth);

    // If an abnormally wide sidebar leaves insufficient room for chat + artifact, split eligibility returns false
    assert.equal(isSplitLayoutEligible(1180, 500), false);
  });

  it('scales and clamps artifact width sensibly on desktop and handles invalid viewports', () => {
    const desktopBounds = getArtifactWidthBounds(1440, 0);
    assert.equal(desktopBounds.minWidth, ARTIFACT_MIN_WIDTH_PX);
    assert.equal(desktopBounds.maxWidth, Math.round(1440 * 0.72));

    assert.equal(clampArtifactSplitWidth(1440, 200, 0), ARTIFACT_MIN_WIDTH_PX);
    assert.equal(clampArtifactSplitWidth(1440, 1400, 0), desktopBounds.maxWidth);
    assert.equal(clampArtifactSplitWidth(1440, 680, 0), 680);

    // Non-positive or NaN viewport widths fall back safely
    assert.deepEqual(getArtifactWidthBounds(0), { minWidth: ARTIFACT_MIN_WIDTH_PX, maxWidth: 960 });
    assert.deepEqual(getArtifactWidthBounds(Number.NaN), {
      minWidth: ARTIFACT_MIN_WIDTH_PX,
      maxWidth: 960,
    });
  });

  it('auto-collapses open desktop sidebar on compact PC screens (1024-1365px)', () => {
    assert.equal(shouldAutoCollapseSidebarForArtifact(900, true), false);
    assert.equal(shouldAutoCollapseSidebarForArtifact(1024, true), true);
    assert.equal(shouldAutoCollapseSidebarForArtifact(1280, true), true);
    assert.equal(shouldAutoCollapseSidebarForArtifact(1365, true), true);
    assert.equal(shouldAutoCollapseSidebarForArtifact(1365, false), false);
    assert.equal(shouldAutoCollapseSidebarForArtifact(1366, true), false);
    assert.equal(shouldAutoCollapseSidebarForArtifact(1440, true), false);
  });

  it('maps artifact panel widths to compact, balanced, and full header tiers', () => {
    assert.equal(ARTIFACT_COMPACT_HEADER_WIDTH_PX, 500);
    assert.equal(ARTIFACT_BALANCED_HEADER_WIDTH_PX, 780);

    assert.equal(getArtifactHeaderTier(360, false), 'compact');
    assert.equal(getArtifactHeaderTier(499, false), 'compact');
    assert.equal(getArtifactHeaderTier(500, false), 'balanced');
    assert.equal(getArtifactHeaderTier(620, false), 'balanced');
    assert.equal(getArtifactHeaderTier(779, false), 'balanced');
    assert.equal(getArtifactHeaderTier(780, false), 'full');
    assert.equal(getArtifactHeaderTier(1200, false), 'full');

    // Overlay viewports always use compact header
    assert.equal(getArtifactHeaderTier(900, true), 'compact');
    assert.equal(shouldUseCompactArtifactHeader(499, false), true);
    assert.equal(shouldUseCompactArtifactHeader(500, false), false);
    assert.equal(shouldUseCompactArtifactHeader(900, true), true);
    assert.equal(shouldUseCompactArtifactHeader(0, false), true);
    assert.equal(shouldUseCompactArtifactHeader(Number.NaN, false), true);
  });

  it('detects short laptop viewport heights (<=780px)', () => {
    assert.equal(SHORT_VIEWPORT_HEIGHT_PX, 780);
    assert.equal(isShortViewportHeight(680), true);
    assert.equal(isShortViewportHeight(720), true);
    assert.equal(isShortViewportHeight(768), true);
    assert.equal(isShortViewportHeight(780), true);
    assert.equal(isShortViewportHeight(781), false);
    assert.equal(isShortViewportHeight(900), false);
    assert.equal(isShortViewportHeight(0), false);
    assert.equal(isShortViewportHeight(Number.NaN), false);
  });

  it('maps workspace container widths to compact, medium, and wide tiers', () => {
    assert.equal(WORKSPACE_COMPACT_WIDTH_PX, 640);
    assert.equal(WORKSPACE_MEDIUM_WIDTH_PX, 900);

    assert.equal(getWorkspaceLayoutTier(340), 'compact');
    assert.equal(getWorkspaceLayoutTier(639), 'compact');
    assert.equal(getWorkspaceLayoutTier(640), 'medium');
    assert.equal(getWorkspaceLayoutTier(899), 'medium');
    assert.equal(getWorkspaceLayoutTier(900), 'wide');
    assert.equal(getWorkspaceLayoutTier(1440), 'wide');

    assert.equal(getWorkspaceLayoutTier(0), 'wide');
    assert.equal(getWorkspaceLayoutTier(Number.NaN), 'wide');
  });

  it('enforces compact layout on mobile viewports even when containerWidth is zero or unmeasured', () => {
    assert.equal(resolveWorkspaceLayoutTier(0, 390), 'compact');
    assert.equal(resolveWorkspaceLayoutTier(0, 767), 'compact');
    assert.equal(resolveWorkspaceLayoutTier(1200, 390), 'compact');
    assert.equal(resolveWorkspaceLayoutTier(0, 768), 'medium');
    assert.equal(resolveWorkspaceLayoutTier(0, 899), 'medium');
    assert.equal(resolveWorkspaceLayoutTier(0, 1280), 'wide');
    assert.equal(resolveWorkspaceLayoutTier(520, 1280), 'compact');
    assert.equal(resolveWorkspaceLayoutTier(740, 1280), 'medium');
    assert.equal(resolveWorkspaceLayoutTier(960, 1280), 'wide');
  });
});
