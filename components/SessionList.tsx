import React, { memo, useMemo } from 'react';
import SessionItem from './SessionItem';
import { Session } from '../types';
import { groupSessionsByDate, GROUP_ORDER } from '../utils/sessionUtils';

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
}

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
    setEditTitle
}) => {
    const groupedSessions = useMemo(() => {
        return groupSessionsByDate(sessions, searchQuery);
    }, [sessions, searchQuery]);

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

    const hasResults = Object.values(groupedSessions).some((g) => g.length > 0);

    if (searchQuery && !hasResults) {
        return (
            <div className="text-center py-8 px-4 text-zinc-500 dark:text-zinc-400 text-xs">
                No chats match &ldquo;{searchQuery}&rdquo;
            </div>
        );
    }

    return (
        <div className="space-y-4 mt-1 pb-2">
            {GROUP_ORDER.map(group => {
                const groupSessions = groupedSessions[group];
                if (!groupSessions || groupSessions.length === 0) return null;

                return (
                    <div key={group}>
                        <h3 className="px-2.5 text-xs font-medium text-zinc-400 dark:text-zinc-500 mb-1">
                            {group}
                        </h3>
                        <div className="space-y-0.5">
                            {groupSessions.map(session => (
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
                        </div>
                    </div>
                );
            })}
        </div>
    );
};

export default memo(SessionList);