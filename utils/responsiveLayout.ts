export const MOBILE_BREAKPOINT_PX = 768;
export const DESKTOP_SIDEBAR_BREAKPOINT_PX = 1024;
export const ARTIFACT_SPLIT_BREAKPOINT_PX = 1180;
export const ARTIFACT_AUTO_COLLAPSE_SIDEBAR_MAX_WIDTH_PX = 1366;
export const SHORT_VIEWPORT_HEIGHT_PX = 780;

export const SIDEBAR_COLLAPSED_WIDTH_PX = 64;

export const ARTIFACT_MIN_WIDTH_PX = 340;
export const ARTIFACT_MIN_CHAT_WIDTH_PX = 360;
export const ARTIFACT_COMPACT_HEADER_WIDTH_PX = 500;
export const ARTIFACT_BALANCED_HEADER_WIDTH_PX = 780;
export const ARTIFACT_DEFAULT_WIDTH_RATIO = 0.46;
export const ARTIFACT_MAX_WIDTH_RATIO = 0.72;

export const WORKSPACE_COMPACT_WIDTH_PX = 640;
export const WORKSPACE_MEDIUM_WIDTH_PX = 900;

export type WorkspaceLayoutTier = 'compact' | 'medium' | 'wide';
export type ArtifactHeaderTier = 'compact' | 'balanced' | 'full';

export function isCompactNavigationWidth(viewportWidth: number): boolean {
  return viewportWidth < DESKTOP_SIDEBAR_BREAKPOINT_PX;
}

export function isMobileViewportWidth(viewportWidth: number): boolean {
  return viewportWidth < MOBILE_BREAKPOINT_PX;
}

export function isShortViewportHeight(viewportHeight: number): boolean {
  if (!Number.isFinite(viewportHeight) || viewportHeight <= 0) return false;
  return viewportHeight <= SHORT_VIEWPORT_HEIGHT_PX;
}

export function isArtifactSplitViewportWidth(viewportWidth: number): boolean {
  return viewportWidth >= ARTIFACT_SPLIT_BREAKPOINT_PX;
}

export function isSplitLayoutEligible(
  viewportWidth: number,
  reservedSidebarWidth = 0
): boolean {
  if (!Number.isFinite(viewportWidth) || viewportWidth < ARTIFACT_SPLIT_BREAKPOINT_PX) {
    return false;
  }
  const safeReserved =
    Number.isFinite(reservedSidebarWidth) && reservedSidebarWidth > 0
      ? Math.min(reservedSidebarWidth, viewportWidth)
      : 0;
  return viewportWidth - safeReserved >= ARTIFACT_MIN_WIDTH_PX + ARTIFACT_MIN_CHAT_WIDTH_PX;
}

export function shouldAutoCollapseSidebarForArtifact(
  viewportWidth: number,
  isDesktopSidebarOpen: boolean
): boolean {
  if (!isDesktopSidebarOpen || !Number.isFinite(viewportWidth)) return false;
  return (
    viewportWidth >= DESKTOP_SIDEBAR_BREAKPOINT_PX &&
    viewportWidth < ARTIFACT_AUTO_COLLAPSE_SIDEBAR_MAX_WIDTH_PX
  );
}

export function getArtifactHeaderTier(
  panelWidth: number,
  isOverlayViewport = false
): ArtifactHeaderTier {
  if (isOverlayViewport) return 'compact';
  if (!Number.isFinite(panelWidth) || panelWidth <= 0) return 'compact';
  if (panelWidth < ARTIFACT_COMPACT_HEADER_WIDTH_PX) return 'compact';
  if (panelWidth < ARTIFACT_BALANCED_HEADER_WIDTH_PX) return 'balanced';
  return 'full';
}

export function shouldUseCompactArtifactHeader(
  panelWidth: number,
  isOverlayViewport = false
): boolean {
  return getArtifactHeaderTier(panelWidth, isOverlayViewport) === 'compact';
}

export function getWorkspaceLayoutTier(containerWidth: number): WorkspaceLayoutTier {
  if (!Number.isFinite(containerWidth) || containerWidth <= 0) return 'wide';
  if (containerWidth < WORKSPACE_COMPACT_WIDTH_PX) return 'compact';
  if (containerWidth < WORKSPACE_MEDIUM_WIDTH_PX) return 'medium';
  return 'wide';
}

export function resolveWorkspaceLayoutTier(
  containerWidth: number,
  viewportWidth?: number
): WorkspaceLayoutTier {
  if (typeof viewportWidth === 'number' && Number.isFinite(viewportWidth) && viewportWidth > 0) {
    if (isMobileViewportWidth(viewportWidth)) {
      return 'compact';
    }
    if (!Number.isFinite(containerWidth) || containerWidth <= 0) {
      return getWorkspaceLayoutTier(viewportWidth);
    }
  }
  return getWorkspaceLayoutTier(containerWidth);
}

export function getArtifactWidthBounds(
  viewportWidth: number,
  reservedSidebarWidth = 0
): {
  minWidth: number;
  maxWidth: number;
} {
  if (!Number.isFinite(viewportWidth) || viewportWidth <= 0) {
    return { minWidth: ARTIFACT_MIN_WIDTH_PX, maxWidth: 960 };
  }

  const safeReserved =
    Number.isFinite(reservedSidebarWidth) && reservedSidebarWidth > 0
      ? Math.min(reservedSidebarWidth, viewportWidth)
      : 0;
  const availableWidth = Math.max(0, viewportWidth - safeReserved);

  const maxForChatBalance = Math.max(280, Math.round(availableWidth - ARTIFACT_MIN_CHAT_WIDTH_PX));
  const minWidth = Math.min(ARTIFACT_MIN_WIDTH_PX, maxForChatBalance);
  const ratioMax = Math.round(availableWidth * ARTIFACT_MAX_WIDTH_RATIO);
  const maxWidth = Math.max(minWidth, Math.min(ratioMax, maxForChatBalance));

  return { minWidth, maxWidth };
}

export function clampArtifactSplitWidth(
  viewportWidth: number,
  requestedWidth?: number,
  reservedSidebarWidth = 0
): number {
  const safeReserved =
    Number.isFinite(reservedSidebarWidth) && reservedSidebarWidth > 0 && Number.isFinite(viewportWidth)
      ? Math.min(reservedSidebarWidth, viewportWidth)
      : 0;
  const availableWidth =
    Number.isFinite(viewportWidth) && viewportWidth > 0
      ? Math.max(0, viewportWidth - safeReserved)
      : 0;

  const { minWidth, maxWidth } = getArtifactWidthBounds(viewportWidth, safeReserved);
  const target =
    typeof requestedWidth === 'number' && Number.isFinite(requestedWidth)
      ? requestedWidth
      : Math.round(availableWidth * ARTIFACT_DEFAULT_WIDTH_RATIO);

  return Math.max(minWidth, Math.min(maxWidth, Math.round(target)));
}
