import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Message } from '../types';

interface GenerationErrorCardProps {
    message: Message;
    onRetry?: (id: string) => void;
}

const GenerationErrorCard: React.FC<GenerationErrorCardProps> = ({ message, onRetry }) => {
    return (
        <div className="w-full py-4 animate-in fade-in slide-in-from-bottom-2">
            <div className="max-w-3xl mx-auto px-4 flex gap-4">
                <div className="flex-shrink-0 mt-1 text-red-500 dark:text-red-400">
                    <div className="p-2 bg-red-50 dark:bg-red-900/20 rounded-full border border-red-100 dark:border-red-900/30">
                        <AlertTriangle size={20} />
                    </div>
                </div>
                <div className="flex-1 max-w-[85%]">
                    <div className="bg-white dark:bg-[#1a1a1a] border border-red-200 dark:border-red-900/30 rounded-2xl rounded-tl-none p-5 shadow-sm">
                        <h3 className="text-red-600 dark:text-red-400 font-semibold mb-2 flex items-center gap-2 text-sm uppercase tracking-wide">
                            Generation Error
                        </h3>
                        <p className="text-zinc-700 dark:text-zinc-300 text-sm leading-relaxed mb-4">
                            {message.content.replace('**System Alert:** ', '')}
                        </p>
                        {onRetry && (
                            <button 
                                onClick={() => onRetry(message.id)}
                                className="flex items-center gap-2 px-4 py-2 bg-zinc-100 dark:bg-white/5 hover:bg-zinc-200 dark:hover:bg-white/10 text-zinc-900 dark:text-zinc-100 rounded-lg text-sm font-medium transition-colors border border-zinc-200 dark:border-white/5"
                            >
                                <RefreshCw size={14} />
                                Try Again
                            </button>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
};

export default GenerationErrorCard;