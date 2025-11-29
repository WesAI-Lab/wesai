import React from 'react';
import { ArrowDown } from 'lucide-react';

interface ScrollToBottomButtonProps {
    onClick: () => void;
}

const ScrollToBottomButton: React.FC<ScrollToBottomButtonProps> = ({ onClick }) => {
    return (
        <div className="absolute bottom-24 right-6 z-20">
            <button
                onClick={onClick}
                className="p-2.5 rounded-full bg-white dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 shadow-lg border border-zinc-200 dark:border-white/10 hover:bg-zinc-50 dark:hover:bg-zinc-700 transition-all animate-in fade-in zoom-in-95"
                aria-label="Scroll to bottom"
            >
                <ArrowDown size={20} />
            </button>
        </div>
    );
};

export default ScrollToBottomButton;