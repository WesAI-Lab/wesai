import React, { useState, useEffect, useRef, useMemo, Suspense, useCallback } from 'react';
import { Menu, PanelLeft, Loader2, Sparkles, Code, PenTool, Image as ImageIcon } from 'lucide-react';
import ChatMessage from './components/ChatMessage';
import LoadingScreen from './components/LoadingScreen';
import ErrorBoundary from './components/ErrorBoundary';
import { LoginPage } from './LoginPage';
import { Session, Message, Role, MessageType, AppMode, Attachment } from './types';
import { loadSessions, saveSession, createNewSession, deleteSession, deleteAllSessions, updateSessionTitle } from './services/storageService';
import { streamChatResponse, generateImage } from './services/geminiService';
import { getSession, getSupabaseClient, signOut } from './services/supabaseService';
import { getInitialGreeting, STREAMING_UPDATE_INTERVAL_MS } from './constants';
import { v4 as uuidv4 } from 'uuid';
import clsx from 'clsx';

// Lazy Load heavy components for better initial boot performance
const Sidebar = React.lazy(() => import('./components/Sidebar'));
const InputArea = React.lazy(() => import('./components/InputArea'));
const WelcomeTour = React.lazy(() => import('./components/WelcomeTour'));

const App: React.FC = () => {
  // Auth State
  const [user, setUser] = useState<any>(null);
  const [authLoading, setAuthLoading] = useState(true);

  // App State
  const [sessions, setSessions] = useState<Session[]>([]);
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
  const [isInitializing, setIsInitializing] = useState(false);
  const [loadingStatus, setLoadingStatus] = useState("Decrypting Codex History...");
  
  // Theme State
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');
  const [userAvatar, setUserAvatar] = useState<string | null>(null);

  // Sidebar State
  const [sidebarOpen, setSidebarOpen] = useState(false); // Mobile
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true); // Desktop

  const [currentMode, setCurrentMode] = useState<AppMode>(AppMode.CHAT);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  // Tour State
  const [isTourOpen, setIsTourOpen] = useState(false);
  
  // Scroll & Layout Refs
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const isAtBottomRef = useRef(true); // Track if user is at the bottom
  
  // Refs for stable callbacks (Optimization)
  // These refs hold the latest state values so callbacks don't need to be recreated on every render
  const sessionsRef = useRef(sessions);
  const currentSessionIdRef = useRef(currentSessionId);
  const currentModeRef = useRef(currentMode);
  const userRef = useRef(user);

  // Sync refs with state
  useEffect(() => {
    sessionsRef.current = sessions;
    currentSessionIdRef.current = currentSessionId;
    currentModeRef.current = currentMode;
    userRef.current = user;
  }, [sessions, currentSessionId, currentMode, user]);
  
  // Gesture State
  const touchStartRef = useRef<number | null>(null);
  const touchEndRef = useRef<number | null>(null);

  const userName = useMemo(() => {
    if (!user) return 'Partner';
    return user.user_metadata?.full_name || user.email?.split('@')[0] || 'Partner';
  }, [user]);

  // Handle Online/Offline "Back to Online" Event
  useEffect(() => {
    const handleOnline = () => {
        console.log("Network connection restored - Background sync active.");
    };

    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, []);

  // Theme Init
  useEffect(() => {
    const savedTheme = localStorage.getItem('wesai_theme') as 'light' | 'dark' | null;
    const systemPrefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    if (savedTheme) setTheme(savedTheme);
    else if (systemPrefersDark) setTheme('dark');
    else setTheme('light');
    
    const savedAvatar = localStorage.getItem('wesai_user_avatar');
    if (savedAvatar) setUserAvatar(savedAvatar);
  }, []);

  useEffect(() => {
    const root = window.document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    localStorage.setItem('wesai_theme', theme);
  }, [theme]);

  // Callbacks wrapped in useCallback
  const toggleTheme = useCallback(() => setTheme(prev => prev === 'dark' ? 'light' : 'dark'), []);
  
  const handleUpdateAvatar = useCallback((newAvatar: string | null) => {
      setUserAvatar(newAvatar);
      if (newAvatar) localStorage.setItem('wesai_user_avatar', newAvatar);
      else localStorage.removeItem('wesai_user_avatar');
  }, []);

  // Auth Init
  useEffect(() => {
    const initAuth = async () => {
      try {
        const session = await getSession();
        setUser(session?.user ?? null);
      } catch (e) {
        console.error("Auth check failed", e);
      } finally {
        setAuthLoading(false);
      }
    };
    initAuth();

    const { data: { subscription } } = getSupabaseClient().auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      if (!session) {
        setSessions([]);
        setCurrentSessionId(null);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  // Data Loading
  useEffect(() => {
    if (!user) return;

    const initData = async () => {
      setIsInitializing(true);
      setLoadingStatus("Syncing Database...");
      const loaded = await loadSessions();
      setSessions(loaded);
      
      if (loaded.length > 0) {
        setCurrentSessionId(loaded[0].id);
        const modeMap: Record<string, AppMode> = {
            'chat': AppMode.CHAT,
            'image': AppMode.IMAGE,
            'video': AppMode.VIDEO,
            'thinking': AppMode.THINKING,
            'search': AppMode.SEARCH,
            'fast': AppMode.FAST
        };
        const loadedMode = modeMap[loaded[0].mode] || AppMode.CHAT;
        setCurrentMode(loadedMode);
      } else {
        const newSession = createNewSession('chat');
        // Initial Greeting
        newSession.messages.push({
            id: uuidv4(),
            role: Role.MODEL,
            type: MessageType.TEXT,
            content: getInitialGreeting(userName),
            timestamp: Date.now()
        });
        setSessions([newSession]);
        setCurrentSessionId(newSession.id);
        saveSession(newSession, user.id);
      }
      setIsInitializing(false);

      // Check for Tour
      const tourCompleted = localStorage.getItem('wesai_tour_completed');
      if (!tourCompleted) {
        setTimeout(() => setIsTourOpen(true), 1000);
      }
    };
    initData();
  }, [user?.id, userName]);

  const currentSession = useMemo(() => sessions.find(s => s.id === currentSessionId), [sessions, currentSessionId]);

  // Smart Autoscroll Logic
  const handleScroll = () => {
      if (!scrollContainerRef.current) return;
      const { scrollTop, scrollHeight, clientHeight } = scrollContainerRef.current;
      const distanceToBottom = scrollHeight - scrollTop - clientHeight;
      isAtBottomRef.current = distanceToBottom < 100;
  };

  // Scroll Effect
  useEffect(() => {
    if (!currentSession) return;
    const lastMsg = currentSession.messages[currentSession.messages.length - 1];
    const isUserMessage = lastMsg?.role === Role.USER;

    if (isAtBottomRef.current || isUserMessage) {
        const id = requestAnimationFrame(() => {
            bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
        });
        return () => cancelAnimationFrame(id);
    }
  }, [currentSessionId, sessions, isLoading]); // Keep dependencies as is for scroll behavior

  // Optimized Handlers using Refs to ensure stability
  const handleLogout = useCallback(async () => {
    await signOut();
  }, []);

  const handleNewSession = useCallback(async () => {
    // Access latest mode from ref
    let modeStr = 'chat';
    if (currentModeRef.current === AppMode.IMAGE) modeStr = 'image';
    if (currentModeRef.current === AppMode.VIDEO) modeStr = 'video';
    if (currentModeRef.current === AppMode.THINKING) modeStr = 'thinking';
    if (currentModeRef.current === AppMode.SEARCH) modeStr = 'search';
    if (currentModeRef.current === AppMode.FAST) modeStr = 'fast';

    const newSession = createNewSession(modeStr as any);
    newSession.messages.push({
        id: uuidv4(),
        role: Role.MODEL,
        type: MessageType.TEXT,
        content: getInitialGreeting(userName),
        timestamp: Date.now()
    });
    
    setSessions(prev => [newSession, ...prev]);
    setCurrentSessionId(newSession.id);
    if (window.innerWidth < 768) setSidebarOpen(false);
    await saveSession(newSession, userRef.current?.id);
  }, [userName]);

  const handleSelectSession = useCallback((id: string) => {
    setCurrentSessionId(id);
    // Logic to sync mode from session - read from REF
    const session = sessionsRef.current.find(s => s.id === id);
    if (session) {
        const modeMap: Record<string, AppMode> = {
            'chat': AppMode.CHAT,
            'image': AppMode.IMAGE,
            'video': AppMode.VIDEO,
            'thinking': AppMode.THINKING,
            'search': AppMode.SEARCH,
            'fast': AppMode.FAST
        };
        setCurrentMode(modeMap[session.mode] || AppMode.CHAT);
    }
    if (window.innerWidth < 768) setSidebarOpen(false);
    isAtBottomRef.current = true;
  }, []);

  const handleDeleteSession = useCallback(async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    // Functional update for sessions to avoid dependency
    setSessions(prev => {
        const newSessions = prev.filter(s => s.id !== id);
        return newSessions;
    });

    const currentSessions = sessionsRef.current;
    const newSessions = currentSessions.filter(s => s.id !== id);
    
    if (currentSessionIdRef.current === id) {
      if (newSessions.length > 0) {
        setCurrentSessionId(newSessions[0].id);
        const modeMap: Record<string, AppMode> = {
            'chat': AppMode.CHAT,
            'image': AppMode.IMAGE,
            'video': AppMode.VIDEO,
            'thinking': AppMode.THINKING,
            'search': AppMode.SEARCH,
            'fast': AppMode.FAST
        };
        setCurrentMode(modeMap[newSessions[0].mode] || AppMode.CHAT);
      } else {
         const defaultSession = createNewSession('chat');
         defaultSession.messages.push({
             id: uuidv4(),
             role: Role.MODEL,
             type: MessageType.TEXT,
             content: getInitialGreeting(userName),
             timestamp: Date.now()
         });
         setSessions([defaultSession]);
         setCurrentSessionId(defaultSession.id);
         saveSession(defaultSession, userRef.current?.id);
      }
    }
    await deleteSession(id);
  }, [userName]);

  const handleUpdateSessionTitle = useCallback(async (id: string, newTitle: string) => {
      // Find session in ref
      const session = sessionsRef.current.find(s => s.id === id);
      if (!session || !newTitle.trim()) return;
      const updatedSession = { ...session, title: newTitle.trim() };
      
      setSessions(prev => prev.map(s => s.id === id ? updatedSession : s));
      await updateSessionTitle(id, newTitle.trim(), session, userRef.current?.id);
  }, []);

  const handleClearAllHistory = useCallback(async () => {
      setSessions([]);
      setCurrentSessionId(null);
      await deleteAllSessions();
      // Trigger new session
      handleNewSession();
  }, [handleNewSession]);

  const handleModeChange = useCallback((mode: AppMode) => {
    setCurrentMode(mode);
    const session = sessionsRef.current.find(s => s.id === currentSessionIdRef.current);
    const isEmpty = session && session.messages.length <= 1;
    let sessionModeStr = 'chat';
    if (mode === AppMode.IMAGE) sessionModeStr = 'image';
    if (mode === AppMode.VIDEO) sessionModeStr = 'video';
    if (mode === AppMode.THINKING) sessionModeStr = 'thinking';
    if (mode === AppMode.SEARCH) sessionModeStr = 'search';
    if (mode === AppMode.FAST) sessionModeStr = 'fast';

    if (!isEmpty || session?.mode !== sessionModeStr) {
        handleNewSession();
    }
  }, [handleNewSession]);

  const toggleSidebar = useCallback(() => {
    if (window.innerWidth < 768) setSidebarOpen(prev => !prev);
    else setDesktopSidebarOpen(prev => !prev);
  }, []);

  const handleTourComplete = useCallback(() => {
      setIsTourOpen(false);
      localStorage.setItem('wesai_tour_completed', 'true');
  }, []);

  const handleRestartTour = useCallback(() => {
      if (window.innerWidth >= 768) {
          setDesktopSidebarOpen(true);
      }
      setIsTourOpen(true);
  }, []);

  const handleSendMessage = useCallback(async (text: string, attachments: Attachment[]) => {
    const session = sessionsRef.current.find(s => s.id === currentSessionIdRef.current);
    if (!session) return;

    setError(null);
    setIsLoading(true);
    isAtBottomRef.current = true;

    const userMsg: Message = {
      id: uuidv4(),
      role: Role.USER,
      content: text,
      type: MessageType.TEXT,
      timestamp: Date.now(),
      attachments: attachments
    };

    let updatedSession = {
      ...session,
      messages: [...session.messages, userMsg],
      updatedAt: Date.now()
    };
    
    if (session.messages.length <= 1) {
        const title = text.length > 30 ? text.substring(0, 30) + '...' : text || 'New Chat';
        updatedSession.title = title;
    }

    setSessions(prev => prev.map(s => s.id === session.id ? updatedSession : s));
    saveSession(updatedSession, userRef.current?.id);

    try {
      const mode = currentModeRef.current;
      if (mode === AppMode.IMAGE) {
        const result = await generateImage(text);
        const aiMsg: Message = {
            id: uuidv4(),
            role: Role.MODEL,
            content: result.url,
            type: MessageType.IMAGE,
            timestamp: Date.now()
        };
        updatedSession = { ...updatedSession, messages: [...updatedSession.messages, aiMsg] };
        setSessions(prev => prev.map(s => s.id === session.id ? updatedSession : s));
        await saveSession(updatedSession, userRef.current?.id);
      } else {
        const aiMsgId = uuidv4();
        const placeholderMsg: Message = {
            id: aiMsgId,
            role: Role.MODEL,
            content: '',
            type: MessageType.TEXT,
            timestamp: Date.now()
        };
        updatedSession = { ...updatedSession, messages: [...updatedSession.messages, placeholderMsg] };
        setSessions(prev => prev.map(s => s.id === session.id ? updatedSession : s));

        let lastUpdate = 0;
        const fullResponseText = await streamChatResponse(
            session.messages, // Pass history (Gemini service appends new message internally)
            text, 
            attachments,
            (chunkText) => {
                const now = Date.now();
                if (now - lastUpdate > STREAMING_UPDATE_INTERVAL_MS) {
                    lastUpdate = now;
                    // Functional update is crucial here
                    setSessions(currentSessions => {
                        return currentSessions.map(s => {
                            if (s.id === session.id) {
                                const msgs = [...s.messages];
                                const lastIndex = msgs.length - 1;
                                if (msgs[lastIndex].id === aiMsgId) {
                                    msgs[lastIndex] = { ...msgs[lastIndex], content: chunkText };
                                    return { ...s, messages: msgs };
                                }
                            }
                            return s;
                        });
                    });
                }
            },
            userName, 
            mode
        );

        const finalSession = {
            ...updatedSession,
             messages: updatedSession.messages.map(m => 
                m.id === aiMsgId ? { ...m, content: fullResponseText } : m
             )
        };
        setSessions(prev => prev.map(s => s.id === session.id ? finalSession : s));
        await saveSession(finalSession, userRef.current?.id);
      }
    } catch (err: any) {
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
      const errorSession = { ...updatedSession, messages: [...updatedSession.messages, errorMsg] };
      setSessions(prev => prev.map(s => s.id === session.id ? errorSession : s));
      await saveSession(errorSession, userRef.current?.id);
    } finally {
      setIsLoading(false);
    }
  }, [userName]); // Only userName as dependency

  const handleRetry = useCallback(async (errorMsgId: string) => {
      const session = sessionsRef.current.find(s => s.id === currentSessionIdRef.current);
      if (!session) return;

      const errorIndex = session.messages.findIndex(m => m.id === errorMsgId);
      if (errorIndex === -1) return;

      // Find the last user message index before the error
      let userMsgIndex = -1;
      for (let i = errorIndex - 1; i >= 0; i--) {
          if (session.messages[i].role === Role.USER) {
              userMsgIndex = i;
              break;
          }
      }

      if (userMsgIndex === -1) return;

      const userMsg = session.messages[userMsgIndex];
      const text = userMsg.content;
      const attachments = userMsg.attachments || [];

      // Create new message history excluding the failed attempt
      // We keep everything UP TO the user message, but remove the user message itself 
      // because handleSendMessage adds it back.
      const newMessages = session.messages.slice(0, userMsgIndex);
      
      const updatedSession = { ...session, messages: newMessages };
      
      // Update state and DB
      setSessions(prev => prev.map(s => s.id === session.id ? updatedSession : s));
      await saveSession(updatedSession, userRef.current?.id);
      
      // Call handleSendMessage after a brief delay to allow state and refs to update
      setTimeout(() => {
          handleSendMessage(text, attachments);
      }, 50);

  }, [handleSendMessage]);

  // --- Mobile Gesture Handlers ---
  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartRef.current = e.targetTouches[0].clientX;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    touchEndRef.current = e.targetTouches[0].clientX;
  };

  const handleTouchEnd = () => {
    if (!touchStartRef.current || !touchEndRef.current) return;
    
    const distance = touchStartRef.current - touchEndRef.current;
    const isLeftSwipe = distance > 50;
    const isRightSwipe = distance < -50;
    
    if (isRightSwipe && touchStartRef.current < 50 && !sidebarOpen) {
        setSidebarOpen(true);
    }
    
    if (isLeftSwipe && sidebarOpen) {
        setSidebarOpen(false);
    }

    touchStartRef.current = null;
    touchEndRef.current = null;
  };

  if (authLoading) return <LoadingScreen status="Authenticating Protocol..." />;
  if (!user) return <LoginPage onLoginSuccess={() => {}} />;
  if (isInitializing) return <LoadingScreen status={loadingStatus} />;

  // Memoized Quick Actions
  const quickActions = [
    { label: "Brainstorm", icon: Sparkles, prompt: "Brainstorm strategy for...", color: "text-amber-500", bg: "bg-amber-500/10" },
    { label: "Code Review", icon: Code, prompt: "Review this code for bugs...", color: "text-blue-500", bg: "bg-blue-500/10" },
    { label: "Drafting", icon: PenTool, prompt: "Draft a professional email...", color: "text-emerald-500", bg: "bg-emerald-500/10" },
    { label: "Generate Image", icon: ImageIcon, prompt: "Generate an image of...", color: "text-purple-500", bg: "bg-purple-500/10" }
  ];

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
            onClearAllHistory={handleClearAllHistory}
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
            onRestartTour={handleRestartTour}
        />
        
        {/* Mobile Sidebar Backdrop Overlay */}
        {sidebarOpen && (
            <div 
                className="fixed inset-0 bg-black/50 z-30 md:hidden backdrop-blur-sm animate-in fade-in duration-200"
                onClick={() => setSidebarOpen(false)}
                aria-hidden="true"
            />
        )}

        <div className="flex-1 flex flex-col h-full relative min-w-0 transition-all duration-300">
            
            {/* Floating Sidebar Toggle (Only Visible when Desktop Sidebar is CLOSED) */}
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

            {/* Main Content Area - Smart Scrolling Container */}
            <div 
                ref={scrollContainerRef}
                onScroll={handleScroll}
                className="flex-1 overflow-y-auto custom-scrollbar relative flex flex-col items-center"
            >
                <div className="w-full max-w-3xl flex-1 flex flex-col px-2">
                    {/* Spacer for top */}
                    <div className="h-12" />

                    {currentSession?.messages.map((msg) => (
                        <ChatMessage 
                            key={msg.id} 
                            message={msg} 
                            userName={userName} 
                            userAvatar={userAvatar}
                            onRetry={handleRetry}
                        />
                    ))}

                    {/* Empty State / Quick Actions */}
                    {!isLoading && currentSession?.messages.length === 1 && currentMode === AppMode.CHAT && (
                        <div className="flex-1 flex flex-col items-center justify-center p-6 opacity-0 animate-fade-in-up" style={{ animationDelay: '0.2s' }}>
                            <div className="mb-8 p-6 bg-zinc-50 dark:bg-white/5 rounded-full border border-zinc-200 dark:border-white/10 shadow-sm">
                                <Sparkles size={32} className="text-zinc-400 dark:text-zinc-500" />
                            </div>
                            <h2 className="text-2xl font-semibold mb-2 text-zinc-900 dark:text-white">Ready to build, {userName.split(' ')[0]}.</h2>
                            <p className="text-zinc-500 dark:text-zinc-400 mb-8">Select a starting point or just start typing.</p>
                            
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full max-w-xl">
                                {quickActions.map((action, idx) => (
                                    <button
                                        key={idx}
                                        onClick={() => handleSendMessage(action.prompt, [])}
                                        className="group p-4 rounded-xl border border-zinc-200 dark:border-white/10 hover:border-zinc-300 dark:hover:border-white/20 bg-white dark:bg-zinc-900/50 hover:bg-zinc-50 dark:hover:bg-white/5 text-left transition-all duration-200 hover:-translate-y-0.5 shadow-sm hover:shadow-md"
                                    >
                                        <div className={clsx("w-8 h-8 rounded-lg flex items-center justify-center mb-3 transition-colors", action.bg, action.color)}>
                                            <action.icon size={18} />
                                        </div>
                                        <div className="font-medium text-sm text-zinc-900 dark:text-zinc-200">{action.label}</div>
                                        <div className="text-xs text-zinc-500 dark:text-zinc-500 mt-1 line-clamp-1 opacity-80 group-hover:opacity-100">{action.prompt}</div>
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Loading Indicator */}
                    {isLoading && currentSession?.messages[currentSession.messages.length-1]?.role === Role.USER && (
                        <div className="p-6 flex justify-center">
                            <Loader2 className="animate-spin text-zinc-400" />
                        </div>
                    )}
                    
                    {/* Error Banner */}
                    {error && (
                        <div className="mx-4 p-3 bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-300 rounded-lg text-sm text-center my-4 animate-in fade-in slide-in-from-bottom-2">
                            {error}
                        </div>
                    )}

                    <div ref={bottomRef} className="h-4" />
                </div>
            </div>

            {/* Floating Input Area */}
            <div className="w-full bg-gradient-to-t from-white dark:from-[#212121] via-white/80 dark:via-[#212121]/80 to-transparent pt-10">
                <InputArea 
                    onSend={handleSendMessage} 
                    isLoading={isLoading} 
                    mode={currentMode}
                    onSetMode={handleModeChange}
                />
            </div>
        </div>

        {/* Welcome Tour Overlay */}
        <WelcomeTour 
            isOpen={isTourOpen} 
            onComplete={handleTourComplete} 
        />
      </Suspense>
      </ErrorBoundary>
    </div>
  );
};

export default App;