import { useState, useCallback, useEffect } from 'react';
import { UserProfile } from '../types';
import { isCompactNavigationWidth } from '../utils/responsiveLayout';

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
    const [customAvatar, setCustomAvatar] = useState<string | null>(null);

    const avatarStorageKey = user?.id ? `wesai_user_avatar_${user.id}` : 'wesai_user_avatar';
    const googleAvatar = user?.user_metadata?.avatar_url || null;
    const userAvatar = customAvatar || googleAvatar;
    const hasCustomAvatar = Boolean(customAvatar);

    // --- Effects ---

    // Load custom uploaded avatar for the current user from Local Storage
    useEffect(() => {
        if (typeof window === 'undefined') return;
        const savedAvatar =
            localStorage.getItem(avatarStorageKey) ||
            (user?.id ? localStorage.getItem('wesai_user_avatar') : null);
        setCustomAvatar(savedAvatar || null);
    }, [avatarStorageKey, user?.id]);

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
        if (isCompactNavigationWidth(window.innerWidth)) {
            setSidebarOpen(prev => !prev);
        } else {
            setDesktopSidebarOpen(prev => !prev);
        }
    }, []);

    const closeMobileSidebar = useCallback(() => {
        if (isCompactNavigationWidth(window.innerWidth)) {
            setSidebarOpen(false);
        }
    }, []);

    const handleUpdateAvatar = useCallback((newAvatar: string | null) => {
        setCustomAvatar(newAvatar);
        if (typeof window === 'undefined') return;
        if (newAvatar) {
            localStorage.setItem(avatarStorageKey, newAvatar);
            if (user?.id) localStorage.removeItem('wesai_user_avatar');
        } else {
            localStorage.removeItem(avatarStorageKey);
            localStorage.removeItem('wesai_user_avatar');
        }
    }, [avatarStorageKey, user?.id]);

    const handleRestartTour = useCallback(() => {
        if (isCompactNavigationWidth(window.innerWidth)) {
            setSidebarOpen(true);
        } else {
            setDesktopSidebarOpen(true);
        }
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
        googleAvatar,
        hasCustomAvatar,
        
        // Actions
        toggleSidebar,
        closeMobileSidebar,
        handleUpdateAvatar,
        handleRestartTour,
        handleTourComplete
    };
};