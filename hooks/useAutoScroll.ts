import { useRef, useEffect, useState, useCallback } from 'react';

/**
 * Custom hook to handle intelligent auto-scrolling.
 * It stays at the bottom if the user was already there, but allows scrolling up 
 * without forcing the user back down during streaming.
 */
export const useAutoScroll = (
    dependencies: any[], 
    shouldScroll: boolean = true
) => {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const isAtBottomRef = useRef(true);
  const lastScrollTime = useRef(0);
  const isAutoScrollingRef = useRef(false);
  
  // New state to drive UI indicators (like a "Scroll to Bottom" button)
  const [showScrollButton, setShowScrollButton] = useState(false);

  // Monitor scroll position
  const handleScroll = useCallback(() => {
      if (!scrollContainerRef.current) return;
      
      const now = Date.now();
      // Throttle: Check every 100ms for UI state updates to prevent excessive re-renders
      if (now - lastScrollTime.current < 100) return;
      lastScrollTime.current = now;

      const { scrollTop, scrollHeight, clientHeight } = scrollContainerRef.current;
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
  }, []);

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
      scrollToBottom 
  };
};