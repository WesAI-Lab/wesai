import { useRef, useEffect, useState, useCallback } from 'react';
import {
  INITIAL_SCROLL_HEADER_STATE,
  computeScrollHeaderState,
  type ScrollHeaderTrackerState,
} from '../utils/scrollHeaderUtils';

/**
 * Custom hook to handle intelligent auto-scrolling and scroll-direction header visibility.
 * It stays at the bottom if the user was already there, allows scrolling up without forcing
 * back down during streaming, hides the chat header when scrolling up to read, and shows it
 * again when scrolling down.
 */
export const useAutoScroll = (
    dependencies: any[], 
    shouldScroll: boolean = true,
    resetKey?: string | null
) => {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const isAtBottomRef = useRef(true);
  const lastScrollTime = useRef(0);
  const isAutoScrollingRef = useRef(false);
  const headerTrackerRef = useRef<ScrollHeaderTrackerState>(INITIAL_SCROLL_HEADER_STATE);
  
  // UI indicators (like "Scroll to Bottom" button and scroll-responsive header visibility)
  const [showScrollButton, setShowScrollButton] = useState(false);
  const [isHeaderHidden, setIsHeaderHidden] = useState(false);

  const resetHeaderVisibility = useCallback(() => {
      headerTrackerRef.current = INITIAL_SCROLL_HEADER_STATE;
      setIsHeaderHidden(false);
  }, []);

  useEffect(() => {
      resetHeaderVisibility();
  }, [resetKey, resetHeaderVisibility]);

  // Monitor scroll position
  const handleScroll = useCallback(() => {
      if (!scrollContainerRef.current) return;

      const { scrollTop, scrollHeight, clientHeight } = scrollContainerRef.current;

      // Update header visibility tracker smoothly on every tick (only updates React state on boolean flip)
      const nextHeaderState = computeScrollHeaderState(headerTrackerRef.current, {
          scrollTop,
          scrollHeight,
          clientHeight,
      });
      if (nextHeaderState !== headerTrackerRef.current) {
          if (nextHeaderState.hidden !== headerTrackerRef.current.hidden) {
              setIsHeaderHidden(nextHeaderState.hidden);
          }
          headerTrackerRef.current = nextHeaderState;
      }

      const now = Date.now();
      // Throttle: Check every 100ms for scroll-to-bottom button UI state to prevent excessive re-renders
      if (now - lastScrollTime.current < 100) return;
      lastScrollTime.current = now;

      const distanceToBottom = scrollHeight - scrollTop - clientHeight;
      
      // Logic: If we are more than 100px from bottom, show the button
      const isCloseToBottom = distanceToBottom < 100;
      isAtBottomRef.current = isCloseToBottom;
      
      // If we are currently auto-scrolling, don't show the button until we finish/arrive
      if (isAutoScrollingRef.current) {
          if (isCloseToBottom) {
              isAutoScrollingRef.current = false;
          }
      } else {
          setShowScrollButton(!isCloseToBottom);
      }
  }, []);

  // Modified to accept no arguments to be safe for onClick handlers (which pass Event objects)
  const scrollToBottom = useCallback(() => {
      isAutoScrollingRef.current = true;
      setShowScrollButton(false);
      isAtBottomRef.current = true;
      resetHeaderVisibility();

      // Prefer element scrollIntoView for manual user actions as it's more precise
      // than calculated offsets when content might be shifting.
      if (bottomRef.current) {
          bottomRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' });
      } else if (scrollContainerRef.current) {
          const { scrollHeight, clientHeight } = scrollContainerRef.current;
          const maxScrollTop = scrollHeight - clientHeight;
          
          scrollContainerRef.current.scrollTo({
              top: maxScrollTop,
              behavior: 'smooth'
          });
      }

      // Safety release: Ensure we unlock auto-scroll state even if the browser
      // logic doesn't trigger the 'scroll' event perfectly at the bottom.
      setTimeout(() => {
          isAutoScrollingRef.current = false;
      }, 1000);
  }, [resetHeaderVisibility]);

  // Trigger scroll when dependencies change (e.g., new messages)
  useEffect(() => {
    if (!shouldScroll) return;

    if (isAtBottomRef.current) {
        // Using RAF for render timing safety
        const id = requestAnimationFrame(() => {
            scrollToBottom();
        });
        return () => cancelAnimationFrame(id);
    }
  }, dependencies); // eslint-disable-line react-hooks/exhaustive-deps

  return { 
      scrollContainerRef, 
      bottomRef, 
      isAtBottomRef, 
      handleScroll,
      showScrollButton,
      isHeaderHidden,
      resetHeaderVisibility,
      scrollToBottom 
  };
};