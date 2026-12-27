
import { useCallback, MouseEvent } from 'react';
import { AppMode, Session } from '../types';
import { useToast } from '../contexts/ToastContext';

interface UseWorkspaceControllerProps {
    sessions: Session[];
    currentSessionId: string | null;
    userName: string;
    sessionActions: any; 
    toggleSidebar: () => void;
    closeMobileSidebar: () => void;
}

/**
 * Manages the "Business Logic" of the workspace.
 * Handles how actions (New Session, Select Session) affect the data and the UI state.
 */
export const useWorkspaceController = ({
    sessions,
    currentSessionId,
    userName,
    sessionActions,
    toggleSidebar,
    closeMobileSidebar
}: UseWorkspaceControllerProps) => {
    const { addToast } = useToast();

    const handleNewSession = useCallback(async () => {
        const result = await sessionActions.openOrReuseEmptySession(userName, AppMode.CHAT);
        closeMobileSidebar();
        requestAnimationFrame(() => {
            document.getElementById('wesai-message-input')?.focus();
        });
        if (!result?.reused) {
            addToast('New thread initialized', 'info');
        }
    }, [userName, sessionActions, closeMobileSidebar, addToast]);

    const handleSelectSession = useCallback((id: string) => {
        sessionActions.switchSession(id);
        closeMobileSidebar();
    }, [sessionActions, closeMobileSidebar]);

    const handleDeleteSession = useCallback(async (id: string, e: MouseEvent) => {
        e.stopPropagation();
        await sessionActions.removeSession(id, userName);
        addToast('Conversation deleted', 'success');
    }, [sessionActions, userName, addToast]);

    const handleUpdateSessionTitle = useCallback(async (id: string, newTitle: string) => {
        await sessionActions.renameSession(id, newTitle);
    }, [sessionActions]);

    const handleAutoRenameSession = useCallback(async (id: string, e: MouseEvent) => {
        e.stopPropagation();
        const newTitle = await sessionActions.autoRenameSession(id);
        if (newTitle) {
            addToast(`Renamed to "${newTitle}"`, 'success');
        } else {
            addToast('Need a message to generate a title', 'info');
        }
    }, [sessionActions, addToast]);

    const handleTogglePinSession = useCallback(async (id: string, e: MouseEvent) => {
        e.stopPropagation();
        const pinned = await sessionActions.togglePinSession(id);
        addToast(pinned ? 'Chat pinned' : 'Chat unpinned', 'info');
    }, [sessionActions, addToast]);

    const handleToggleArchiveSession = useCallback(async (id: string, e: MouseEvent) => {
        e.stopPropagation();
        const archived = await sessionActions.toggleArchiveSession(id);
        addToast(archived ? 'Chat archived' : 'Chat restored from archive', 'info');
    }, [sessionActions, addToast]);

    const handleUpdateSessionTags = useCallback(async (id: string, tags: string[]) => {
        await sessionActions.updateSessionTags(id, tags);
        addToast('Tags updated', 'success');
    }, [sessionActions, addToast]);

    const handleModeChange = useCallback((mode: AppMode) => {
        sessionActions.updateMode(mode, userName);
    }, [sessionActions, userName]);

    const handleNavigateSession = useCallback((direction: 'next' | 'prev') => {
        if (sessions.length === 0) return;
        const currentIndex = sessions.findIndex(s => s.id === currentSessionId);
        if (currentIndex === -1) return;
        
        let newIndex = direction === 'next' ? currentIndex + 1 : currentIndex - 1;
        
        if (newIndex < 0) newIndex = 0;
        if (newIndex >= sessions.length) newIndex = sessions.length - 1;
        
        if (newIndex !== currentIndex) {
            handleSelectSession(sessions[newIndex].id);
        }
    }, [sessions, currentSessionId, handleSelectSession]);

    return {
        handleNewSession,
        handleSelectSession,
        handleDeleteSession,
        handleUpdateSessionTitle,
        handleAutoRenameSession,
        handleTogglePinSession,
        handleToggleArchiveSession,
        handleUpdateSessionTags,
        handleModeChange,
        handleNavigateSession,
        toggleSidebar // Pass through for shortcuts
    };
};
