import React, { memo, useState } from 'react';
import {
    SquarePen,
    Search,
    PanelLeftClose,
    X,
    LayoutGrid,
    Brain,
    LayoutTemplate,
    Scale,
    ShieldCheck,
    SlidersHorizontal,
    RotateCcw,
    Check,
} from 'lucide-react';
import clsx from 'clsx';
import WesAILogo from './WesAILogo';
import Tooltip from './Tooltip';
import type { SidebarPreferences, SidebarVisibilityKey } from '../hooks/useSidebarPreferences';
import type { SessionSortMode } from '../utils/sessionUtils';

interface SidebarHeaderProps {
    onCloseMobile: () => void;
    toggleSidebar: () => void;
    onNewSession: () => void;
    searchQuery: string;
    setSearchQuery: (query: string) => void;
    clearSearch: () => void;
    hasSessions: boolean;
    onOpenLibrary?: () => void;
    isLibraryOpen?: boolean;
    artifactCount?: number;
    onOpenTemplates?: () => void;
    isTemplatesOpen?: boolean;
    onOpenDecisions?: () => void;
    isDecisionsOpen?: boolean;
    onOpenMemory?: () => void;
    isMemoryOpen?: boolean;
    onOpenAdmin?: () => void;
    isAdminOpen?: boolean;
    prefs: SidebarPreferences;
    isCustomized: boolean;
    onToggleVisibility: (key: SidebarVisibilityKey) => void;
    onChangeSortMode: (mode: SessionSortMode) => void;
    onToggleAutoCollapse: () => void;
    onResetDefault: () => void;
}

