import React, { memo } from 'react';
import { SquarePen, Search, PanelLeftClose, X, LayoutGrid, Brain } from 'lucide-react';
import clsx from 'clsx';
import WesAILogo from './WesAILogo';
import Tooltip from './Tooltip';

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
    onOpenMemory?: () => void;
    isMemoryOpen?: boolean;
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
    onOpenMemory,
    isMemoryOpen = false
}) => {
    return (
        <div className="px-3 pt-3.5 pb-2 shrink-0">
            {/* Brand + Collapse */}
            <div className="flex items-center justify-between px-1 mb-3">
                <div className="pl-0.5">
                    <WesAILogo variant="full" size="small" />
                </div>

                <div className="flex items-center">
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

            {/* Primary Navigation */}
            <nav className="space-y-0.5 mb-2.5" aria-label="Workspace navigation">
                <button
                    type="button"
                    onClick={onNewSession}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm font-medium text-zinc-900 dark:text-[#f3f4f7] hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#34d399]"
                >
                    <SquarePen size={16} className="shrink-0 text-zinc-600 dark:text-zinc-300" />
                    <span>New chat</span>
                </button>

                {onOpenLibrary && (
                    <button
                        type="button"
                        onClick={onOpenLibrary}
                        className={clsx(
                            "w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#34d399]",
                            isLibraryOpen
                                ? "bg-emerald-500/10 text-emerald-700 dark:text-[#34d399]"
                                : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/[0.06]"
                        )}
                    >
                        <span className="flex items-center gap-2.5">
                            <LayoutGrid size={16} className="shrink-0" />
                            <span>Library</span>
                        </span>
                        {artifactCount > 0 && (
                            <span
                                className={clsx(
                                    "text-xs tabular-nums",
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

                {onOpenMemory && (
                    <button
                        type="button"
                        onClick={onOpenMemory}
                        className={clsx(
                            "w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#34d399]",
                            isMemoryOpen
                                ? "bg-cyan-500/10 text-cyan-700 dark:text-[#22d3ee]"
                                : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/[0.06]"
                        )}
                    >
                        <Brain size={16} className="shrink-0" />
                        <span>Memory</span>
                    </button>
                )}
            </nav>

            {/* Search */}
            {hasSessions && (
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