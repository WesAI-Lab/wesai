import { useRef, useEffect } from 'react';

/**
 * Custom hook to handle intelligent auto-scrolling.
 * It stays at the bottom if the user was already there, but allows scrolling up 
 * without forcing the user back down during streaming.
 * 
 * OPTIMIZATION: Throttled scroll event handler to reduce main thread usage.
 */
export const useAutoScroll = (
    dependencies: any[], 
    shouldScroll: boolean = true
) => {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const isAtBottomRef = useRef(true);
  const lastScrollTime = useRef(0);

  // Monitor scroll position to update "isAtBottom" state
  // Throttled to ~60fps logic implicitly via time check, though actual RAF is better for rendering
  const handleScroll = () => {
      if (!scrollContainerRef.current) return;
      
      const now = Date.now();
      // Simple throttle: Only check every 50ms (20fps is plenty for this logic state)
      if (now - lastScrollTime.current < 50) return;
      lastScrollTime.current = now;

      const { scrollTop, scrollHeight, clientHeight } = scrollContainerRef.current;
      const distanceToBottom = scrollHeight - scrollTop - clientHeight;
      
      // We consider "at bottom" if within 100px of the end
      isAtBottomRef.current = distanceToBottom < 100;
  };

  // Trigger scroll when dependencies change (e.g., new messages, loading state)
  useEffect(() => {
    if (!shouldScroll) return;

    // Use requestAnimationFrame for smoother scrolling during high-freq updates
    if (isAtBottomRef.current) {
        const id = requestAnimationFrame(() => {
            bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
        });
        return () => cancelAnimationFrame(id);
    }
  }, dependencies);

  return { scrollContainerRef, bottomRef, isAtBottomRef, handleScroll };
};