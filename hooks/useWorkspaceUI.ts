import { useState, useCallback, useEffect } from 'react';
import { UserProfile } from '../types';

interface UseWorkspaceUIProps {
    user: UserProfile | null;
    isInitializing: boolean;
}

export const useWorkspaceUI = ({ user, isInitializing }: UseWorkspaceUIProps) => {
    // --- State ---
    const [sidebarOpen, setSidebarOpen] = useState(false);
    const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
    const [isSettingsOpen, setIsSettingsOpen] = useState(false);
    const [isTourOpen, setIsTourOpen] = useState(false);
    const [previewImage, setPreviewImage] = useState<string | null>(null);
    const [userAvatar, setUserAvatar] = useState<string | null>(null);

    // --- Effects ---

    // Load User Avatar from Local Storage
    useEffect(() => {
        if (typeof window !== 'undefined') {
            const savedAvatar = localStorage.getItem('wesai_user_avatar');
            if (savedAvatar) setUserAvatar(savedAvatar);
        }
    }, []);

    // Check Tour Status
    useEffect(() => {
        if (user && !isInitializing && typeof window !== 'undefined') {
            const tourCompleted = localStorage.getItem('wesai_tour_completed');
            if (!tourCompleted) {
                // Small delay to ensure UI is painted
                setTimeout(() => setIsTourOpen(true), 1000);
            }
        }
    }, [user, isInitializing]);

    // --- Actions ---

    const toggleSidebar = useCallback(() => {
        if (window.innerWidth < 768) {
            setSidebarOpen(prev => !prev);
        } else {
            setDesktopSidebarOpen(prev => !prev);
        }
    }, []);

    const closeMobileSidebar = useCallback(() => {
        if (window.innerWidth < 768) {
            setSidebarOpen(false);
        }
    }, []);

    const handleUpdateAvatar = useCallback((newAvatar: string | null) => {
        setUserAvatar(newAvatar);
        if (newAvatar) {
            localStorage.setItem('wesai_user_avatar', newAvatar);
        } else {
            localStorage.removeItem('wesai_user_avatar');
        }
    }, []);

    const handleRestartTour = useCallback(() => {
        if (window.innerWidth >= 768) setDesktopSidebarOpen(true);
        setIsTourOpen(true);
    }, []);

    const handleTourComplete = useCallback(() => {
        setIsTourOpen(false);
        localStorage.setItem('wesai_tour_completed', 'true');
    }, []);

    return {
        // State
        sidebarOpen,
        setSidebarOpen, // Exposed for mobile swipe gesture interaction
        desktopSidebarOpen,
        setDesktopSidebarOpen,
        isSettingsOpen,
        setIsSettingsOpen,
        isTourOpen,
        previewImage,
        setPreviewImage,
        userAvatar,
        
        // Actions
        toggleSidebar,
        closeMobileSidebar,
        handleUpdateAvatar,
        handleRestartTour,
        handleTourComplete
    };
};