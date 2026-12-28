import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { useDialogFocus } from '../hooks/useDialogFocus';
import type { ConfirmationVariant } from '../utils/confirmationUtils';

export interface ConfirmationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: ConfirmationVariant;
  isConfirming?: boolean;
  errorMessage?: string | null;
}

const ConfirmationModal: React.FC<ConfirmationModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = 'Delete',
  cancelLabel = 'Cancel',
  variant = 'danger',
  isConfirming = false,
  errorMessage = null,
}) => {
  const [mounted, setMounted] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  const isConfirmingRef = useRef(isConfirming);

  onCloseRef.current = onClose;
  isConfirmingRef.current = isConfirming;

  const handleSafeClose = useCallback(() => {
    if (isConfirmingRef.current) return;
    onCloseRef.current();
  }, []);

  const iconClasses =
    variant === 'warning'
      ? 'bg-amber-100 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400'
      : variant === 'primary'
        ? 'bg-primary/15 text-accent-ink'
        : 'bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400';

  const confirmClasses =
    variant === 'warning'
      ? 'bg-amber-600 text-white hover:bg-amber-700 focus:ring-amber-500'
      : variant === 'primary'
        ? 'bg-accent-solid hover:opacity-90 focus:ring-primary'
        : 'bg-red-600 text-white hover:bg-red-700 focus:ring-red-500';

  useEffect(() => {
    setMounted(true);
    return () => setMounted(false);
  }, []);

  useDialogFocus(isOpen, dialogRef, handleSafeClose, cancelRef);

  if (!isOpen || !mounted) return null;

  return createPortal(
    <div
      ref={dialogRef}
      tabIndex={-1}
      className="fixed inset-0 z-[120] flex items-center justify-center overflow-hidden p-4 outline-none"
      role="alertdialog"
      aria-modal="true"
      aria-busy={isConfirming || undefined}
      aria-labelledby="confirmation-modal-title"
      aria-describedby="confirmation-modal-message"
    >
      {/* Backdrop */}
      <div
        className="modal-backdrop fixed inset-0 transition-opacity animate-in fade-in duration-200"
        onClick={handleSafeClose}
        aria-hidden="true"
      />

      {/* Modal Content */}
      <div className="modal-surface relative z-10 my-auto w-full max-w-sm max-h-[calc(100dvh-2rem)] overflow-y-auto animate-in fade-in zoom-in-95 duration-200 custom-scrollbar">
        <div className="p-5 sm:p-6">
          <div className="flex items-start gap-3.5 mb-3.5">
            <div className={`flex-shrink-0 p-2.5 sm:p-3 rounded-full ${iconClasses}`}>
              <AlertTriangle size={22} aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1 pt-0.5">
              <h2
                id="confirmation-modal-title"
                className="text-base sm:text-lg font-bold text-zinc-900 dark:text-white leading-snug"
              >
                {title}
              </h2>
            </div>
          </div>

          <p
            id="confirmation-modal-message"
            className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed mb-5"
          >
            {message}
          </p>

          {errorMessage && (
            <div
              role="alert"
              className="mb-4 rounded-xl border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-950/30 px-3 py-2.5 text-xs text-red-700 dark:text-red-300"
            >
              {errorMessage}
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 sm:gap-3">
            <button
              ref={cancelRef}
              type="button"
              onClick={handleSafeClose}
              disabled={isConfirming}
              className="inline-flex items-center justify-center min-h-[44px] sm:min-h-[38px] w-full sm:w-auto px-4 py-2 rounded-xl text-sm font-medium text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
            >
              {cancelLabel}
            </button>
            <button
              type="button"
              onClick={onConfirm}
              disabled={isConfirming}
              className={`inline-flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[38px] w-full sm:w-auto px-4 py-2 rounded-xl text-sm font-semibold shadow-sm transition-all focus:outline-none focus:ring-2 focus:ring-offset-2 dark:focus:ring-offset-[#1a1a1a] disabled:opacity-70 disabled:cursor-not-allowed whitespace-nowrap ${confirmClasses}`}
            >
              {isConfirming && <Loader2 size={15} className="animate-spin shrink-0" aria-hidden="true" />}
              <span>{confirmLabel}</span>
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default ConfirmationModal;
