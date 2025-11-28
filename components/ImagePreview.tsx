import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface ImagePreviewProps {
  src: string | null;
  onClose: () => void;
  alt?: string;
}

const ImagePreview: React.FC<ImagePreviewProps> = ({ src, onClose, alt = "Preview" }) => {
  // Close on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    
    if (src) {
      window.addEventListener('keydown', handleKeyDown);
      // Prevent body scroll when modal is open
      document.body.style.overflow = 'hidden';
    }
    
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = '';
    };
  }, [src, onClose]);

  if (!src) return null;

  return (
    <div 
        className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/90 backdrop-blur-md animate-in fade-in duration-200"
        onClick={onClose}
    >
        <div className="relative max-w-5xl max-h-[90vh] w-full flex items-center justify-center">
            <button 
                className="absolute -top-12 right-0 p-2 text-white/70 hover:text-white bg-white/10 hover:bg-white/20 rounded-full transition-colors focus:outline-none"
                onClick={(e) => {
                    e.stopPropagation();
                    onClose();
                }}
                aria-label="Close preview"
            >
                <X size={24} />
            </button>
            <img 
                src={src} 
                alt={alt} 
                className="max-w-full max-h-[90vh] object-contain rounded-lg shadow-2xl animate-in zoom-in-95 duration-300"
                onClick={(e) => e.stopPropagation()} 
            />
        </div>
    </div>
  );
};

export default ImagePreview;