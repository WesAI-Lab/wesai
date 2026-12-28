import React, { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
    SquarePen,
    Search,
    MoreHorizontal,
    PanelLeftClose,
    LayoutGrid,
    Brain,
    LayoutTemplate,
    Scale,
    ShieldCheck,
    SlidersHorizontal,
    Sparkles,
    FolderKanban,
    Clock,
    X,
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
    onOpenSearch: () => void;
    isSearchOpen?: boolean;
    onOpenLibrary?: () => void;
    isLibraryOpen?: boolean;
    artifactCount?: number;
    onOpenProjects?: () => void;
    isProjectsOpen?: boolean;
    projectsCount?: number;
    onOpenTasks?: () => void;
    isTasksOpen?: boolean;
    activeTasksCount?: number;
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
    onMoreOpenChange?: (isOpen: boolean) => void;
}

interface SidebarPopoverProps {
    isOpen: boolean;
    anchorRef: React.RefObject<HTMLButtonElement | null>;
    onClose: () => void;
    title: string;
    label: string;
    placement?: 'left' | 'right';
    children: React.ReactNode;
}

const POPOVER_GUTTER = 12;
const POPOVER_ANCHOR_GAP = 8;
const POPOVER_MAX_WIDTH = 256;
const POPOVER_MAX_HEIGHT = 420;
const POPOVER_MIN_HEIGHT = 120;

const SidebarPopover: React.FC<SidebarPopoverProps> = ({
    isOpen,
    anchorRef,
    onClose,
    title,
    label,
    placement = 'left',
    children,
}) => {
    const [style, setStyle] = useState<React.CSSProperties>({
        top: POPOVER_GUTTER,
        left: POPOVER_GUTTER,
        width: POPOVER_MAX_WIDTH,
        maxHeight: POPOVER_MAX_HEIGHT,
    });
    const containerRef = useRef<HTMLDivElement>(null);
    const closeButtonRef = useRef<HTMLButtonElement>(null);

    useDialogFocus(isOpen, containerRef, onClose, closeButtonRef);

    const updatePosition = useCallback(() => {
        const anchor = anchorRef.current;
        if (!anchor) return;
        const rect = anchor.getBoundingClientRect();
        const vv = window.visualViewport;
        const vh = vv ? vv.height : window.innerHeight;
        const vw = vv ? vv.width : window.innerWidth;
        const offsetTop = vv ? vv.offsetTop : 0;
        const offsetLeft = vv ? vv.offsetLeft : 0;

        const width = Math.max(200, Math.min(POPOVER_MAX_WIDTH, vw - POPOVER_GUTTER * 2));
        const preferredLeft =
            placement === 'right' ? rect.right + POPOVER_ANCHOR_GAP : rect.left - width - POPOVER_ANCHOR_GAP;
        const left =
            preferredLeft + width <= offsetLeft + vw - POPOVER_GUTTER && preferredLeft >= offsetLeft + POPOVER_GUTTER
                ? preferredLeft
                : Math.max(
                      offsetLeft + POPOVER_GUTTER,
                      Math.min(rect.left, offsetLeft + vw - width - POPOVER_GUTTER)
                  );

        const spaceBelow = offsetTop + vh - rect.bottom - POPOVER_ANCHOR_GAP - POPOVER_GUTTER;
        const spaceAbove = rect.top - offsetTop - POPOVER_ANCHOR_GAP - POPOVER_GUTTER;
        const openBelow = spaceBelow >= 200 || spaceBelow >= spaceAbove;

        if (openBelow) {
            setStyle({
                top: Math.max(offsetTop + POPOVER_GUTTER, rect.bottom + POPOVER_ANCHOR_GAP),
                left,
                width,
                maxHeight: Math.max(POPOVER_MIN_HEIGHT, Math.min(POPOVER_MAX_HEIGHT, spaceBelow)),
            });
        } else {
            setStyle({
                bottom: Math.max(POPOVER_GUTTER, window.innerHeight - rect.top + POPOVER_ANCHOR_GAP),
                left,
                width,
                maxHeight: Math.max(POPOVER_MIN_HEIGHT, Math.min(POPOVER_MAX_HEIGHT, spaceAbove)),
            });
        }
    }, [anchorRef, placement]);

    useLayoutEffect(() => {
        if (!isOpen) return;
        updatePosition();
    }, [isOpen, updatePosition]);

    useEffect(() => {
        if (!isOpen) return;
        const vv = window.visualViewport;
        window.addEventListener('resize', updatePosition);
        window.addEventListener('scroll', updatePosition, true);
        vv?.addEventListener('resize', updatePosition);
        vv?.addEventListener('scroll', updatePosition);
        return () => {
            window.removeEventListener('resize', updatePosition);
            window.removeEventListener('scroll', updatePosition, true);
            vv?.removeEventListener('resize', updatePosition);
            vv?.removeEventListener('scroll', updatePosition);
        };
    }, [isOpen, updatePosition]);

    if (!isOpen) return null;

    return createPortal(
        <div
            ref={containerRef}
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
                aria-label={label}
                className="fixed z-10 flex flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-2xl dark:border-white/10 dark:bg-[#111114] animate-in fade-in zoom-in-95 duration-150"
                style={style}
            >
                <div className="shrink-0 flex items-center justify-between gap-2 px-3 py-2 border-b border-zinc-100 dark:border-white/10">
                    <span className="text-xs font-semibold text-zinc-900 dark:text-white truncate">{title}</span>
                    <button
                        ref={closeButtonRef}
                        type="button"
                        onClick={onClose}
                        aria-label={`Close ${label}`}
                        className={clsx(
                            'p-1 rounded-md text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/10 transition-colors shrink-0',
                            HOVER_TOKENS.focusRing
                        )}
                    >
                        <X size={14} aria-hidden="true" />
                    </button>
                </div>
                <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-1.5 custom-scrollbar">
                    {children}
                </div>
            </div>
        </div>,
        document.body
    );
};

