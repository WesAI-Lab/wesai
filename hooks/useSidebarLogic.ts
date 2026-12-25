import React, { useState, useCallback } from 'react';
import { Session } from '../types';
import { useDebounce } from './useDebounce';

interface UseSidebarLogicProps {
    onUpdateSessionTitle: (id: string, newTitle: string) => void;
    onDeleteSession: (id: string, e: React.MouseEvent) => void;
}

export const useSidebarLogic = ({ 
    onUpdateSessionTitle, 
    onDeleteSession 
}: UseSidebarLogicProps) => {
    // Search State
    const [searchQuery, setSearchQuery] = useState('');
    const debouncedSearchQuery = useDebounce(searchQuery, 300);

    // Editing State
    const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
    const [editTitle, setEditTitle] = useState('');

    // Deletion State
    const [sessionToDelete, setSessionToDelete] = useState<string | null>(null);

    // --- Handlers ---

    const clearSearch = useCallback(() => setSearchQuery(''), []);

    const handleStartEdit = useCallback((e: React.MouseEvent, session: Session) => {
        e.stopPropagation();
        setEditingSessionId(session.id);
        setEditTitle(session.title);
    }, []);

    const handleSaveEdit = useCallback((id: string) => {
        if (editingSessionId === id && editTitle.trim()) {
            onUpdateSessionTitle(id, editTitle);
        }
        setEditingSessionId(null);
    }, [editingSessionId, editTitle, onUpdateSessionTitle]);

    const handleCancelEdit = useCallback(() => {
        setEditingSessionId(null);
        setEditTitle('');
    }, []);

    const handleDeleteClick = useCallback((id: string, e: React.MouseEvent) => {
        e.stopPropagation();
        setSessionToDelete(id);
    }, []);

    const handleConfirmDelete = useCallback(() => {
        if (sessionToDelete) {
            // Create a synthetic event for the parent handler
            const dummyEvent = { stopPropagation: () => {} } as React.MouseEvent;
            onDeleteSession(sessionToDelete, dummyEvent);
            setSessionToDelete(null);
        }
    }, [sessionToDelete, onDeleteSession]);

    return {
        // Search
        searchQuery,
        setSearchQuery,
        debouncedSearchQuery,
        clearSearch,

        // Edit
        editingSessionId,
        editTitle,
        setEditTitle,
        handleStartEdit,
        handleSaveEdit,
        handleCancelEdit,

        // Delete
        sessionToDelete,
        setSessionToDelete,
        handleDeleteClick,
        handleConfirmDelete
    };
};