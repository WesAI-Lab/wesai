import React, { memo, useMemo, useState } from 'react';
import {
    Archive,
    ChevronDown,
    ChevronRight,
    ChevronsDownUp,
    ChevronsUpDown,
    Pin,
    Settings2,
    SquarePen,
} from 'lucide-react';
import clsx from 'clsx';
import SessionItem from './SessionItem';
import { HOVER_TOKENS, HoverIconButton } from './HoverActions';
import { Session, Project } from '../types';
import {
    collectAllTags,
    groupSessions,
    partitionArchivedSessions,
    splitEmptyNewSessions,
    type SessionSortMode,
} from '../utils/sessionUtils';

const MAX_VISIBLE_PER_GROUP = 6;

interface SessionListProps {
    sessions: Session[];
    projects?: Project[];
    searchQuery: string;
    currentSessionId: string | null;
    editingSessionId: string | null;
    editTitle: string;
    renamingSessionIds?: string[];
    onSelectSession: (id: string) => void;
    onStartEdit: (e: React.MouseEvent, session: Session) => void;
    onAutoRename?: (id: string, e: React.MouseEvent) => void;
    onTogglePin?: (id: string, e: React.MouseEvent) => void;
    onToggleArchive?: (id: string, e: React.MouseEvent) => void;
    onUpdateTags?: (id: string, tags: string[]) => void;
    onDeleteSession: (id: string, e: React.MouseEvent) => void;
    onSaveEdit: (id: string) => void;
    onCancelEdit: () => void;
    setEditTitle: (title: string) => void;
    showChats: boolean;
    onShowChats: () => void;
    sortMode: SessionSortMode;
    onChangeSortMode?: (mode: SessionSortMode) => void;
    autoCollapseLargeLists: boolean;
    collapsedGroups: Record<string, boolean>;
    onToggleGroupCollapsed: (groupName: string, currentlyCollapsed: boolean) => void;
    onSetAllGroupsCollapsed: (groupNames: string[], collapsed: boolean) => void;
    onOpenCustomize: () => void;
}

