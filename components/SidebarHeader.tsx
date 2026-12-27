import React, { memo, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
    SquarePen,
    Search,
    MoreHorizontal,
    PanelLeftClose,
    X,
    LayoutGrid,
    Brain,
    LayoutTemplate,
    Scale,
    ShieldCheck,
    SlidersHorizontal,
    Sparkles,
} from 'lucide-react';
import clsx from 'clsx';
import WesAILogo from './WesAILogo';
import { HOVER_TOKENS, HoverIconButton } from './HoverActions';
import { useDialogFocus } from '../hooks/useDialogFocus';
import type { SidebarPreferences } from '../hooks/useSidebarPreferences';

interface SidebarHeaderProps {
    onCloseMobile: () => void;
    toggleSidebar: () => void;
    onNewSession: () => void;
    searchQuery: string;
    setSearchQuery: (query: string) => void;
    clearSearch: () => void;
    onOpenLibrary?: () => void;
    isLibraryOpen?: boolean;
    artifactCount?: number;
    onOpenTemplates?: () => void;
    isTemplatesOpen?: boolean;
    onOpenDecisions?: () => void;
    isDecisionsOpen?: boolean;
    onOpenMemory?: () => void;
    isMemoryOpen?: boolean;
    onOpenSkills?: () => void;
    isSkillsOpen?: boolean;
    onOpenAdmin?: () => void;
    isAdminOpen?: boolean;
    prefs: SidebarPreferences;
    onOpenCustomize: () => void;
}

interface SidebarPopoverProps {
    isOpen: boolean;
    anchorRef: React.RefObject<HTMLButtonElement | null>;
    onClose: () => void;
    label: string;
    placement?: 'left' | 'right';
    children: React.ReactNode;
}

const SidebarPopover: React.FC<SidebarPopoverProps> = ({
    isOpen,
    anchorRef,
    onClose,
    label,
    placement = 'left',
    children,
}) => {
    const [position, setPosition] = useState({ top: 0, left: 0 });
    const popoverRef = useRef<HTMLDivElement>(null);

    useDialogFocus(isOpen, popoverRef, onClose);

    useEffect(() => {
        if (!isOpen) return;

        const updatePosition = () => {
            const anchor = anchorRef.current;
            if (!anchor) return;
            const rect = anchor.getBoundingClientRect();
            const width = 256;
            const gutter = 8;
            const left = placement === 'right' ? rect.right + gutter : rect.left - width - gutter;
            setPosition({
                top: Math.min(rect.bottom + gutter, window.innerHeight - gutter),
                left: Math.max(gutter, Math.min(left, window.innerWidth - width - gutter)),
            });
        };

        updatePosition();
        window.addEventListener('resize', updatePosition);
        window.addEventListener('scroll', updatePosition, true);
        return () => {
            window.removeEventListener('resize', updatePosition);
            window.removeEventListener('scroll', updatePosition, true);
        };
    }, [anchorRef, isOpen, placement]);

    if (!isOpen) return null;

    return createPortal(
        <>
            <button type="button" className="fixed inset-0 z-[70] cursor-default" onClick={onClose} aria-label={`Close ${label}`} />
            <div
                ref={popoverRef}
                tabIndex={-1}
                role="dialog"
                aria-label={label}
                className="fixed z-[80] max-h-[calc(100dvh-1rem)] w-64 overflow-y-auto rounded-xl border border-zinc-200 bg-white p-2 shadow-xl dark:border-white/10 dark:bg-[#111114] custom-scrollbar outline-none"
                style={{ top: position.top, left: position.left }}
            >
                {children}
            </div>
        </>,
        document.body
    );
};

