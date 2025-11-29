import { useCallback, Dispatch, SetStateAction, MouseEvent } from 'react';
import { AppMode, Session } from '../types';

interface UseWorkspaceControllerProps {
    sessions: Session[];
    currentSessionId: string | null;
    userName: string;
    sessionActions: any; // Using the return type of useSessionManager actions
    setSidebarOpen: Dispatch<SetStateAction<boolean>>;
    setDesktopSidebarOpen: Dispatch<SetStateAction<boolean>>;
}

export const useWorkspaceController = ({
    sessions,
    currentSessionId,
    userName,
    sessionActions,
    setSidebarOpen,
    setDesktopSidebarOpen
}: UseWorkspaceControllerProps) => {

    const handleNewSession = useCallback(async () => {
        await sessionActions.createSession(userName);
        if (window.innerWidth < 768) setSidebarOpen(false);
    }, [userName, sessionActions, setSidebarOpen]);

    const handleSelectSession = useCallback((id: string) => {
        sessionActions.switchSession(id);
        if (window.innerWidth < 768) setSidebarOpen(false);
    }, [sessionActions, setSidebarOpen]);

    const handleDeleteSession = useCallback(async (id: string, e: MouseEvent) => {
        e.stopPropagation();
        await sessionActions.removeSession(id, userName);
    }, [sessionActions, userName]);

    const handleUpdateSessionTitle = useCallback(async (id: string, newTitle: string) => {
        await sessionActions.renameSession(id, newTitle);
    }, [sessionActions]);

    const handleModeChange = useCallback((mode: AppMode) => {
        sessionActions.updateMode(mode, userName);
    }, [sessionActions, userName]);

    const toggleSidebar = useCallback(() => {
        if (window.innerWidth < 768) {
            setSidebarOpen(prev => !prev);
        } else {
            setDesktopSidebarOpen(prev => !prev);
        }
    }, [setSidebarOpen, setDesktopSidebarOpen]);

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
        handleModeChange,
        toggleSidebar,
        handleNavigateSession
    };
};