const SessionList: React.FC<SessionListProps> = ({
    sessions,
    projects = [],
    searchQuery,
    currentSessionId,
    editingSessionId,
    editTitle,
    renamingSessionIds = [],
    onSelectSession,
    onStartEdit,
    onAutoRename,
    onTogglePin,
    onToggleArchive,
    onUpdateTags,
    onDeleteSession,
    onSaveEdit,
    onCancelEdit,
    setEditTitle,
    showChats,
    onShowChats,
    sortMode,
    onChangeSortMode,
    autoCollapseLargeLists,
    collapsedGroups,
    onToggleGroupCollapsed,
    onSetAllGroupsCollapsed,
    onOpenCustomize,
}) => {
    const [expandedLongGroups, setExpandedLongGroups] = useState<Record<string, boolean>>({});
    const [activeTag, setActiveTag] = useState<string | null>(null);
    const [showArchived, setShowArchived] = useState(false);

    const projectMap = useMemo(
        () => new Map(projects.map((p) => [p.id, p])),
        [projects]
    );
    const allTags = useMemo(() => collectAllTags(sessions), [sessions]);

    // Clear active tag automatically if all sessions with that tag are removed/archived
    const effectiveTag = activeTag && allTags.includes(activeTag) ? activeTag : null;

    const isSearching = searchQuery.trim().length > 0;

    const { emptySessions, otherSessions } = useMemo(() => {
        if (isSearching) {
            return { emptySessions: [] as Session[], otherSessions: sessions };
        }
        return splitEmptyNewSessions(sessions);
    }, [sessions, isSearching]);

    const groups = useMemo(() => {
        return groupSessions(otherSessions, searchQuery, sortMode, effectiveTag);
    }, [otherSessions, searchQuery, sortMode, effectiveTag]);

    const { archived: archivedSessions, active: activeSessions } = useMemo(() => {
        return partitionArchivedSessions(otherSessions, searchQuery, effectiveTag);
    }, [otherSessions, searchQuery, effectiveTag]);

    const isGroupCollapsed = (groupName: string, groupIdx: number, hasActiveItem: boolean, isPinned?: boolean): boolean => {
        if (isSearching || isPinned) return false;
        if (groupName in collapsedGroups) {
            return collapsedGroups[groupName];
        }
        if (autoCollapseLargeLists && activeSessions.length > 10) {
            if (hasActiveItem) return false;
            if (sortMode === 'date') {
                return groupName === 'Previous 30 Days' || groupName === 'Older';
            }
            return groupIdx >= 2;
        }
        return false;
    };

    const allCurrentlyCollapsed = useMemo(() => {
        const collapsible = groups.filter((g) => !g.isPinned);
        if (collapsible.length === 0) return false;
        return collapsible.every((g, idx) => {
            const hasActive = g.items.some((s) => s.id === currentSessionId);
            return isGroupCollapsed(g.name, idx, hasActive, g.isPinned);
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [groups, collapsedGroups, autoCollapseLargeLists, activeSessions.length, sortMode, currentSessionId, isSearching]);

    if (!showChats) {
        return (
            <div className="flex flex-col items-center justify-center py-8 px-4 text-center space-y-2">
                <p className="text-xs text-zinc-500 dark:text-zinc-400">Chat history hidden</p>
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={onShowChats}
                        className="px-2.5 py-1 rounded-lg text-xs font-medium text-accent-ink hover:bg-primary/10 transition-colors"
                    >
                        Show chats
                    </button>
                    <button type="button" onClick={onOpenCustomize} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-white/[0.06] dark:hover:text-zinc-100">
                        Customize
                    </button>
                </div>
            </div>
        );
    }

    if (sessions.length === 0) {
        return (
            <div className="flex flex-col items-center justify-center h-36 text-center px-4">
                <p className="text-zinc-500 dark:text-zinc-400 text-sm">No chats yet</p>
                <p className="text-zinc-400 dark:text-zinc-500 text-xs mt-1">
                    Start a conversation to see it here.
                </p>
            </div>
        );
    }

    const totalMatches = groups.reduce((acc, g) => acc + g.items.length, 0) + archivedSessions.length;
    if ((isSearching || (effectiveTag && emptySessions.length === 0)) && totalMatches === 0) {
        return (
            <div className="text-center py-8 px-4 space-y-2">
                <p className="text-zinc-500 dark:text-zinc-400 text-xs">
                    No chats match {effectiveTag ? `#${effectiveTag}` : ''}{effectiveTag && isSearching ? ' and ' : ''}{isSearching ? `\u201c${searchQuery}\u201d` : ''}
                </p>
                {effectiveTag && (
                    <button
                        type="button"
                        onClick={() => setActiveTag(null)}
                        className="text-xs font-medium text-accent-ink hover:underline"
                    >
                        Clear tag filter
                    </button>
                )}
            </div>
        );
    }

    return (
        <div className="mt-1 pb-2">
            <span role="status" aria-live="polite" aria-atomic="true" className="sr-only">
                {isSearching || effectiveTag
                    ? `${totalMatches} ${totalMatches === 1 ? 'chat matches' : 'chats match'} current filter`
                    : ''}
            </span>
            {/* Compact Chats Sort & Collapse Toolbar */}
            <div className="group flex min-w-0 items-center justify-between gap-2 px-2 pb-1.5">
                <span className="text-xs lg:text-[11px] font-medium text-zinc-500 dark:text-zinc-400 lg:text-zinc-400 lg:dark:text-zinc-500 tabular-nums truncate">
                    Chats · {activeSessions.length + emptySessions.length}
                </span>

                <div className="flex items-center gap-1 lg:gap-0.5 shrink-0">
                    <HoverIconButton
                        size="xs"
                        tone="neutral"
                        tooltip="Customize chat history"
                        tooltipSide="bottom"
                        onClick={onOpenCustomize}
                        aria-label="Customize chat history"
                        className="min-w-[44px] min-h-[44px] lg:min-w-0 lg:min-h-0 flex items-center justify-center opacity-100 lg:opacity-0 transition-opacity lg:group-hover:opacity-100 lg:focus-visible:opacity-100"
                    >
                        <Settings2 size={16} className="lg:w-[13px] lg:h-[13px]" />
                    </HoverIconButton>

                    {!isSearching && groups.filter((g) => !g.isPinned).length > 1 && (
                        <HoverIconButton
                            size="xs"
                            tone="neutral"
                            tooltip={allCurrentlyCollapsed ? 'Expand all groups' : 'Collapse all groups'}
                            tooltipSide="bottom"
                            onClick={() =>
                                onSetAllGroupsCollapsed(
                                    groups.filter((g) => !g.isPinned).map((g) => g.name),
                                    !allCurrentlyCollapsed
                                )
                            }
                            aria-label={
                                allCurrentlyCollapsed ? 'Expand all chat groups' : 'Collapse all chat groups'
                            }
                            className="min-w-[44px] min-h-[44px] lg:min-w-0 lg:min-h-0 flex items-center justify-center"
                        >
                            {allCurrentlyCollapsed ? (
                                <ChevronsUpDown size={16} className="lg:w-[13px] lg:h-[13px]" />
                            ) : (
                                <ChevronsDownUp size={16} className="lg:w-[13px] lg:h-[13px]" />
                            )}
                        </HoverIconButton>
                    )}
                </div>
            </div>

            {/* Mobile/Tablet Quick Sort Bar */}
            {onChangeSortMode && (
                <div
                    className="lg:hidden grid grid-cols-4 gap-1 mx-2 mb-2.5 p-1 rounded-xl bg-zinc-100 dark:bg-white/[0.06] border border-zinc-200/70 dark:border-white/[0.06]"
                    role="group"
                    aria-label="Sort chat history"
                >
                    {([
                        { id: 'date', label: 'Date', ariaLabel: 'Sort by date' },
                        { id: 'mode', label: 'Mode', ariaLabel: 'Sort by mode' },
                        { id: 'tag', label: 'Tag', ariaLabel: 'Sort by tag' },
                        { id: 'alpha', label: 'A–Z', ariaLabel: 'Sort alphabetically' },
                    ] as const).map(({ id, label, ariaLabel }) => (
                        <button
                            key={id}
                            type="button"
                            aria-label={ariaLabel}
                            aria-pressed={sortMode === id}
                            onClick={() => onChangeSortMode(id)}
                            className={clsx(
                                'min-h-[44px] rounded-lg px-2 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                                sortMode === id
                                    ? 'bg-accent-solid shadow-sm'
                                    : 'text-zinc-600 dark:text-zinc-300 hover:bg-white/60 dark:hover:bg-white/[0.06]'
                            )}
                        >
                            {label}
                        </button>
                    ))}
                </div>
            )}

            {/* Tag Filter Row (only shown when tags exist) */}
            {allTags.length > 0 && (
                <div className="flex items-center gap-1.5 lg:gap-1 overflow-x-auto no-scrollbar px-2 pb-2.5 lg:pb-2" role="group" aria-label="Filter chats by tag">
                    <button
                        type="button"
                        onClick={() => setActiveTag(null)}
                        className={clsx(
                            'min-h-[44px] lg:min-h-0 px-3 lg:px-2 py-1.5 lg:py-0.5 rounded-lg lg:rounded-md text-xs lg:text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors border',
                            effectiveTag === null
                                ? 'bg-zinc-900 dark:bg-white text-white dark:text-[#020202] border-transparent'
                                : 'text-zinc-600 dark:text-zinc-300 lg:text-zinc-500 lg:dark:text-zinc-400 border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/5'
                        )}
                    >
                        All
                    </button>
                    {allTags.map((tag) => (
                        <button
                            key={tag}
                            type="button"
                            onClick={() => setActiveTag(effectiveTag === tag ? null : tag)}
                            className={clsx(
                                'min-h-[44px] lg:min-h-0 px-3 lg:px-2 py-1.5 lg:py-0.5 rounded-lg lg:rounded-md text-xs lg:text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors border',
                                effectiveTag === tag
                                    ? 'bg-accent-solid border-transparent'
                                    : 'text-zinc-600 dark:text-zinc-300 lg:text-zinc-500 lg:dark:text-zinc-400 border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/5'
                            )}
                        >
                            #{tag}
                        </button>
                    ))}
                </div>
            )}

            {/* Empty New Chats + Collapsible Chat Groups (Pinned first) */}
            <div className="space-y-2.5 min-w-0">
                {emptySessions.length > 0 && (
                    <div className="min-w-0" data-testid="empty-new-chats-section">
                        <div className="flex items-center justify-between gap-2 px-2 py-1 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                            <span className="flex items-center gap-1.5 min-w-0">
                                <SquarePen size={11} className="shrink-0 text-accent-ink" aria-hidden="true" />
                                <span className="truncate">New</span>
                            </span>
                            <span className="text-[11px] font-mono tabular-nums text-zinc-400 dark:text-zinc-500 shrink-0">
                                {emptySessions.length}
                            </span>
                        </div>
                        <div className="space-y-0.5 mt-0.5">
                            {emptySessions.map((session) => (
                                <SessionItem
                                    key={session.id}
                                    session={session}
                                    project={session.projectId ? projectMap.get(session.projectId) : undefined}
                                    projects={projects}
                                    isActive={currentSessionId === session.id}
                                    isRenaming={renamingSessionIds.includes(session.id)}
                                    editingId={editingSessionId}
                                    onSelect={onSelectSession}
                                    onStartEdit={onStartEdit}
                                    onAutoRename={onAutoRename}
                                    onTogglePin={onTogglePin}
                                    onToggleArchive={onToggleArchive}
                                    onUpdateTags={onUpdateTags}
                                    onDelete={onDeleteSession}
                                    onSaveEdit={onSaveEdit}
                                    onCancelEdit={onCancelEdit}
                                    editTitle={editTitle}
                                    setEditTitle={setEditTitle}
                                />
                            ))}
                        </div>
                    </div>
                )}

                {effectiveTag && !isSearching && totalMatches === 0 && (
                    <div className="text-center py-4 px-4 space-y-1.5">
                        <p className="text-zinc-500 dark:text-zinc-400 text-xs">
                            No chats match #{effectiveTag}
                        </p>
                        <button
                            type="button"
                            onClick={() => setActiveTag(null)}
                            className="text-xs font-medium text-accent-ink hover:underline"
                        >
                            Clear tag filter
                        </button>
                    </div>
                )}

                {groups.map((group, groupIdx) => {
                    const hasActiveItem = group.items.some((s) => s.id === currentSessionId);
                    const collapsed = isGroupCollapsed(group.name, groupIdx, hasActiveItem, group.isPinned);

                    const activeIndex = group.items.findIndex((s) => s.id === currentSessionId);
                    const canTruncate =
                        !isSearching &&
                        !group.isPinned &&
                        autoCollapseLargeLists &&
                        group.items.length > MAX_VISIBLE_PER_GROUP &&
                        !expandedLongGroups[group.name] &&
                        activeIndex < MAX_VISIBLE_PER_GROUP;

                    const visibleItems = canTruncate
                        ? group.items.slice(0, MAX_VISIBLE_PER_GROUP)
                        : group.items;
                    const hiddenCount = group.items.length - visibleItems.length;

                    return (
                        <div key={group.name} className="min-w-0">
                            <button
                                type="button"
                                onClick={() => !group.isPinned && onToggleGroupCollapsed(group.name, collapsed)}
                                aria-expanded={!collapsed}
                                className={clsx(
                                    "w-full min-w-0 overflow-hidden flex items-center justify-between gap-2 px-2 py-1 rounded-md text-xs font-medium group",
                                    HOVER_TOKENS.focusRing,
                                    HOVER_TOKENS.sidebarSubtleHeader,
                                    group.isPinned && "cursor-default"
                                )}
                            >
                                <span className="flex items-center gap-1.5 min-w-0">
                                    {group.isPinned ? (
                                        <Pin size={11} className="shrink-0 text-accent-ink rotate-45" />
                                    ) : collapsed ? (
                                        <ChevronRight size={13} className="shrink-0 text-zinc-400" />
                                    ) : (
                                        <ChevronDown size={13} className="shrink-0 text-zinc-400" />
                                    )}
                                    <span className="truncate">{group.name}</span>
                                </span>
                                <span className="text-[11px] font-mono tabular-nums text-zinc-400 dark:text-zinc-500 shrink-0">
                                    {group.items.length}
                                </span>
                            </button>

                            {!collapsed && (
                                <div className="space-y-0.5 mt-0.5">
                                    {visibleItems.map((session) => (
                                        <SessionItem
                                            key={session.id}
                                            session={session}
                                            project={session.projectId ? projectMap.get(session.projectId) : undefined}
                                            projects={projects}
                                            isActive={currentSessionId === session.id}
                                            isRenaming={renamingSessionIds.includes(session.id)}
                                            editingId={editingSessionId}
                                            onSelect={onSelectSession}
                                            onStartEdit={onStartEdit}
                                            onAutoRename={onAutoRename}
                                            onTogglePin={onTogglePin}
                                            onToggleArchive={onToggleArchive}
                                            onUpdateTags={onUpdateTags}
                                            onDelete={onDeleteSession}
                                            onSaveEdit={onSaveEdit}
                                            onCancelEdit={onCancelEdit}
                                            editTitle={editTitle}
                                            setEditTitle={setEditTitle}
                                        />
                                    ))}

                                    {!isSearching &&
                                        !group.isPinned &&
                                        autoCollapseLargeLists &&
                                        group.items.length > MAX_VISIBLE_PER_GROUP && (
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setExpandedLongGroups((prev) => ({
                                                        ...prev,
                                                        [group.name]: !prev[group.name],
                                                    }))
                                                }
                                                className="w-full text-left px-3 py-1 text-[11px] font-medium text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 transition-colors"
                                            >
                                                {hiddenCount > 0
                                                    ? `Show ${hiddenCount} more`
                                                    : 'Show fewer'}
                                            </button>
                                        )}
                                </div>
                            )}
                        </div>
                    );
                })}

                {/* Collapsible Archived Section (only rendered when archived chats exist) */}
                {archivedSessions.length > 0 && (
                    <div className="min-w-0 pt-2 border-t border-zinc-200/70 dark:border-white/[0.06]">
                        <button
                            type="button"
                            onClick={() => setShowArchived((prev) => !prev)}
                            aria-expanded={showArchived}
                            className={clsx(
                                "w-full min-w-0 overflow-hidden flex items-center justify-between gap-2 px-2 py-1 rounded-md text-xs font-medium",
                                HOVER_TOKENS.focusRing,
                                HOVER_TOKENS.sidebarSubtleHeader
                            )}
                        >
                            <span className="flex items-center gap-1.5 min-w-0">
                                <Archive size={12} className="shrink-0 text-zinc-400" />
                                <span className="truncate">Archived</span>
                            </span>
                            <span className="text-[11px] font-mono tabular-nums text-zinc-400 dark:text-zinc-500 shrink-0">
                                {archivedSessions.length}
                            </span>
                        </button>

                        {(showArchived || isSearching) && (
                            <div className="space-y-0.5 mt-0.5">
                                {archivedSessions.map((session) => (
                                    <SessionItem
                                        key={session.id}
                                        session={session}
                                        project={session.projectId ? projectMap.get(session.projectId) : undefined}
                                        projects={projects}
                                        isActive={currentSessionId === session.id}
                                        isRenaming={renamingSessionIds.includes(session.id)}
                                        editingId={editingSessionId}
                                        onSelect={onSelectSession}
                                        onStartEdit={onStartEdit}
                                        onAutoRename={onAutoRename}
                                        onTogglePin={onTogglePin}
                                        onToggleArchive={onToggleArchive}
                                        onUpdateTags={onUpdateTags}
                                        onDelete={onDeleteSession}
                                        onSaveEdit={onSaveEdit}
                                        onCancelEdit={onCancelEdit}
                                        editTitle={editTitle}
                                        setEditTitle={setEditTitle}
                                    />
                                ))}
                            </div>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
};

export default memo(SessionList);
