
import React, { useMemo, Suspense, useCallback, useEffect, useState } from 'react';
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
import { useWorkspaceUI } from '../hooks/useWorkspaceUI';
import { useTheme } from '../hooks/useTheme';
import { useToast } from '../contexts/ToastContext';
import { ArtifactProvider, useArtifact } from '../contexts/ArtifactContext';
import ArtifactPanel from './ArtifactPanel';
import ImagePreview from './ImagePreview';
import ChatInterface from './ChatInterface';
import { getInitialGreeting } from '../utils/promptUtils';
import { createMessage } from '../utils/appUtils';
import { extractArtifactsFromSessions } from '../utils/artifactExtractor';
import { loadMemoryState } from '../services/memoryService';

const ArtifactSessionSync: React.FC<{ sessionId: string | null }> = ({ sessionId }) => {
    const { closeArtifact } = useArtifact();
    useEffect(() => {
        closeArtifact();
    }, [sessionId, closeArtifact]);
    return null;
};

// Lazy Load heavy components
const Sidebar = React.lazy(() => import('./Sidebar'));
const WelcomeTour = React.lazy(() => import('./WelcomeTour'));
const LiveInterface = React.lazy(() => import('./LiveInterface'));
const SettingsModal = React.lazy(() => import('./SettingsModal'));
const ArtifactsLibrary = React.lazy(() => import('./ArtifactsLibrary'));
const MemoryView = React.lazy(() => import('./MemoryView'));

interface WorkspaceProps {
    user: UserProfile;
    onSignOut: () => Promise<void>;
}

