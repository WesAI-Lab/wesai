import React, { memo, useMemo, useState } from 'react';
import {
    ChevronDown,
    ChevronRight,
    ArrowUpDown,
    ChevronsDownUp,
    ChevronsUpDown,
    RotateCcw,
} from 'lucide-react';
import SessionItem from './SessionItem';
import Tooltip from './Tooltip';
import { Session } from '../types';
import { groupSessions, type SessionSortMode } from '../utils/sessionUtils';

const MAX_VISIBLE_PER_GROUP = 6;

interface SessionListProps {
    sessions: Session[];
    searchQuery: string;
    currentSessionId: string | null;
    editingSessionId: string | null;
    editTitle: string;
    renamingSessionIds?: string[];
    onSelectSession: (id: string) => void;
    onStartEdit: (e: React.MouseEvent, session: Session) => void;
    onAutoRename?: (id: string, e: React.MouseEvent) => void;
    onDeleteSession: (id: string, e: React.MouseEvent) => void;
    onSaveEdit: (id: string) => void;
    onCancelEdit: () => void;
    setEditTitle: (title: string) => void;
    showChats: boolean;
    onShowChats: () => void;
    sortMode: SessionSortMode;
    onChangeSortMode: (mode: SessionSortMode) => void;
    autoCollapseLargeLists: boolean;
    collapsedGroups: Record<string, boolean>;
    onToggleGroupCollapsed: (groupName: string, currentlyCollapsed: boolean) => void;
    onSetAllGroupsCollapsed: (groupNames: string[], collapsed: boolean) => void;
    isCustomized: boolean;
    onResetDefault: () => void;
}

const SORT_LABELS: Record<SessionSortMode, string> = {
    date: 'By Date',
    mode: 'By Mode',
    alpha: 'A–Z',
};

const NEXT_SORT_MODE: Record<SessionSortMode, SessionSortMode> = {
    date: 'mode',
    mode: 'alpha',
    alpha: 'date',
};

