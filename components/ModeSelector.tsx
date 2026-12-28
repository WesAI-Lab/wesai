import React, { memo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { MessageSquare, Brain, Mic, Upload, Sparkles, Globe, Image as ImageIcon, LayoutTemplate, Scale, X } from 'lucide-react';
import { AppMode } from '../types';
import clsx from 'clsx';
import { useDialogFocus } from '../hooks/useDialogFocus';

// Consolidated Options
export const MODE_OPTIONS = [
    { m: AppMode.CHAT, label: 'Generalist Chat', icon: MessageSquare, color: 'text-zinc-500 dark:text-zinc-400', desc: 'Standard & Multimodal' },
    { m: AppMode.SEARCH, label: 'Web Search', icon: Globe, color: 'text-zinc-500 dark:text-zinc-400', desc: 'Live web grounding' },
    { m: AppMode.IMAGE, label: 'Create Image', icon: ImageIcon, color: 'text-zinc-500 dark:text-zinc-400', desc: 'Generate visuals' },
    { m: AppMode.THINKING, label: 'Deep Reasoning', icon: Brain, color: 'text-zinc-500 dark:text-zinc-400', desc: 'Complex problem solving' },
    { m: AppMode.LIVE, label: 'Live Voice', icon: Mic, color: 'text-zinc-500 dark:text-zinc-400', desc: 'Real-time conversation' },
];

interface ModeSelectorProps {
    isOpen: boolean;
    currentMode: AppMode;
    onClose: () => void;
    onSetMode: (m: AppMode) => void;
    onUploadClick: () => void;
    onOpenTemplates?: () => void;
    onOpenDecisions?: () => void;
    onOpenSkills?: () => void;
}

const ModeSelector = memo(({ 
    isOpen, 
    currentMode, 
    onClose, 
    onSetMode, 
    onUploadClick,
    onOpenTemplates,
    onOpenDecisions,
    onOpenSkills,
}: ModeSelectorProps) => {
    const dialogRef = useRef<HTMLDivElement>(null);
    const closeButtonRef = useRef<HTMLButtonElement>(null);

    useDialogFocus(isOpen, dialogRef, onClose, closeButtonRef);

    if (!isOpen) return null;

    return createPortal(
        <div
            ref={dialogRef}
            tabIndex={-1}
            className="fixed inset-0 z-[80] outline-none"
        >
            <div
                className="fixed inset-0 bg-black/20 dark:bg-black/40 transition-opacity"
                onClick={onClose}
                aria-hidden="true"
            />
            <div
                role="dialog"
                aria-modal="true"
                aria-label="Tools and chat modes"
                className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] left-1/2 z-10 flex w-[min(20rem,calc(100vw-1.5rem))] max-h-[calc(100dvh-6rem)] -translate-x-1/2 flex-col overflow-hidden modal-surface animate-in slide-in-from-bottom-2 fade-in duration-200 origin-bottom-center"
            >
                <div className="shrink-0 flex items-center justify-between gap-2 px-3 py-2 border-b border-zinc-100 dark:border-white/10">
                    <span className="text-xs font-semibold text-zinc-900 dark:text-white">Tools &amp; Modes</span>
                    <button
                        ref={closeButtonRef}
                        type="button"
                        onClick={onClose}
                        aria-label="Close tools and modes menu"
                        className="p-1 rounded-md text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/10 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#34d399]"
                    >
                        <X size={14} aria-hidden="true" />
                    </button>
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-2 custom-scrollbar">
                    <button
                        type="button"
                        onClick={() => {
                            onClose();
                            onUploadClick();
                        }}
                        className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-white/10 text-left transition-colors text-sm text-zinc-800 dark:text-zinc-200 group border border-transparent hover:border-zinc-200 dark:hover:border-white/5"
                    >
                        <div className="p-2 rounded-lg bg-zinc-100 text-zinc-500 group-hover:bg-zinc-900 group-hover:text-white dark:bg-white/5 dark:text-zinc-400 dark:group-hover:bg-[#34d399] dark:group-hover:text-[#020202] transition-colors">
                            <Upload size={16} />
                        </div>
                        <div>
                            <div className="font-medium">Upload Media &amp; Docs</div>
                            <div className="text-[10px] text-zinc-400">PDF, Word, Excel, PPT, Images</div>
                        </div>
                    </button>

                    {onOpenTemplates && (
                        <button
                            type="button"
                            onClick={() => {
                                onClose();
                                onOpenTemplates();
                            }}
                            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-white/10 text-left transition-colors text-sm text-zinc-800 dark:text-zinc-200 group border border-transparent hover:border-zinc-200 dark:hover:border-white/5"
                        >
                            <div className="p-2 rounded-lg bg-zinc-100 text-zinc-500 group-hover:bg-zinc-900 group-hover:text-white dark:bg-white/5 dark:text-zinc-400 dark:group-hover:bg-[#34d399] dark:group-hover:text-[#020202] transition-colors">
                                <LayoutTemplate size={16} />
                            </div>
                            <div>
                                <div className="font-medium">Template Library</div>
                                <div className="text-[10px] text-zinc-400">Dashboards &amp; HTML tools</div>
                            </div>
                        </button>
                    )}

                    {onOpenDecisions && (
                        <button
                            type="button"
                            onClick={() => {
                                onClose();
                                onOpenDecisions();
                            }}
                            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-white/10 text-left transition-colors text-sm text-zinc-800 dark:text-zinc-200 group border border-transparent hover:border-zinc-200 dark:hover:border-white/5"
                        >
                            <div className="p-2 rounded-lg bg-zinc-100 text-zinc-500 group-hover:bg-zinc-900 group-hover:text-white dark:bg-white/5 dark:text-zinc-400 dark:group-hover:bg-[#34d399] dark:group-hover:text-[#020202] transition-colors">
                                <Scale size={16} />
                            </div>
                            <div>
                                <div className="font-medium">Sort, Score &amp; Decide</div>
                                <div className="text-[10px] text-zinc-400">Yes/No, classify &amp; rubric</div>
                            </div>
                        </button>
                    )}

                    {onOpenSkills && (
                        <button
                            type="button"
                            onClick={() => {
                                onClose();
                                onOpenSkills();
                            }}
                            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-white/10 text-left transition-colors text-sm text-zinc-800 dark:text-zinc-200 group mb-2 border border-transparent hover:border-zinc-200 dark:hover:border-white/5"
                        >
                            <div className="p-2 rounded-lg bg-zinc-100 text-zinc-500 group-hover:bg-zinc-900 group-hover:text-white dark:bg-white/5 dark:text-zinc-400 dark:group-hover:bg-[#34d399] dark:group-hover:text-[#020202] transition-colors">
                                <Sparkles size={16} className="text-[#34d399]" />
                            </div>
                            <div>
                                <div className="font-medium">WesAI Skills &amp; Templates</div>
                                <div className="text-[10px] text-zinc-400">Custom instructions &amp; workflows</div>
                            </div>
                        </button>
                    )}

                    <div className="px-3 py-1.5 text-[10px] uppercase font-bold text-zinc-400 tracking-wider flex items-center gap-2">
                        <span className="text-[9px]">Mode</span>
                        <div className="h-px bg-zinc-100 dark:bg-zinc-800 flex-1" />
                    </div>
                    
                    <div className="grid grid-cols-1 gap-1">
                        {MODE_OPTIONS.map((opt) => (
                            <button
                                key={opt.m}
                                type="button"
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
            </div>
        </div>,
        document.body
    );
});

export default ModeSelector;
