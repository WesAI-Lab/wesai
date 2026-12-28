import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle } from 'lucide-react';
import { useDialogFocus } from '../hooks/useDialogFocus';

interface ConfirmationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'danger' | 'warning' | 'primary';
}

const ConfirmationModal: React.FC<ConfirmationModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = "Delete",
  cancelLabel = "Cancel",
  variant = "danger"
}) => {
  const [mounted, setMounted] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  const iconClasses =
    variant === 'warning'
      ? 'bg-amber-100 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400'
      : variant === 'primary'
        ? 'bg-emerald-100 dark:bg-emerald-900/30 text-emerald-600 dark:text-[#34d399]'
        : 'bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400';

  const confirmClasses =
    variant === 'warning'
      ? 'bg-amber-600 text-white hover:bg-amber-700 focus:ring-amber-500'
      : variant === 'primary'
        ? 'bg-zinc-900 dark:bg-[#34d399] text-white dark:text-[#020202] hover:opacity-90 focus:ring-emerald-500'
        : 'bg-red-600 text-white hover:bg-red-700 focus:ring-red-500';

  useEffect(() => {
    setMounted(true);
    return () => setMounted(false);
  }, []);

  useDialogFocus(isOpen, dialogRef, onClose, cancelRef);

  if (!isOpen || !mounted) return null;

  return createPortal(
    <div ref={dialogRef} tabIndex={-1} className="fixed inset-0 z-[100] flex items-center justify-center overflow-hidden p-4" role="alertdialog" aria-modal="true" aria-labelledby="confirmation-modal-title" aria-describedby="confirmation-modal-message">
      {/* Backdrop */}
      <div 
        className="modal-backdrop fixed inset-0 transition-opacity animate-in fade-in duration-200"
        onClick={onClose}
        aria-hidden="true"
      />
      
      {/* Modal Content */}
      <div className="modal-surface relative z-10 my-auto w-full max-w-sm max-h-[calc(100dvh-2rem)] overflow-y-auto animate-in fade-in zoom-in-95 duration-200 custom-scrollbar">
        <div className="p-6">
          <div className="flex items-center gap-4 mb-4">
            <div className={`flex-shrink-0 p-3 rounded-full ${iconClasses}`}>
              <AlertTriangle size={24} />
            </div>
            <div>
              <h2 id="confirmation-modal-title" className="text-lg font-bold text-zinc-900 dark:text-white leading-tight">
                {title}
              </h2>
            </div>
          </div>
          
          <p id="confirmation-modal-message" className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed mb-6">
            {message}
          </p>
          
          <div className="flex items-center justify-end gap-3">
             <button
                ref={cancelRef}
                onClick={onClose}
                className="px-4 py-2 rounded-lg text-sm font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors"
             >
                {cancelLabel}
             </button>
             <button
                onClick={onConfirm}
                className={`px-4 py-2 rounded-lg text-sm font-medium shadow-sm transition-colors focus:ring-2 focus:ring-offset-2 dark:focus:ring-offset-[#1a1a1a] ${confirmClasses}`}
             >
                {confirmLabel}
             </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default ConfirmationModal;
