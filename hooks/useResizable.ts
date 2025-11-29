import React, { useState, useCallback, useRef, useEffect } from 'react';

interface UseResizableOptions {
  initialWidth: number;
  minWidth: number;
  maxWidth: number;
  storageKey: string;
}

export const useResizable = ({ initialWidth, minWidth, maxWidth, storageKey }: UseResizableOptions) => {
  const [width, setWidth] = useState(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem(storageKey);
      return saved ? parseInt(saved) : initialWidth;
    }
    return initialWidth;
  });

  const [isResizing, setIsResizing] = useState(false);
  const animationFrame = useRef<number | null>(null);

  const startResizing = useCallback((e: React.MouseEvent) => {
    setIsResizing(true);
    e.preventDefault();
  }, []);

  const stopResizing = useCallback(() => {
    setIsResizing(false);
    if (animationFrame.current) cancelAnimationFrame(animationFrame.current);
    localStorage.setItem(storageKey, width.toString());
  }, [width, storageKey]);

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
  }, [isResizing, minWidth, maxWidth]);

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