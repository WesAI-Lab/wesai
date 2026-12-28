import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useDialogFocus } from '../hooks/useDialogFocus';

interface ImagePreviewProps {
  src: string | null;
  onClose: () => void;
  alt?: string;
}

const ImagePreview: React.FC<ImagePreviewProps> = ({ src, onClose, alt = "Preview" }) => {
  const [mounted, setMounted] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setMounted(true);
    return () => setMounted(false);
  }, []);

  useDialogFocus(Boolean(src), dialogRef, onClose, closeRef);

  if (!src || !mounted) return null;

  // Portal the modal to document.body to ensure it sits above all other stacking contexts
  return createPortal(
    <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={alt}
        className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/90 backdrop-blur-md animate-in fade-in duration-200"
        onClick={onClose}
    >
        <button
            ref={closeRef}
            type="button"
            className="fixed top-4 right-4 z-10 p-2 text-white/80 hover:text-white bg-black/50 hover:bg-black/70 border border-white/15 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            onClick={(e) => {
                e.stopPropagation();
                onClose();
            }}
            aria-label="Close preview"
        >
            <X size={24} aria-hidden="true" />
        </button>
        <div className="relative max-w-5xl max-h-[calc(100dvh-2rem)] w-full flex items-center justify-center">
            <img 
                src={src} 
                alt={alt} 
                className="max-w-full max-h-[calc(100dvh-2rem)] object-contain rounded-lg shadow-2xl animate-in zoom-in-95 duration-300"
                onClick={(e) => e.stopPropagation()} 
            />
        </div>
    </div>,
    document.body
  );
};

export default ImagePreview;