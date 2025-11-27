import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { Menu, PanelLeft, Loader2 } from 'lucide-react';
import Sidebar from './components/Sidebar';
import ChatMessage from './components/ChatMessage';
import InputArea from './components/InputArea';
import { LoginPage } from './LoginPage';
import { Session, Message, Role, MessageType, AppMode, Attachment } from './types';
import { loadSessions, saveSession, createNewSession, deleteSession, deleteAllSessions, updateSessionTitle } from './services/storageService';
import { streamChatResponse, generateImage, generateSessionTitle } from './services/geminiService';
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
  const [isInitializing, setIsInitializing] = useState(false);
  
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
        const modeMap: Record<string, AppMode> = {
            'chat': AppMode.CHAT,
            'image': AppMode.IMAGE,
            'video': AppMode.VIDEO
        };
        const loadedMode = modeMap[loaded[0].mode] || AppMode.CHAT;
        setCurrentMode(loadedMode);
      } else {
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
        saveSession(newSession);
      }
      setIsInitializing(false);
    };
    initData();
  }, [user, userName]);

  // Memoize current session
  const currentSession = useMemo(() => 
    sessions.find(s => s.id === currentSessionId), 
  [sessions, currentSessionId]);

  // Optimized Auto-scroll
  const lastMessage = currentSession?.messages[currentSession.messages.length - 1];
  
  useEffect(() => {
    if (!currentSession) return;
    
    const id = requestAnimationFrame(() => {
        bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    });
    return () => cancelAnimationFrame(id);
  }, [currentSession?.id, lastMessage?.id, lastMessage?.content.length, isLoading]);

  const handleLogout = useCallback(async () => {
    await signOut();
  }, []);

  const handleNewSession = useCallback(async () => {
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
  }, [currentMode, userName]);

  const handleSelectSession = useCallback((id: string) => {
    setCurrentSessionId(id);
    setSessions(prevSessions => {
        const session = prevSessions.find(s => s.id === id);
        if (session) {
            const modeMap: Record<string, AppMode> = {
                'chat': AppMode.CHAT,
                'image': AppMode.IMAGE,
                'video': AppMode.VIDEO
            };
            setCurrentMode(modeMap[session.mode] || AppMode.CHAT);
        }
        return prevSessions;
    });
    if (window.innerWidth < 768) setSidebarOpen(false);
  }, []);

  const handleDeleteSession = useCallback(async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    
    let nextSessionId: string | null = null;
    let nextMode: AppMode = AppMode.CHAT;
    
    setSessions(prev => {
        const newSessions = prev.filter(s => s.id !== id);

        // Determine next session if we deleted the current one
        if (currentSessionId === id) {
             if (newSessions.length > 0) {
                 nextSessionId = newSessions[0].id;
                 const modeMap: Record<string, AppMode> = {
                    'chat': AppMode.CHAT,
                    'image': AppMode.IMAGE,
                    'video': AppMode.VIDEO
                };
                nextMode = modeMap[newSessions[0].mode] || AppMode.CHAT;
             }
        }
        return newSessions;
    });

    if (currentSessionId === id) {
         if (nextSessionId) {
             setCurrentSessionId(nextSessionId);
             setCurrentMode(nextMode);
         } else {
             // Create default if empty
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
             await saveSession(defaultSession);
         }
    }
    
    await deleteSession(id);
  }, [currentSessionId, userName]);

  const handleClearAllHistory = useCallback(async () => {
      setSessions([]);
      setCurrentSessionId(null);
      await deleteAllSessions();
      // Re-initiate a fresh session after clear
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
      await saveSession(newSession);
  }, [userName]);

  const handleModeChange = useCallback((mode: AppMode) => {
    setCurrentMode(mode);
    setSessions(prev => {
        const session = prev.find(s => s.id === currentSessionId);
        if (!session) return prev;

        const isEmpty = session.messages.length <= 1;
        let sessionModeStr = 'chat';
        if (mode === AppMode.IMAGE) sessionModeStr = 'image';
        if (mode === AppMode.VIDEO) sessionModeStr = 'video';

        if (!isEmpty || session.mode !== sessionModeStr) {
            const newSession = createNewSession(sessionModeStr as any);
             if (sessionModeStr === 'chat' || sessionModeStr === 'video') {
                newSession.messages.push({
                    id: uuidv4(),
                    role: Role.MODEL,
                    type: MessageType.TEXT,
                    content: getInitialGreeting(userName),
                    timestamp: Date.now()
                });
            }
            setCurrentSessionId(newSession.id);
            saveSession(newSession);
            return [newSession, ...prev];
        }
        return prev;
    });
  }, [currentSessionId, userName]);

  const toggleSidebar = useCallback(() => {
    if (window.innerWidth < 768) {
      setSidebarOpen(prev => !prev);
    } else {
      setDesktopSidebarOpen(prev => !prev);
    }
  }, []);

  const handleSendMessage = useCallback(async (text: string, attachments: Attachment[]) => {
    if (!currentSessionId) return;
    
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

    let sessionToProcess: Session | undefined;

    setSessions(prev => {
        const session = prev.find(s => s.id === currentSessionId);
        if (!session) return prev;

        // Don't set title immediately to text, let the AI generator do it unless it's very short
        let updatedTitle = session.title;
        if (session.messages.length <= 1 && text.length < 15) {
             updatedTitle = text;
        }

        const updated = {
            ...session,
            title: updatedTitle,
            messages: [...session.messages, userMsg],
            updatedAt: Date.now()
        };

        sessionToProcess = updated;
        return prev.map(s => s.id === currentSessionId ? updated : s);
    });

    if (!sessionToProcess) return;

    saveSession(sessionToProcess).catch(err => console.error("Background sync failed", err));

    // **Auto-Title Generation Trigger**
    // Check if this is the first real user message exchange (Session usually has 1 message: Greeting)
    const userMsgCount = sessionToProcess.messages.filter(m => m.role === Role.USER).length;
    if (userMsgCount === 1 && currentMode !== AppMode.IMAGE) {
        generateSessionTitle(text).then(async (newTitle) => {
            if (newTitle) {
                setSessions(prev => prev.map(s => {
                    if (s.id === currentSessionId) {
                        const updated = { ...s, title: newTitle };
                        updateSessionTitle(s.id, newTitle, updated);
                        return updated;
                    }
                    return s;
                }));
            }
        });
    }

    try {
      if (currentMode === AppMode.IMAGE) {
        const result = await generateImage(text);
        const aiMsg: Message = {
            id: uuidv4(),
            role: Role.MODEL,
            content: result.url,
            type: MessageType.IMAGE,
            timestamp: Date.now()
        };
        
        const finalSession = {
            ...sessionToProcess,
            messages: [...sessionToProcess.messages, aiMsg]
        };
        
        setSessions(prev => prev.map(s => s.id === currentSessionId ? finalSession : s));
        await saveSession(finalSession);
      } else {
        const aiMsgId = uuidv4();
        const placeholderMsg: Message = {
            id: aiMsgId,
            role: Role.MODEL,
            content: '',
            type: MessageType.TEXT,
            timestamp: Date.now()
        };

        let streamingSession = {
            ...sessionToProcess,
            messages: [...sessionToProcess.messages, placeholderMsg]
        };
        setSessions(prev => prev.map(s => s.id === currentSessionId ? streamingSession : s));

        let lastUpdate = 0;
        const fullResponseText = await streamChatResponse(
            sessionToProcess.messages, 
            text, 
            attachments,
            (chunkText) => {
                const now = Date.now();
                if (now - lastUpdate > STREAMING_UPDATE_INTERVAL_MS) {
                    lastUpdate = now;
                    setSessions(currentSessions => {
                        return currentSessions.map(s => {
                            if (s.id === currentSessionId) {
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
            userName
        );

        setSessions(prev => {
             const s = prev.find(s => s.id === currentSessionId);
             if (!s) return prev;
             
             const final = {
                 ...s,
                 messages: s.messages.map(m => 
                    m.id === aiMsgId ? { ...m, content: fullResponseText } : m
                 )
             };
             saveSession(final); 
             return prev.map(item => item.id === currentSessionId ? final : item);
        });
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
      
      setSessions(prev => {
          const s = prev.find(s => s.id === currentSessionId);
          if (!s) return prev;
          const errSession = { ...s, messages: [...s.messages, errorMsg] };
          saveSession(errSession);
          return prev.map(item => item.id === currentSessionId ? errSession : item);
      });
    } finally {
      setIsLoading(false);
    }
  }, [currentSessionId, currentMode, userName]); 

  // Render Logic (Unchanged from original structure, just safe checks)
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

        <div className="flex-1 overflow-y-auto custom-scrollbar relative">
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
             <div ref={bottomRef} />
          </div>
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