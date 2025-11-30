import React, { useState, useCallback, useRef, useEffect } from 'react';
import { useLocalStorage } from './useLocalStorage';

interface UseResizableOptions {
  initialWidth: number;
  minWidth: number;
  maxWidth: number;
  storageKey: string;
}

export const useResizable = ({ initialWidth, minWidth, maxWidth, storageKey }: UseResizableOptions) => {
  // Use robust storage hook instead of manual handling
  const [width, setWidth] = useLocalStorage<number>(storageKey, initialWidth);

  const [isResizing, setIsResizing] = useState(false);
  const animationFrame = useRef<number | null>(null);

  const startResizing = useCallback((e: React.MouseEvent) => {
    setIsResizing(true);
    e.preventDefault();
  }, []);

  const stopResizing = useCallback(() => {
    setIsResizing(false);
    if (animationFrame.current) cancelAnimationFrame(animationFrame.current);
    // useLocalStorage updates automatically on setWidth, no need for manual setItem here
  }, []);

  const resize = useCallback((e: MouseEvent) => {
    if (isResizing) {
      if (animationFrame.current) cancelAnimationFrame(animationFrame.current);
      
      animationFrame.current = requestAnimationFrame(() => {
        let newWidth = e.clientX;
        if (newWidth < minWidth) newWidth = minWidth;
        if (newWidth > maxWidth) newWidth = maxWidth;
        setWidth(newWidth);
      });
    }
  }, [isResizing, minWidth, maxWidth, setWidth]);

  useEffect(() => {
    if (isResizing) {
      window.addEventListener('mousemove', resize);
      window.addEventListener('mouseup', stopResizing);
      document.body.style.cursor = 'col-resize';
      document.body.classList.add('select-none');
    } else {
      window.removeEventListener('mousemove', resize);
      window.removeEventListener('mouseup', stopResizing);
      document.body.style.cursor = '';
      document.body.classList.remove('select-none');
    }
    return () => {
      window.removeEventListener('mousemove', resize);
      window.removeEventListener('mouseup', stopResizing);
      if (animationFrame.current) cancelAnimationFrame(animationFrame.current);
    };
  }, [isResizing, resize, stopResizing]);

  return { width, isResizing, startResizing };
};