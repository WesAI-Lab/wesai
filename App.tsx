import React, { useState, useEffect, useRef, useMemo, Suspense, useCallback } from 'react';
import { Menu, PanelLeft, Loader2, ArrowDown } from 'lucide-react';
import ChatMessage from './components/ChatMessage';
import LoadingScreen from './components/LoadingScreen';
import ErrorBoundary from './components/ErrorBoundary';
import EmptyState from './components/EmptyState';
import { LoginPage } from './LoginPage';
import { Message, Role, MessageType, AppMode, Attachment, UserProfile } from './types';
import { streamChatResponse, generateImage } from './services/geminiService';
import { getSession, getSupabaseClient, signOut } from './services/supabaseService';
import { STREAMING_UPDATE_INTERVAL_MS } from './constants';
import { useMobileSwipe } from './hooks/useMobileSwipe';
import { useAutoScroll } from './hooks/useAutoScroll';
import { useSessionManager } from './hooks/useSessionManager';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';
import { v4 as uuidv4 } from 'uuid';
import clsx from 'clsx';
import ImagePreview from './components/ImagePreview';

// Lazy Load heavy components
const Sidebar = React.lazy(() => import('./components/Sidebar'));
const InputArea = React.lazy(() => import('./components/InputArea'));
const WelcomeTour = React.lazy(() => import('./components/WelcomeTour'));

