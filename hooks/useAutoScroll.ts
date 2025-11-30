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

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
      isAutoScrollingRef.current = true;
      setShowScrollButton(false);
      isAtBottomRef.current = true;

      // Prefer scrolling the container directly as it's more robust than scrollIntoView
      if (scrollContainerRef.current) {
          const { scrollHeight, clientHeight } = scrollContainerRef.current;
          // Ensure we scroll to the absolute maximum
          const maxScrollTop = scrollHeight - clientHeight;
          
          scrollContainerRef.current.scrollTo({
              top: maxScrollTop,
              behavior
          });
      } else {
          // Fallback to element ref
          bottomRef.current?.scrollIntoView({ behavior, block: 'end' });
      }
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