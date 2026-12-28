import React, { useState, useCallback } from 'react';
import { Session } from '../types';
import { useDebounce } from './useDebounce';
import { useConfirm } from '../contexts/ConfirmationContext';

interface UseSidebarLogicProps {
    onUpdateSessionTitle: (id: string, newTitle: string) => void;
    onDeleteSession: (id: string, e: React.MouseEvent) => void | Promise<void>;
}

export const useSidebarLogic = ({ 
    onUpdateSessionTitle, 
    onDeleteSession 
}: UseSidebarLogicProps) => {
    const confirm = useConfirm();

    // Search State
    const [searchQuery, setSearchQuery] = useState('');
    const debouncedSearchQuery = useDebounce(searchQuery, 300);

    // Editing State
    const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
    const [editTitle, setEditTitle] = useState('');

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
        const dummyEvent = { stopPropagation: () => {} } as React.MouseEvent;
        void confirm({
            title: 'Delete Conversation?',
            message: 'This action cannot be undone. The conversation history will be permanently removed.',
            confirmLabel: 'Delete Forever',
            variant: 'danger',
            onConfirm: () => onDeleteSession(id, dummyEvent),
        });
    }, [confirm, onDeleteSession]);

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
        handleDeleteClick,
    };
};