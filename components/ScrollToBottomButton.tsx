import React from 'react';
import { ArrowDown } from 'lucide-react';

interface ScrollToBottomButtonProps {
    onClick: () => void;
}

const ScrollToBottomButton: React.FC<ScrollToBottomButtonProps> = ({ onClick }) => {
    return (
        <div className="absolute bottom-[calc(7.5rem+env(safe-area-inset-bottom))] sm:bottom-24 right-4 sm:right-6 z-20">
            <button
                type="button"
                onClick={onClick}
                className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 p-2.5 flex items-center justify-center rounded-full bg-white dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 shadow-lg border border-zinc-200 dark:border-white/10 hover:bg-zinc-50 dark:hover:bg-zinc-700 transition-all animate-in fade-in zoom-in-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                aria-label="Scroll to bottom"
            >
                <ArrowDown size={20} />
            </button>
        </div>
    );
};

export default ScrollToBottomButton;