import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Menu, PanelLeft, Loader2, ArrowDown } from 'lucide-react';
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
import clsx from 'clsx';

const App: React.FC = () => {
  // Auth State
  const [user, setUser] = useState<any>(null);
  const [authLoading, setAuthLoading] = useState(true);

  // App State
  const [sessions, setSessions] = useState<Session[]>([]);
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
  const [isInitializing, setIsInitializing] = useState(false); // Used for data loading
  
  // Sidebar State
  const [sidebarOpen, setSidebarOpen] = useState(false); // Mobile
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true); // Desktop

  const [currentMode, setCurrentMode] = useState<AppMode>(AppMode.CHAT);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  const bottomRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [showScrollButton, setShowScrollButton] = useState(false);

  // Derived User Name
  const userName = useMemo(() => {
    if (!user) return 'Partner';
    return user.user_metadata?.full_name || user.email?.split('@')[0] || 'Partner';
  }, [user]);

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
            'video': AppMode.VIDEO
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

  // Auto-scroll logic
  const scrollToBottom = (behavior: ScrollBehavior = 'smooth') => {
      bottomRef.current?.scrollIntoView({ behavior });
  };

  useEffect(() => {
    if (!currentSession) return;
    // Only auto-scroll if we are already near the bottom or if it's a new message
    // For now, we simple auto-scroll on new tokens if the user hasn't scrolled up far
    const id = requestAnimationFrame(() => {
        scrollToBottom();
    });
    return () => cancelAnimationFrame(id);
  }, [currentSessionId, sessions.length, isLoading]); // Trigger on message count change or loading start

  // Scroll Event Handler
  const handleScroll = () => {
      if (scrollContainerRef.current) {
          const { scrollTop, scrollHeight, clientHeight } = scrollContainerRef.current;
          const isNearBottom = scrollHeight - scrollTop - clientHeight < 200;
          setShowScrollButton(!isNearBottom);
      }
  };

  const handleLogout = async () => {
    await signOut();
    // State reset handled by onAuthStateChange
  };

  const handleNewSession = async () => {
    let modeStr: 'chat' | 'image' | 'video' = 'chat';
    if (currentMode === AppMode.IMAGE) modeStr = 'image';
    if (currentMode === AppMode.VIDEO) modeStr = 'video';

    const newSession = createNewSession(modeStr);
    
    if (modeStr === 'chat' || modeStr === 'video') {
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
            'video': AppMode.VIDEO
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
            'video': AppMode.VIDEO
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
            userName // Pass user name to Gemini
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
        <div className="flex h-screen w-full items-center justify-center bg-background text-gray-500 gap-3">
            <Loader2 className="animate-spin text-primary" size={24} />
        </div>
    );
  }

  if (!user) {
    return <LoginPage onLoginSuccess={() => {}} />;
  }

  if (isInitializing) {
    return (
        <div className="flex h-screen w-full items-center justify-center bg-background text-gray-500 gap-3">
            <Loader2 className="animate-spin text-primary" size={24} />
            <span className="font-medium">Initializing WesAI...</span>
        </div>
    );
  }

  return (
    <div className="flex h-screen bg-background text-gray-200 overflow-hidden font-sans">
      <Sidebar 
        sessions={sessions}
        currentSessionId={currentSessionId}
        onSelectSession={handleSelectSession}
        onDeleteSession={handleDeleteSession}
        onNewSession={handleNewSession}
        onSetMode={handleModeChange}
        onLogout={handleLogout}
        onClearAllHistory={handleClearAllHistory}
        user={user}
        currentMode={currentMode}
        isOpen={sidebarOpen}
        isDesktopOpen={desktopSidebarOpen}
        onCloseMobile={() => setSidebarOpen(false)}
      />

      <div className="flex-1 flex flex-col h-full relative w-full transition-all duration-300">
        <div className="flex items-center p-4 border-b border-white/5 bg-surface/50 backdrop-blur z-10 shrink-0">
          <button 
            onClick={toggleSidebar} 
            className="p-2 hover:bg-white/10 rounded-lg text-gray-400 hover:text-white transition-colors"
            aria-label="Toggle sidebar"
          >
            {window.innerWidth < 768 ? <Menu size={24} /> : <PanelLeft size={24} />}
          </button>
          <span className="ml-3 font-semibold text-white truncate">
            {currentSession?.title || "WesAI"}
          </span>
        </div>

        <div 
            ref={scrollContainerRef}
            onScroll={handleScroll}
            className="flex-1 overflow-y-auto custom-scrollbar relative scroll-smooth"
        >
          <div className="pb-4">
             {currentSession?.messages.map((msg) => (
               <ChatMessage key={msg.id} message={msg} userName={userName} />
             ))}
             {isLoading && currentSession?.messages[currentSession.messages.length-1]?.role === Role.USER && (
                <div className="p-6">
                    <div className="flex gap-4 max-w-4xl mx-auto">
                        <div className="w-8 h-8 rounded-lg bg-primary/20 flex items-center justify-center">
                            <div className="w-2 h-2 bg-primary rounded-full animate-ping" />
                        </div>
                        <div className="flex items-center text-sm text-gray-500 animate-pulse">
                            WesAI is thinking...
                        </div>
                    </div>
                </div>
             )}
             {error && (
                 <div className="mx-auto max-w-4xl p-4 mt-4 bg-red-900/10 border border-red-900/30 rounded-lg text-red-400 text-sm">
                     {error}
                 </div>
             )}
             <div ref={bottomRef} className="h-4" />
          </div>
          
          {/* Floating Scroll Button */}
          <button
            onClick={() => scrollToBottom()}
            className={clsx(
                "fixed bottom-24 right-6 md:right-10 z-20 p-3 rounded-full bg-primary/90 text-white shadow-lg backdrop-blur hover:bg-primary hover:scale-110 transition-all duration-300 border border-white/10",
                showScrollButton ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4 pointer-events-none"
            )}
            aria-label="Scroll to bottom"
          >
             <ArrowDown size={20} />
          </button>
        </div>

        <InputArea 
            onSend={handleSendMessage} 
            isLoading={isLoading} 
            mode={currentMode === AppMode.IMAGE ? 'image' : currentMode === AppMode.VIDEO ? 'video' : 'chat'}
        />
      </div>
    </div>
  );
};

export default App;