const SidebarHeader: React.FC<SidebarHeaderProps> = ({
    onCloseMobile,
    toggleSidebar,
    onNewSession,
    searchQuery,
    setSearchQuery,
    clearSearch,
    hasSessions,
    onOpenLibrary,
    isLibraryOpen = false,
    artifactCount = 0,
    onOpenTemplates,
    isTemplatesOpen = false,
    onOpenDecisions,
    isDecisionsOpen = false,
    onOpenMemory,
    isMemoryOpen = false,
    onOpenAdmin,
    isAdminOpen = false,
    prefs,
    isCustomized,
    onToggleVisibility,
    onChangeSortMode,
    onToggleAutoCollapse,
    onResetDefault,
}) => {
    const [isCustomizeOpen, setIsCustomizeOpen] = useState(false);

    const visibilityItems: Array<{ key: SidebarVisibilityKey; label: string; available: boolean }> = [
        { key: 'showLibrary', label: 'Library', available: Boolean(onOpenLibrary) },
        { key: 'showTemplates', label: 'Templates', available: Boolean(onOpenTemplates) },
        { key: 'showDecisions', label: 'Sort & Decide', available: Boolean(onOpenDecisions) },
        { key: 'showMemory', label: 'Memory', available: Boolean(onOpenMemory) },
        { key: 'showAdmin', label: 'Admin & Quotas', available: Boolean(onOpenAdmin) },
        { key: 'showSearch', label: 'Search bar', available: true },
        { key: 'showChats', label: 'Chat history', available: true },
    ];

    return (
        <div className="px-3 pt-3.5 pb-2 shrink-0 overflow-x-hidden">
            {/* Brand + Controls */}
            <div className="flex items-center justify-between px-1 mb-3 gap-1">
                <div className="pl-0.5 min-w-0">
                    <WesAILogo variant="full" size="small" />
                </div>

                <div className="flex items-center gap-0.5 shrink-0">
                    <Tooltip content="Customize sidebar" side="bottom">
                        <button
                            type="button"
                            onClick={() => setIsCustomizeOpen((v) => !v)}
                            aria-expanded={isCustomizeOpen}
                            aria-label="Customize sidebar"
                            className={clsx(
                                "p-1.5 transition-colors rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#34d399]",
                                isCustomizeOpen
                                    ? "bg-emerald-500/10 text-emerald-700 dark:text-[#34d399]"
                                    : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-200/60 dark:hover:bg-white/[0.06]"
                            )}
                        >
                            <SlidersHorizontal size={16} />
                        </button>
                    </Tooltip>

                    <button
                        type="button"
                        onClick={onCloseMobile}
                        className="md:hidden p-1.5 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors rounded-lg hover:bg-zinc-200/60 dark:hover:bg-white/[0.06]"
                        aria-label="Close sidebar"
                    >
                        <PanelLeftClose size={18} />
                    </button>

                    <Tooltip content="Collapse sidebar (Cmd /)" side="right">
                        <button
                            type="button"
                            onClick={toggleSidebar}
                            className="hidden md:inline-flex p-1.5 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors rounded-lg hover:bg-zinc-200/60 dark:hover:bg-white/[0.06]"
                            aria-label="Collapse sidebar"
                        >
                            <PanelLeftClose size={17} />
                        </button>
                    </Tooltip>
                </div>
            </div>

            {/* Inline Customize Sidebar Panel */}
            {isCustomizeOpen && (
                <div className="mb-3 p-3 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#18181c] space-y-3">
                    <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                            Customize sidebar
                        </span>
                        <button
                            type="button"
                            onClick={onResetDefault}
                            disabled={!isCustomized}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/[0.08] disabled:opacity-40 disabled:pointer-events-none transition-colors whitespace-nowrap shrink-0"
                        >
                            <RotateCcw size={11} />
                            <span>Default</span>
                        </button>
                    </div>

                    {/* Show / Hide Sections */}
                    <div className="space-y-1">
                        <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                            Visible sections
                        </div>
                        <div className="space-y-0.5">
                            {visibilityItems
                                .filter((item) => item.available)
                                .map((item) => {
                                    const checked = prefs[item.key];
                                    return (
                                        <button
                                            key={item.key}
                                            type="button"
                                            role="switch"
                                            aria-checked={checked}
                                            onClick={() => onToggleVisibility(item.key)}
                                            className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-xs text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200/50 dark:hover:bg-white/[0.06] transition-colors"
                                        >
                                            <span className="truncate">{item.label}</span>
                                            <span
                                                className={clsx(
                                                    "w-4 h-4 rounded flex items-center justify-center border transition-colors shrink-0",
                                                    checked
                                                        ? "bg-emerald-600 dark:bg-[#34d399] border-emerald-600 dark:border-[#34d399] text-white dark:text-zinc-950"
                                                        : "border-zinc-300 dark:border-zinc-600 bg-white dark:bg-transparent text-transparent"
                                                )}
                                            >
                                                <Check size={11} strokeWidth={3} />
                                            </span>
                                        </button>
                                    );
                                })}
                        </div>
                    </div>

                    {/* Chat Grouping & Auto-Collapse */}
                    <div className="pt-2 border-t border-zinc-200/80 dark:border-white/10 space-y-2">
                        <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                            Group chats by
                        </div>
                        <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-zinc-200/70 dark:bg-black/30">
                            {([
                                { id: 'date', label: 'Date' },
                                { id: 'mode', label: 'Mode' },
                                { id: 'alpha', label: 'A–Z' },
                            ] as const).map((opt) => (
                                <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() => onChangeSortMode(opt.id)}
                                    className={clsx(
                                        "px-2 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap",
                                        prefs.sortMode === opt.id
                                            ? "bg-white dark:bg-[#27272c] text-zinc-950 dark:text-white shadow-sm"
                                            : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200"
                                    )}
                                >
                                    {opt.label}
                                </button>
                            ))}
                        </div>

                        <button
                            type="button"
                            role="switch"
                            aria-checked={prefs.autoCollapseLargeLists}
                            onClick={onToggleAutoCollapse}
                            className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-xs text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200/50 dark:hover:bg-white/[0.06] transition-colors"
                        >
                            <span className="truncate">Auto-collapse long lists</span>
                            <span
                                className={clsx(
                                    "w-4 h-4 rounded flex items-center justify-center border transition-colors shrink-0",
                                    prefs.autoCollapseLargeLists
                                        ? "bg-emerald-600 dark:bg-[#34d399] border-emerald-600 dark:border-[#34d399] text-white dark:text-zinc-950"
                                        : "border-zinc-300 dark:border-zinc-600 bg-white dark:bg-transparent text-transparent"
                                )}
                            >
                                <Check size={11} strokeWidth={3} />
                            </span>
                        </button>
                    </div>
                </div>
            )}

            {/* Primary Navigation */}
            <nav className="space-y-0.5 mb-2.5 min-w-0" aria-label="Workspace navigation">
                <button
                    type="button"
                    onClick={onNewSession}
                    className="w-full min-w-0 flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm font-medium text-zinc-900 dark:text-[#f3f4f7] hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#34d399]"
                >
                    <SquarePen size={16} className="shrink-0 text-zinc-600 dark:text-zinc-300" />
                    <span className="truncate">New chat</span>
                </button>

                {onOpenLibrary && prefs.showLibrary && (
                    <button
                        type="button"
                        onClick={onOpenLibrary}
                        className={clsx(
                            "w-full min-w-0 flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#34d399]",
                            isLibraryOpen
                                ? "bg-emerald-500/10 text-emerald-700 dark:text-[#34d399]"
                                : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/[0.06]"
                        )}
                    >
                        <span className="flex items-center gap-2.5 min-w-0">
                            <LayoutGrid size={16} className="shrink-0" />
                            <span className="truncate">Library</span>
                        </span>
                        {artifactCount > 0 && (
                            <span
                                className={clsx(
                                    "text-xs tabular-nums shrink-0",
                                    isLibraryOpen
                                        ? "text-emerald-700 dark:text-[#34d399]"
                                        : "text-zinc-400 dark:text-zinc-500"
                                )}
                            >
                                {artifactCount}
                            </span>
                        )}
                    </button>
                )}

                {onOpenTemplates && prefs.showTemplates && (
                    <button
                        type="button"
                        onClick={onOpenTemplates}
                        className={clsx(
                            "w-full min-w-0 flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#34d399]",
                            isTemplatesOpen
                                ? "bg-emerald-500/10 text-emerald-700 dark:text-[#34d399]"
                                : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/[0.06]"
                        )}
                    >
                        <LayoutTemplate size={16} className="shrink-0" />
                        <span className="truncate">Templates</span>
                    </button>
                )}

                {onOpenDecisions && prefs.showDecisions && (
                    <button
                        type="button"
                        onClick={onOpenDecisions}
                        className={clsx(
                            "w-full min-w-0 flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#34d399]",
                            isDecisionsOpen
                                ? "bg-emerald-500/10 text-emerald-700 dark:text-[#34d399]"
                                : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/[0.06]"
                        )}
                    >
                        <Scale size={16} className="shrink-0" />
                        <span className="truncate">Sort &amp; Decide</span>
                    </button>
                )}

                {onOpenMemory && prefs.showMemory && (
                    <button
                        type="button"
                        onClick={onOpenMemory}
                        className={clsx(
                            "w-full min-w-0 flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#34d399]",
                            isMemoryOpen
                                ? "bg-emerald-500/10 text-emerald-700 dark:text-[#34d399]"
                                : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/[0.06]"
                        )}
                    >
                        <Brain size={16} className="shrink-0" />
                        <span className="truncate">Memory</span>
                    </button>
                )}

                {onOpenAdmin && prefs.showAdmin && (
                    <button
                        type="button"
                        onClick={onOpenAdmin}
                        className={clsx(
                            "w-full min-w-0 flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#34d399]",
                            isAdminOpen
                                ? "bg-emerald-500/10 text-emerald-700 dark:text-[#34d399]"
                                : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/[0.06]"
                        )}
                    >
                        <ShieldCheck size={16} className="shrink-0" />
                        <span className="truncate">Admin &amp; Quotas</span>
                    </button>
                )}
            </nav>

            {/* Search */}
            {hasSessions && prefs.showSearch && (
                <div className="relative group">
                    <Search
                        size={14}
                        className="absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400 group-focus-within:text-zinc-600 dark:group-focus-within:text-zinc-300 transition-colors pointer-events-none"
                    />
                    <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search chats..."
                        aria-label="Search chats"
                        className="w-full bg-zinc-100/90 dark:bg-white/[0.05] border border-transparent focus:bg-white dark:focus:bg-[#1a1a1d] focus:border-zinc-300 dark:focus:border-white/15 rounded-lg pl-8 pr-7 py-1.5 text-[13px] text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none transition-colors"
                    />
                    {searchQuery && (
                        <button
                            type="button"
                            onClick={clearSearch}
                            aria-label="Clear search"
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                        >
                            <X size={13} />
                        </button>
                    )}
                </div>
            )}
        </div>
    );
};

export default memo(SidebarHeader);