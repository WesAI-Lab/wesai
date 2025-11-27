import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Menu, PanelLeft, Loader2, Sparkles, Code, PenTool, Image as ImageIcon } from 'lucide-react';
import Sidebar from './components/Sidebar';
import ChatMessage from './components/ChatMessage';
import InputArea from './components/InputArea';
import { LoginPage } from './LoginPage';
import { Session, Message, Role, MessageType, AppMode, Attachment } from './types';
import { loadSessions, saveSession, createNewSession, deleteSession, deleteAllSessions, updateSessionTitle } from './services/storageService';
import { streamChatResponse, generateImage } from './services/geminiService';
import { getSession, getSupabaseClient, signOut } from './services/supabaseService';
import { getInitialGreeting, STREAMING_UPDATE_INTERVAL_MS } from './constants';
import { v4 as uuidv4 } from 'uuid';

const App: React.FC = () => {
  // Auth State
  const [user, setUser] = useState<any>(null);
  const [authLoading, setAuthLoading] = useState(true);

  // App State
  const [sessions, setSessions] = useState<Session[]>([]);
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
  const [isInitializing, setIsInitializing] = useState(false); // Used for data loading
  
  // Theme State
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');
  
  // Avatar State
  const [userAvatar, setUserAvatar] = useState<string | null>(null);

  // Sidebar State
  const [sidebarOpen, setSidebarOpen] = useState(false); // Mobile
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true); // Desktop

  const [currentMode, setCurrentMode] = useState<AppMode>(AppMode.CHAT);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  const bottomRef = useRef<HTMLDivElement>(null);

  // Derived User Name
  const userName = useMemo(() => {
    if (!user) return 'Partner';
    return user.user_metadata?.full_name || user.email?.split('@')[0] || 'Partner';
  }, [user]);

  // Theme Initialization & Effect
  useEffect(() => {
    // Check localStorage or System Preference
    const savedTheme = localStorage.getItem('wesai_theme') as 'light' | 'dark' | null;
    const systemPrefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    
    if (savedTheme) {
        setTheme(savedTheme);
    } else if (systemPrefersDark) {
        setTheme('dark');
    } else {
        setTheme('light');
    }
    
    // Load Avatar
    const savedAvatar = localStorage.getItem('wesai_user_avatar');
    if (savedAvatar) {
        setUserAvatar(savedAvatar);
    }
  }, []);

  useEffect(() => {
    const root = window.document.documentElement;
    if (theme === 'dark') {
        root.classList.add('dark');
    } else {
        root.classList.remove('dark');
    }
    localStorage.setItem('wesai_theme', theme);
  }, [theme]);

  const toggleTheme = () => {
    setTheme(prev => prev === 'dark' ? 'light' : 'dark');
  };
  
  const handleUpdateAvatar = (newAvatar: string | null) => {
      setUserAvatar(newAvatar);
      if (newAvatar) {
          localStorage.setItem('wesai_user_avatar', newAvatar);
      } else {
          localStorage.removeItem('wesai_user_avatar');
      }
  };

  // 1. Auth Initialization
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

  // 2. Data Loading (Only when authenticated)
  useEffect(() => {
    if (!user) return;

    const initData = async () => {
      setIsInitializing(true);
      const loaded = await loadSessions();
      setSessions(loaded);
      
      if (loaded.length > 0) {
        setCurrentSessionId(loaded[0].id);
        // Map stored mode string to enum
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
        // Create initial session if none exist
        const newSession = createNewSession('chat');
        newSession.messages.push({
            id: uuidv4(),
            role: Role.MODEL,
            type: MessageType.TEXT,
            content: getInitialGreeting(userName),
            timestamp: Date.now()
        });
        setSessions([newSession]);
        setCurrentSessionId(newSession.id);
        saveSession(newSession); // Background save
      }
      setIsInitializing(false);
    };
    initData();
  }, [user]);

  // Memoize current session
  const currentSession = useMemo(() => 
    sessions.find(s => s.id === currentSessionId), 
  [sessions, currentSessionId]);

  // Auto-scroll
  useEffect(() => {
    if (!currentSession) return;
    const id = requestAnimationFrame(() => {
        bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    });
    return () => cancelAnimationFrame(id);
  }, [currentSessionId, sessions, isLoading]);

  const handleLogout = async () => {
    await signOut();
    // State reset handled by onAuthStateChange
  };

  const handleNewSession = async () => {
    let modeStr: 'chat' | 'image' | 'video' | 'thinking' | 'search' | 'fast' = 'chat';
    if (currentMode === AppMode.IMAGE) modeStr = 'image';
    if (currentMode === AppMode.VIDEO) modeStr = 'video';
    if (currentMode === AppMode.THINKING) modeStr = 'thinking';
    if (currentMode === AppMode.SEARCH) modeStr = 'search';
    if (currentMode === AppMode.FAST) modeStr = 'fast';

    const newSession = createNewSession(modeStr);
    
    // Add initial greeting for Chat/Video/Thinking/Search modes
    if (['chat', 'video', 'thinking', 'search', 'fast'].includes(modeStr)) {
        newSession.messages.push({
            id: uuidv4(),
            role: Role.MODEL,
            type: MessageType.TEXT,
            content: getInitialGreeting(userName),
            timestamp: Date.now()
        });
    }
    
    setSessions(prev => [newSession, ...prev]);
    setCurrentSessionId(newSession.id);
    if (window.innerWidth < 768) setSidebarOpen(false);
    await saveSession(newSession);
  };

  const handleSelectSession = (id: string) => {
    setCurrentSessionId(id);
    const session = sessions.find(s => s.id === id);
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
  };

  const handleDeleteSession = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const newSessions = sessions.filter(s => s.id !== id);
    setSessions(newSessions);
    
    if (currentSessionId === id) {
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
         saveSession(defaultSession);
      }
    }
    await deleteSession(id);
  };

  const handleUpdateSessionTitle = async (id: string, newTitle: string) => {
      const session = sessions.find(s => s.id === id);
      if (!session || !newTitle.trim()) return;

      const updatedSession = { ...session, title: newTitle.trim() };
      
      // Update local state immediately for responsiveness
      setSessions(prev => prev.map(s => s.id === id ? updatedSession : s));
      
      // Persist to Supabase
      await updateSessionTitle(id, newTitle.trim(), session);
  };

  const handleClearAllHistory = async () => {
      setSessions([]);
      setCurrentSessionId(null);
      await deleteAllSessions();
      // Re-initiate a fresh session after clear
      handleNewSession();
  };

  const handleModeChange = (mode: AppMode) => {
    setCurrentMode(mode);
    const session = currentSession;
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
  };

  const toggleSidebar = () => {
    if (window.innerWidth < 768) {
      setSidebarOpen(prev => !prev);
    } else {
      setDesktopSidebarOpen(prev => !prev);
    }
  };

  const handleSendMessage = async (text: string, attachments: Attachment[]) => {
    const session = currentSession;
    if (!session) return;

    setError(null);
    setIsLoading(true);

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
        let defaultTitle = 'New Chat';
        if (currentMode === AppMode.IMAGE) defaultTitle = 'Image Generation';
        if (currentMode === AppMode.VIDEO) defaultTitle = 'Video Analysis';
        if (currentMode === AppMode.THINKING) defaultTitle = 'Deep Reasoning';
        if (currentMode === AppMode.SEARCH) defaultTitle = 'Web Search';
        if (currentMode === AppMode.FAST) defaultTitle = 'Fast Chat';
        const title = text.length > 30 ? text.substring(0, 30) + '...' : text || defaultTitle;
        updatedSession.title = title;
    }

    setSessions(prev => prev.map(s => s.id === session.id ? updatedSession : s));
    saveSession(updatedSession).catch(err => console.error("Background sync failed", err));

    try {
      if (currentMode === AppMode.IMAGE) {
        const prompt = text;
        const result = await generateImage(prompt);
        const aiMsg: Message = {
            id: uuidv4(),
            role: Role.MODEL,
            content: result.url,
            type: MessageType.IMAGE,
            timestamp: Date.now()
        };
        updatedSession = {
            ...updatedSession,
            messages: [...updatedSession.messages, aiMsg]
        };
        setSessions(prev => prev.map(s => s.id === session.id ? updatedSession : s));
        await saveSession(updatedSession);
      } else {
        const aiMsgId = uuidv4();
        const placeholderMsg: Message = {
            id: aiMsgId,
            role: Role.MODEL,
            content: '',
            type: MessageType.TEXT,
            timestamp: Date.now()
        };
        updatedSession = {
            ...updatedSession,
            messages: [...updatedSession.messages, placeholderMsg]
        };
        setSessions(prev => prev.map(s => s.id === session.id ? updatedSession : s));

        let lastUpdate = 0;
        const fullResponseText = await streamChatResponse(
            session.messages, 
            text, 
            attachments,
            (chunkText) => {
                const now = Date.now();
                if (now - lastUpdate > STREAMING_UPDATE_INTERVAL_MS) {
                    lastUpdate = now;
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
            userName, // Pass user name to Gemini
            currentMode // Pass current mode (Thinking/Chat/Video/Search/Fast)
        );

        const finalSession = {
            ...updatedSession,
             messages: updatedSession.messages.map(m => 
                m.id === aiMsgId ? { ...m, content: fullResponseText } : m
             )
        };
        setSessions(prev => prev.map(s => s.id === session.id ? finalSession : s));
        await saveSession(finalSession);
      }
    } catch (err: any) {
      console.error(err);
      let errorMessage = err.message || "Unknown error occurred.";
      if (errorMessage.startsWith("Error: ")) errorMessage = errorMessage.substring(7);
      if (errorMessage.includes('{"error":')) errorMessage = "Service Temporarily Unavailable";
      setError(errorMessage);
      
      const errorMsg: Message = {
        id: uuidv4(),
        role: Role.SYSTEM,
        content: `**System Alert:** ${errorMessage}`,
        type: MessageType.ERROR,
        timestamp: Date.now()
      };
      const errorSession = {
        ...updatedSession,
        messages: [...updatedSession.messages, errorMsg]
      };
      setSessions(prev => prev.map(s => s.id === session.id ? errorSession : s));
      await saveSession(errorSession);
    } finally {
      setIsLoading(false);
    }
  };

  // Render Logic
  if (authLoading) {
    return (
        <div className="flex h-[100dvh] w-full items-center justify-center bg-background text-zinc-500 gap-3">
            <Loader2 className="animate-spin text-primary" size={24} />
        </div>
    );
  }

  if (!user) {
    return <LoginPage onLoginSuccess={() => {}} />;
  }

  if (isInitializing) {
    return (
        <div className="flex h-[100dvh] w-full items-center justify-center bg-background text-zinc-500 gap-3">
            <Loader2 className="animate-spin text-primary" size={24} />
            <span className="font-medium">Initializing WesAI...</span>
        </div>
    );
  }

  // Quick Action Cards Data
  const quickActions = [
    { label: "Brainstorm Strategy", icon: Sparkles, prompt: "I need to brainstorm a strategy for a new SaaS product. Help me outline the core value proposition and target audience." },
    { label: "Analyze Code", icon: Code, prompt: "Review this code snippet for potential bugs, optimization opportunities, and security vulnerabilities." },
    { label: "Draft Content", icon: PenTool, prompt: "Draft a professional email to a client explaining a delay in the project timeline, emphasizing quality assurance." },
    { label: "Generate Image", icon: ImageIcon, prompt: "Create a high-fidelity image of a futuristic workspace with neon accents." }
  ];

  return (
    <div className="flex h-[100dvh] bg-background text-zinc-800 dark:text-zinc-200 overflow-hidden font-sans transition-colors duration-300">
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
      />

      <div className="flex-1 flex flex-col h-full relative min-w-0 transition-all duration-300">
        <div className="flex items-center p-4 border-b border-black/5 dark:border-white/5 bg-surface/80 backdrop-blur z-10 shrink-0 transition-colors duration-300">
          <button 
            onClick={toggleSidebar} 
            className="p-2 hover:bg-black/5 dark:hover:bg-white/10 rounded-lg text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white transition-colors"
            aria-label="Toggle sidebar"
          >
            {window.innerWidth < 768 ? <Menu size={24} /> : <PanelLeft size={24} />}
          </button>
          <span className="ml-3 font-semibold text-zinc-900 dark:text-white truncate">
            {currentSession?.title || "WesAI"}
          </span>
        </div>

        <div className="flex-1 overflow-y-auto custom-scrollbar relative">
          <div className="pb-4">
             {currentSession?.messages.map((msg) => (
               <ChatMessage 
                  key={msg.id} 
                  message={msg} 
                  userName={userName} 
                  userAvatar={userAvatar}
                />
             ))}
             
             {/* Quick Actions (Empty State) */}
             {!isLoading && currentSession?.messages.length === 1 && currentMode === AppMode.CHAT && (
                <div className="max-w-4xl mx-auto px-4 mt-8 animate-fade-in-up">
                    <h3 className="text-xs font-semibold text-zinc-500 mb-4 uppercase tracking-wider pl-1">Quick Actions</h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {quickActions.map((action, idx) => (
                            <button
                                key={idx}
                                onClick={() => handleSendMessage(action.prompt, [])}
                                className="flex items-center gap-4 p-4 rounded-xl bg-white dark:bg-white/5 border border-zinc-200 dark:border-white/5 hover:border-primary/50 dark:hover:border-primary/30 hover:shadow-lg dark:hover:bg-white/10 transition-all text-left group"
                            >
                                <div className="p-2.5 rounded-lg bg-zinc-100 dark:bg-black/20 text-zinc-500 dark:text-zinc-400 group-hover:text-primary transition-colors">
                                    <action.icon size={20} />
                                </div>
                                <div>
                                    <div className="font-medium text-zinc-900 dark:text-zinc-200 group-hover:text-primary dark:group-hover:text-white text-sm">{action.label}</div>
                                    <div className="text-xs text-zinc-500 dark:text-zinc-500 truncate max-w-[200px] mt-0.5">{action.prompt}</div>
                                </div>
                            </button>
                        ))}
                    </div>
                </div>
             )}

             {/* Neural Loading State */}
             {isLoading && currentSession?.messages[currentSession.messages.length-1]?.role === Role.USER && (
                <div className="p-4 md:p-6 animate-pulse">
                    <div className="flex gap-4 max-w-4xl mx-auto w-full">
                         {/* Avatar Skeleton */}
                        <div className="w-8 h-8 rounded-lg bg-black/5 dark:bg-white/5 flex-shrink-0" />
                        
                         {/* Text Skeleton */}
                        <div className="flex-1 space-y-3 pt-1">
                            <div className="h-2.5 bg-black/10 dark:bg-white/10 rounded w-1/4" />
                            <div className="space-y-2 pt-2">
                                <div className="h-2 bg-black/5 dark:bg-white/5 rounded w-3/4" />
                                <div className="h-2 bg-black/5 dark:bg-white/5 rounded w-5/6" />
                                <div className="h-2 bg-black/5 dark:bg-white/5 rounded w-2/3" />
                            </div>
                        </div>
                    </div>
                </div>
             )}
             {error && (
                 <div className="mx-auto max-w-4xl p-4 mt-4 bg-red-100 dark:bg-red-900/10 border border-red-200 dark:border-red-900/30 rounded-lg text-red-600 dark:text-red-400 text-sm flex items-center gap-3">
                     <div className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
                     {error}
                 </div>
             )}
             <div ref={bottomRef} />
          </div>
        </div>

        <InputArea 
            onSend={handleSendMessage} 
            isLoading={isLoading} 
            mode={currentMode}
            onSetMode={handleModeChange}
        />
      </div>
    </div>
  );
};

export default App;