const SidebarHeader: React.FC<SidebarHeaderProps> = ({
    onCloseMobile,
    toggleSidebar,
    onNewSession,
    onOpenSearch,
    isSearchOpen = false,
    onOpenLibrary,
    isLibraryOpen = false,
    artifactCount = 0,
    onOpenProjects,
    isProjectsOpen = false,
    projectsCount = 0,
    onOpenTasks,
    isTasksOpen = false,
    activeTasksCount = 0,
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
    onMoreOpenChange,
}) => {
    const [isMoreOpen, setIsMoreOpen] = useState(false);
    const moreButtonRef = useRef<HTMLButtonElement>(null);

    useEffect(() => {
        onMoreOpenChange?.(isMoreOpen);
        return () => {
            if (isMoreOpen) onMoreOpenChange?.(false);
        };
    }, [isMoreOpen, onMoreOpenChange]);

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
                        tooltip="Search chats & memories (Cmd K)"
                        tooltipSide="bottom"
                        onClick={onOpenSearch}
                        aria-haspopup="dialog"
                        aria-expanded={isSearchOpen}
                        aria-label="Search chats and memories"
                    >
                        <Search size={16} />
                    </HoverIconButton>

                    <HoverIconButton
                        size="sm"
                        tone="neutral"
                        onClick={onCloseMobile}
                        className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center"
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
                        className="hidden lg:inline-flex"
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
                                        ? "text-accent-ink"
                                        : "text-zinc-400 dark:text-zinc-500"
                                )}
                            >
                                {artifactCount}
                            </span>
                        )}
                    </button>
                )}

                {onOpenProjects && prefs.showProjects && (
                    <button
                        type="button"
                        onClick={onOpenProjects}
                        className={clsx(
                            HOVER_TOKENS.sidebarNavItem,
                            HOVER_TOKENS.focusRing,
                            "justify-between gap-2",
                            isProjectsOpen ? HOVER_TOKENS.sidebarNavActive : HOVER_TOKENS.sidebarNavIdle
                        )}
                    >
                        <span className="flex items-center gap-2.5 min-w-0">
                            <FolderKanban size={16} className="shrink-0" />
                            <span className="truncate">Projects</span>
                        </span>
                        {projectsCount > 0 && (
                            <span
                                className={clsx(
                                    "text-xs tabular-nums shrink-0",
                                    isProjectsOpen ? "text-accent-ink" : "text-zinc-400 dark:text-zinc-500"
                                )}
                            >
                                {projectsCount}
                            </span>
                        )}
                    </button>
                )}

                {onOpenTasks && prefs.showTasks && (
                    <button
                        type="button"
                        onClick={onOpenTasks}
                        className={clsx(
                            HOVER_TOKENS.sidebarNavItem,
                            HOVER_TOKENS.focusRing,
                            "justify-between gap-2",
                            isTasksOpen ? HOVER_TOKENS.sidebarNavActive : HOVER_TOKENS.sidebarNavIdle
                        )}
                    >
                        <span className="flex items-center gap-2.5 min-w-0">
                            <Clock size={16} className="shrink-0" />
                            <span className="truncate">Background Tasks</span>
                        </span>
                        {activeTasksCount > 0 && (
                            <span className="text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 shrink-0">
                                {activeTasksCount}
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
                        <Sparkles size={16} className="shrink-0 text-accent-ink" />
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
                        aria-haspopup="dialog"
                        aria-expanded={isMoreOpen}
                        className={clsx(HOVER_TOKENS.sidebarNavItem, HOVER_TOKENS.focusRing, isMoreOpen ? HOVER_TOKENS.sidebarNavActive : HOVER_TOKENS.sidebarNavIdle)}
                    >
                        <MoreHorizontal size={16} className="shrink-0" />
                        <span className="truncate">More</span>
                    </button>
                    {isMoreOpen && (
                        <SidebarPopover isOpen={isMoreOpen} anchorRef={moreButtonRef} onClose={() => setIsMoreOpen(false)} title="More" label="More navigation options" placement="right">
                            {onOpenProjects && !prefs.showProjects && <button type="button" onClick={() => { setIsMoreOpen(false); onOpenProjects(); }} className={clsx(HOVER_TOKENS.sidebarNavItem, HOVER_TOKENS.focusRing, isProjectsOpen ? HOVER_TOKENS.sidebarNavActive : HOVER_TOKENS.sidebarNavIdle)}><FolderKanban size={16} /><span>Projects</span></button>}
                            {onOpenTasks && !prefs.showTasks && <button type="button" onClick={() => { setIsMoreOpen(false); onOpenTasks(); }} className={clsx(HOVER_TOKENS.sidebarNavItem, HOVER_TOKENS.focusRing, isTasksOpen ? HOVER_TOKENS.sidebarNavActive : HOVER_TOKENS.sidebarNavIdle)}><Clock size={16} /><span>Background Tasks</span></button>}
                            {onOpenTemplates && !prefs.showTemplates && <button type="button" onClick={() => { setIsMoreOpen(false); onOpenTemplates(); }} className={clsx(HOVER_TOKENS.sidebarNavItem, HOVER_TOKENS.focusRing, isTemplatesOpen ? HOVER_TOKENS.sidebarNavActive : HOVER_TOKENS.sidebarNavIdle)}><LayoutTemplate size={16} /><span>Templates</span></button>}
                            {onOpenDecisions && !prefs.showDecisions && <button type="button" onClick={() => { setIsMoreOpen(false); onOpenDecisions(); }} className={clsx(HOVER_TOKENS.sidebarNavItem, HOVER_TOKENS.focusRing, isDecisionsOpen ? HOVER_TOKENS.sidebarNavActive : HOVER_TOKENS.sidebarNavIdle)}><Scale size={16} /><span>Sort &amp; Decide</span></button>}
                            {onOpenMemory && !prefs.showMemory && <button type="button" onClick={() => { setIsMoreOpen(false); onOpenMemory(); }} className={clsx(HOVER_TOKENS.sidebarNavItem, HOVER_TOKENS.focusRing, isMemoryOpen ? HOVER_TOKENS.sidebarNavActive : HOVER_TOKENS.sidebarNavIdle)}><Brain size={16} /><span>Memory</span></button>}
                            {onOpenSkills && !prefs.showSkills && <button type="button" onClick={() => { setIsMoreOpen(false); onOpenSkills(); }} className={clsx(HOVER_TOKENS.sidebarNavItem, HOVER_TOKENS.focusRing, isSkillsOpen ? HOVER_TOKENS.sidebarNavActive : HOVER_TOKENS.sidebarNavIdle)}><Sparkles size={16} className="text-accent-ink" /><span>Skills &amp; Templates</span></button>}
                            {onOpenAdmin && !prefs.showAdmin && <button type="button" onClick={() => { setIsMoreOpen(false); onOpenAdmin(); }} className={clsx(HOVER_TOKENS.sidebarNavItem, HOVER_TOKENS.focusRing, isAdminOpen ? HOVER_TOKENS.sidebarNavActive : HOVER_TOKENS.sidebarNavIdle)}><ShieldCheck size={16} /><span>Admin &amp; Quotas</span></button>}
                            <button type="button" onClick={() => { setIsMoreOpen(false); onOpenCustomize(); }} className={clsx(HOVER_TOKENS.sidebarNavItem, HOVER_TOKENS.focusRing, HOVER_TOKENS.sidebarNavIdle)}><SlidersHorizontal size={16} /><span>Customize sidebar</span></button>
                        </SidebarPopover>
                    )}
                </div>
            </nav>
        </div>
    );
};

export default memo(SidebarHeader);
