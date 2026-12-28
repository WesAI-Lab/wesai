import { useEffect, useState } from 'react';
import {
  DESKTOP_SIDEBAR_BREAKPOINT_PX,
  MOBILE_BREAKPOINT_PX,
} from '../utils/responsiveLayout';

const MOBILE_MEDIA_QUERY = `(max-width: ${MOBILE_BREAKPOINT_PX - 1}px)`;
const COMPACT_NAV_MEDIA_QUERY = `(max-width: ${DESKTOP_SIDEBAR_BREAKPOINT_PX - 1}px)`;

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

