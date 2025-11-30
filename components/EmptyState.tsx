
import React, { memo } from 'react';
import { Sparkles } from 'lucide-react';
import clsx from 'clsx';
import { QUICK_ACTION_DATA } from '../constants';
import { 
    Sparkles as SparklesIcon, 
    Code2, 
    Compass, 
    Image as ImageIcon, 
    Globe, 
    LayoutTemplate 
} from 'lucide-react';

// Icon Mapping
const ACTION_ICONS: Record<string, React.ElementType> = {
    research: Globe,
    architecture: SparklesIcon,
    prototype: LayoutTemplate,
    refactor: Code2,
    strategy: Compass,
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
            <div className="mb-8 p-6 bg-zinc-50 dark:bg-white/5 rounded-full border border-zinc-200 dark:border-white/10 shadow-sm relative group">
                <div className="absolute inset-0 bg-blue-500/20 dark:bg-purple-500/20 rounded-full blur-xl opacity-0 group-hover:opacity-100 transition-opacity duration-700" />
                <Sparkles size={32} className="text-zinc-400 dark:text-zinc-500 relative z-10" />
            </div>
            
            <h2 className="text-2xl font-semibold mb-2 text-zinc-900 dark:text-white text-center">
                Protocol Active. <span className="text-zinc-400">Ready, {firstName}.</span>
            </h2>
            <p className="text-zinc-500 dark:text-zinc-400 mb-10 text-center max-w-md text-sm leading-relaxed">
                Your Generalist Codex is primed for research, design, coding, and strategy.
            </p>
            
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 w-full max-w-3xl">
                {QUICK_ACTION_DATA.map((action) => {
                    const IconComponent = ACTION_ICONS[action.id] || SparklesIcon;
                    return (
                        <button
                            key={action.id}
                            onClick={() => onAction(action.prompt)}
                            className="group p-4 rounded-xl border border-zinc-200 dark:border-white/10 hover:border-zinc-300 dark:hover:border-white/20 bg-white dark:bg-zinc-900/50 hover:bg-zinc-50 dark:hover:bg-white/5 text-left transition-all duration-200 hover:-translate-y-0.5 shadow-sm hover:shadow-md"
                        >
                            <div className="flex items-start gap-3">
                                <div className={clsx("w-8 h-8 rounded-lg flex items-center justify-center transition-colors shrink-0", action.bg, action.color)}>
                                    <IconComponent size={16} />
                                </div>
                                <div className="flex-1 min-w-0">
                                    <div className="font-medium text-sm text-zinc-900 dark:text-zinc-200 truncate">{action.label}</div>
                                    <div className="text-[11px] text-zinc-500 dark:text-zinc-500 mt-1 line-clamp-1 opacity-80 group-hover:opacity-100">{action.prompt}</div>
                                </div>
                            </div>
                        </button>
                    );
                })}
            </div>
        </div>
    );
};

export default memo(EmptyState);
