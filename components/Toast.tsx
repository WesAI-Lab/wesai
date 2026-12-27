
import React, { memo } from 'react';
import { X, CheckCircle2, AlertCircle, Info, AlertTriangle } from 'lucide-react';
import { Toast as ToastType, useToast } from '../contexts/ToastContext';
import clsx from 'clsx';

const ICONS = {
    success: CheckCircle2,
    error: AlertCircle,
    warning: AlertTriangle,
    info: Info
};

const STYLES = {
    success: "bg-white dark:bg-[#1a1a1a] border-zinc-200 dark:border-white/10 text-zinc-900 dark:text-zinc-100",
    error: "bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-900/30 text-red-800 dark:text-red-200",
    warning: "bg-amber-50 dark:bg-amber-900/20 border-amber-200 dark:border-amber-900/30 text-amber-800 dark:text-amber-200",
    info: "bg-blue-50 dark:bg-blue-900/20 border-blue-200 dark:border-blue-900/30 text-blue-800 dark:text-blue-200"
};

const ICON_COLORS = {
    success: "text-green-500",
    error: "text-red-500",
    warning: "text-amber-500",
    info: "text-blue-500"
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
                "pointer-events-auto w-full max-w-sm overflow-hidden rounded-lg border shadow-lg ring-1 ring-black/5 transition-all duration-300 animate-in slide-in-from-top-2 fade-in",
                STYLES[toast.type]
            )}
        >
            <div className="p-4">
                <div className="flex items-start gap-3">
                    <div className="flex-shrink-0">
                        <Icon className={clsx("h-5 w-5", ICON_COLORS[toast.type])} aria-hidden="true" />
                    </div>
                    <div className="ml-3 w-0 flex-1 pt-0.5">
                        <p className="text-sm font-medium">{toast.message}</p>
                    </div>
                    <div className="ml-4 flex flex-shrink-0">
                        <button
                            type="button"
                            className="inline-flex rounded-md p-1.5 hover:bg-black/5 dark:hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
                            onClick={() => onDismiss(toast.id)}
                        >
                            <span className="sr-only">Close notification</span>
                            <X className="h-4 w-4 opacity-60" aria-hidden="true" />
                        </button>
                    </div>
                </div>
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
                <div data-dialog-keep-alive="true" className="fixed inset-0 z-[100] flex flex-col items-center gap-2 px-4 py-6 pointer-events-none sm:items-end sm:p-6">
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
