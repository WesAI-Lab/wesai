import React, { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
    SquarePen,
    Search,
    MoreHorizontal,
    PanelLeftClose,
    PanelLeftOpen,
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
import Tooltip from './Tooltip';
import { HOVER_TOKENS, HoverIconButton } from './HoverActions';
import { useDialogFocus } from '../hooks/useDialogFocus';
import type { SidebarPreferences } from '../hooks/useSidebarPreferences';

function formatBadgeCount(count: number): string {
    return count > 99 ? '99+' : String(count);
}

interface NavTileProps {
    label: string;
    icon: React.ReactNode;
    onClick: () => void;
    active?: boolean;
    count?: number;
    badgeTone?: 'accent' | 'indigo';
    isDesktopCollapsed: boolean;
    ariaLabel?: string;
    ariaHasPopup?: 'dialog';
    ariaExpanded?: boolean;
    buttonRef?: React.RefObject<HTMLButtonElement | null>;
}

const NavTile: React.FC<NavTileProps> = ({
    label,
    icon,
    onClick,
    active = false,
    count = 0,
    badgeTone = 'accent',
    isDesktopCollapsed,
    ariaLabel,
    ariaHasPopup,
    ariaExpanded,
    buttonRef,
}) => {
    const computedAriaLabel =
        ariaLabel ?? (count > 0 ? `${label} (${count})` : label);
    const badgeText = count > 0 ? formatBadgeCount(count) : null;

    const btn = (
        <button
            ref={buttonRef}
            type="button"
            onClick={onClick}
            aria-label={computedAriaLabel}
            aria-current={active ? 'page' : undefined}
            aria-haspopup={ariaHasPopup}
            aria-expanded={ariaExpanded}
            className={clsx(
                'relative flex items-center justify-center rounded-xl min-h-[44px] min-w-[44px] w-full transition-colors',
                HOVER_TOKENS.focusRing,
                isDesktopCollapsed
                    ? 'lg:w-10 lg:h-10 lg:min-h-0 lg:min-w-0 lg:mx-auto lg:rounded-lg lg:px-0 lg:py-0'
                    : 'lg:min-h-0 lg:min-w-0 lg:justify-between lg:gap-2 lg:px-2.5 lg:py-2 lg:rounded-lg lg:text-sm lg:font-medium',
                active
                    ? HOVER_TOKENS.sidebarNavActive
                    : HOVER_TOKENS.sidebarNavIdle
            )}
        >
            <span className={clsx('flex items-center min-w-0', !isDesktopCollapsed && 'lg:gap-2.5')}>
                <span className="relative shrink-0 flex items-center justify-center">
                    {icon}
                    {badgeText && (
                        <span
                            aria-hidden="true"
                            className={clsx(
                                'absolute -top-2 -right-2.5 min-w-[16px] h-4 px-1 rounded-full text-[9px] font-mono font-semibold tabular-nums flex items-center justify-center leading-none border border-[#fcfcfc] dark:border-[#121212]',
                                isDesktopCollapsed ? 'inline-flex' : 'inline-flex lg:hidden',
                                badgeTone === 'indigo'
                                    ? 'bg-indigo-600 text-white dark:bg-indigo-500'
                                    : active
                                      ? 'bg-accent-solid text-white'
                                      : 'bg-zinc-200 text-zinc-700 dark:bg-zinc-700 dark:text-zinc-100'
                            )}
                        >
                            {badgeText}
                        </span>
                    )}
                </span>
                <span className={clsx('sr-only', !isDesktopCollapsed && 'lg:not-sr-only lg:truncate')}>
                    {label}
                </span>
            </span>

            {badgeText && !isDesktopCollapsed && (
                <span
                    aria-hidden="true"
                    className={clsx(
                        'hidden lg:inline text-xs font-mono tabular-nums shrink-0',
                        badgeTone === 'indigo'
                            ? 'text-[11px] px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-300'
                            : active
                              ? 'text-accent-ink'
                              : 'text-zinc-400 dark:text-zinc-500'
                    )}
                >
                    {badgeText}
                </span>
            )}
        </button>
    );

    if (isDesktopCollapsed) {
        return (
            <Tooltip content={computedAriaLabel} side="right">
                {btn}
            </Tooltip>
        );
    }

    return btn;
};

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
    isDesktopCollapsed?: boolean;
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
    isDesktopCollapsed = false,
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
        <div className={clsx("pt-3.5 pb-2 shrink-0", isDesktopCollapsed ? "px-3 lg:px-2 overflow-visible" : "px-3 overflow-x-hidden")}>
            {/* Brand + Controls */}
            <div className={clsx("flex items-center mb-3 gap-1", isDesktopCollapsed ? "justify-between px-1 lg:flex-col lg:justify-center lg:gap-1.5 lg:px-0" : "justify-between px-1")}>
                <div className={clsx("pl-0.5 min-w-0", isDesktopCollapsed && "lg:pl-0")}>
                    <div className={clsx(isDesktopCollapsed && "lg:hidden")}>
                        <WesAILogo variant="full" size="small" />
                    </div>
                    {isDesktopCollapsed && (
                        <button
                            type="button"
                            onClick={toggleSidebar}
                            aria-label="Expand sidebar"
                            className={clsx(
                                'hidden lg:flex w-10 h-10 items-center justify-center rounded-lg hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors',
                                HOVER_TOKENS.focusRing
                            )}
                        >
                            <WesAILogo variant="icon" size="small" />
                        </button>
                    )}
                </div>

                <div className={clsx("flex items-center gap-0.5 shrink-0", isDesktopCollapsed && "lg:flex-col lg:gap-1")}>
                    {isDesktopCollapsed && (
                        <HoverIconButton
                            size="sm"
                            tone="neutral"
                            tooltip="Expand sidebar (Cmd /)"
                            tooltipSide="right"
                            onClick={toggleSidebar}
                            className="hidden lg:inline-flex"
                            aria-label="Expand sidebar"
                        >
                            <PanelLeftOpen size={17} />
                        </HoverIconButton>
                    )}

                    <HoverIconButton
                        size="sm"
                        tone="neutral"
                        active={isSearchOpen}
                        tooltip="Search chats & memories (Cmd K)"
                        tooltipSide={isDesktopCollapsed ? "right" : "bottom"}
                        onClick={onOpenSearch}
                        className="min-h-[44px] min-w-[44px] lg:min-h-0 lg:min-w-0 flex items-center justify-center"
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
                        className="lg:hidden min-h-[44px] min-w-[44px] flex items-center justify-center"
                        aria-label="Close sidebar"
                    >
                        <PanelLeftClose size={18} />
                    </HoverIconButton>

                    {!isDesktopCollapsed && (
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
                    )}
                </div>
            </div>

            {/* Primary Navigation: icon-tile grid on mobile/tablet drawer, 64px rail when desktop collapsed, full rows on desktop open */}
            <nav
                className={clsx(
                    "mb-2.5 min-w-0",
                    isDesktopCollapsed
                        ? "grid grid-cols-5 gap-1 lg:flex lg:flex-col lg:items-center lg:gap-1"
                        : "grid grid-cols-5 gap-1 lg:block lg:space-y-0.5"
                )}
                aria-label="Workspace navigation"
            >
                <NavTile
                    label="New chat"
                    icon={<SquarePen size={16} className="shrink-0 text-zinc-600 dark:text-zinc-300" />}
                    onClick={onNewSession}
                    isDesktopCollapsed={isDesktopCollapsed}
                />

                {onOpenLibrary && prefs.showLibrary && (
                    <NavTile
                        label="Library"
                        icon={<LayoutGrid size={16} className="shrink-0" />}
                        onClick={onOpenLibrary}
                        active={isLibraryOpen}
                        count={artifactCount}
                        isDesktopCollapsed={isDesktopCollapsed}
                    />
                )}

                {onOpenProjects && prefs.showProjects && (
                    <NavTile
                        label="Projects"
                        icon={<FolderKanban size={16} className="shrink-0" />}
                        onClick={onOpenProjects}
                        active={isProjectsOpen}
                        count={projectsCount}
                        isDesktopCollapsed={isDesktopCollapsed}
                    />
                )}

                {onOpenTasks && prefs.showTasks && (
                    <NavTile
                        label="Background Tasks"
                        icon={<Clock size={16} className="shrink-0" />}
                        onClick={onOpenTasks}
                        active={isTasksOpen}
                        count={activeTasksCount}
                        badgeTone="indigo"
                        ariaLabel={
                            activeTasksCount > 0
                                ? `Background Tasks (${activeTasksCount} active)`
                                : 'Background Tasks'
                        }
                        isDesktopCollapsed={isDesktopCollapsed}
                    />
                )}

                {onOpenTemplates && prefs.showTemplates && (
                    <NavTile
                        label="Templates"
                        icon={<LayoutTemplate size={16} className="shrink-0" />}
                        onClick={onOpenTemplates}
                        active={isTemplatesOpen}
                        isDesktopCollapsed={isDesktopCollapsed}
                    />
                )}

                {onOpenDecisions && prefs.showDecisions && (
                    <NavTile
                        label="Sort & Decide"
                        icon={<Scale size={16} className="shrink-0" />}
                        onClick={onOpenDecisions}
                        active={isDecisionsOpen}
                        isDesktopCollapsed={isDesktopCollapsed}
                    />
                )}

                {onOpenMemory && prefs.showMemory && (
                    <NavTile
                        label="Memory"
                        icon={<Brain size={16} className="shrink-0" />}
                        onClick={onOpenMemory}
                        active={isMemoryOpen}
                        isDesktopCollapsed={isDesktopCollapsed}
                    />
                )}

                {onOpenSkills && prefs.showSkills && (
                    <NavTile
                        label="Skills & Templates"
                        icon={<Sparkles size={16} className="shrink-0 text-accent-ink" />}
                        onClick={onOpenSkills}
                        active={isSkillsOpen}
                        isDesktopCollapsed={isDesktopCollapsed}
                    />
                )}

                {onOpenAdmin && prefs.showAdmin && (
                    <NavTile
                        label="Admin & Quotas"
                        icon={<ShieldCheck size={16} className="shrink-0" />}
                        onClick={onOpenAdmin}
                        active={isAdminOpen}
                        isDesktopCollapsed={isDesktopCollapsed}
                    />
                )}

                <div className={clsx("relative", isDesktopCollapsed && "lg:w-full lg:flex lg:justify-center")}>
                    <NavTile
                        label="More"
                        ariaLabel="More navigation options"
                        ariaHasPopup="dialog"
                        ariaExpanded={isMoreOpen}
                        buttonRef={moreButtonRef}
                        icon={<MoreHorizontal size={16} className="shrink-0" />}
                        onClick={() => setIsMoreOpen((v) => !v)}
                        active={isMoreOpen}
                        isDesktopCollapsed={isDesktopCollapsed}
                    />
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