const SessionList: React.FC<SessionListProps> = ({
    sessions,
    searchQuery,
    currentSessionId,
    editingSessionId,
    editTitle,
    renamingSessionIds = [],
    onSelectSession,
    onStartEdit,
    onAutoRename,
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
    isCustomized,
    onResetDefault,
}) => {
    const [expandedLongGroups, setExpandedLongGroups] = useState<Record<string, boolean>>({});

    const groups = useMemo(() => {
        return groupSessions(sessions, searchQuery, sortMode);
    }, [sessions, searchQuery, sortMode]);

    const isSearching = searchQuery.trim().length > 0;

    const isGroupCollapsed = (groupName: string, groupIdx: number, hasActiveItem: boolean): boolean => {
        if (isSearching) return false;
        if (groupName in collapsedGroups) {
            return collapsedGroups[groupName];
        }
        if (autoCollapseLargeLists && sessions.length > 10) {
            if (hasActiveItem) return false;
            if (sortMode === 'date') {
                return groupName === 'Previous 30 Days' || groupName === 'Older';
            }
            return groupIdx >= 2;
        }
        return false;
    };

    const allCurrentlyCollapsed = useMemo(() => {
        if (groups.length === 0) return false;
        return groups.every((g, idx) => {
            const hasActive = g.items.some((s) => s.id === currentSessionId);
            return isGroupCollapsed(g.name, idx, hasActive);
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [groups, collapsedGroups, autoCollapseLargeLists, sessions.length, sortMode, currentSessionId, isSearching]);

    if (!showChats) {
        return (
            <div className="flex flex-col items-center justify-center py-8 px-4 text-center space-y-2">
                <p className="text-xs text-zinc-500 dark:text-zinc-400">Chat history hidden</p>
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={onShowChats}
                        className="px-2.5 py-1 rounded-lg text-xs font-medium text-emerald-700 dark:text-[#34d399] hover:bg-emerald-500/10 transition-colors"
                    >
                        Show chats
                    </button>
                    {isCustomized && (
                        <button
                            type="button"
                            onClick={onResetDefault}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors"
                        >
                            <RotateCcw size={11} />
                            <span>Default</span>
                        </button>
                    )}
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

    if (isSearching && groups.length === 0) {
        return (
            <div className="text-center py-8 px-4 text-zinc-500 dark:text-zinc-400 text-xs">
                No chats match &ldquo;{searchQuery}&rdquo;
            </div>
        );
    }

    return (
        <div className="mt-1 pb-2">
            {/* Compact Chats Sort & Collapse Toolbar */}
            <div className="px-2 pb-1.5 flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-zinc-400 dark:text-zinc-500 tabular-nums truncate">
                    Chats · {sessions.length}
                </span>

                <div className="flex items-center gap-0.5 shrink-0">
                    <Tooltip content="Cycle chat grouping (By Date / By Mode / A–Z)" side="bottom">
                        <button
                            type="button"
                            onClick={() => onChangeSortMode(NEXT_SORT_MODE[sortMode])}
                            className="inline-flex items-center gap-1 px-1.5 py-1 rounded-md text-[11px] font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-200/60 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap"
                        >
                            <ArrowUpDown size={11} />
                            <span>{SORT_LABELS[sortMode]}</span>
                        </button>
                    </Tooltip>

                    {!isSearching && groups.length > 1 && (
                        <Tooltip
                            content={allCurrentlyCollapsed ? 'Expand all groups' : 'Collapse all groups'}
                            side="bottom"
                        >
                            <button
                                type="button"
                                onClick={() =>
                                    onSetAllGroupsCollapsed(
                                        groups.map((g) => g.name),
                                        !allCurrentlyCollapsed
                                    )
                                }
                                aria-label={
                                    allCurrentlyCollapsed ? 'Expand all chat groups' : 'Collapse all chat groups'
                                }
                                className="p-1 rounded-md text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-200/60 dark:hover:bg-white/[0.06] transition-colors"
                            >
                                {allCurrentlyCollapsed ? (
                                    <ChevronsUpDown size={13} />
                                ) : (
                                    <ChevronsDownUp size={13} />
                                )}
                            </button>
                        </Tooltip>
                    )}
                </div>
            </div>

            {/* Collapsible Chat Groups */}
            <div className="space-y-2.5">
                {groups.map((group, groupIdx) => {
                    const hasActiveItem = group.items.some((s) => s.id === currentSessionId);
                    const collapsed = isGroupCollapsed(group.name, groupIdx, hasActiveItem);

                    const activeIndex = group.items.findIndex((s) => s.id === currentSessionId);
                    const canTruncate =
                        !isSearching &&
                        autoCollapseLargeLists &&
                        group.items.length > MAX_VISIBLE_PER_GROUP &&
                        !expandedLongGroups[group.name] &&
                        activeIndex < MAX_VISIBLE_PER_GROUP;

                    const visibleItems = canTruncate
                        ? group.items.slice(0, MAX_VISIBLE_PER_GROUP)
                        : group.items;
                    const hiddenCount = group.items.length - visibleItems.length;

                    return (
                        <div key={group.name}>
                            <button
                                type="button"
                                onClick={() => onToggleGroupCollapsed(group.name, collapsed)}
                                aria-expanded={!collapsed}
                                className="w-full flex items-center justify-between gap-2 px-2 py-1 rounded-md text-xs font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 hover:bg-zinc-100/80 dark:hover:bg-white/[0.04] transition-colors group"
                            >
                                <span className="flex items-center gap-1 min-w-0">
                                    {collapsed ? (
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
                                            isActive={currentSessionId === session.id}
                                            isRenaming={renamingSessionIds.includes(session.id)}
                                            editingId={editingSessionId}
                                            onSelect={onSelectSession}
                                            onStartEdit={onStartEdit}
                                            onAutoRename={onAutoRename}
                                            onDelete={onDeleteSession}
                                            onSaveEdit={onSaveEdit}
                                            onCancelEdit={onCancelEdit}
                                            editTitle={editTitle}
                                            setEditTitle={setEditTitle}
                                        />
                                    ))}

                                    {!isSearching &&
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
            </div>
        </div>
    );
};

export default memo(SessionList);