const Workspace: React.FC<WorkspaceProps> = ({ user, onSignOut }) => {
    // --- Data & Session Layer ---
    const { 
        sessions, 
        currentSessionId, 
        currentMode, 
        isInitializing, 
        renamingSessionIds,
        actions: sessionActions 
    } = useSessionManager(user);

    // --- UI State Layer ---
    const ui = useWorkspaceUI({ user, isInitializing });
    const { theme, toggleTheme } = useTheme();
    const { addToast } = useToast();
    const [activeView, setActiveView] = useState<'chat' | 'library' | 'memory'>('chat');

    // Silently hydrate Personal Intelligence memory on sign-in so new chats have context immediately
    useEffect(() => {
        if (!user?.id) return;
        loadMemoryState().catch(() => {});
    }, [user?.id]);

    // --- Derived Data ---
    const currentSession = useMemo(() => 
        sessions.find(s => s.id === currentSessionId), 
    [sessions, currentSessionId]);

    const artifactCount = useMemo(
        () => extractArtifactsFromSessions(sessions).length,
        [sessions]
    );

    const userName = useMemo(() => 
        user.user_metadata?.full_name || user.email?.split('@')[0] || 'Partner',
    [user]);

    // --- Logic & Controller Layer ---
    const controller = useWorkspaceController({
        sessions,
        currentSessionId,
        userName,
        sessionActions,
        toggleSidebar: ui.toggleSidebar,
        closeMobileSidebar: ui.closeMobileSidebar
    });

    // --- Interaction Hooks ---
    const { handleTouchStart, handleTouchMove, handleTouchEnd } = useMobileSwipe(ui.sidebarOpen, ui.setSidebarOpen);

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

    const handleClearThread = useCallback(async () => {
        if (!currentSessionId) return;
        if (window.confirm("Are you sure you want to reset this thread's context?")) {
            const initialMsg = createMessage(Role.MODEL, getInitialGreeting(userName));
            await sessionActions.setSessionMessages(currentSessionId, [initialMsg]);
            addToast('Thread context reset', 'success');
        }
    }, [currentSessionId, userName, sessionActions, addToast]);

    // --- Keyboard Shortcuts ---
    useKeyboardShortcuts({
        onNewSession: controller.handleNewSession,
        onToggleSettings: () => ui.setIsSettingsOpen(prev => !prev),
        onSetMode: controller.handleModeChange,
        onNavigateSession: controller.handleNavigateSession,
        onToggleSidebar: ui.toggleSidebar,
        onFocusInput: () => document.getElementById('wesai-message-input')?.focus()
    });

    if (isInitializing) return <LoadingScreen status="Decrypting Codex History..." />;

    return (
        <ArtifactProvider>
        <ArtifactSessionSync sessionId={currentSessionId} />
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
                    user={user}
                    userAvatar={ui.userAvatar}
                    currentMode={currentMode}
                    theme={theme}
                    isOpen={ui.sidebarOpen}
                    isDesktopOpen={ui.desktopSidebarOpen}
                    onSelectSession={(id) => {
                        setActiveView('chat');
                        controller.handleSelectSession(id);
                    }}
                    onDeleteSession={controller.handleDeleteSession}
                    onUpdateSessionTitle={controller.handleUpdateSessionTitle}
                    onAutoRenameSession={controller.handleAutoRenameSession}
                    renamingSessionIds={renamingSessionIds}
                    onNewSession={() => {
                        setActiveView('chat');
                        controller.handleNewSession();
                    }}
                    onSetMode={(mode) => {
                        setActiveView('chat');
                        controller.handleModeChange(mode);
                    }}
                    onLogout={onSignOut}
                    onClearAllHistory={() => sessionActions.clearAllSessions(userName)}
                    onCloseMobile={ui.closeMobileSidebar}
                    onToggleTheme={toggleTheme}
                    onUpdateAvatar={ui.handleUpdateAvatar}
                    toggleSidebar={ui.toggleSidebar}
                    onRestartTour={ui.handleRestartTour}
                    onOpenSettings={() => ui.setIsSettingsOpen(true)}
                    onOpenLibrary={() => {
                        setActiveView('library');
                        ui.closeMobileSidebar();
                    }}
                    isLibraryOpen={activeView === 'library'}
                    artifactCount={artifactCount}
                    onOpenMemory={() => {
                        setActiveView('memory');
                        ui.closeMobileSidebar();
                    }}
                    isMemoryOpen={activeView === 'memory'}
                />
                
                {ui.sidebarOpen && (
                    <div 
                        className="fixed inset-0 bg-black/50 z-30 md:hidden backdrop-blur-sm animate-in fade-in duration-200"
                        onClick={ui.closeMobileSidebar}
                        aria-hidden="true"
                    />
                )}

                <div className="flex-1 flex flex-col h-full relative min-w-0 transition-all duration-300">
                    {!ui.desktopSidebarOpen && (
                        <div className="absolute top-3 left-3 z-30 hidden md:block">
                            <button 
                                onClick={ui.toggleSidebar}
                                className="p-2 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                                aria-label="Open Sidebar"
                            >
                                <PanelLeft size={24} />
                            </button>
                        </div>
                    )}
                    <div className="absolute top-3 left-3 z-30 md:hidden">
                        <button 
                            onClick={ui.toggleSidebar}
                            className="p-2 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                            aria-label="Open Sidebar"
                        >
                            <Menu size={24} />
                        </button>
                    </div>

                    {activeView === 'memory' ? (
                        <Suspense fallback={<LoadingScreen status="Loading Personal Intelligence..." />}>
                            <MemoryView
                                userId={user.id}
                                userName={userName}
                                onSessionsImported={(imported) => {
                                    sessionActions.prependSessions(imported);
                                }}
                            />
                        </Suspense>
                    ) : activeView === 'library' ? (
                        <Suspense fallback={<LoadingScreen status="Opening Artifacts Library..." />}>
                            <ArtifactsLibrary
                                sessions={sessions}
                                onJumpToSession={(sessionId) => {
                                    setActiveView('chat');
                                    controller.handleSelectSession(sessionId);
                                }}
                                onPreviewImage={ui.setPreviewImage}
                                onNewSession={() => {
                                    setActiveView('chat');
                                    controller.handleNewSession();
                                }}
                            />
                        </Suspense>
                    ) : currentMode === AppMode.LIVE ? (
                        <Suspense fallback={<LoadingScreen status="Establishing Secure Link..." />}>
                            <LiveInterface 
                                onClose={() => controller.handleModeChange(AppMode.CHAT)}
                            />
                        </Suspense>
                    ) : (
                        <ChatInterface 
                            messages={currentSession?.messages || []}
                            isLoading={isLoading}
                            error={error}
                            userName={userName}
                            /* Fixed: Access userAvatar from ui state */
                            userAvatar={ui.userAvatar}
                            currentMode={currentMode}
                            onRetry={retryMessage}
                            onEdit={editMessage}
                            onPreviewImage={ui.setPreviewImage}
                            onAction={(prompt) => sendMessage(prompt, [])}
                            scrollRef={scrollContainerRef}
                            bottomRef={bottomRef}
                            onScroll={handleScroll}
                            showScrollButton={showScrollButton}
                            onScrollToBottom={scrollToBottom}
                            onSend={sendMessage}
                            onStop={stopGeneration}
                            onSetMode={controller.handleModeChange}
                            onClearThread={handleClearThread}
                        />
                    )}
                </div>

                {(activeView === 'library' || currentMode !== AppMode.LIVE) && <ArtifactPanel />}

                <ImagePreview 
                    src={ui.previewImage} 
                    onClose={() => ui.setPreviewImage(null)} 
                    alt="Content Preview" 
                />
                
                <WelcomeTour 
                    isOpen={ui.isTourOpen} 
                    onComplete={ui.handleTourComplete} 
                />

                {ui.isSettingsOpen && (
                    <Suspense fallback={null}>
                        <SettingsModal
                            isOpen={ui.isSettingsOpen}
                            onClose={() => ui.setIsSettingsOpen(false)}
                            user={user}
                            onSignOut={onSignOut}
                            onClearAllHistory={() => sessionActions.clearAllSessions(userName)}
                            theme={theme}
                            onToggleTheme={toggleTheme}
                            userAvatar={ui.userAvatar}
                            googleAvatar={ui.googleAvatar}
                            hasCustomAvatar={ui.hasCustomAvatar}
                            onUpdateAvatar={ui.handleUpdateAvatar}
                            onRestartTour={() => {
                                ui.setIsSettingsOpen(false);
                                ui.handleRestartTour();
                            }}
                            onOpenMemory={() => {
                                setActiveView('memory');
                                ui.closeMobileSidebar();
                            }}
                            sessions={sessions}
                        />
                    </Suspense>
                )}

            </Suspense>
            </ErrorBoundary>
        </div>
        </ArtifactProvider>
    );
};

export default Workspace;
