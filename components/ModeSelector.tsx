import React, { memo } from 'react';
import { MessageSquare, Brain, Mic, Upload, Sparkles, Globe, Image as ImageIcon, LayoutTemplate, Scale } from 'lucide-react';
import { AppMode } from '../types';
import clsx from 'clsx';

// Consolidated Options
export const MODE_OPTIONS = [
    { m: AppMode.CHAT, label: 'Generalist Chat', icon: MessageSquare, color: 'text-blue-500', desc: 'Standard & Multimodal' },
    { m: AppMode.SEARCH, label: 'Web Search', icon: Globe, color: 'text-orange-500', desc: 'Live web grounding' },
    { m: AppMode.IMAGE, label: 'Create Image', icon: ImageIcon, color: 'text-purple-500', desc: 'Generate visuals' },
    { m: AppMode.THINKING, label: 'Deep Reasoning', icon: Brain, color: 'text-teal-500', desc: 'Complex problem solving' },
    { m: AppMode.LIVE, label: 'Live Voice', icon: Mic, color: 'text-red-500', desc: 'Real-time conversation' },
];

interface ModeSelectorProps {
    isOpen: boolean;
    currentMode: AppMode;
    onClose: () => void;
    onSetMode: (m: AppMode) => void;
    onUploadClick: () => void;
    onOpenTemplates?: () => void;
    onOpenDecisions?: () => void;
}

const ModeSelector = memo(({ 
    isOpen, 
    currentMode, 
    onClose, 
    onSetMode, 
    onUploadClick,
    onOpenTemplates,
    onOpenDecisions,
}: ModeSelectorProps) => {
    if (!isOpen) return null;

    return (
        <>
        <div className="fixed inset-0 z-40" onClick={onClose} aria-hidden="true" />
        <div className="absolute bottom-full left-0 mb-4 w-64 bg-white dark:bg-[#1a1a1a]/95 backdrop-blur-md border border-zinc-200 dark:border-white/10 rounded-2xl shadow-xl z-50 p-2 overflow-hidden animate-in slide-in-from-bottom-2 fade-in duration-200 origin-bottom-left">
            
            <button
                onClick={onUploadClick}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-zinc-100 dark:hover:bg-white/10 text-left transition-colors text-sm text-zinc-800 dark:text-zinc-200 group border border-transparent hover:border-zinc-200 dark:hover:border-white/5"
            >
                <div className="p-2 rounded-lg bg-blue-500/10 text-blue-500 group-hover:bg-blue-500 group-hover:text-white transition-colors">
                    <Upload size={16} />
                </div>
                <div>
                    <div className="font-medium">Upload Media &amp; Docs</div>
                    <div className="text-[10px] text-zinc-400">PDF, Word, Excel, PPT, Images</div>
                </div>
            </button>

            {onOpenTemplates && (
                <button
                    onClick={() => {
                        onClose();
                        onOpenTemplates();
                    }}
                    className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-zinc-100 dark:hover:bg-white/10 text-left transition-colors text-sm text-zinc-800 dark:text-zinc-200 group border border-transparent hover:border-zinc-200 dark:hover:border-white/5"
                >
                    <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-[#34d399] group-hover:bg-emerald-500 group-hover:text-white transition-colors">
                        <LayoutTemplate size={16} />
                    </div>
                    <div>
                        <div className="font-medium">Template Library</div>
                        <div className="text-[10px] text-zinc-400">Dashboards & HTML tools</div>
                    </div>
                </button>
            )}

            {onOpenDecisions && (
                <button
                    onClick={() => {
                        onClose();
                        onOpenDecisions();
                    }}
                    className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-zinc-100 dark:hover:bg-white/10 text-left transition-colors text-sm text-zinc-800 dark:text-zinc-200 group mb-2 border border-transparent hover:border-zinc-200 dark:hover:border-white/5"
                >
                    <div className="p-2 rounded-lg bg-cyan-500/10 text-cyan-600 dark:text-[#22d3ee] group-hover:bg-cyan-500 group-hover:text-white transition-colors">
                        <Scale size={16} />
                    </div>
                    <div>
                        <div className="font-medium">Sort, Score &amp; Decide</div>
                        <div className="text-[10px] text-zinc-400">Yes/No, classify &amp; rubric</div>
                    </div>
                </button>
            )}

            <div className="px-3 py-1.5 text-[10px] uppercase font-bold text-zinc-400 tracking-wider flex items-center gap-2">
                <span className="text-[9px]">Select Protocol</span>
                <div className="h-px bg-zinc-100 dark:bg-zinc-800 flex-1" />
            </div>
            
            <div className="grid grid-cols-1 gap-1">
                {MODE_OPTIONS.map((opt) => (
                    <button
                        key={opt.m}
                        onClick={() => {
                            onSetMode(opt.m);
                            onClose();
                        }}
                        className={clsx(
                            "w-full flex items-center gap-3 px-3 py-2 rounded-lg text-left transition-all text-sm group",
                            currentMode === opt.m 
                                ? "bg-zinc-100 dark:bg-white/10 text-zinc-900 dark:text-white font-medium" 
                                : "hover:bg-zinc-50 dark:hover:bg-white/5 text-zinc-600 dark:text-zinc-400"
                        )}
                    >
                        <div className={clsx("shrink-0 transition-transform group-hover:scale-110", opt.color)}>
                            <opt.icon size={16} />
                        </div>
                        <div className="flex-1">
                            <div className="flex items-center justify-between">
                                <span>{opt.label}</span>
                                {currentMode === opt.m && <Sparkles size={10} className="text-zinc-400" />}
                            </div>
                        </div>
                    </button>
                ))}
            </div>
        </div>
        </>
    );
});

export default ModeSelector;