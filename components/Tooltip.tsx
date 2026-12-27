import React, { ReactNode, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import clsx from 'clsx';

export type TooltipSide = 'top' | 'bottom' | 'left' | 'right';

interface TooltipProps {
  content: string;
  children: ReactNode;
  side?: TooltipSide;
  className?: string;
  delay?: number; // ms delay before showing
}

interface TooltipCoords {
  top: number;
  left: number;
  resolvedSide: TooltipSide;
}

const VIEWPORT_PADDING = 8;
const OFFSET = 8;

const Tooltip: React.FC<TooltipProps> = ({
  content,
  children,
  side = 'top',
  className,
  delay = 300,
}) => {
  const tooltipId = useId();
  const triggerRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<number | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [coords, setCoords] = useState<TooltipCoords | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const show = useCallback(() => {
    clearTimer();
    if (!content) return;
    if (delay <= 0) {
      setIsOpen(true);
      return;
    }
    timerRef.current = window.setTimeout(() => {
      setIsOpen(true);
    }, delay);
  }, [clearTimer, content, delay]);

  const hide = useCallback(() => {
    clearTimer();
    setIsOpen(false);
  }, [clearTimer]);

  const scheduleHide = useCallback(() => {
    clearTimer();
    hideTimerRef.current = window.setTimeout(() => {
      setIsOpen(false);
    }, 100);
  }, [clearTimer]);

  useEffect(() => clearTimer, [clearTimer]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        hide();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, hide]);

  const updatePosition = useCallback(() => {
    const triggerEl = triggerRef.current;
    const tipEl = tooltipRef.current;
    if (!triggerEl || !tipEl) return;

    const triggerRect = triggerEl.getBoundingClientRect();
    const tipRect = tipEl.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    // Flip side automatically if clipped at the viewport boundary
    let resolvedSide: TooltipSide = side;
    if (side === 'right' && triggerRect.right + OFFSET + tipRect.width + VIEWPORT_PADDING > vw) {
      resolvedSide = 'left';
    } else if (side === 'left' && triggerRect.left - OFFSET - tipRect.width - VIEWPORT_PADDING < 0) {
      resolvedSide = 'right';
    } else if (side === 'bottom' && triggerRect.bottom + OFFSET + tipRect.height + VIEWPORT_PADDING > vh) {
      resolvedSide = 'top';
    } else if (side === 'top' && triggerRect.top - OFFSET - tipRect.height - VIEWPORT_PADDING < 0) {
      resolvedSide = 'bottom';
    }

    let top = 0;
    let left = 0;

    switch (resolvedSide) {
      case 'top':
        top = triggerRect.top - tipRect.height - OFFSET;
        left = triggerRect.left + triggerRect.width / 2 - tipRect.width / 2;
        break;
      case 'bottom':
        top = triggerRect.bottom + OFFSET;
        left = triggerRect.left + triggerRect.width / 2 - tipRect.width / 2;
        break;
      case 'left':
        top = triggerRect.top + triggerRect.height / 2 - tipRect.height / 2;
        left = triggerRect.left - tipRect.width - OFFSET;
        break;
      case 'right':
        top = triggerRect.top + triggerRect.height / 2 - tipRect.height / 2;
        left = triggerRect.right + OFFSET;
        break;
    }

    const clampedLeft = Math.min(
      Math.max(VIEWPORT_PADDING, left),
      Math.max(VIEWPORT_PADDING, vw - tipRect.width - VIEWPORT_PADDING)
    );
    const clampedTop = Math.min(
      Math.max(VIEWPORT_PADDING, top),
      Math.max(VIEWPORT_PADDING, vh - tipRect.height - VIEWPORT_PADDING)
    );

    setCoords({ top: clampedTop, left: clampedLeft, resolvedSide });
  }, [side]);

  useLayoutEffect(() => {
    if (!isOpen) {
      setCoords(null);
      return;
    }
    updatePosition();
    const handleScrollOrResize = () => setIsOpen(false);
    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);
    return () => {
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, [isOpen, updatePosition, content]);

  return (
    <div
      ref={triggerRef}
      aria-describedby={isOpen && content ? tooltipId : undefined}
      onMouseEnter={show}
      onMouseLeave={scheduleHide}
      onFocus={show}
      onBlur={hide}
      onMouseDown={hide}
      className={clsx('relative inline-flex items-center justify-center shrink-0', className)}
    >
      {children}
      {isOpen &&
        content &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={tooltipRef}
            id={tooltipId}
            role="tooltip"
            onMouseEnter={clearTimer}
            onMouseLeave={scheduleHide}
            style={{
              position: 'fixed',
              top: coords ? `${coords.top}px` : '-9999px',
              left: coords ? `${coords.left}px` : '-9999px',
            }}
            className={clsx(
              'z-[200] px-2.5 py-1.5 text-[11px] font-medium leading-none rounded-md shadow-lg whitespace-nowrap border transition-opacity duration-150',
              'text-zinc-100 bg-zinc-900 dark:bg-zinc-800 border-zinc-700/60 dark:border-white/10',
              coords ? 'opacity-100' : 'opacity-0'
            )}
          >
            {content}
          </div>,
          document.body
        )}
    </div>
  );
};

export default Tooltip;