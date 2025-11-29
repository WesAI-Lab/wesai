import React, { useState, useEffect, useMemo, Suspense, useCallback } from 'react';
import { Menu, PanelLeft, Loader2, ArrowDown } from 'lucide-react';
import ChatMessage from './ChatMessage';
import LoadingScreen from './LoadingScreen';
import ErrorBoundary from './ErrorBoundary';
import EmptyState from './EmptyState';
import { Role, AppMode, UserProfile } from '../types';
import { useMobileSwipe } from '../hooks/useMobileSwipe';
import { useAutoScroll } from '../hooks/useAutoScroll';
import { useSessionManager } from '../hooks/useSessionManager';
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts';
import { useChatHandler } from '../hooks/useChatHandler';
import { useTheme } from '../hooks/useTheme';
import ImagePreview from './ImagePreview';

// Lazy Load heavy components
const Sidebar = React.lazy(() => import('./Sidebar'));
const InputArea = React.lazy(() => import('./InputArea'));
const WelcomeTour = React.lazy(() => import('./WelcomeTour'));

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

    // --- Hoisted Media Preview State (Optimization: Singleton Modal) ---
    const [previewImage, setPreviewImage] = useState<string | null>(null);

    // --- Derived State ---
    const currentSession = useMemo(() => sessions.find(s => s.id === currentSessionId), [sessions, currentSessionId]);

    const userName = useMemo(() => {
        return user.user_metadata?.full_name || user.email?.split('@')[0] || 'Partner';
    }, [user]);

    // --- Hooks ---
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
        [currentSessionId, sessions], // Dependency array
        !!currentSession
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

    // Scroll on user message
    useEffect(() => {
        if (isUserMessage && bottomRef.current) {
            scrollToBottom();
        }
    }, [sessions, isUserMessage, scrollToBottom]);

    // --- Initialization Effects ---
    
    // Avatar Init
    useEffect(() => {
        const savedAvatar = localStorage.getItem('wesai_user_avatar');
        if (savedAvatar) setUserAvatar(savedAvatar);
    }, []);

    // Tour Check
    useEffect(() => {
        if (user && !isInitializing && !localStorage.getItem('wesai_tour_completed')) {
            setTimeout(() => setIsTourOpen(true), 1000);
        }
    }, [user, isInitializing]);

    // --- Handlers ---

    const handleUpdateAvatar = useCallback((newAvatar: string | null) => {
        setUserAvatar(newAvatar);
        if (newAvatar) localStorage.setItem('wesai_user_avatar', newAvatar);
        else localStorage.removeItem('wesai_user_avatar');
    }, []);

    const handleNewSession = useCallback(async () => {
        await sessionActions.createSession(userName);
        if (window.innerWidth < 768) setSidebarOpen(false);
    }, [userName, sessionActions]);

    const handleSelectSession = useCallback((id: string) => {
        sessionActions.switchSession(id);
        if (window.innerWidth < 768) setSidebarOpen(false);
        isAtBottomRef.current = true;
    }, [sessionActions]);

    const handleDeleteSession = useCallback(async (id: string, e: React.MouseEvent) => {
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
        if (window.innerWidth < 768) setSidebarOpen(prev => !prev);
        else setDesktopSidebarOpen(prev => !prev);
    }, []);

    const handlePreviewImage = useCallback((url: string) => {
        setPreviewImage(url);
    }, []);

    // --- Keyboard Shortcuts Handlers ---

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

    const handleFocusInput = useCallback(() => {
        const input = document.getElementById('wesai-message-input');
        input?.focus();
    }, []);

    useKeyboardShortcuts({
        onNewSession: handleNewSession,
        onToggleSettings: () => setIsSettingsOpen(prev => !prev),
        onSetMode: handleModeChange,
        onNavigateSession: handleNavigateSession,
        onToggleSidebar: toggleSidebar,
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
                    onSelectSession={handleSelectSession}
                    onDeleteSession={handleDeleteSession}
                    onUpdateSessionTitle={handleUpdateSessionTitle}
                    onNewSession={handleNewSession}
                    onSetMode={handleModeChange}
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
                    toggleSidebar={toggleSidebar}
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
                            onClick={toggleSidebar}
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
                            onClick={toggleSidebar}
                            className="p-2 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                            aria-label="Open Sidebar"
                        >
                            <Menu size={24} />
                        </button>
                    </div>

                    {/* Main Chat Area */}
                    <div 
                        ref={scrollContainerRef}
                        onScroll={handleScroll}
                        className="flex-1 overflow-y-auto custom-scrollbar relative flex flex-col items-center"
                    >
                        <div className="w-full max-w-3xl flex-1 flex flex-col px-2">
                            <div className="h-12" />

                            {currentSession?.messages.map((msg, index) => {
                                const isLast = index === currentSession.messages.length - 1;
                                return (
                                    <ChatMessage 
                                        key={msg.id} 
                                        message={msg} 
                                        userName={userName} 
                                        userAvatar={userAvatar}
                                        onRetry={retryMessage}
                                        onEdit={editMessage}
                                        isStreaming={isLoading && isLast && msg.role === Role.MODEL}
                                        onPreviewImage={handlePreviewImage}
                                    />
                                );
                            })}

                            {/* Empty State */}
                            {!isLoading && currentSession?.messages.length === 1 && currentMode === AppMode.CHAT && (
                                <EmptyState userName={userName} onAction={(prompt) => sendMessage(prompt, [])} />
                            )}

                            {/* Loader */}
                            {isLoading && currentSession?.messages[currentSession.messages.length-1]?.role === Role.USER && (
                                <div className="p-6 flex justify-center">
                                    <Loader2 className="animate-spin text-zinc-400" />
                                </div>
                            )}
                            
                            {/* Errors */}
                            {error && (
                                <div className="mx-4 p-3 bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-300 rounded-lg text-sm text-center my-4 animate-in fade-in slide-in-from-bottom-2">
                                    {error}
                                </div>
                            )}

                            <div ref={bottomRef} className="h-4" />
                        </div>
                    </div>

                    {/* Scroll to Bottom Button */}
                    {showScrollButton && (
                        <div className="absolute bottom-24 right-6 z-20">
                            <button
                                onClick={() => scrollToBottom()}
                                className="p-2.5 rounded-full bg-white dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 shadow-lg border border-zinc-200 dark:border-white/10 hover:bg-zinc-50 dark:hover:bg-zinc-700 transition-all animate-in fade-in zoom-in-95"
                                aria-label="Scroll to bottom"
                            >
                                <ArrowDown size={20} />
                            </button>
                        </div>
                    )}

                    {/* Input Area */}
                    <div className="w-full bg-gradient-to-t from-white dark:from-[#212121] via-white/80 dark:via-[#212121]/80 to-transparent pt-10">
                        <InputArea 
                            onSend={sendMessage} 
                            onStop={stopGeneration}
                            isLoading={isLoading} 
                            mode={currentMode}
                            onSetMode={handleModeChange}
                            onPreviewImage={handlePreviewImage}
                        />
                    </div>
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

                {/* Settings Modal (Rendered from Workspace to support Shortcut) */}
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