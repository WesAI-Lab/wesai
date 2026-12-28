
import React, { createContext, useContext, useState, useCallback, useRef, ReactNode } from 'react';
import { v4 as uuidv4 } from 'uuid';

export type ToastType = 'success' | 'error' | 'info' | 'warning';

export interface ToastAction {
  label: string;
  onClick: () => void | Promise<void>;
}

export interface ToastOptions {
  duration?: number;
  action?: ToastAction;
}

export interface Toast {
  id: string;
  message: string;
  type: ToastType;
  action?: ToastAction;
}

interface ToastContextType {
  toasts: Toast[];
  addToast: (message: string, type?: ToastType, durationOrOptions?: number | ToastOptions) => void;
  removeToast: (id: string) => void;
  pauseToast: (id: string) => void;
  resumeToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

export const ToastProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const timersRef = useRef<Map<string, { timeoutId: ReturnType<typeof setTimeout>; remaining: number; startedAt: number }>>(new Map());

  const clearTimer = useCallback((id: string) => {
    const entry = timersRef.current.get(id);
    if (entry) {
      clearTimeout(entry.timeoutId);
      timersRef.current.delete(id);
    }
  }, []);

  const removeToast = useCallback((id: string) => {
    clearTimer(id);
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, [clearTimer]);

  const scheduleRemoval = useCallback((id: string, ms: number) => {
    clearTimer(id);
    if (ms <= 0) return;
    const timeoutId = setTimeout(() => {
      removeToast(id);
    }, ms);
    timersRef.current.set(id, { timeoutId, remaining: ms, startedAt: Date.now() });
  }, [clearTimer, removeToast]);

  const pauseToast = useCallback((id: string) => {
    const entry = timersRef.current.get(id);
    if (!entry) return;
    clearTimeout(entry.timeoutId);
    const elapsed = Date.now() - entry.startedAt;
    entry.remaining = Math.max(1500, entry.remaining - elapsed);
    entry.timeoutId = 0 as unknown as ReturnType<typeof setTimeout>;
  }, []);

  const resumeToast = useCallback((id: string) => {
    const entry = timersRef.current.get(id);
    if (!entry) return;
    scheduleRemoval(id, entry.remaining);
  }, [scheduleRemoval]);

  const addToast = useCallback(
    (message: string, type: ToastType = 'info', durationOrOptions?: number | ToastOptions) => {
      const id = uuidv4();
      const opts: ToastOptions =
        typeof durationOrOptions === 'number'
          ? { duration: durationOrOptions }
          : durationOrOptions ?? {};
      const defaultDuration = opts.action ? 8500 : type === 'error' || type === 'warning' ? 7000 : 5000;
      const effectiveDuration = opts.duration ?? defaultDuration;
      const newToast: Toast = { id, message, type, ...(opts.action ? { action: opts.action } : {}) };

      setToasts((prev) => [...prev, newToast]);

      if (effectiveDuration > 0) {
        scheduleRemoval(id, effectiveDuration);
      }
    },
    [scheduleRemoval]
  );

  return (
    <ToastContext.Provider value={{ toasts, addToast, removeToast, pauseToast, resumeToast }}>
      {children}
    </ToastContext.Provider>
  );
};

export const useToast = () => {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return context;
};
