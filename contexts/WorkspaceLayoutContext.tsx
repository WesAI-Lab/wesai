import React, { createContext, useContext, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { useIsMobile } from '../hooks/useIsMobile';
import { resolveWorkspaceLayoutTier, type WorkspaceLayoutTier } from '../utils/responsiveLayout';

export interface WorkspaceLayoutValue {
  containerWidth: number;
  tier: WorkspaceLayoutTier;
  isCompact: boolean;
  isMedium: boolean;
  isWide: boolean;
  onOpenMobileMenu?: () => void;
  onBackToChat?: () => void;
  onNewChat?: () => void;
  onOpenSearch?: () => void;
}

const DEFAULT_LAYOUT: WorkspaceLayoutValue = {
  containerWidth: 0,
  tier: 'wide',
  isCompact: false,
  isMedium: false,
  isWide: true,
};

const WorkspaceLayoutContext = createContext<WorkspaceLayoutValue>(DEFAULT_LAYOUT);

interface WorkspaceLayoutProviderProps {
  targetRef: React.RefObject<HTMLElement | null>;
  onOpenMobileMenu?: () => void;
  onBackToChat?: () => void;
  onNewChat?: () => void;
  onOpenSearch?: () => void;
  children: React.ReactNode;
}

/**
 * Observes the actual rendered width of the main workspace column AND window
 * viewport so mobile (<768px) always receives compact layout on frame 0 and
 * desktop split side panels switch cleanly when dragged narrow.
 */
export const WorkspaceLayoutProvider: React.FC<WorkspaceLayoutProviderProps> = ({
  targetRef,
  onOpenMobileMenu,
  onBackToChat,
  onNewChat,
  onOpenSearch,
  children,
}) => {
  const isMobileViewport = useIsMobile();
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 0
  );
  const [containerWidth, setContainerWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 0
  );

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const syncViewport = () => {
      setViewportWidth((prev) => (prev === window.innerWidth ? prev : window.innerWidth));
    };
    syncViewport();
    window.addEventListener('resize', syncViewport);
    return () => window.removeEventListener('resize', syncViewport);
  }, []);

  useLayoutEffect(() => {
    const fallbackWidth = () => (typeof window !== 'undefined' ? window.innerWidth : 0);

    const measureElement = (el: HTMLElement | null, observedWidth?: number) => {
      const rectWidth = el ? Math.round(el.getBoundingClientRect().width) : 0;
      const candidate =
        typeof observedWidth === 'number' && observedWidth > 0
          ? Math.round(observedWidth)
          : rectWidth;
      const nextWidth = candidate > 0 ? candidate : fallbackWidth();
      setContainerWidth((prev) => (prev === nextWidth ? prev : nextWidth));
    };

    const el = targetRef.current;
    if (!el) {
      measureElement(null);
      return undefined;
    }

    measureElement(el);

    if (typeof ResizeObserver === 'undefined') {
      const onResize = () => measureElement(el);
      window.addEventListener('resize', onResize);
      return () => window.removeEventListener('resize', onResize);
    }

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      measureElement(el, entry?.contentRect.width);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [targetRef]);

  const value = useMemo<WorkspaceLayoutValue>(() => {
    const effectiveTier = isMobileViewport
      ? 'compact'
      : resolveWorkspaceLayoutTier(containerWidth, viewportWidth);
    return {
      containerWidth,
      tier: effectiveTier,
      isCompact: effectiveTier === 'compact',
      isMedium: effectiveTier === 'medium',
      isWide: effectiveTier === 'wide',
      onOpenMobileMenu,
      onBackToChat,
      onNewChat,
      onOpenSearch,
    };
  }, [isMobileViewport, containerWidth, viewportWidth, onOpenMobileMenu, onBackToChat, onNewChat, onOpenSearch]);

  return (
    <WorkspaceLayoutContext.Provider value={value}>
      {children}
    </WorkspaceLayoutContext.Provider>
  );
};

export function useWorkspaceLayout(): WorkspaceLayoutValue {
  return useContext(WorkspaceLayoutContext);
}
