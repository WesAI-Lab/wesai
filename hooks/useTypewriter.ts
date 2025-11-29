import { useState, useEffect, useRef } from 'react';

/**
 * Custom hook to manage smooth typewriter/streaming text effects.
 * Optimized with delta-time checks and cleanup safety.
 * 
 * @param content The full text content to display.
 * @param isStreaming Whether the streaming animation should be active.
 * @returns The text to currently display.
 */
export const useTypewriter = (content: string, isStreaming: boolean) => {
  const [displayedContent, setDisplayedContent] = useState(content);
  const contentRef = useRef(content);
  
  // Keep ref in sync for the animation loop
  useEffect(() => {
    contentRef.current = content;
  }, [content]);

  useEffect(() => {
    // Immediate update if not streaming or if content is cleared
    if (!isStreaming) {
        setDisplayedContent(content);
        return;
    }

    let animationFrameId: number;
    let isCancelled = false;
    
    // Performance based animation
    const animate = () => {
      if (isCancelled) return;

      setDisplayedContent(prev => {
        const target = contentRef.current;
        const currentLen = prev.length;
        const targetLen = target.length;
        
        // If caught up (or target shrunk), sync and stop
        if (currentLen >= targetLen) {
            return currentLen > targetLen ? target : prev;
        }
        
        // Proportional speed control: 
        // We want to catch up, but not instantly. 
        // Larger gap = larger chunk.
        const delta = targetLen - currentLen;
        
        // Dynamic Chunking: 
        // 1. Minimum 1 char
        // 2. 1/12th of the remaining distance for "Zeno's paradox" smoothing
        // 3. Cap at 50 chars per frame to prevent massive layout jumps on large pastes
        const chunk = Math.min(50, Math.max(1, Math.ceil(delta / 12))); 
        
        // Schedule next frame
        animationFrameId = requestAnimationFrame(animate);
        
        return target.substring(0, currentLen + chunk);
      });
    };

    animationFrameId = requestAnimationFrame(animate);
    
    return () => {
        isCancelled = true;
        cancelAnimationFrame(animationFrameId);
    };
  }, [isStreaming, content]); 

  return displayedContent;
};