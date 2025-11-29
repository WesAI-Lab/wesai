import { useRef, useEffect, useState } from 'react';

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
  
  // New state to drive UI indicators (like a "Scroll to Bottom" button)
  const [showScrollButton, setShowScrollButton] = useState(false);

  // Monitor scroll position
  const handleScroll = () => {
      if (!scrollContainerRef.current) return;
      
      const now = Date.now();
      // Throttle: Check every 100ms for UI state updates to prevent excessive re-renders
      if (now - lastScrollTime.current < 100) return;
      lastScrollTime.current = now;

      const { scrollTop, scrollHeight, clientHeight } = scrollContainerRef.current;
      const distanceToBottom = scrollHeight - scrollTop - clientHeight;
      
      // Logic: If we are more than 200px from bottom, show the button
      const isCloseToBottom = distanceToBottom < 200;
      isAtBottomRef.current = isCloseToBottom;
      
      setShowScrollButton(!isCloseToBottom);
  };

  const scrollToBottom = (behavior: ScrollBehavior = 'smooth') => {
      bottomRef.current?.scrollIntoView({ behavior });
      isAtBottomRef.current = true;
      setShowScrollButton(false);
  };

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
  }, dependencies);

  return { 
      scrollContainerRef, 
      bottomRef, 
      isAtBottomRef, 
      handleScroll,
      showScrollButton,
      scrollToBottom 
  };
};