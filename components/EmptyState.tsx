import React, { memo } from 'react';
import { Sparkles } from 'lucide-react';
import clsx from 'clsx';
import { QUICK_ACTION_DATA } from '../constants';
import { Sparkles as SparklesIcon, Code, PenTool, Image as ImageIcon } from 'lucide-react';

// Icon Mapping (duplicated from App to keep component self-contained if moved later)
const ACTION_ICONS: Record<string, React.ElementType> = {
    brainstorm: SparklesIcon,
    code_review: Code,
    drafting: PenTool,
    image_gen: ImageIcon
};

interface EmptyStateProps {
    userName: string;
    onAction: (prompt: string) => void;
}

const EmptyState: React.FC<EmptyStateProps> = ({ userName, onAction }) => {
    const firstName = userName.split(' ')[0];

    return (
        <div className="flex-1 flex flex-col items-center justify-center p-6 opacity-0 animate-fade-in-up" style={{ animationDelay: '0.2s' }}>
            <div className="mb-8 p-6 bg-zinc-50 dark:bg-white/5 rounded-full border border-zinc-200 dark:border-white/10 shadow-sm">
                <Sparkles size={32} className="text-zinc-400 dark:text-zinc-500" />
            </div>
            <h2 className="text-2xl font-semibold mb-2 text-zinc-900 dark:text-white">Ready to build, {firstName}.</h2>
            <p className="text-zinc-500 dark:text-zinc-400 mb-8">Select a starting point or just start typing.</p>
            
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full max-w-xl">
                {QUICK_ACTION_DATA.map((action) => {
                    const IconComponent = ACTION_ICONS[action.id] || SparklesIcon;
                    return (
                        <button
                            key={action.id}
                            onClick={() => onAction(action.prompt)}
                            className="group p-4 rounded-xl border border-zinc-200 dark:border-white/10 hover:border-zinc-300 dark:hover:border-white/20 bg-white dark:bg-zinc-900/50 hover:bg-zinc-50 dark:hover:bg-white/5 text-left transition-all duration-200 hover:-translate-y-0.5 shadow-sm hover:shadow-md"
                        >
                            <div className={clsx("w-8 h-8 rounded-lg flex items-center justify-center mb-3 transition-colors", action.bg, action.color)}>
                                <IconComponent size={18} />
                            </div>
                            <div className="font-medium text-sm text-zinc-900 dark:text-zinc-200">{action.label}</div>
                            <div className="text-xs text-zinc-500 dark:text-zinc-500 mt-1 line-clamp-1 opacity-80 group-hover:opacity-100">{action.prompt}</div>
                        </button>
                    );
                })}
            </div>
        </div>
    );
};

export default memo(EmptyState);