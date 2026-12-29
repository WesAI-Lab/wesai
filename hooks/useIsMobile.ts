import { useEffect, useState } from 'react';
import {
  ARTIFACT_SPLIT_BREAKPOINT_PX,
  DESKTOP_SIDEBAR_BREAKPOINT_PX,
  MOBILE_BREAKPOINT_PX,
  SHORT_VIEWPORT_HEIGHT_PX,
  isSplitLayoutEligible,
} from '../utils/responsiveLayout';

const MOBILE_MEDIA_QUERY = `(max-width: ${MOBILE_BREAKPOINT_PX - 1}px)`;
const COMPACT_NAV_MEDIA_QUERY = `(max-width: ${DESKTOP_SIDEBAR_BREAKPOINT_PX - 1}px)`;
const ARTIFACT_OVERLAY_MEDIA_QUERY = `(max-width: ${ARTIFACT_SPLIT_BREAKPOINT_PX - 1}px)`;
const SHORT_VIEWPORT_MEDIA_QUERY = `(max-height: ${SHORT_VIEWPORT_HEIGHT_PX}px)`;

export const useMediaQuery = (query: string): boolean => {
  const [matches, setMatches] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia(query).matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mediaQuery = window.matchMedia(query);
    const handleChange = (event: MediaQueryListEvent) => {
      setMatches(event.matches);
    };

    setMatches(mediaQuery.matches);
    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, [query]);

  return matches;
};

export const useIsMobile = (): boolean => useMediaQuery(MOBILE_MEDIA_QUERY);

export const useIsCompactNav = (): boolean => useMediaQuery(COMPACT_NAV_MEDIA_QUERY);

export const useIsShortViewport = (): boolean => useMediaQuery(SHORT_VIEWPORT_MEDIA_QUERY);

export const useIsArtifactOverlay = (reservedSidebarWidth = 0): boolean => {
  const belowSplitBreakpoint = useMediaQuery(ARTIFACT_OVERLAY_MEDIA_QUERY);
  const [insufficientSpace, setInsufficientSpace] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return !isSplitLayoutEligible(window.innerWidth, reservedSidebarWidth);
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncEligibility = () => {
      setInsufficientSpace(!isSplitLayoutEligible(window.innerWidth, reservedSidebarWidth));
    };
    syncEligibility();
    window.addEventListener('resize', syncEligibility);
    return () => window.removeEventListener('resize', syncEligibility);
  }, [reservedSidebarWidth]);

  return belowSplitBreakpoint || insufficientSpace;
};
