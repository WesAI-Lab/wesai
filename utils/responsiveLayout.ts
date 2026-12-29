export const MOBILE_BREAKPOINT_PX = 768;
export const DESKTOP_SIDEBAR_BREAKPOINT_PX = 1024;
export const ARTIFACT_SPLIT_BREAKPOINT_PX = DESKTOP_SIDEBAR_BREAKPOINT_PX;

export const ARTIFACT_MIN_WIDTH_PX = 340;
export const ARTIFACT_MIN_CHAT_WIDTH_PX = 340;
export const ARTIFACT_COMPACT_HEADER_WIDTH_PX = 760;
export const ARTIFACT_DEFAULT_WIDTH_RATIO = 0.46;
export const ARTIFACT_MAX_WIDTH_RATIO = 0.72;

export const WORKSPACE_COMPACT_WIDTH_PX = 640;
export const WORKSPACE_MEDIUM_WIDTH_PX = 900;

export type WorkspaceLayoutTier = 'compact' | 'medium' | 'wide';

export function isCompactNavigationWidth(viewportWidth: number): boolean {
  return viewportWidth < DESKTOP_SIDEBAR_BREAKPOINT_PX;
}

export function isMobileViewportWidth(viewportWidth: number): boolean {
  return viewportWidth < MOBILE_BREAKPOINT_PX;
}

export function isArtifactSplitViewportWidth(viewportWidth: number): boolean {
  return viewportWidth >= ARTIFACT_SPLIT_BREAKPOINT_PX;
}

export function shouldUseCompactArtifactHeader(
  panelWidth: number,
  isOverlayViewport = false
): boolean {
  if (isOverlayViewport) return true;
  if (!Number.isFinite(panelWidth) || panelWidth <= 0) return true;
  return panelWidth < ARTIFACT_COMPACT_HEADER_WIDTH_PX;
}

export function getWorkspaceLayoutTier(containerWidth: number): WorkspaceLayoutTier {
  if (!Number.isFinite(containerWidth) || containerWidth <= 0) return 'wide';
  if (containerWidth < WORKSPACE_COMPACT_WIDTH_PX) return 'compact';
  if (containerWidth < WORKSPACE_MEDIUM_WIDTH_PX) return 'medium';
  return 'wide';
}

export function getArtifactWidthBounds(viewportWidth: number): {
  minWidth: number;
  maxWidth: number;
} {
  if (!Number.isFinite(viewportWidth) || viewportWidth <= 0) {
    return { minWidth: ARTIFACT_MIN_WIDTH_PX, maxWidth: 960 };
  }

  const maxForChatBalance = Math.max(280, Math.round(viewportWidth - ARTIFACT_MIN_CHAT_WIDTH_PX));
  const minWidth = Math.min(ARTIFACT_MIN_WIDTH_PX, maxForChatBalance);
  const ratioMax = Math.round(viewportWidth * ARTIFACT_MAX_WIDTH_RATIO);
  const maxWidth = Math.max(minWidth, Math.min(ratioMax, maxForChatBalance));

  return { minWidth, maxWidth };
}

export function clampArtifactSplitWidth(
  viewportWidth: number,
  requestedWidth?: number
): number {
  const { minWidth, maxWidth } = getArtifactWidthBounds(viewportWidth);
  const target =
    typeof requestedWidth === 'number' && Number.isFinite(requestedWidth)
      ? requestedWidth
      : Math.round(viewportWidth * ARTIFACT_DEFAULT_WIDTH_RATIO);

  return Math.max(minWidth, Math.min(maxWidth, Math.round(target)));
}
