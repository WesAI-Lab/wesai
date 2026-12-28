import { useState, useCallback, useRef, useEffect } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { AppMode, Message, Role, MessageType, Attachment, GroundingSource, Skill, Project, Session } from '../types';
import { streamChatResponse, type StreamFallbackNotice } from '../services/geminiService';
import {
    extractChatMemorySuggestions,
    addMemory,
    addMemoriesBulk,
} from '../services/memoryService';
import { resolveActiveSkill } from '../services/skillsService';
import { STREAMING_UPDATE_INTERVAL_MS } from '../constants';
import { createMessage } from '../utils/appUtils';
import { buildProjectPromptContext, resolveProjectById } from '../utils/projectUtils';
import { buildWorkspaceRecallContext } from '../utils/workspaceRecallUtils';
import { useToolHandler } from './useToolHandler';
import { useToast } from '../contexts/ToastContext';

interface SessionActions {
    getCurrentSession: () => any;
    addMessage: (sessionId: string, message: Message, updateTitle?: boolean) => Promise<any>;
    updateMessageContent: (sessionId: string, messageId: string, content: string, isFinal: boolean, metadata?: GroundingSource[]) => void;
    setSessionMessages: (sessionId: string, messages: Message[]) => Promise<void>;
    autoRenameSession?: (sessionId: string, opts?: { userMessage?: string; assistantMessage?: string; onlyIfCurrentTitle?: string }) => Promise<string | null>;
}

interface UseChatHandlerProps {
    sessionActions: SessionActions;
    userName: string;
    currentMode: AppMode;
    sessions?: Session[];
    projects?: Project[];
    workspaceRecallEnabled?: boolean;
    resolveSkillForSession?: (skillId?: string) => Skill | null;
    onSendStart?: () => void;
}

/**
 * Orchestrates the chat interaction logic, including sending messages,
 * handling streaming responses, retries, and editing.
 * 
 * Tool execution (Image Gen, etc.) is delegated to useToolHandler.
 */
