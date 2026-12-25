import React, { useLayoutEffect } from 'react';

/**
 * Automatically adjusts the height of a textarea based on its content.
 * When empty, clears inline height so CSS controls a compact single-line height
 * regardless of stylesheet load timing or initial container width.
 */
export const useTextareaAutoHeight = (
  ref: React.RefObject<HTMLTextAreaElement | null>,
  value: string,
  minHeight: number = 24,
  maxHeight: number = 180
) => {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;

    if (!value) {
      el.style.height = '';
      el.style.overflowY = 'hidden';
      return;
    }

    el.style.height = '0px';
    const scrollHeight = el.scrollHeight;
    const clamped = Math.min(Math.max(scrollHeight, minHeight), maxHeight);
    el.style.height = `${clamped}px`;
    el.style.overflowY = scrollHeight > maxHeight ? 'auto' : 'hidden';
  }, [value, minHeight, maxHeight, ref]);
};