import { useState, useEffect, useRef, useCallback } from 'react';
import { Session, AppMode, Message, UserProfile, Role, MessageType, UsageMetadata } from '../types';
import { loadSessions, saveSession, createNewSession, deleteSession, deleteAllSessions, updateSessionTitle } from '../services/storageService';
import { mapSessionModeToAppMode, mapAppModeToSessionMode } from '../utils/appUtils';
import { getInitialGreeting } from '../constants';
import { v4 as uuidv4 } from 'uuid';

export const useSessionManager = (user: UserProfile | null) => {
    const [sessions, setSessions] = useState<Session[]>([]);
    const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
    const [currentMode, setCurrentMode] = useState<AppMode>(AppMode.CHAT);
    const [isInitializing, setIsInitializing] = useState(false);
    
    // Internal refs to avoid stale closures in async callbacks
    const sessionsRef = useRef<Session[]>([]);
    const currentSessionIdRef = useRef<string | null>(null);
    const currentModeRef = useRef<AppMode>(AppMode.CHAT);
    const userRef = useRef<UserProfile | null>(null);

    // Sync refs with state
    useEffect(() => {
        sessionsRef.current = sessions;
        currentSessionIdRef.current = currentSessionId;
        currentModeRef.current = currentMode;
        userRef.current = user;
    }, [sessions, currentSessionId, currentMode, user]);

    // Initial Data Load
    useEffect(() => {
        if (!user) return;

        const initData = async () => {
            setIsInitializing(true);
            const loaded = await loadSessions();
            
            if (loaded.length > 0) {
                setSessions(loaded);
                setCurrentSessionId(loaded[0].id);
                setCurrentMode(mapSessionModeToAppMode(loaded[0].mode));
            } else {
                // Create default session if none exist
                const userName = user.user_metadata?.full_name || 'Partner';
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
                saveSession(newSession, user.id);
            }
            setIsInitializing(false);
        };
        initData();
    }, [user]);

    // --- Actions ---

    const getSession = useCallback((id: string) => {
        return sessionsRef.current.find(s => s.id === id);
    }, []);

    const getCurrentSession = useCallback(() => {
        return sessionsRef.current.find(s => s.id === currentSessionIdRef.current);
    }, []);

    const createSession = useCallback(async (userName: string = 'Partner', mode?: AppMode) => {
        const targetMode = mode || currentModeRef.current;
        const modeStr = mapAppModeToSessionMode(targetMode);
        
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
        
        // If specific mode requested, switch to it
        if (mode) setCurrentMode(mode);

        await saveSession(newSession, userRef.current?.id);
        return newSession;
    }, []);

    const removeSession = useCallback(async (id: string, userName: string) => {
        setSessions(prev => prev.filter(s => s.id !== id));
        
        const remaining = sessionsRef.current.filter(s => s.id !== id);
        
        // If we deleted the active session, switch to another or create new
        if (currentSessionIdRef.current === id) {
            if (remaining.length > 0) {
                setCurrentSessionId(remaining[0].id);
                setCurrentMode(mapSessionModeToAppMode(remaining[0].mode));
            } else {
                await createSession(userName, AppMode.CHAT);
            }
        }
        await deleteSession(id);
    }, [createSession]);

    const clearAllSessions = useCallback(async (userName: string) => {
        setSessions([]);
        setCurrentSessionId(null);
        await deleteAllSessions();
        await createSession(userName, AppMode.CHAT);
    }, [createSession]);

    const switchSession = useCallback((id: string) => {
        setCurrentSessionId(id);
        const session = sessionsRef.current.find(s => s.id === id);
        if (session) {
            setCurrentMode(mapSessionModeToAppMode(session.mode));
        }
    }, []);

    const updateMode = useCallback((mode: AppMode, userName: string) => {
        setCurrentMode(mode);
        const session = getCurrentSession();
        const isEmpty = session && session.messages.length <= 1;
        const sessionModeStr = mapAppModeToSessionMode(mode);

        // If current session is empty or different mode, start fresh
        if (!isEmpty || session?.mode !== sessionModeStr) {
            createSession(userName, mode);
        }
    }, [createSession, getCurrentSession]);

    const renameSession = useCallback(async (id: string, newTitle: string) => {
        const session = getSession(id);
        if (!session || !newTitle.trim()) return;
        
        const updatedSession = { ...session, title: newTitle.trim() };
        setSessions(prev => prev.map(s => s.id === id ? updatedSession : s));
        await updateSessionTitle(id, newTitle.trim(), updatedSession, userRef.current?.id);
    }, [getSession]);

    // --- Message Management ---

    const addMessage = useCallback(async (sessionId: string, message: Message, updateTitle: boolean = false) => {
        const session = getSession(sessionId);
        if (!session) return;

        let updatedSession = {
            ...session,
            messages: [...session.messages, message],
            updatedAt: Date.now()
        };

        if (updateTitle && session.messages.length <= 1) {
             // Generate simple title from first user message
             const text = message.content;
             const title = text.length > 30 ? text.substring(0, 30) + '...' : text || 'New Chat';
             updatedSession.title = title;
        }

        setSessions(prev => prev.map(s => s.id === sessionId ? updatedSession : s));
        await saveSession(updatedSession, userRef.current?.id);
        return updatedSession;
    }, [getSession]);

    // Optimized for streaming updates - avoids full DB saves on every chunk
    const updateMessageContent = useCallback((sessionId: string, messageId: string, content: string, isFinal: boolean = false, usage?: UsageMetadata) => {
        setSessions(currentSessions => {
            return currentSessions.map(s => {
                if (s.id === sessionId) {
                    const msgs = [...s.messages];
                    const targetIndex = msgs.findIndex(m => m.id === messageId);
                    if (targetIndex !== -1) {
                        const updatedMsg = { ...msgs[targetIndex], content };
                        // Update usage if provided
                        if (usage) {
                            updatedMsg.usage = usage;
                        }
                        msgs[targetIndex] = updatedMsg;
                        const updated = { ...s, messages: msgs };
                        // Only save to DB on final chunk to save writes
                        if (isFinal) {
                            saveSession(updated, userRef.current?.id);
                        }
                        return updated;
                    }
                }
                return s;
            });
        });
    }, []);

    const setSessionMessages = useCallback(async (sessionId: string, messages: Message[]) => {
         const session = getSession(sessionId);
         if (!session) return;
         
         const updatedSession = { ...session, messages };
         setSessions(prev => prev.map(s => s.id === sessionId ? updatedSession : s));
         await saveSession(updatedSession, userRef.current?.id);
    }, [getSession]);

    return {
        sessions,
        currentSessionId,
        currentMode,
        isInitializing,
        actions: {
            getSession,
            getCurrentSession,
            createSession,
            removeSession,
            clearAllSessions,
            switchSession,
            updateMode,
            renameSession,
            addMessage,
            updateMessageContent,
            setSessionMessages
        }
    };
};