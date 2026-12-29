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
import { COMPACT_ICON_TILE_TOKENS } from './IconTabBar';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { useIsMobile } from '../hooks/useIsMobile';
import type { SidebarPreferences } from '../hooks/useSidebarPreferences';

function formatBadgeCount(count: number): string {
    return count > 99 ? '99+' : String(count);
}

interface NavTileProps {
    label: string;
    shortLabel?: string;
    icon: React.ElementType;
    onClick: () => void;
    active?: boolean;
    count?: number;
    iconClassName?: string;
    isDesktopCollapsed: boolean;
    ariaLabel?: string;
    ariaHasPopup?: 'dialog';
    ariaExpanded?: boolean;
    buttonRef?: React.RefObject<HTMLButtonElement | null>;
}

const NavTile: React.FC<NavTileProps> = ({
    label,
    shortLabel,
    icon: Icon,
    onClick,
    active = false,
    count = 0,
    iconClassName,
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
                COMPACT_ICON_TILE_TOKENS.tileBase,
                isDesktopCollapsed
                    ? 'lg:w-10 lg:h-10 lg:min-h-0 lg:min-w-0 lg:mx-auto lg:rounded-lg lg:px-0 lg:py-0 lg:gap-0 lg:justify-center'
                    : 'lg:w-full lg:flex-row lg:justify-between lg:gap-1.5 lg:min-h-[34px] lg:px-3 lg:py-1.5 lg:rounded-lg lg:text-xs',
                active ? COMPACT_ICON_TILE_TOKENS.tileActive : COMPACT_ICON_TILE_TOKENS.tileIdle
            )}
        >
            <span className={clsx('relative inline-flex items-center justify-center shrink-0', !isDesktopCollapsed && 'lg:gap-2.5')}>
                <span className="relative shrink-0 flex items-center justify-center">
                    <Icon
                        size={COMPACT_ICON_TILE_TOKENS.iconSize}
                        aria-hidden="true"
                        className={clsx(
                            'shrink-0',
                            iconClassName ?? (active ? COMPACT_ICON_TILE_TOKENS.iconActive : COMPACT_ICON_TILE_TOKENS.iconIdle)
                        )}
                    />
                    {badgeText && (
                        <span
                            aria-hidden="true"
                            className={clsx(
                                COMPACT_ICON_TILE_TOKENS.badgeBase,
                                isDesktopCollapsed ? 'inline-flex' : 'inline-flex lg:hidden',
                                active
                                    ? COMPACT_ICON_TILE_TOKENS.badgeActive
                                    : COMPACT_ICON_TILE_TOKENS.badgeIdle
                            )}
                        >
                            {badgeText}
                        </span>
                    )}
                </span>
            </span>

            <span className={clsx(COMPACT_ICON_TILE_TOKENS.label, 'lg:hidden')}>
                {shortLabel || label}
            </span>
            <span className={clsx('hidden leading-none truncate', !isDesktopCollapsed && 'lg:inline')}>
                {label}
            </span>

            {badgeText && !isDesktopCollapsed && (
                <span
                    aria-hidden="true"
                    className={clsx(
                        'hidden lg:inline text-[10px] font-semibold tabular-nums leading-none',
                        active ? 'text-accent-ink/80' : 'text-zinc-400 dark:text-zinc-500'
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
    const isMobile = useIsMobile();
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
        if (isMobile) return;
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
    }, [anchorRef, placement, isMobile]);

    useLayoutEffect(() => {
        if (!isOpen || isMobile) return;
        updatePosition();
    }, [isOpen, updatePosition, isMobile]);

    useEffect(() => {
        if (!isOpen || isMobile) return;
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
    }, [isOpen, updatePosition, isMobile]);

    if (!isOpen) return null;

    return createPortal(
        <div
            ref={containerRef}
            tabIndex={-1}
            className={clsx(
                "fixed inset-0 z-[80] outline-none",
                isMobile && "flex items-center justify-center p-4"
            )}
        >
            <div
                className={clsx(
                    "fixed inset-0 transition-opacity",
                    isMobile ? "bg-black/50 backdrop-blur-xs" : "bg-black/20 dark:bg-black/40"
                )}
                onClick={onClose}
                aria-hidden="true"
            />
            <div
                role="dialog"
                aria-modal="true"
                aria-label={label}
                className={clsx(
                    "z-10 flex flex-col overflow-hidden border border-zinc-200 bg-white shadow-2xl dark:border-white/10 dark:bg-[#111114] animate-in fade-in zoom-in-95 duration-150",
                    isMobile
                        ? "relative w-full max-w-[280px] max-h-[80vh] rounded-2xl"
                        : "fixed rounded-xl"
                )}
                style={isMobile ? undefined : style}
            >
                <div className="shrink-0 flex items-center justify-between gap-2 px-3.5 py-2.5 sm:px-3 sm:py-2 border-b border-zinc-100 dark:border-white/10">
                    <span className="text-xs font-semibold text-zinc-900 dark:text-white truncate">{title}</span>
                    <button
                        ref={closeButtonRef}
                        type="button"
                        onClick={onClose}
                        aria-label={`Close ${label}`}
                        className={clsx(
                            'p-1.5 sm:p-1 rounded-md text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/10 transition-colors shrink-0',
                            HOVER_TOKENS.focusRing
                        )}
                    >
                        <X size={15} aria-hidden="true" />
                    </button>
                </div>
                <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-2 sm:p-1.5 space-y-1 sm:space-y-0.5 custom-scrollbar">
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
                        <Tooltip content="Expand sidebar (Cmd /)" side="right">
                            <button
                                type="button"
                                onClick={toggleSidebar}
                                aria-label="Expand sidebar"
                                className={clsx(
                                    'group relative hidden lg:flex w-10 h-10 items-center justify-center rounded-lg text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors',
                                    HOVER_TOKENS.focusRing
                                )}
                            >
                                <span className="flex items-center justify-center transition-opacity duration-150 group-hover:opacity-0 group-focus-visible:opacity-0">
                                    <WesAILogo variant="icon" size="small" />
                                </span>
                                <span
                                    aria-hidden="true"
                                    className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100"
                                >
                                    <PanelLeftOpen size={17} />
                                </span>
                            </button>
                        </Tooltip>
                    )}
                </div>

                <div className={clsx("flex items-center gap-0.5 shrink-0", isDesktopCollapsed && "lg:flex-col lg:gap-1")}>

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

            {/* Primary Navigation: single 5-column mobile dock (overflow goes inside More), 64px rail when desktop collapsed, full rows on desktop open */}
            {(() => {
                const destinations = [
                    onOpenLibrary
                        ? {
                              id: 'library',
                              visible: prefs.showLibrary,
                              label: 'Artifacts',
                              shortLabel: 'Artifacts',
                              icon: LayoutGrid,
                              onClick: onOpenLibrary,
                              active: isLibraryOpen,
                              count: artifactCount,
                          }
                        : null,
                    onOpenProjects
                        ? {
                              id: 'projects',
                              visible: prefs.showProjects,
                              label: 'Projects',
                              shortLabel: 'Projects',
                              icon: FolderKanban,
                              onClick: onOpenProjects,
                              active: isProjectsOpen,
                              count: projectsCount,
                          }
                        : null,
                    onOpenTasks
                        ? {
                              id: 'tasks',
                              visible: prefs.showTasks,
                              label: 'Background Tasks',
                              shortLabel: 'Tasks',
                              icon: Clock,
                              onClick: onOpenTasks,
                              active: isTasksOpen,
                              count: activeTasksCount,
                              ariaLabel:
                                  activeTasksCount > 0
                                      ? `Background Tasks (${activeTasksCount} active)`
                                      : 'Background Tasks',
                          }
                        : null,
                    onOpenTemplates
                        ? {
                              id: 'templates',
                              visible: prefs.showTemplates,
                              label: 'Templates',
                              shortLabel: 'Templates',
                              icon: LayoutTemplate,
                              onClick: onOpenTemplates,
                              active: isTemplatesOpen,
                          }
                        : null,
                    onOpenDecisions
                        ? {
                              id: 'decisions',
                              visible: prefs.showDecisions,
                              label: 'Sort & Decide',
                              shortLabel: 'Decide',
                              icon: Scale,
                              onClick: onOpenDecisions,
                              active: isDecisionsOpen,
                          }
                        : null,
                    onOpenMemory
                        ? {
                              id: 'memory',
                              visible: prefs.showMemory,
                              label: 'Memory',
                              shortLabel: 'Memory',
                              icon: Brain,
                              onClick: onOpenMemory,
                              active: isMemoryOpen,
                          }
                        : null,
                    onOpenSkills
                        ? {
                              id: 'skills',
                              visible: prefs.showSkills,
                              label: 'Skills & Templates',
                              shortLabel: 'Skills',
                              icon: Sparkles,
                              onClick: onOpenSkills,
                              active: isSkillsOpen,
                              iconClassName: 'text-accent-ink',
                          }
                        : null,
                    onOpenAdmin
                        ? {
                              id: 'admin',
                              visible: prefs.showAdmin,
                              label: 'Admin & Quotas',
                              shortLabel: 'Admin',
                              icon: ShieldCheck,
                              onClick: onOpenAdmin,
                              active: isAdminOpen,
                          }
                        : null,
                ].filter((item): item is NonNullable<typeof item> => item !== null);

                const enabledDestinations = destinations.filter((item) => item.visible);
                const mobilePrimaryIds = new Set(enabledDestinations.slice(0, 3).map((item) => item.id));
                const mobileOverflowItems = enabledDestinations.filter((item) => !mobilePrimaryIds.has(item.id));
                const hiddenPreferenceItems = destinations.filter((item) => !item.visible);
                const hasActiveInMobileOverflow = mobileOverflowItems.some((item) => item.active);
                const mobileColCount = 1 + Math.min(enabledDestinations.length, 3) + 1;
                const mobileGridClass =
                    mobileColCount <= 2
                        ? 'grid grid-cols-2 gap-1'
                        : mobileColCount === 3
                          ? 'grid grid-cols-3 gap-1'
                          : mobileColCount === 4
                            ? 'grid grid-cols-4 gap-1'
                            : COMPACT_ICON_TILE_TOKENS.gridRow5;

                return (
                    <nav
                        className={clsx(
                            'mb-2.5 min-w-0',
                            isDesktopCollapsed
                                ? `${mobileGridClass} lg:flex lg:flex-col lg:items-center lg:gap-1`
                                : `${mobileGridClass} lg:block lg:space-y-0.5`
                        )}
                        aria-label="Workspace navigation"
                    >
                        <NavTile
                            label="New chat"
                            shortLabel="New"
                            icon={SquarePen}
                            onClick={onNewSession}
                            isDesktopCollapsed={isDesktopCollapsed}
                        />

                        {enabledDestinations.map((item) => {
                            const isVisibleOnMobile = mobilePrimaryIds.has(item.id);
                            return (
                                <div
                                    key={item.id}
                                    className={clsx(
                                        isVisibleOnMobile ? 'contents' : 'hidden lg:block',
                                        isDesktopCollapsed && 'lg:w-full lg:flex lg:justify-center'
                                    )}
                                >
                                    <NavTile
                                        label={item.label}
                                        shortLabel={item.shortLabel}
                                        icon={item.icon}
                                        onClick={item.onClick}
                                        active={item.active}
                                        count={item.count}
                                        ariaLabel={item.ariaLabel}
                                        iconClassName={item.iconClassName}
                                        isDesktopCollapsed={isDesktopCollapsed}
                                    />
                                </div>
                            );
                        })}

                        <div className={clsx('relative', isDesktopCollapsed && 'lg:w-full lg:flex lg:justify-center')}>
                            <NavTile
                                label="More"
                                shortLabel="More"
                                ariaLabel="More navigation options"
                                ariaHasPopup="dialog"
                                ariaExpanded={isMoreOpen}
                                buttonRef={moreButtonRef}
                                icon={MoreHorizontal}
                                onClick={() => setIsMoreOpen((v) => !v)}
                                active={isMoreOpen || hasActiveInMobileOverflow}
                                isDesktopCollapsed={isDesktopCollapsed}
                            />
                            {isMoreOpen && (
                                <SidebarPopover
                                    isOpen={isMoreOpen}
                                    anchorRef={moreButtonRef}
                                    onClose={() => setIsMoreOpen(false)}
                                    title="More"
                                    label="More navigation options"
                                    placement="right"
                                >
                                    {mobileOverflowItems.map((item) => {
                                        const OverflowIcon = item.icon;
                                        return (
                                            <button
                                                key={`mobile-more-${item.id}`}
                                                type="button"
                                                onClick={() => {
                                                    setIsMoreOpen(false);
                                                    item.onClick();
                                                }}
                                                className={clsx(
                                                    'lg:hidden',
                                                    HOVER_TOKENS.sidebarNavItem,
                                                    'min-h-[44px] justify-between',
                                                    HOVER_TOKENS.focusRing,
                                                    item.active ? HOVER_TOKENS.sidebarNavActive : HOVER_TOKENS.sidebarNavIdle
                                                )}
                                            >
                                                <span className="flex items-center gap-2.5 min-w-0">
                                                    <OverflowIcon size={16} className={item.iconClassName} aria-hidden="true" />
                                                    <span className="truncate">{item.label}</span>
                                                </span>
                                                {typeof item.count === 'number' && item.count > 0 && (
                                                    <span className="text-[11px] font-semibold tabular-nums text-zinc-400 dark:text-zinc-500">
                                                        {formatBadgeCount(item.count)}
                                                    </span>
                                                )}
                                            </button>
                                        );
                                    })}
                                    {hiddenPreferenceItems.map((item) => {
                                        const HiddenIcon = item.icon;
                                        return (
                                            <button
                                                key={`hidden-more-${item.id}`}
                                                type="button"
                                                onClick={() => {
                                                    setIsMoreOpen(false);
                                                    item.onClick();
                                                }}
                                                className={clsx(
                                                    HOVER_TOKENS.sidebarNavItem,
                                                    'min-h-[44px] sm:min-h-0',
                                                    HOVER_TOKENS.focusRing,
                                                    item.active ? HOVER_TOKENS.sidebarNavActive : HOVER_TOKENS.sidebarNavIdle
                                                )}
                                            >
                                                <HiddenIcon size={16} className={item.iconClassName} aria-hidden="true" />
                                                <span>{item.label}</span>
                                            </button>
                                        );
                                    })}
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setIsMoreOpen(false);
                                            onOpenCustomize();
                                        }}
                                        className={clsx(
                                            HOVER_TOKENS.sidebarNavItem,
                                            'min-h-[44px] sm:min-h-0',
                                            HOVER_TOKENS.focusRing,
                                            HOVER_TOKENS.sidebarNavIdle
                                        )}
                                    >
                                        <SlidersHorizontal size={16} aria-hidden="true" />
                                        <span>Customize sidebar</span>
                                    </button>
                                </SidebarPopover>
                            )}
                        </div>
                    </nav>
                );
            })()}
        </div>
    );
};

export default memo(SidebarHeader);
