export interface ScrollHeaderTrackerState {
  hidden: boolean;
  anchorScrollTop: number | null;
}

export interface ScrollHeaderMetrics {
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
  thresholdPx?: number;
  minOverflowPx?: number;
}

export const INITIAL_SCROLL_HEADER_STATE: ScrollHeaderTrackerState = {
  hidden: false,
  anchorScrollTop: null,
};

/**
 * Computes scroll-direction-based header visibility with jitter deadband and
 * elastic overscroll clamping:
 * - Scrolling up (>= thresholdPx) hides the header for unobstructed reading.
 * - Scrolling down (>= thresholdPx) reveals the header again.
 * - Non-scrollable containers always keep the header visible.
 */
export function computeScrollHeaderState(
  prev: ScrollHeaderTrackerState,
  metrics: ScrollHeaderMetrics
): ScrollHeaderTrackerState {
  const minOverflowPx = metrics.minOverflowPx ?? 24;
  const maxScrollTop = Math.max(0, metrics.scrollHeight - metrics.clientHeight);

  if (maxScrollTop <= minOverflowPx) {
    if (!prev.hidden && prev.anchorScrollTop === 0) return prev;
    return { hidden: false, anchorScrollTop: 0 };
  }

  const clampedTop = Math.max(0, Math.min(metrics.scrollTop, maxScrollTop));
  const thresholdPx = metrics.thresholdPx ?? 12;

  if (prev.anchorScrollTop === null) {
    return { hidden: prev.hidden, anchorScrollTop: clampedTop };
  }

  const delta = clampedTop - prev.anchorScrollTop;

  if (!prev.hidden) {
    if (delta <= -thresholdPx) {
      return { hidden: true, anchorScrollTop: clampedTop };
    }
    if (clampedTop > prev.anchorScrollTop) {
      return { hidden: false, anchorScrollTop: clampedTop };
    }
    return prev;
  }

  if (delta >= thresholdPx) {
    return { hidden: false, anchorScrollTop: clampedTop };
  }
  if (clampedTop < prev.anchorScrollTop) {
    return { hidden: true, anchorScrollTop: clampedTop };
  }
  return prev;
}
