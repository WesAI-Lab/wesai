import React, { useState, useEffect, useMemo, Suspense, useCallback } from 'react';
import { Menu, PanelLeft } from 'lucide-react';
import LoadingScreen from './LoadingScreen';
import ErrorBoundary from './ErrorBoundary';
import { Role, AppMode, UserProfile } from '../types';
import { useMobileSwipe } from '../hooks/useMobileSwipe';
import { useAutoScroll } from '../hooks/useAutoScroll';
import { useSessionManager } from '../hooks/useSessionManager';
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts';
import { useChatHandler } from '../hooks/useChatHandler';
import { useWorkspaceController } from '../hooks/useWorkspaceController';
import { useTheme } from '../hooks/useTheme';
import ImagePreview from './ImagePreview';
import ChatStream from './ChatStream';
import ScrollToBottomButton from './ScrollToBottomButton';

// Lazy Load heavy components
const Sidebar = React.lazy(() => import('./Sidebar'));
const InputArea = React.lazy(() => import('./InputArea'));
const WelcomeTour = React.lazy(() => import('./WelcomeTour'));
const LiveInterface = React.lazy(() => import('./LiveInterface'));

interface WorkspaceProps {
    user: UserProfile;
    onSignOut: () => Promise<void>;
}

const Workspace: React.FC<WorkspaceProps> = ({ user, onSignOut }) => {
    // --- Session State Manager (The Brain) ---
    const { 
        sessions, 
        currentSessionId, 
        currentMode, 
        isInitializing, 
        actions: sessionActions 
    } = useSessionManager(user);

    // --- UI State ---
    const { theme, toggleTheme } = useTheme();
    const [userAvatar, setUserAvatar] = useState<string | null>(null);
    const [sidebarOpen, setSidebarOpen] = useState(false);
    const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
    const [isSettingsOpen, setIsSettingsOpen] = useState(false);
    const [isTourOpen, setIsTourOpen] = useState(false);
    const [previewImage, setPreviewImage] = useState<string | null>(null);

    // --- Derived State ---
    const currentSession = useMemo(() => sessions.find(s => s.id === currentSessionId), [sessions, currentSessionId]);

    const userName = useMemo(() => {
        return user.user_metadata?.full_name || user.email?.split('@')[0] || 'Partner';
    }, [user]);

    // --- Controllers & Logic Hooks ---
    
    // Extracts event handling logic for sidebar, navigation, session CRUD
    const controller = useWorkspaceController({
        sessions,
        currentSessionId,
        userName,
        sessionActions,
        setSidebarOpen,
        setDesktopSidebarOpen
    });

    const { handleTouchStart, handleTouchMove, handleTouchEnd } = useMobileSwipe(sidebarOpen, setSidebarOpen);

    const lastMsg = currentSession?.messages[currentSession.messages.length - 1];
    const isUserMessage = lastMsg?.role === Role.USER;

    // --- Auto Scroll ---
    const { 
        scrollContainerRef, 
        bottomRef, 
        isAtBottomRef, 
        handleScroll, 
        showScrollButton, 
        scrollToBottom 
    } = useAutoScroll(
        [currentSessionId, sessions], 
        !!currentSession && currentMode !== AppMode.LIVE
    );

    // --- Chat Orchestration ---
    const {
        isLoading,
        error,
        sendMessage,
        stopGeneration,
        retryMessage,
        editMessage
    } = useChatHandler({
        sessionActions,
        userName,
        currentMode,
        onSendStart: () => { isAtBottomRef.current = true; }
    });

    // Scroll trigger
    useEffect(() => {
        if (isUserMessage && bottomRef.current && currentMode !== AppMode.LIVE) {
            scrollToBottom();
        }
    }, [sessions, isUserMessage, scrollToBottom, currentMode]);

    // --- Initialization Effects ---
    useEffect(() => {
        const savedAvatar = localStorage.getItem('wesai_user_avatar');
        if (savedAvatar) setUserAvatar(savedAvatar);
    }, []);

    useEffect(() => {
        if (user && !isInitializing && !localStorage.getItem('wesai_tour_completed')) {
            setTimeout(() => setIsTourOpen(true), 1000);
        }
    }, [user, isInitializing]);

    // --- Handlers (Simple actions only) ---

    const handleUpdateAvatar = useCallback((newAvatar: string | null) => {
        setUserAvatar(newAvatar);
        if (newAvatar) localStorage.setItem('wesai_user_avatar', newAvatar);
        else localStorage.removeItem('wesai_user_avatar');
    }, []);

    const handleFocusInput = useCallback(() => {
        const input = document.getElementById('wesai-message-input');
        input?.focus();
    }, []);
    
    // Get API Key for Live Mode from stored settings or env
    const getApiKey = () => {
        const localKey = localStorage.getItem('wesai_custom_api_key');
        return localKey || (import.meta as any).env?.VITE_API_KEY || process.env.VITE_API_KEY;
    };

    useKeyboardShortcuts({
        onNewSession: controller.handleNewSession,
        onToggleSettings: () => setIsSettingsOpen(prev => !prev),
        onSetMode: controller.handleModeChange,
        onNavigateSession: controller.handleNavigateSession,
        onToggleSidebar: controller.toggleSidebar,
        onFocusInput: handleFocusInput
    });

    if (isInitializing) return <LoadingScreen status="Decrypting Codex History..." />;

    return (
        <div 
            className="flex h-[100dvh] bg-background text-zinc-900 dark:text-zinc-100 overflow-hidden font-sans"
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
        >
            <ErrorBoundary>
            <Suspense fallback={<LoadingScreen status="Loading Workspace Modules..." />}>
                <Sidebar 
                    sessions={sessions}
                    currentSessionId={currentSessionId}
                    onSelectSession={controller.handleSelectSession}
                    onDeleteSession={controller.handleDeleteSession}
                    onUpdateSessionTitle={controller.handleUpdateSessionTitle}
                    onNewSession={controller.handleNewSession}
                    onSetMode={controller.handleModeChange}
                    onLogout={onSignOut}
                    onClearAllHistory={() => sessionActions.clearAllSessions(userName)}
                    user={user}
                    currentMode={currentMode}
                    isOpen={sidebarOpen}
                    isDesktopOpen={desktopSidebarOpen}
                    onCloseMobile={() => setSidebarOpen(false)}
                    theme={theme}
                    onToggleTheme={toggleTheme}
                    userAvatar={userAvatar}
                    onUpdateAvatar={handleUpdateAvatar}
                    toggleSidebar={controller.toggleSidebar}
                    onRestartTour={() => {
                        if (window.innerWidth >= 768) setDesktopSidebarOpen(true);
                        setIsTourOpen(true);
                    }}
                    onOpenSettings={() => setIsSettingsOpen(true)}
                />
                
                {/* Mobile Backdrop */}
                {sidebarOpen && (
                    <div 
                        className="fixed inset-0 bg-black/50 z-30 md:hidden backdrop-blur-sm animate-in fade-in duration-200"
                        onClick={() => setSidebarOpen(false)}
                        aria-hidden="true"
                    />
                )}

                <div className="flex-1 flex flex-col h-full relative min-w-0 transition-all duration-300">
                    
                    {/* Desktop Sidebar Toggle */}
                    {!desktopSidebarOpen && (
                    <div className="absolute top-3 left-3 z-30 hidden md:block">
                        <button 
                            onClick={controller.toggleSidebar}
                            className="p-2 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                            aria-label="Open Sidebar"
                        >
                            <PanelLeft size={24} />
                        </button>
                    </div>
                    )}

                    {/* Mobile Menu Trigger */}
                    <div className="absolute top-3 left-3 z-30 md:hidden">
                        <button 
                            onClick={controller.toggleSidebar}
                            className="p-2 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                            aria-label="Open Sidebar"
                        >
                            <Menu size={24} />
                        </button>
                    </div>

                    {/* MAIN CONTENT AREA */}
                    {currentMode === AppMode.LIVE ? (
                        <Suspense fallback={<LoadingScreen status="Establishing Secure Link..." />}>
                            <LiveInterface 
                                apiKey={getApiKey()}
                                onClose={() => controller.handleModeChange(AppMode.CHAT)}
                            />
                        </Suspense>
                    ) : (
                        <>
                            {/* Main Chat Stream */}
                            <ChatStream 
                                messages={currentSession?.messages || []}
                                isLoading={isLoading}
                                error={error}
                                userName={userName}
                                userAvatar={userAvatar}
                                currentMode={currentMode}
                                onRetry={retryMessage}
                                onEdit={editMessage}
                                onPreviewImage={setPreviewImage}
                                onAction={(prompt) => sendMessage(prompt, [])}
                                scrollRef={scrollContainerRef}
                                bottomRef={bottomRef}
                                onScroll={handleScroll}
                            />

                            {/* Scroll to Bottom Button */}
                            {showScrollButton && (
                                <ScrollToBottomButton onClick={() => scrollToBottom()} />
                            )}

                            {/* Input Area */}
                            <div className="w-full bg-gradient-to-t from-white dark:from-[#212121] via-white/80 dark:via-[#212121]/80 to-transparent pt-10">
                                <InputArea 
                                    onSend={sendMessage} 
                                    onStop={stopGeneration}
                                    isLoading={isLoading} 
                                    mode={currentMode}
                                    onSetMode={controller.handleModeChange}
                                    onPreviewImage={setPreviewImage}
                                />
                            </div>
                        </>
                    )}
                </div>

                {/* Global Components */}
                <ImagePreview 
                    src={previewImage} 
                    onClose={() => setPreviewImage(null)} 
                    alt="Content Preview" 
                />
                
                <WelcomeTour 
                    isOpen={isTourOpen} 
                    onComplete={() => {
                        setIsTourOpen(false);
                        localStorage.setItem('wesai_tour_completed', 'true');
                    }} 
                />

                {/* Settings Modal */}
                {isSettingsOpen && (
                    <Suspense fallback={null}>
                        {React.createElement(React.lazy(() => import('./SettingsModal')), {
                            isOpen: isSettingsOpen,
                            onClose: () => setIsSettingsOpen(false),
                            user: user,
                            onSignOut: onSignOut,
                            onClearAllHistory: () => sessionActions.clearAllSessions(userName),
                            theme: theme,
                            onToggleTheme: toggleTheme,
                            userAvatar: userAvatar,
                            onUpdateAvatar: handleUpdateAvatar,
                            onRestartTour: () => {
                                setIsSettingsOpen(false);
                                if (window.innerWidth >= 768) setDesktopSidebarOpen(true);
                                setIsTourOpen(true);
                            }
                        })}
                    </Suspense>
                )}

            </Suspense>
            </ErrorBoundary>
        </div>
    );
};

export default Workspace;