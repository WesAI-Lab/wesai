import React, { createContext, useContext, useLayoutEffect, useMemo, useState } from 'react';
import { getWorkspaceLayoutTier, type WorkspaceLayoutTier } from '../utils/responsiveLayout';

export interface WorkspaceLayoutValue {
  containerWidth: number;
  tier: WorkspaceLayoutTier;
  isCompact: boolean;
  isMedium: boolean;
  isWide: boolean;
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
  children: React.ReactNode;
}

/**
 * Observes the actual rendered width of the main workspace column so all
 * navigation views switch cleanly to mobile-style compact layouts even on
 * desktop viewports when a split side panel is dragged far to the left.
 */
export const WorkspaceLayoutProvider: React.FC<WorkspaceLayoutProviderProps> = ({
  targetRef,
  children,
}) => {
  const [containerWidth, setContainerWidth] = useState(0);

  useLayoutEffect(() => {
    const el = targetRef.current;
    if (!el) return;

    const measure = () => {
      const nextWidth = Math.round(el.getBoundingClientRect().width);
      setContainerWidth((prev) => (prev === nextWidth ? prev : nextWidth));
    };

    measure();

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      const nextWidth = Math.round(entry?.contentRect.width ?? el.getBoundingClientRect().width);
      setContainerWidth((prev) => (prev === nextWidth ? prev : nextWidth));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [targetRef]);

  const value = useMemo<WorkspaceLayoutValue>(() => {
    const tier = getWorkspaceLayoutTier(containerWidth);
    return {
      containerWidth,
      tier,
      isCompact: tier === 'compact',
      isMedium: tier === 'medium',
      isWide: tier === 'wide',
    };
  }, [containerWidth]);

  return (
    <WorkspaceLayoutContext.Provider value={value}>
      {children}
    </WorkspaceLayoutContext.Provider>
  );
};

export function useWorkspaceLayout(): WorkspaceLayoutValue {
  return useContext(WorkspaceLayoutContext);
}