const SidebarHeader: React.FC<SidebarHeaderProps> = ({
    onCloseMobile,
    toggleSidebar,
    onNewSession,
    searchQuery,
    setSearchQuery,
    clearSearch,
    onOpenLibrary,
    isLibraryOpen = false,
    artifactCount = 0,
    onOpenTemplates,
    isTemplatesOpen = false,
    onOpenDecisions,
    isDecisionsOpen = false,
    onOpenMemory,
    isMemoryOpen = false,
    onOpenSkills,
    isSkillsOpen = false,
    onOpenAdmin,
    isAdminOpen = false,
    prefs,
    onOpenCustomize,
}) => {
    const [isMoreOpen, setIsMoreOpen] = useState(false);
    const [isSearchOpen, setIsSearchOpen] = useState(false);
    const moreButtonRef = useRef<HTMLButtonElement>(null);
    const searchButtonRef = useRef<HTMLButtonElement>(null);

    return (
        <div className="px-3 pt-3.5 pb-2 shrink-0 overflow-x-hidden">
            {/* Brand + Controls */}
            <div className="flex items-center justify-between px-1 mb-3 gap-1">
                <div className="pl-0.5 min-w-0">
                    <WesAILogo variant="full" size="small" />
                </div>

                <div className="flex items-center gap-0.5 shrink-0">
                    <HoverIconButton
                        size="sm"
                        tone="neutral"
                        active={isSearchOpen}
                        tooltip="Search chats"
                        tooltipSide="bottom"
                        onClick={() => setIsSearchOpen((v) => !v)}
                        aria-expanded={isSearchOpen}
                        aria-label="Search chats"
                        ref={searchButtonRef}
                    >
                        <Search size={16} />
                    </HoverIconButton>

                    <HoverIconButton
                        size="sm"
                        tone="neutral"
                        onClick={onCloseMobile}
                        className="md:hidden"
                        aria-label="Close sidebar"
                    >
                        <PanelLeftClose size={18} />
                    </HoverIconButton>

                    <HoverIconButton
                        size="sm"
                        tone="neutral"
                        tooltip="Collapse sidebar (Cmd /)"
                        tooltipSide="right"
                        onClick={toggleSidebar}
                        className="hidden md:inline-flex"
                        aria-label="Collapse sidebar"
                    >
                        <PanelLeftClose size={17} />
                    </HoverIconButton>
                </div>
            </div>

            {/* Primary Navigation */}
            <nav className="space-y-0.5 mb-2.5 min-w-0" aria-label="Workspace navigation">
                <button
                    type="button"
                    onClick={onNewSession}
                    className={clsx(
                        HOVER_TOKENS.sidebarNavItem,
                        HOVER_TOKENS.focusRing,
                        "text-zinc-900 dark:text-[#f3f4f7] hover:bg-zinc-100 dark:hover:bg-white/[0.06]"
                    )}
                >
                    <SquarePen size={16} className="shrink-0 text-zinc-600 dark:text-zinc-300" />
                    <span className="truncate">New chat</span>
                </button>

                {onOpenLibrary && prefs.showLibrary && (
                    <button
                        type="button"
                        onClick={onOpenLibrary}
                        className={clsx(
                            HOVER_TOKENS.sidebarNavItem,
                            HOVER_TOKENS.focusRing,
                            "justify-between gap-2",
                            isLibraryOpen
                                ? HOVER_TOKENS.sidebarNavActive
                                : HOVER_TOKENS.sidebarNavIdle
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
                    <button type="button" onClick={onOpenTemplates} className={clsx(HOVER_TOKENS.sidebarNavItem, HOVER_TOKENS.focusRing, isTemplatesOpen ? HOVER_TOKENS.sidebarNavActive : HOVER_TOKENS.sidebarNavIdle)}>
                        <LayoutTemplate size={16} className="shrink-0" />
                        <span className="truncate">Templates</span>
                    </button>
                )}

                {onOpenDecisions && prefs.showDecisions && (
                    <button type="button" onClick={onOpenDecisions} className={clsx(HOVER_TOKENS.sidebarNavItem, HOVER_TOKENS.focusRing, isDecisionsOpen ? HOVER_TOKENS.sidebarNavActive : HOVER_TOKENS.sidebarNavIdle)}>
                        <Scale size={16} className="shrink-0" />
                        <span className="truncate">Sort &amp; Decide</span>
                    </button>
                )}

                {onOpenMemory && prefs.showMemory && (
                    <button type="button" onClick={onOpenMemory} className={clsx(HOVER_TOKENS.sidebarNavItem, HOVER_TOKENS.focusRing, isMemoryOpen ? HOVER_TOKENS.sidebarNavActive : HOVER_TOKENS.sidebarNavIdle)}>
                        <Brain size={16} className="shrink-0" />
                        <span className="truncate">Memory</span>
                    </button>
                )}

                {onOpenSkills && prefs.showSkills && (
                    <button type="button" onClick={onOpenSkills} className={clsx(HOVER_TOKENS.sidebarNavItem, HOVER_TOKENS.focusRing, isSkillsOpen ? HOVER_TOKENS.sidebarNavActive : HOVER_TOKENS.sidebarNavIdle)}>
                        <Sparkles size={16} className="shrink-0 text-[#34d399]" />
                        <span className="truncate">Skills &amp; Templates</span>
                    </button>
                )}

                {onOpenAdmin && prefs.showAdmin && (
                    <button type="button" onClick={onOpenAdmin} className={clsx(HOVER_TOKENS.sidebarNavItem, HOVER_TOKENS.focusRing, isAdminOpen ? HOVER_TOKENS.sidebarNavActive : HOVER_TOKENS.sidebarNavIdle)}>
                        <ShieldCheck size={16} className="shrink-0" />
                        <span className="truncate">Admin &amp; Quotas</span>
                    </button>
                )}

                <div className="relative">
                    <button
                        type="button"
                        ref={moreButtonRef}
                        onClick={() => setIsMoreOpen((v) => !v)}
                        aria-expanded={isMoreOpen}
                        className={clsx(HOVER_TOKENS.sidebarNavItem, HOVER_TOKENS.focusRing, isMoreOpen ? HOVER_TOKENS.sidebarNavActive : HOVER_TOKENS.sidebarNavIdle)}
                    >
                        <MoreHorizontal size={16} className="shrink-0" />
                        <span className="truncate">More</span>
                    </button>
                    {isMoreOpen && (
                        <SidebarPopover isOpen={isMoreOpen} anchorRef={moreButtonRef} onClose={() => setIsMoreOpen(false)} label="More navigation options" placement="right">
                            {onOpenTemplates && !prefs.showTemplates && <button type="button" onClick={() => { setIsMoreOpen(false); onOpenTemplates(); }} className={clsx(HOVER_TOKENS.sidebarNavItem, HOVER_TOKENS.focusRing, isTemplatesOpen ? HOVER_TOKENS.sidebarNavActive : HOVER_TOKENS.sidebarNavIdle)}><LayoutTemplate size={16} /><span>Templates</span></button>}
                            {onOpenDecisions && !prefs.showDecisions && <button type="button" onClick={() => { setIsMoreOpen(false); onOpenDecisions(); }} className={clsx(HOVER_TOKENS.sidebarNavItem, HOVER_TOKENS.focusRing, isDecisionsOpen ? HOVER_TOKENS.sidebarNavActive : HOVER_TOKENS.sidebarNavIdle)}><Scale size={16} /><span>Sort &amp; Decide</span></button>}
                            {onOpenMemory && !prefs.showMemory && <button type="button" onClick={() => { setIsMoreOpen(false); onOpenMemory(); }} className={clsx(HOVER_TOKENS.sidebarNavItem, HOVER_TOKENS.focusRing, isMemoryOpen ? HOVER_TOKENS.sidebarNavActive : HOVER_TOKENS.sidebarNavIdle)}><Brain size={16} /><span>Memory</span></button>}
                            {onOpenSkills && !prefs.showSkills && <button type="button" onClick={() => { setIsMoreOpen(false); onOpenSkills(); }} className={clsx(HOVER_TOKENS.sidebarNavItem, HOVER_TOKENS.focusRing, isSkillsOpen ? HOVER_TOKENS.sidebarNavActive : HOVER_TOKENS.sidebarNavIdle)}><Sparkles size={16} className="text-[#34d399]" /><span>Skills &amp; Templates</span></button>}
                            {onOpenAdmin && !prefs.showAdmin && <button type="button" onClick={() => { setIsMoreOpen(false); onOpenAdmin(); }} className={clsx(HOVER_TOKENS.sidebarNavItem, HOVER_TOKENS.focusRing, isAdminOpen ? HOVER_TOKENS.sidebarNavActive : HOVER_TOKENS.sidebarNavIdle)}><ShieldCheck size={16} /><span>Admin &amp; Quotas</span></button>}
                            <button type="button" onClick={() => { setIsMoreOpen(false); onOpenCustomize(); }} className={clsx(HOVER_TOKENS.sidebarNavItem, HOVER_TOKENS.focusRing, HOVER_TOKENS.sidebarNavIdle)}><SlidersHorizontal size={16} /><span>Customize sidebar</span></button>
                        </SidebarPopover>
                    )}
                </div>
            </nav>

            {/* Search popover */}
            {isSearchOpen && (
                <SidebarPopover isOpen={isSearchOpen} anchorRef={searchButtonRef} onClose={() => setIsSearchOpen(false)} label="Search chats" placement="right">
                <div className="relative group">
                    <Search
                        size={14}
                        className="absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400 group-focus-within:text-zinc-600 dark:group-focus-within:text-zinc-300 transition-colors pointer-events-none"
                    />
                    <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        autoFocus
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
                </SidebarPopover>
            )}
        </div>
    );
};

export default memo(SidebarHeader);