const App: React.FC = () => {
  // --- Auth State ---
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  // --- Session State Manager (The Brain) ---
  const { 
      sessions, 
      currentSessionId, 
      currentMode, 
      isInitializing, 
      actions: sessionActions 
  } = useSessionManager(user);
  
  // --- UI State ---
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');
  const [userAvatar, setUserAvatar] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false); // Hoisted state for shortcuts
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isTourOpen, setIsTourOpen] = useState(false);
  
  // --- Hoisted Media Preview State (Optimization: Singleton Modal) ---
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  
  // --- Refs ---
  const currentModeRef = useRef(currentMode);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => { currentModeRef.current = currentMode; }, [currentMode]);

  // --- Derived State ---
  const currentSession = useMemo(() => sessions.find(s => s.id === currentSessionId), [sessions, currentSessionId]);
  
  const userName = useMemo(() => {
    if (!user) return 'Partner';
    return user.user_metadata?.full_name || user.email?.split('@')[0] || 'Partner';
  }, [user]);

  // --- Hooks ---
  const { handleTouchStart, handleTouchMove, handleTouchEnd } = useMobileSwipe(sidebarOpen, setSidebarOpen);
  
  const lastMsg = currentSession?.messages[currentSession.messages.length - 1];
  const isUserMessage = lastMsg?.role === Role.USER;
  
  const { 
      scrollContainerRef, 
      bottomRef, 
      isAtBottomRef, 
      handleScroll, 
      showScrollButton, 
      scrollToBottom 
  } = useAutoScroll(
    [currentSessionId, sessions, isLoading], 
    !!currentSession
  );

  // Scroll on user message
  useEffect(() => {
      if (isUserMessage && bottomRef.current) {
         scrollToBottom();
      }
  }, [sessions, isUserMessage, scrollToBottom]);

  // --- Initialization Effects ---

  // 1. Theme
  useEffect(() => {
    const savedTheme = localStorage.getItem('wesai_theme') as 'light' | 'dark' | null;
    const systemPrefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const activeTheme = savedTheme || (systemPrefersDark ? 'dark' : 'light');
    setTheme(activeTheme);
    
    const savedAvatar = localStorage.getItem('wesai_user_avatar');
    if (savedAvatar) setUserAvatar(savedAvatar);
  }, []);

  useEffect(() => {
    const root = window.document.documentElement;
    const metaThemeColor = document.querySelector('meta[name="theme-color"]');
    if (theme === 'dark') {
        root.classList.add('dark');
        metaThemeColor?.setAttribute('content', '#121212');
    } else {
        root.classList.remove('dark');
        metaThemeColor?.setAttribute('content', '#ffffff');
    }
    localStorage.setItem('wesai_theme', theme);
  }, [theme]);

  // 2. Auth
  useEffect(() => {
    const initAuth = async () => {
      try {
        const session = await getSession();
        setUser((session?.user as UserProfile) ?? null);
      } catch (e) {
        console.error("Auth check failed", e);
      } finally {
        setAuthLoading(false);
      }
    };
    initAuth();

    const { data: { subscription } } = getSupabaseClient().auth.onAuthStateChange((_event, session) => {
      setUser((session?.user as UserProfile) ?? null);
    });

    return () => subscription.unsubscribe();
  }, []);

  // 3. Tour Check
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

  const handleLogout = useCallback(async () => { await signOut(); }, []);
  const toggleTheme = useCallback(() => setTheme(prev => prev === 'dark' ? 'light' : 'dark'), []);
  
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
  
  // Optimization: Memoize this to prevent re-renders of chat messages
  const handlePreviewImage = useCallback((url: string) => {
      setPreviewImage(url);
  }, []);

  // --- Keyboard Shortcuts Handlers ---

  const handleNavigateSession = useCallback((direction: 'next' | 'prev') => {
      if (sessions.length === 0) return;
      const currentIndex = sessions.findIndex(s => s.id === currentSessionId);
      if (currentIndex === -1) return;
      
      let newIndex = direction === 'next' ? currentIndex + 1 : currentIndex - 1;
      
      // Stop at bounds (don't wrap) for better UX in history lists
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

  // --- Core Chat Orchestration ---

  const handleStopGeneration = useCallback(() => {
      if (abortControllerRef.current) {
          abortControllerRef.current.abort();
          abortControllerRef.current = null;
          setIsLoading(false);
      }
  }, []);

  const handleSendMessage = useCallback(async (text: string, attachments: Attachment[]) => {
    // 1. Validation & Setup
    const session = sessionActions.getCurrentSession();
    if (!session) return;

    // Reset abort controller for new request
    if (abortControllerRef.current) abortControllerRef.current.abort();
    abortControllerRef.current = new AbortController();

    setError(null);
    setIsLoading(true);
    isAtBottomRef.current = true;

    // 2. Add User Message
    const userMsg: Message = {
      id: uuidv4(),
      role: Role.USER,
      content: text,
      type: MessageType.TEXT,
      timestamp: Date.now(),
      attachments: attachments
    };
    
    // Update state & persist (update title if new)
    const updatedSession = await sessionActions.addMessage(session.id, userMsg, true);
    if (!updatedSession) return;

    try {
      const mode = currentModeRef.current;
      
      // 3A. Image Generation Mode
      if (mode === AppMode.IMAGE) {
        const result = await generateImage(text);
        const aiMsg: Message = {
            id: uuidv4(),
            role: Role.MODEL,
            content: result.url,
            type: MessageType.IMAGE,
            timestamp: Date.now()
        };
        await sessionActions.addMessage(updatedSession.id, aiMsg);
      } 
      // 3B. Standard Chat/Reasoning Mode
      else {
        const aiMsgId = uuidv4();
        const placeholderMsg: Message = {
            id: aiMsgId,
            role: Role.MODEL,
            content: '',
            type: MessageType.TEXT,
            timestamp: Date.now()
        };
        
        // Add placeholder for streaming
        await sessionActions.addMessage(updatedSession.id, placeholderMsg);

        let lastUpdate = 0;
        
        // Call Gemini Service
        const fullResponseText = await streamChatResponse(
            updatedSession.messages, // Pass current history (service will append new msg)
            text, 
            attachments,
            (chunkText) => {
                const now = Date.now();
                // Throttle UI updates for performance
                if (now - lastUpdate > STREAMING_UPDATE_INTERVAL_MS) {
                    lastUpdate = now;
                    sessionActions.updateMessageContent(updatedSession.id, aiMsgId, chunkText, false);
                }
            },
            userName, 
            mode,
            abortControllerRef.current?.signal // Pass AbortSignal
        );

        // Finalize message with full text (saves to DB)
        sessionActions.updateMessageContent(updatedSession.id, aiMsgId, fullResponseText, true);
      }
    } catch (err: any) {
      // Ignore user-initiated aborts
      if (err.message === "Aborted by user") {
          console.log("Generation stopped by user");
          // Optionally add a small indicator that generation was stopped
          return;
      }

      console.error(err);
      const errorMessage = err.message || "Unknown error";
      setError(errorMessage);
      const errorMsg: Message = {
        id: uuidv4(),
        role: Role.SYSTEM,
        content: `**System Alert:** ${errorMessage}`,
        type: MessageType.ERROR,
        timestamp: Date.now()
      };
      await sessionActions.addMessage(updatedSession.id, errorMsg);
    } finally {
      setIsLoading(false);
      abortControllerRef.current = null;
    }
  }, [userName, sessionActions]);

  const handleRetry = useCallback(async (msgId: string) => {
      const session = sessionActions.getCurrentSession();
      if (!session) return;

      const targetIndex = session.messages.findIndex(m => m.id === msgId);
      if (targetIndex === -1) return;

      // Logic:
      // If we clicked Retry on an AI message, we want to find the User message immediately preceding it.
      // If we clicked Retry on an Error message (which is also Role.SYSTEM usually, but treated as error type), same logic.
      
      let userMsgIndex = -1;
      
      // Look backwards from the target message
      for (let i = targetIndex - 1; i >= 0; i--) {
          if (session.messages[i].role === Role.USER) {
              userMsgIndex = i;
              break;
          }
      }

      if (userMsgIndex === -1) return;

      const userMsg = session.messages[userMsgIndex];
      const text = userMsg.content;
      const attachments = userMsg.attachments || [];

      // Rewind history to just before the user message, so we "re-say" it
      const newMessages = session.messages.slice(0, userMsgIndex);
      
      await sessionActions.setSessionMessages(session.id, newMessages);
      
      // Re-trigger send
      setTimeout(() => {
          handleSendMessage(text, attachments);
      }, 50);

  }, [sessionActions, handleSendMessage]);

  const handleEditMessage = useCallback(async (msgId: string, newText: string) => {
      const session = sessionActions.getCurrentSession();
      if (!session) return;

      const targetIndex = session.messages.findIndex(m => m.id === msgId);
      if (targetIndex === -1) return;

      // Rewind history to just before THIS message
      const newMessages = session.messages.slice(0, targetIndex);
      
      // Get any existing attachments from the original message to preserve context
      const originalAttachments = session.messages[targetIndex].attachments || [];

      await sessionActions.setSessionMessages(session.id, newMessages);
      
      setTimeout(() => {
          handleSendMessage(newText, originalAttachments);
      }, 50);

  }, [sessionActions, handleSendMessage]);

  // --- Render ---

  if (authLoading) return <LoadingScreen status="Authenticating Protocol..." />;
  if (!user) return <LoginPage onLoginSuccess={() => {}} />;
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
            onLogout={handleLogout}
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
                                onRetry={handleRetry}
                                onEdit={handleEditMessage}
                                isStreaming={isLoading && isLast && msg.role === Role.MODEL}
                                onPreviewImage={handlePreviewImage}
                            />
                        );
                    })}

                    {/* Empty State */}
                    {!isLoading && currentSession?.messages.length === 1 && currentMode === AppMode.CHAT && (
                        <EmptyState userName={userName} onAction={(prompt) => handleSendMessage(prompt, [])} />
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
                    onSend={handleSendMessage} 
                    onStop={handleStopGeneration}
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

        {/* Settings Modal (Rendered from App to support Shortcut) */}
        {isSettingsOpen && (
            <Suspense fallback={null}>
                 {React.createElement(React.lazy(() => import('./components/SettingsModal')), {
                    isOpen: isSettingsOpen,
                    onClose: () => setIsSettingsOpen(false),
                    user: user,
                    onSignOut: handleLogout,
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

export default App;