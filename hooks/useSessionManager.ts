
import { useState, useEffect, useRef, useCallback } from 'react';
import { Session, AppMode, Message, UserProfile, Role, MessageType, GroundingSource } from '../types';
import {
    loadSessions,
    loadSessionMessages,
    isSessionMessagesLoaded,
    saveSession,
    createNewSession,
    deleteSession,
    deleteAllSessions,
    updateSessionTitle,
} from '../services/storageService';
import { generateChatTitle } from '../services/geminiService';
import { mapSessionModeToAppMode, mapAppModeToSessionMode, createMessage } from '../utils/appUtils';
import { getInitialGreeting } from '../utils/promptUtils';
import { isSessionEmpty, normalizeSessionTags } from '../utils/sessionUtils';
import { getCachedDefaultSkillId } from '../services/skillsService';
import { sanitizeSkillId } from '../utils/skillUtils';
import { computeMissingPresetTags, sanitizeProjectId } from '../utils/projectUtils';

export interface AutoRenameOptions {
    userMessage?: string;
    assistantMessage?: string;
    onlyIfCurrentTitle?: string;
}

export const useSessionManager = (user: UserProfile | null) => {
    const [sessions, setSessions] = useState<Session[]>([]);
    const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
    const [currentMode, setCurrentMode] = useState<AppMode>(AppMode.CHAT);
    const [isInitializing, setIsInitializing] = useState(false);
    const [renamingSessionIds, setRenamingSessionIds] = useState<string[]>([]);
    const inFlightRenamesRef = useRef<Set<string>>(new Set());
    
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

    // Initial Data Hydration
    useEffect(() => {
        if (!user) return;

        const initData = async () => {
            const urlSessionRaw =
                typeof window !== 'undefined'
                    ? new URLSearchParams(window.location.search).get('session')?.trim() || ''
                    : '';
            const requestedSessionId =
                urlSessionRaw && /^[a-zA-Z0-9_-]{1,128}$/.test(urlSessionRaw)
                    ? urlSessionRaw
                    : null;

            // [WesAI Optimization]
            // We only show the full loading screen if we have absolutely no local cache.
            const localCacheExists = sessions.length > 0;
            if (!localCacheExists) setIsInitializing(true);

            const preferredTarget = requestedSessionId || currentSessionIdRef.current;
            const loaded = await loadSessions(Boolean(requestedSessionId), preferredTarget);

            if (requestedSessionId && typeof window !== 'undefined') {
                const nextUrl = new URL(window.location.href);
                if (nextUrl.searchParams.has('session')) {
                    nextUrl.searchParams.delete('session');
                    window.history.replaceState({}, '', `${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`);
                }
            }
            
            if (loaded.length > 0) {
                setSessions(loaded);
                // Maintain requested deep-link or active session if possible, otherwise default to latest
                const matchedRequested = requestedSessionId
                    ? loaded.find(s => s.id === requestedSessionId)
                    : undefined;
                const targetId = matchedRequested?.id || currentSessionIdRef.current || loaded[0].id;
                setCurrentSessionId(targetId);
                const activeSession = loaded.find(s => s.id === targetId) || loaded[0];
                setCurrentMode(mapSessionModeToAppMode(activeSession.mode));
            } else if (!localCacheExists) {
                // Only create new if we didn't just find some in a background refresh
                const userName = user.user_metadata?.full_name || 'Partner';
                const defaultSkillId = getCachedDefaultSkillId(user.id);
                const newSession = createNewSession('chat', defaultSkillId);
                newSession.messages.push(createMessage(Role.MODEL, getInitialGreeting(userName)));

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

    const createSession = useCallback(async (userName: string = 'Partner', mode?: AppMode, projectId?: string, initialTags?: string[]) => {
        const targetMode = mode || currentModeRef.current;
        const modeStr = mapAppModeToSessionMode(targetMode);
        const defaultSkillId = getCachedDefaultSkillId(userRef.current?.id);
        const cleanProjectId = sanitizeProjectId(projectId);
        const cleanTags = normalizeSessionTags(initialTags);
        
        const newSession = createNewSession(modeStr as any, defaultSkillId, cleanProjectId || undefined, cleanTags);
        newSession.messages.push(createMessage(Role.MODEL, getInitialGreeting(userName)));
        
        sessionsRef.current = [newSession, ...sessionsRef.current];
        currentSessionIdRef.current = newSession.id;
        setSessions(prev => [newSession, ...prev]);
        setCurrentSessionId(newSession.id);
        if (mode) setCurrentMode(mode);

        await saveSession(newSession, userRef.current?.id);
        return newSession;
    }, []);

    const removeSession = useCallback(async (id: string, userName: string) => {
        const remaining = sessionsRef.current.filter(s => s.id !== id);
        setSessions(remaining);
        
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

    const switchSession = useCallback(async (id: string) => {
        const session = sessionsRef.current.find(s => s.id === id);
        if (session) {
            setCurrentSessionId(id);
            setCurrentMode(mapSessionModeToAppMode(session.mode));
            if (!isSessionMessagesLoaded(id)) {
                const msgs = await loadSessionMessages(id);
                if (msgs && msgs.length > 0) {
                    setSessions(prev =>
                        prev.map(s => s.id === id ? { ...s, messages: msgs } : s)
                    );
                }
            }
        }
    }, []);

    const updateMode = useCallback((mode: AppMode, _userName: string) => {
        setCurrentMode(mode);
        const session = getCurrentSession();
        const sessionModeStr = mapAppModeToSessionMode(mode) as Session['mode'];

        if (session && session.mode !== sessionModeStr) {
            const updatedSession: Session = {
                ...session,
                mode: sessionModeStr,
                updatedAt: Date.now(),
            };
            sessionsRef.current = sessionsRef.current.map(s => s.id === session.id ? updatedSession : s);
            setSessions(prev => prev.map(s => s.id === session.id ? updatedSession : s));
            saveSession(updatedSession, userRef.current?.id, { metadataOnly: true });
        }
    }, [getCurrentSession]);

    const openOrReuseEmptySession = useCallback(async (
        userName: string = 'Partner',
        mode: AppMode = AppMode.CHAT,
        projectId?: string | null,
        projectPresetTags?: string[]
    ): Promise<{ session: Session; reused: boolean; wasCurrent: boolean }> => {
        const targetModeStr = mapAppModeToSessionMode(mode) as Session['mode'];
        const hasExplicitProject = projectId !== undefined;
        const targetProjectId = hasExplicitProject ? sanitizeProjectId(projectId) : '';
        const current = getCurrentSession();

        if (isSessionEmpty(current) && current) {
            let active = current;
            const needsProjectUpdate = hasExplicitProject && (current.projectId || '') !== targetProjectId;
            const presetMerge = hasExplicitProject && targetProjectId && projectPresetTags?.length
                ? computeMissingPresetTags(current.tags, projectPresetTags)
                : null;
            const needsTagsUpdate = Boolean(presetMerge && presetMerge.added.length > 0);
            if (current.mode !== targetModeStr || needsProjectUpdate || needsTagsUpdate) {
                active = {
                    ...current,
                    mode: targetModeStr,
                    ...(hasExplicitProject ? { projectId: targetProjectId || undefined } : {}),
                    ...(needsTagsUpdate && presetMerge ? { tags: presetMerge.merged } : {}),
                    updatedAt: Date.now(),
                };
                sessionsRef.current = sessionsRef.current.map(s => s.id === current.id ? active : s);
                setSessions(prev => prev.map(s => s.id === current.id ? active : s));
                await saveSession(active, userRef.current?.id, { metadataOnly: true });
            }
            setCurrentMode(mode);
            return { session: active, reused: true, wasCurrent: true };
        }

        const existingEmpty =
            sessionsRef.current.find(s => isSessionEmpty(s) && s.mode !== 'live' && (!hasExplicitProject || (s.projectId || '') === targetProjectId)) ||
            sessionsRef.current.find(s => isSessionEmpty(s) && s.mode !== 'live') ||
            sessionsRef.current.find(s => isSessionEmpty(s));

        if (existingEmpty) {
            let active = existingEmpty;
            const needsProjectUpdate = hasExplicitProject && (existingEmpty.projectId || '') !== targetProjectId;
            const presetMerge = hasExplicitProject && targetProjectId && projectPresetTags?.length
                ? computeMissingPresetTags(existingEmpty.tags, projectPresetTags)
                : null;
            const needsTagsUpdate = Boolean(presetMerge && presetMerge.added.length > 0);
            if (existingEmpty.mode !== targetModeStr || needsProjectUpdate || needsTagsUpdate) {
                active = {
                    ...existingEmpty,
                    mode: targetModeStr,
                    ...(hasExplicitProject ? { projectId: targetProjectId || undefined } : {}),
                    ...(needsTagsUpdate && presetMerge ? { tags: presetMerge.merged } : {}),
                    updatedAt: Date.now(),
                };
                sessionsRef.current = sessionsRef.current.map(s => s.id === existingEmpty.id ? active : s);
                setSessions(prev => prev.map(s => s.id === existingEmpty.id ? active : s));
                await saveSession(active, userRef.current?.id, { metadataOnly: true });
            }
            currentSessionIdRef.current = active.id;
            setCurrentSessionId(active.id);
            setCurrentMode(mode);
            return { session: active, reused: true, wasCurrent: false };
        }

        const created = await createSession(
            userName,
            mode,
            targetProjectId || undefined,
            targetProjectId ? projectPresetTags : undefined
        );
        return { session: created, reused: false, wasCurrent: false };
    }, [createSession, getCurrentSession]);

    const renameSession = useCallback(async (id: string, newTitle: string) => {
        const session = getSession(id);
        if (!session || !newTitle.trim()) return;
        
        const updatedSession = { ...session, title: newTitle.trim() };
        sessionsRef.current = sessionsRef.current.map(s => s.id === id ? updatedSession : s);
        setSessions(prev => prev.map(s => s.id === id ? updatedSession : s));
        await updateSessionTitle(id, newTitle.trim(), updatedSession, userRef.current?.id);
    }, [getSession]);

    const togglePinSession = useCallback(async (id: string): Promise<boolean> => {
        const session = getSession(id);
        if (!session) return false;
        const nextPinned = !session.pinned;
        const updatedSession: Session = {
            ...session,
            pinned: nextPinned,
            // Unarchive automatically if pinning an archived thread
            ...(nextPinned ? { archived: false } : {}),
            updatedAt: session.updatedAt,
        };
        sessionsRef.current = sessionsRef.current.map(s => s.id === id ? updatedSession : s);
        setSessions(prev => prev.map(s => s.id === id ? updatedSession : s));
        await saveSession(updatedSession, userRef.current?.id, { metadataOnly: true });
        return nextPinned;
    }, [getSession]);

    const toggleArchiveSession = useCallback(async (id: string): Promise<boolean> => {
        const session = getSession(id);
        if (!session) return false;
        const nextArchived = !session.archived;
        const updatedSession: Session = {
            ...session,
            archived: nextArchived,
            ...(nextArchived ? { pinned: false } : {}),
            updatedAt: session.updatedAt,
        };
        sessionsRef.current = sessionsRef.current.map(s => s.id === id ? updatedSession : s);
        setSessions(prev => prev.map(s => s.id === id ? updatedSession : s));
        await saveSession(updatedSession, userRef.current?.id, { metadataOnly: true });
        return nextArchived;
    }, [getSession]);

    const updateSessionTags = useCallback(async (id: string, tags: string[]): Promise<string[]> => {
        const session = getSession(id);
        if (!session) return [];
        const cleanTags = normalizeSessionTags(tags);
        const updatedSession: Session = {
            ...session,
            tags: cleanTags,
            updatedAt: session.updatedAt,
        };
        sessionsRef.current = sessionsRef.current.map(s => s.id === id ? updatedSession : s);
        setSessions(prev => prev.map(s => s.id === id ? updatedSession : s));
        await saveSession(updatedSession, userRef.current?.id, { metadataOnly: true });
        return cleanTags;
    }, [getSession]);

    const updateSessionSkill = useCallback(async (id: string, skillId: string | null): Promise<string> => {
        const session = getSession(id);
        if (!session) return '';
        const cleanSkillId = sanitizeSkillId(skillId);
        const updatedSession: Session = {
            ...session,
            skillId: cleanSkillId || undefined,
            updatedAt: session.updatedAt,
        };
        sessionsRef.current = sessionsRef.current.map(s => s.id === id ? updatedSession : s);
        setSessions(prev => prev.map(s => s.id === id ? updatedSession : s));
        await saveSession(updatedSession, userRef.current?.id, { metadataOnly: true });
        return cleanSkillId;
    }, [getSession]);

    const updateSessionProject = useCallback(async (id: string, projectId: string | null): Promise<string> => {
        const session = getSession(id);
        if (!session) return '';
        const cleanProjectId = sanitizeProjectId(projectId);
        const updatedSession: Session = {
            ...session,
            projectId: cleanProjectId || undefined,
            updatedAt: session.updatedAt,
        };
        sessionsRef.current = sessionsRef.current.map(s => s.id === id ? updatedSession : s);
        setSessions(prev => prev.map(s => s.id === id ? updatedSession : s));
        await saveSession(updatedSession, userRef.current?.id, { metadataOnly: true });
        return cleanProjectId;
    }, [getSession]);

    const detachProjectFromSessions = useCallback(async (projectId: string) => {
        const cleanId = sanitizeProjectId(projectId);
        if (!cleanId) return;
        const affected = sessionsRef.current.filter((s) => s.projectId === cleanId);
        if (affected.length === 0) return;

        sessionsRef.current = sessionsRef.current.map((s) =>
            s.projectId === cleanId ? { ...s, projectId: undefined } : s
        );
        setSessions((prev) =>
            prev.map((s) => (s.projectId === cleanId ? { ...s, projectId: undefined } : s))
        );

        await Promise.all(
            affected.map((s) =>
                saveSession({ ...s, projectId: undefined }, userRef.current?.id, { metadataOnly: true })
            )
        );
    }, []);

    const addMessage = useCallback(async (sessionId: string, message: Message, updateTitle: boolean = false) => {
        const session = getSession(sessionId);
        if (!session) return;

        let updatedSession = {
            ...session,
            messages: [...session.messages, message],
            updatedAt: Date.now()
        };

        if (updateTitle && session.messages.length <= 1) {
             const cleanLine = message.content.replace(/\s+/g, ' ').trim();
             const title = cleanLine.length > 42 ? cleanLine.substring(0, 42).trimEnd() + '…' : cleanLine || 'New Chat';
             updatedSession.title = title;
        }

        sessionsRef.current = sessionsRef.current.map(s => s.id === sessionId ? updatedSession : s);
        setSessions(prev => prev.map(s => s.id === sessionId ? updatedSession : s));
        await saveSession(updatedSession, userRef.current?.id);
        return updatedSession;
    }, [getSession]);

    const autoRenameSession = useCallback(async (id: string, opts: AutoRenameOptions = {}): Promise<string | null> => {
        if (inFlightRenamesRef.current.has(id)) return null;
        const session = getSession(id);
        if (!session) return null;

        // Pick first user message + first model reply after it when not explicitly passed
        let userMessage = opts.userMessage?.trim() || '';
        let assistantMessage = opts.assistantMessage?.trim() || '';

        if (!userMessage) {
            const firstUserIdx = session.messages.findIndex(m => m.role === Role.USER && m.content?.trim());
            if (firstUserIdx !== -1) {
                userMessage = session.messages[firstUserIdx].content.trim();
                if (!assistantMessage) {
                    const reply = session.messages
                        .slice(firstUserIdx + 1)
                        .find(m => m.role === Role.MODEL && m.type !== MessageType.ERROR && m.content?.trim());
                    if (reply) assistantMessage = reply.content.trim();
                }
            }
        }

        if (!userMessage && !assistantMessage) return null;

        inFlightRenamesRef.current.add(id);
        setRenamingSessionIds(prev => (prev.includes(id) ? prev : [...prev, id]));

        try {
            const newTitle = await generateChatTitle(userMessage, assistantMessage);
            if (!newTitle) return null;

            // Never overwrite a title the user manually edited while generating
            const latest = getSession(id);
            if (!latest) return null;
            if (opts.onlyIfCurrentTitle && latest.title !== opts.onlyIfCurrentTitle) {
                return null;
            }

            const updatedSession = { ...latest, title: newTitle };
            setSessions(prev => prev.map(s => s.id === id ? updatedSession : s));
            await updateSessionTitle(id, newTitle, updatedSession, userRef.current?.id);
            return newTitle;
        } catch (err) {
            console.warn('Auto-rename failed:', err);
            return null;
        } finally {
            inFlightRenamesRef.current.delete(id);
            setRenamingSessionIds(prev => prev.filter(sid => sid !== id));
        }
    }, [getSession]);

    const updateMessageContent = useCallback((sessionId: string, messageId: string, content: string, isFinal: boolean = false, metadata?: GroundingSource[]) => {
        setSessions(currentSessions => {
            return currentSessions.map(s => {
                if (s.id === sessionId) {
                    const msgs = [...s.messages];
                    const targetIndex = msgs.findIndex(m => m.id === messageId);
                    if (targetIndex !== -1) {
                        msgs[targetIndex] = { 
                            ...msgs[targetIndex], 
                            content,
                            ...(metadata ? { groundingMetadata: metadata } : {})
                        };
                        const updated = { ...s, messages: msgs };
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
         sessionsRef.current = sessionsRef.current.map(s => s.id === sessionId ? updatedSession : s);
         setSessions(prev => prev.map(s => s.id === sessionId ? updatedSession : s));
         await saveSession(updatedSession, userRef.current?.id);
    }, [getSession]);

    const prependSessions = useCallback((imported: Session[]) => {
        if (!imported.length) return;
        setSessions(prev => [...imported, ...prev]);
    }, []);

    return {
        sessions,
        currentSessionId,
        currentMode,
        isInitializing,
        renamingSessionIds,
        actions: {
            getSession,
            getCurrentSession,
            createSession,
            openOrReuseEmptySession,
            removeSession,
            clearAllSessions,
            switchSession,
            updateMode,
            renameSession,
            togglePinSession,
            toggleArchiveSession,
            updateSessionTags,
            updateSessionSkill,
            updateSessionProject,
            detachProjectFromSessions,
            autoRenameSession,
            addMessage,
            updateMessageContent,
            setSessionMessages,
            prependSessions
        }
    };
};