export const useChatHandler = ({
    sessionActions,
    userName,
    currentMode,
    sessions = [],
    projects = [],
    workspaceRecallEnabled = true,
    resolveSkillForSession,
    onSendStart
}: UseChatHandlerProps) => {
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [memorySuggestions, setMemorySuggestions] = useState<string[]>([]);
    const abortControllerRef = useRef<AbortController | null>(null);
    const extractSeqRef = useRef(0);
    const { addToast } = useToast();
    
    // Delegate Tool Logic (The Hands)
    const { executeToolCalls } = useToolHandler(sessionActions);
    
    // Refs to keep latest state inside async callbacks
    const currentModeRef = useRef(currentMode);
    useEffect(() => { currentModeRef.current = currentMode; }, [currentMode]);
    const sessionsRef = useRef(sessions);
    useEffect(() => { sessionsRef.current = sessions; }, [sessions]);
    const projectsRef = useRef(projects);
    useEffect(() => { projectsRef.current = projects; }, [projects]);
    const recallEnabledRef = useRef(workspaceRecallEnabled);
    useEffect(() => { recallEnabledRef.current = workspaceRecallEnabled; }, [workspaceRecallEnabled]);

    const clearMemorySuggestions = useCallback(() => {
        extractSeqRef.current += 1;
        setMemorySuggestions([]);
    }, []);

    const dismissMemorySuggestion = useCallback((index: number) => {
        setMemorySuggestions((prev) => prev.filter((_, idx) => idx !== index));
    }, []);

    const saveMemorySuggestion = useCallback(async (index: number) => {
        const fact = memorySuggestions[index];
        if (!fact) return;
        setMemorySuggestions((prev) => prev.filter((_, idx) => idx !== index));
        try {
            await addMemory(fact, 'chat');
            addToast('Saved to memory', 'success');
        } catch {
            addToast('Could not save memory', 'error');
        }
    }, [memorySuggestions, addToast]);

    const saveAllMemorySuggestions = useCallback(async () => {
        const items = [...memorySuggestions];
        if (items.length === 0) return;
        setMemorySuggestions([]);
        try {
            await addMemoriesBulk(items, 'chat');
            addToast(
                items.length === 1 ? 'Saved to memory' : `Saved ${items.length} memories`,
                'success'
            );
        } catch {
            addToast('Could not save memories', 'error');
        }
    }, [memorySuggestions, addToast]);

    const stopGeneration = useCallback(() => {
        if (abortControllerRef.current) {
            abortControllerRef.current.abort();
            abortControllerRef.current = null;
            setIsLoading(false);
        }
    }, []);

    const processChatStream = async (
        text: string, 
        attachments: Attachment[], 
        updatedSessionId: string,
        currentMessages: Message[],
        activeSkill?: Skill | null,
        workspaceContext?: { projectContext?: string; recallContext?: string }
    ) => {
        const aiMsgId = uuidv4();
        // Use Factory for Placeholder
        const placeholderMsg = createMessage(Role.MODEL, '', MessageType.TEXT, undefined, aiMsgId);

        // Add placeholder for streaming
        await sessionActions.addMessage(updatedSessionId, placeholderMsg);

        let lastUpdate = 0;
        let notifiedFallbackThisTurn = false;
        let notifiedGroqFallbackThisTurn = false;

        const handleFallbackNotice = (notice: StreamFallbackNotice) => {
            if (notice.reason === 'groq_fallback') {
                if (notifiedGroqFallbackThisTurn) return;
                notifiedGroqFallbackThisTurn = true;
                addToast('Switched to backup model (high load).', 'info');
                return;
            }
            if (notifiedFallbackThisTurn) return;
            notifiedFallbackThisTurn = true;
            if (notice.reason === 'quota_cooldown') {
                addToast(
                    notice.toModel
                        ? `Rate limit reached — switched to backup (${notice.toModel})`
                        : 'Rate limit reached — switched to backup route',
                    'info'
                );
            } else if (notice.reason === 'local_fallback') {
                addToast('Cloud AI unavailable — using local backup model', 'info');
            } else {
                addToast(
                    notice.toModel
                        ? `Primary model busy — switched to ${notice.toModel}`
                        : 'Primary route busy — switched to backup route',
                    'info'
                );
            }
        };

        const { text: fullResponseText, metadata, toolCalls } = await streamChatResponse(
            currentMessages, // Pass the messages *before* the placeholder
            text,
            attachments,
            (chunkText, chunkMetadata) => {
                const now = Date.now();
                // Throttle UI updates
                if (now - lastUpdate > STREAMING_UPDATE_INTERVAL_MS) {
                    lastUpdate = now;
                    sessionActions.updateMessageContent(updatedSessionId, aiMsgId, chunkText, false, chunkMetadata);
                }
            },
            userName,
            currentModeRef.current,
            abortControllerRef.current?.signal,
            activeSkill,
            workspaceContext,
            handleFallbackNotice
        );

        // Final save with complete text and metadata
        sessionActions.updateMessageContent(updatedSessionId, aiMsgId, fullResponseText, true, metadata);

        // --- Handle Tool Calls via Delegate ---
        await executeToolCalls(toolCalls, updatedSessionId);

        return fullResponseText;
    };

    // --- Main Actions ---

    const sendMessage = useCallback(async (text: string, attachments: Attachment[]) => {
        const session = sessionActions.getCurrentSession();
        if (!session) return;

        // Reset state for new request
        if (abortControllerRef.current) abortControllerRef.current.abort();
        abortControllerRef.current = new AbortController();
        extractSeqRef.current += 1;
        const seq = extractSeqRef.current;
        setMemorySuggestions([]);
        setError(null);
        setIsLoading(true);
        if (onSendStart) onSendStart();

        const isFirstUserMessage = session.messages.length <= 1;

        // 1. Add User Message via Factory
        const userMsg = createMessage(Role.USER, text, MessageType.TEXT, attachments);

        // We optimistically add the message to the UI
        const updatedSession = await sessionActions.addMessage(session.id, userMsg, true);
        if (!updatedSession) return;

        try {
            const sessionSkillId = updatedSession.skillId || session.skillId;
            const activeSkill = sessionSkillId
                ? (resolveSkillForSession ? resolveSkillForSession(sessionSkillId) : resolveActiveSkill(sessionSkillId))
                : null;

            const sessionProjectId = updatedSession.projectId || session.projectId;
            const activeProject = sessionProjectId
                ? resolveProjectById(sessionProjectId, projectsRef.current)
                : null;
            const projectContext = buildProjectPromptContext(activeProject);
            const recallContext =
                recallEnabledRef.current && text.trim().length > 0 && currentModeRef.current !== AppMode.IMAGE
                    ? buildWorkspaceRecallContext({
                          currentSessionId: updatedSession.id,
                          currentProjectId: sessionProjectId,
                          query: text,
                          sessions: sessionsRef.current,
                          projects: projectsRef.current,
                      })
                    : undefined;

            // For chat streaming, we use the updated session state
            const fullResponseText = await processChatStream(
                text,
                attachments,
                updatedSession.id,
                updatedSession.messages,
                activeSkill,
                { projectContext, recallContext }
            );

            // Auto-rename with a smart concise title after the first exchange
            if (isFirstUserMessage && fullResponseText && sessionActions.autoRenameSession) {
                const fallbackTitle = updatedSession.title;
                sessionActions
                    .autoRenameSession(updatedSession.id, {
                        userMessage: text,
                        assistantMessage: fullResponseText,
                        onlyIfCurrentTitle: fallbackTitle,
                    })
                    .catch(() => {});
            }

            // Extract candidate facts to suggest for Personal Intelligence memory
            if (
                text.trim().length >= 8 &&
                fullResponseText &&
                currentModeRef.current !== AppMode.IMAGE
            ) {
                extractChatMemorySuggestions(text, fullResponseText)
                    .then((suggestions) => {
                        if (extractSeqRef.current === seq && suggestions.length > 0) {
                            setMemorySuggestions(suggestions);
                        }
                    })
                    .catch(() => {});
            }

        } catch (err: any) {
            // Ignore user-initiated aborts
            if (err.message === "Aborted by user") {
                console.log("Generation stopped by user");
                return;
            }

            console.error(err);
            const errorMessage = err.message || "Unknown error";
            setError(errorMessage);
            
            // Use Factory for Error Message
            const errorMsg = createMessage(Role.SYSTEM, `**System Alert:** ${errorMessage}`, MessageType.ERROR);
            
            await sessionActions.addMessage(updatedSession.id, errorMsg);
        } finally {
            setIsLoading(false);
            abortControllerRef.current = null;
        }

    }, [sessionActions, userName, resolveSkillForSession, onSendStart, executeToolCalls]);

    const retryMessage = useCallback(async (msgId: string) => {
        const session = sessionActions.getCurrentSession();
        if (!session) return;

        const targetIndex = session.messages.findIndex(m => m.id === msgId);
        if (targetIndex === -1) return;

        // Find the last user message before this point
        let userMsgIndex = -1;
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
        
        // Rewind history
        const newMessages = session.messages.slice(0, userMsgIndex);
        await sessionActions.setSessionMessages(session.id, newMessages);
        
        // Trigger send
        setTimeout(() => {
            sendMessage(text, attachments);
        }, 50);
    }, [sessionActions, sendMessage]);

    const editMessage = useCallback(async (msgId: string, newText: string) => {
        const session = sessionActions.getCurrentSession();
        if (!session) return;
        
        const targetIndex = session.messages.findIndex(m => m.id === msgId);
        if (targetIndex === -1) return;

        const originalAttachments = session.messages[targetIndex].attachments || [];
        // Rewind to just before the edited message
        const newMessages = session.messages.slice(0, targetIndex);

        await sessionActions.setSessionMessages(session.id, newMessages);

        setTimeout(() => {
            sendMessage(newText, originalAttachments);
        }, 50);
    }, [sessionActions, sendMessage]);

    return {
        isLoading,
        error,
        sendMessage,
        stopGeneration,
        retryMessage,
        editMessage,
        memorySuggestions,
        saveMemorySuggestion,
        saveAllMemorySuggestions,
        dismissMemorySuggestion,
        clearMemorySuggestions,
    };
};