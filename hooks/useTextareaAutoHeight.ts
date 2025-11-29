import React, { useLayoutEffect } from 'react';

/**
 * Automatically adjusts the height of a textarea based on its content.
 * Uses useLayoutEffect to prevent visual jitter (painting before resize).
 */
export const useTextareaAutoHeight = (
  ref: React.RefObject<HTMLTextAreaElement | null>,
  value: string,
  minHeight: number = 24,
  maxHeight: number = 200
) => {
  useLayoutEffect(() => {
    if (ref.current) {
      // Reset height to auto to correctly calculate scrollHeight for shrinking content
      ref.current.style.height = 'auto';
      
      const scrollHeight = ref.current.scrollHeight;
      const newHeight = Math.min(scrollHeight, maxHeight);
      
      ref.current.style.height = `${Math.max(minHeight, newHeight)}px`;
    }
  }, [value, minHeight, maxHeight, ref]);
};