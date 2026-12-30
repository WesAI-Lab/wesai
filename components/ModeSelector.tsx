import React, { memo, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MessageSquare, Brain, Mic, Upload, Sparkles, Globe, Image as ImageIcon, LayoutTemplate, Scale, FolderKanban, Clock, X, Power, Plus, ChevronDown } from 'lucide-react';
import { AppMode } from '../types';
import clsx from 'clsx';
import { useDialogFocus } from '../hooks/useDialogFocus';
import type { BlankSandboxPreset } from '../utils/sandboxModeUtils';
import { NewArtifactOptionList } from './NewArtifactMenu';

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
    aiEnabled?: boolean;
    onToggleAiEnabled?: () => void;
    onOpenSandboxBlank?: (preset?: BlankSandboxPreset) => void;
    onClose: () => void;
    onSetMode: (m: AppMode) => void;
    onUploadClick: () => void;
    onOpenTemplates?: () => void;
    onOpenDecisions?: () => void;
    onOpenSkills?: () => void;
    onOpenProjects?: () => void;
    onOpenTasks?: () => void;
}

const ModeSelector = memo(({ 
    isOpen, 
    currentMode, 
    aiEnabled = true,
    onToggleAiEnabled,
    onOpenSandboxBlank,
    onClose, 
    onSetMode, 
    onUploadClick,
    onOpenTemplates,
    onOpenDecisions,
    onOpenSkills,
    onOpenProjects,
    onOpenTasks,
}: ModeSelectorProps) => {
    const dialogRef = useRef<HTMLDivElement>(null);
    const closeButtonRef = useRef<HTMLButtonElement>(null);
    const [showNewArtifacts, setShowNewArtifacts] = useState(false);

    useDialogFocus(isOpen, dialogRef, onClose, closeButtonRef);

    useEffect(() => {
        if (!isOpen) setShowNewArtifacts(false);
    }, [isOpen]);

    if (!isOpen) return null;

    return createPortal(
        <div
            ref={dialogRef}
            tabIndex={-1}
            className="fixed inset-0 z-[80] flex items-center justify-center p-4 sm:p-0 outline-none"
        >
            <div
                className="fixed inset-0 bg-black/50 backdrop-blur-xs transition-opacity"
                onClick={onClose}
                aria-hidden="true"
            />
            <div
                role="dialog"
                aria-modal="true"
                aria-label="Tools and chat modes"
                className="relative z-10 flex w-full max-w-sm sm:w-[min(20rem,calc(100vw-1.5rem))] max-h-[calc(100dvh-8rem)] sm:fixed sm:bottom-[calc(4.5rem+env(safe-area-inset-bottom))] sm:left-1/2 sm:-translate-x-1/2 flex-col overflow-hidden modal-surface shadow-2xl rounded-2xl sm:rounded-xl animate-in zoom-in-95 sm:slide-in-from-bottom-2 fade-in duration-200"
            >
                <div className="shrink-0 flex items-center justify-between gap-2 px-3 py-2 border-b border-zinc-100 dark:border-white/10">
                    <span className="text-xs font-semibold text-zinc-900 dark:text-white">Tools &amp; Modes</span>
                    <button
                        ref={closeButtonRef}
                        type="button"
                        onClick={onClose}
                        aria-label="Close tools and modes menu"
                        className="p-1 rounded-md text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/10 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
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
                        <div className="p-2 rounded-lg bg-zinc-100 text-zinc-500 group-hover:bg-primary group-hover:text-accent-on-solid dark:bg-white/5 dark:text-zinc-400 transition-colors">
                            <Upload size={16} />
                        </div>
                        <div>
                            <div className="font-medium">Upload Media &amp; Docs</div>
                            <div className="text-[10px] text-zinc-400">CSV, Excel, Word, PPT, PDF, Code</div>
                        </div>
                    </button>

                    {onToggleAiEnabled && (
                        <button
                            type="button"
                            role="switch"
                            aria-checked={aiEnabled}
                            onClick={() => {
                                onToggleAiEnabled();
                                onClose();
                            }}
                            className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-white/10 text-left transition-colors text-sm text-zinc-800 dark:text-zinc-200 group border border-transparent hover:border-zinc-200 dark:hover:border-white/5"
                        >
                            <div className="flex items-center gap-3 min-w-0">
                                <div className={clsx(
                                    'p-2 rounded-lg transition-colors shrink-0',
                                    aiEnabled
                                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                        : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                )}>
                                    <Power size={16} />
                                </div>
                                <div className="min-w-0">
                                    <div className="font-medium truncate">
                                        {aiEnabled ? 'AI Active (Switch to Sandbox)' : 'Sandbox Mode (AI Off)'}
                                    </div>
                                    <div className="text-[10px] text-zinc-400 truncate">
                                        {aiEnabled ? 'Turn off AI to edit files offline' : 'No AI calls until you switch AI back on'}
                                    </div>
                                </div>
                            </div>
                            <span className={clsx(
                                'px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wide shrink-0',
                                aiEnabled
                                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                    : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                            )}>
                                {aiEnabled ? 'On' : 'Off'}
                            </span>
                        </button>
                    )}

                    {onOpenSandboxBlank && (
                        <div>
                            <button
                                type="button"
                                aria-expanded={showNewArtifacts}
                                onClick={() => setShowNewArtifacts((prev) => !prev)}
                                className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-white/10 text-left transition-colors text-sm text-zinc-800 dark:text-zinc-200 group border border-transparent hover:border-zinc-200 dark:hover:border-white/5"
                            >
                                <div className="flex items-center gap-3 min-w-0">
                                    <div className="p-2 rounded-lg bg-zinc-100 text-zinc-500 group-hover:bg-primary group-hover:text-accent-on-solid dark:bg-white/5 dark:text-zinc-400 transition-colors shrink-0">
                                        <Plus size={16} aria-hidden="true" />
                                    </div>
                                    <div className="min-w-0">
                                        <div className="font-medium truncate">New Artifact</div>
                                        <div className="text-[10px] text-zinc-400 truncate">Markdown, CSV, Text, JSON, HTML &amp; Mini-App</div>
                                    </div>
                                </div>
                                <ChevronDown
                                    size={15}
                                    aria-hidden="true"
                                    className={clsx(
                                        'text-zinc-400 shrink-0 transition-transform duration-150',
                                        showNewArtifacts && 'rotate-180'
                                    )}
                                />
                            </button>
                            {showNewArtifacts && (
                                <div className="mt-1 mb-2 rounded-xl border border-zinc-200/80 dark:border-white/10 bg-zinc-50/60 dark:bg-white/[0.03] p-2">
                                    <NewArtifactOptionList
                                        role="group"
                                        compact
                                        onSelect={(preset) => {
                                            setShowNewArtifacts(false);
                                            onClose();
                                            onOpenSandboxBlank(preset);
                                        }}
                                    />
                                </div>
                            )}
                        </div>
                    )}

                    {onOpenTemplates && (
                        <button
                            type="button"
                            onClick={() => {
                                onClose();
                                onOpenTemplates();
                            }}
                            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-white/10 text-left transition-colors text-sm text-zinc-800 dark:text-zinc-200 group border border-transparent hover:border-zinc-200 dark:hover:border-white/5"
                        >
                            <div className="p-2 rounded-lg bg-zinc-100 text-zinc-500 group-hover:bg-primary group-hover:text-accent-on-solid dark:bg-white/5 dark:text-zinc-400 transition-colors">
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
                            <div className="p-2 rounded-lg bg-zinc-100 text-zinc-500 group-hover:bg-primary group-hover:text-accent-on-solid dark:bg-white/5 dark:text-zinc-400 transition-colors">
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
                            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-white/10 text-left transition-colors text-sm text-zinc-800 dark:text-zinc-200 group border border-transparent hover:border-zinc-200 dark:hover:border-white/5"
                        >
                            <div className="p-2 rounded-lg bg-zinc-100 text-zinc-500 group-hover:bg-primary group-hover:text-accent-on-solid dark:bg-white/5 dark:text-zinc-400 transition-colors">
                                <Sparkles size={16} className="text-accent-ink group-hover:text-accent-on-solid transition-colors" />
                            </div>
                            <div>
                                <div className="font-medium">WesAI Skills &amp; Templates</div>
                                <div className="text-[10px] text-zinc-400">Custom instructions &amp; workflows</div>
                            </div>
                        </button>
                    )}

                    {onOpenProjects && (
                        <button
                            type="button"
                            onClick={() => {
                                onClose();
                                onOpenProjects();
                            }}
                            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-white/10 text-left transition-colors text-sm text-zinc-800 dark:text-zinc-200 group border border-transparent hover:border-zinc-200 dark:hover:border-white/5"
                        >
                            <div className="p-2 rounded-lg bg-zinc-100 text-zinc-500 group-hover:bg-primary group-hover:text-accent-on-solid dark:bg-white/5 dark:text-zinc-400 transition-colors">
                                <FolderKanban size={16} />
                            </div>
                            <div>
                                <div className="font-medium">Projects</div>
                                <div className="text-[10px] text-zinc-400">Shared instructions &amp; grouped chats</div>
                            </div>
                        </button>
                    )}

                    {onOpenTasks && (
                        <button
                            type="button"
                            onClick={() => {
                                onClose();
                                onOpenTasks();
                            }}
                            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-white/10 text-left transition-colors text-sm text-zinc-800 dark:text-zinc-200 group mb-2 border border-transparent hover:border-zinc-200 dark:hover:border-white/5"
                        >
                            <div className="p-2 rounded-lg bg-zinc-100 text-zinc-500 group-hover:bg-primary group-hover:text-accent-on-solid dark:bg-white/5 dark:text-zinc-400 transition-colors">
                                <Clock size={16} />
                            </div>
                            <div>
                                <div className="font-medium">Background Tasks</div>
                                <div className="text-[10px] text-zinc-400">Schedule or queue long generations</div>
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
