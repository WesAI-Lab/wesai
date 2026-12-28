import React, { memo } from 'react';
import { X, CheckCircle2, AlertCircle, Info, AlertTriangle } from 'lucide-react';
import { Toast as ToastType, useToast } from '../contexts/ToastContext';
import clsx from 'clsx';

const ICONS = {
    success: CheckCircle2,
    error: AlertCircle,
    warning: AlertTriangle,
    info: Info,
};

const BORDER_ACCENT = {
    success: 'border-l-primary',
    info: 'border-l-accent',
    warning: 'border-l-amber-500',
    error: 'border-l-red-500',
};

const ICON_COLORS = {
    success: 'text-accent-ink',
    info: 'text-accent-ink',
    warning: 'text-amber-600 dark:text-amber-400',
    error: 'text-red-600 dark:text-red-400',
};

const ToastItem: React.FC<{
    toast: ToastType;
    onDismiss: (id: string) => void;
    onPause: (id: string) => void;
    onResume: (id: string) => void;
}> = memo(({ toast, onDismiss, onPause, onResume }) => {
    const Icon = ICONS[toast.type];

    return (
        <div
            onMouseEnter={() => onPause(toast.id)}
            onMouseLeave={() => onResume(toast.id)}
            onFocus={() => onPause(toast.id)}
            onBlur={() => onResume(toast.id)}
            className={clsx(
                'pointer-events-auto w-full max-w-sm overflow-hidden rounded-xl bg-surface text-zinc-900 dark:text-[#f3f4f7] border-y border-r border-zinc-200 dark:border-white/10 border-l-[3px] shadow-lg ring-1 ring-black/5 dark:ring-white/5 transition-all duration-300 animate-in slide-in-from-top-2 fade-in',
                BORDER_ACCENT[toast.type]
            )}
        >
            <div className="flex items-start gap-2.5 pl-3.5 pr-1.5 py-2 sm:px-3.5 sm:py-3">
                <div className="shrink-0 mt-2.5 sm:mt-0.5">
                    <Icon className={clsx('h-5 w-5', ICON_COLORS[toast.type])} aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1 py-2.5 sm:py-0 space-y-2">
                    <p className="text-sm font-medium leading-snug break-words">{toast.message}</p>
                    {toast.action && (
                        <button
                            type="button"
                            onClick={() => {
                                const fn = toast.action?.onClick;
                                onDismiss(toast.id);
                                fn?.();
                            }}
                            className="inline-flex items-center min-h-[36px] sm:min-h-0 px-2.5 py-1 rounded-lg text-xs font-semibold bg-zinc-900 dark:bg-white text-white dark:text-zinc-950 hover:opacity-90 transition-opacity focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                            {toast.action.label}
                        </button>
                    )}
                </div>
                <button
                    type="button"
                    aria-label="Close notification"
                    className="shrink-0 min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 flex items-center justify-center rounded-lg sm:p-1.5 text-zinc-400 hover:text-zinc-700 dark:text-zinc-500 dark:hover:text-zinc-200 hover:bg-black/5 dark:hover:bg-white/10 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    onClick={() => onDismiss(toast.id)}
                >
                    <X className="h-4 w-4" aria-hidden="true" />
                </button>
            </div>
        </div>
    );
});

export const ToastContainer: React.FC = () => {
    const { toasts, removeToast, pauseToast, resumeToast } = useToast();

    return (
        <>
            <div data-dialog-keep-alive="true" role="status" aria-live="polite" aria-atomic="true" className="sr-only">
                {toasts.filter((t) => t.type !== 'error').slice(-1)[0]?.message ?? ''}
            </div>
            <div data-dialog-keep-alive="true" role="alert" aria-live="assertive" aria-atomic="true" className="sr-only">
                {toasts.filter((t) => t.type === 'error').slice(-1)[0]?.message ?? ''}
            </div>
            {toasts.length > 0 && (
                <div
                    data-dialog-keep-alive="true"
                    className="fixed inset-0 z-[100] flex flex-col items-center gap-2 px-3 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-[calc(0.75rem+env(safe-area-inset-bottom))] pointer-events-none sm:items-end sm:p-6"
                >
                    {toasts.map((toast) => (
                        <ToastItem
                            key={toast.id}
                            toast={toast}
                            onDismiss={removeToast}
                            onPause={pauseToast}
                            onResume={resumeToast}
                        />
                    ))}
                </div>
            )}
        </>
    );
};
