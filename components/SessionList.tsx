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
    onSelectSession: (id: string) => void;
    onStartEdit: (e: React.MouseEvent, session: Session) => void;
    onDeleteSession: (id: string, e: React.MouseEvent) => void;
    onSaveEdit: (id: string) => void;
    setEditTitle: (title: string) => void;
}

const SessionList: React.FC<SessionListProps> = ({
    sessions,
    searchQuery,
    currentSessionId,
    editingSessionId,
    editTitle,
    onSelectSession,
    onStartEdit,
    onDeleteSession,
    onSaveEdit,
    setEditTitle
}) => {
    // Memoize the expensive grouping operation within this isolated component
    const groupedSessions = useMemo(() => {
        return groupSessionsByDate(sessions, searchQuery);
    }, [sessions, searchQuery]);

    if (sessions.length === 0) {
        return (
            <div className="flex flex-col items-center justify-center h-40 text-center px-4">
                <p className="text-zinc-400 text-sm">No history yet.</p>
                <p className="text-zinc-500 text-xs mt-1">Start a new thread to begin.</p>
            </div>
        );
    }

    const hasResults = Object.values(groupedSessions).some((g: any) => g.length > 0);

    if (searchQuery && !hasResults) {
        return (
            <div className="text-center py-8 text-zinc-500 text-sm">
                No results found for "{searchQuery}"
            </div>
        );
    }

    return (
        <div className="space-y-4 mt-2">
            {GROUP_ORDER.map(group => {
                const groupSessions = groupedSessions[group];
                if (!groupSessions || groupSessions.length === 0) return null;

                return (
                    <div key={group}>
                        <h3 className="px-3 text-[11px] font-semibold text-zinc-400 uppercase tracking-wider mb-1 mt-2">
                            {group}
                        </h3>
                        <div className="space-y-0.5">
                            {groupSessions.map(session => (
                                <SessionItem 
                                    key={session.id}
                                    session={session}
                                    isActive={currentSessionId === session.id}
                                    editingId={editingSessionId}
                                    onSelect={onSelectSession}
                                    onStartEdit={onStartEdit}
                                    onDelete={onDeleteSession}
                                    onSaveEdit={onSaveEdit}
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