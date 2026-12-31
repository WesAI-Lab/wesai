import { useState, useCallback, useEffect } from 'react';
import { UserProfile } from '../types';
import { isCompactNavigationWidth } from '../utils/responsiveLayout';
import {
    AVATAR_UPDATED_EVENT,
    getCachedCustomAvatar,
    persistCustomAvatarCache,
    saveCustomAvatarToCloud,
} from '../services/authService';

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
    const [customAvatar, setCustomAvatar] = useState<string | null>(() =>
        user?.id ? getCachedCustomAvatar(user.id) : null
    );

    const googleAvatar = user?.user_metadata?.avatar_url || null;
    const userAvatar = customAvatar || googleAvatar;
    const hasCustomAvatar = Boolean(customAvatar);

    // --- Effects ---

    // Load custom uploaded avatar for the current user from scoped cache & cloud sync events
    useEffect(() => {
        if (typeof window === 'undefined' || !user?.id) {
            setCustomAvatar(null);
            return;
        }
        setCustomAvatar(getCachedCustomAvatar(user.id));

        const handleAvatarSync = (event: Event) => {
            const detail = (event as CustomEvent<{ uid?: string | null; customAvatar?: string | null }>).detail;
            if (!detail || (detail.uid && detail.uid !== user.id)) return;
            setCustomAvatar(detail.customAvatar ?? null);
        };

        window.addEventListener(AVATAR_UPDATED_EVENT, handleAvatarSync);
        return () => window.removeEventListener(AVATAR_UPDATED_EVENT, handleAvatarSync);
    }, [user?.id]);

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

    const handleUpdateAvatar = useCallback(async (newAvatar: string | null) => {
        const previousAvatar = customAvatar;
        setCustomAvatar(newAvatar);
        if (user?.id) {
            persistCustomAvatarCache(newAvatar, user.id);
        }
        try {
            await saveCustomAvatarToCloud(newAvatar);
        } catch (err) {
            setCustomAvatar(previousAvatar);
            if (user?.id) {
                persistCustomAvatarCache(previousAvatar, user.id);
            }
            throw err;
        }
    }, [customAvatar, user?.id]);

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