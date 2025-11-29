import React, { useRef, useCallback } from 'react';

/**
 * Custom hook to handle mobile swipe gestures for sidebar toggling.
 */
export const useMobileSwipe = (
    sidebarOpen: boolean, 
    setSidebarOpen: (isOpen: boolean) => void
) => {
  const touchStartRef = useRef<number | null>(null);
  const touchEndRef = useRef<number | null>(null);

  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    touchStartRef.current = e.targetTouches[0].clientX;
  }, []);

  const handleTouchMove = useCallback((e: React.TouchEvent) => {
    touchEndRef.current = e.targetTouches[0].clientX;
  }, []);

  const handleTouchEnd = useCallback(() => {
    if (!touchStartRef.current || !touchEndRef.current) return;
    
    const distance = touchStartRef.current - touchEndRef.current;
    const isLeftSwipe = distance > 50;
    const isRightSwipe = distance < -50;
    
    // Right swipe to open (if near edge)
    if (isRightSwipe && touchStartRef.current < 50 && !sidebarOpen) {
        setSidebarOpen(true);
    }
    
    // Left swipe to close
    if (isLeftSwipe && sidebarOpen) {
        setSidebarOpen(false);
    }

    touchStartRef.current = null;
    touchEndRef.current = null;
  }, [sidebarOpen, setSidebarOpen]);

  return { handleTouchStart, handleTouchMove, handleTouchEnd };
};