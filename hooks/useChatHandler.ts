import { useState, useCallback, useRef, useEffect } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { AppMode, Message, Role, MessageType, Attachment, GroundingSource, Skill, Project, Session } from '../types';
import {
    resolveAutoSkillForPrompt,
    streamChatResponse,
    type StreamFallbackNotice,
} from '../services/geminiService';
import {
    extractChatMemorySuggestions,
    addMemory,
    addMemoriesBulk,
} from '../services/memoryService';
import { resolveActiveSkill } from '../services/skillsService';
import { SKILL_TEMPLATES } from '../data/skills';
import { STREAMING_UPDATE_INTERVAL_MS } from '../constants';
import { createMessage } from '../utils/appUtils';
import { isAutoSkillMode } from '../utils/skillUtils';
import { buildProjectPromptContext, resolveProjectById } from '../utils/projectUtils';
import { buildWorkspaceRecallContext } from '../utils/workspaceRecallUtils';
import { useToolHandler } from './useToolHandler';
import { useToast } from '../contexts/ToastContext';
import { removeSingleModelMessage, removeUserMessageWithReply } from '../utils/messageUtils';
import { generateSessionTemplateAutoTags } from '../utils/templateAutoTagUtils';

export interface AutoPickedSkillMeta {
    skill: Skill;
    source: 'auto-local' | 'auto-ai';
    reason?: string;
}

interface SessionActions {
    getSession?: (id: string) => Session | undefined;
    getCurrentSession: () => Session | undefined;
    addMessage: (sessionId: string, message: Message, updateTitle?: boolean) => Promise<any>;
    updateMessageContent: (sessionId: string, messageId: string, content: string, isFinal: boolean, metadata?: GroundingSource[]) => void;
    setSessionMessages: (sessionId: string, messages: Message[]) => Promise<void>;
    updateSessionTags?: (id: string, tags: string[]) => Promise<string[]>;
    autoRenameSession?: (sessionId: string, opts?: { userMessage?: string; assistantMessage?: string; onlyIfCurrentTitle?: string }) => Promise<string | null>;
}

interface UseChatHandlerProps {
    sessionActions: SessionActions;
    userName: string;
    currentMode: AppMode;
    aiEnabled?: boolean;
    onSandboxSubmit?: (params: {
        text: string;
        attachments: Attachment[];
        sessionId: string;
        messageId: string;
        sessionTitle?: string;
    }) => void | Promise<void>;
    sessions?: Session[];
    projects?: Project[];
    customSkills?: Skill[];
    workspaceRecallEnabled?: boolean;
    resolveSkillForSession?: (skillId?: string) => Skill | null;
    getArtifactContext?: () => string | undefined;
    onAssistantReplyComplete?: (fullResponseText: string) => void | Promise<void>;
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
    aiEnabled = true,
    onSandboxSubmit,
    sessions = [],
    projects = [],
    customSkills = [],
    workspaceRecallEnabled = true,
    resolveSkillForSession,
    getArtifactContext,
    onAssistantReplyComplete,
    onSendStart
}: UseChatHandlerProps) => {
    const [isLoading, setIsLoading] = useState(false);
    const [isRoutingSkill, setIsRoutingSkill] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [memorySuggestions, setMemorySuggestions] = useState<string[]>([]);
    const [autoPickedSkillsByMsgId, setAutoPickedSkillsByMsgId] = useState<Record<string, AutoPickedSkillMeta>>({});
    const [fallbackNoticesByMsgId, setFallbackNoticesByMsgId] = useState<Record<string, StreamFallbackNotice>>({});
    const [lastAutoPickedSkillBySession, setLastAutoPickedSkillBySession] = useState<Record<string, Skill | null>>({});
    const abortControllerRef = useRef<AbortController | null>(null);
    const extractSeqRef = useRef(0);
    const { addToast } = useToast();
    
    // Delegate Tool Logic (The Hands)
    const { executeToolCalls } = useToolHandler(sessionActions);
    
    // Refs to keep latest state inside async callbacks
    const aiEnabledRef = useRef(aiEnabled);
    aiEnabledRef.current = aiEnabled;
    const onSandboxSubmitRef = useRef(onSandboxSubmit);
    onSandboxSubmitRef.current = onSandboxSubmit;
    const currentModeRef = useRef(currentMode);
    useEffect(() => { currentModeRef.current = currentMode; }, [currentMode]);
    const sessionsRef = useRef(sessions);
    useEffect(() => { sessionsRef.current = sessions; }, [sessions]);
    const projectsRef = useRef(projects);
    useEffect(() => { projectsRef.current = projects; }, [projects]);
    const customSkillsRef = useRef(customSkills);
    useEffect(() => { customSkillsRef.current = customSkills; }, [customSkills]);
    const recallEnabledRef = useRef(workspaceRecallEnabled);
    useEffect(() => { recallEnabledRef.current = workspaceRecallEnabled; }, [workspaceRecallEnabled]);
    const getArtifactContextRef = useRef(getArtifactContext);
    useEffect(() => { getArtifactContextRef.current = getArtifactContext; }, [getArtifactContext]);
    const onAssistantReplyCompleteRef = useRef(onAssistantReplyComplete);
    useEffect(() => { onAssistantReplyCompleteRef.current = onAssistantReplyComplete; }, [onAssistantReplyComplete]);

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
            setIsRoutingSkill(false);
            setIsLoading(false);
        }
    }, []);

    const processChatStream = async (
        text: string, 
        attachments: Attachment[], 
        updatedSessionId: string,
        currentMessages: Message[],
        activeSkill?: Skill | null,
        autoSkillMeta?: AutoPickedSkillMeta | null,
        workspaceContext?: {
            projectContext?: string;
            recallContext?: string;
            artifactContext?: string;
            currentTags?: string[];
            currentProjectTags?: string[];
        }
    ) => {
        const aiMsgId = uuidv4();
        if (autoSkillMeta) {
            setAutoPickedSkillsByMsgId((prev) => ({ ...prev, [aiMsgId]: autoSkillMeta }));
        }
        // Use Factory for Placeholder
        const placeholderMsg = createMessage(Role.MODEL, '', MessageType.TEXT, undefined, aiMsgId);

        // Add placeholder for streaming
        await sessionActions.addMessage(updatedSessionId, placeholderMsg);

        let lastUpdate = 0;
        let notifiedFallbackThisTurn = false;
        let notifiedGroqFallbackThisTurn = false;

        const handleFallbackNotice = (notice: StreamFallbackNotice) => {
            setFallbackNoticesByMsgId((prev) => ({ ...prev, [aiMsgId]: notice }));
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

    const sendMessage = useCallback(async (text: string, attachments: Attachment[], options?: { forceAi?: boolean }) => {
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
        if (!updatedSession) {
            setIsLoading(false);
            return;
        }

        // Sandbox Mode (AI Off): save the user message/attachments cleanly without loading or calling any AI models
        if (!aiEnabledRef.current && !options?.forceAi) {
            try {
                await onSandboxSubmitRef.current?.({
                    text,
                    attachments,
                    sessionId: updatedSession.id,
                    messageId: userMsg.id,
                    sessionTitle: updatedSession.title,
                });
            } catch (sandboxErr) {
                console.warn('Sandbox submission failed:', sandboxErr);
            } finally {
                setIsRoutingSkill(false);
                setIsLoading(false);
                abortControllerRef.current = null;
            }
            return;
        }

        try {
            const sessionSkillId = updatedSession.skillId || session.skillId;
            let activeSkill: Skill | null = null;
            let autoSkillMeta: AutoPickedSkillMeta | null = null;

            if (isAutoSkillMode(sessionSkillId)) {
                const availableSkills = [...customSkillsRef.current, ...SKILL_TEMPLATES];
                const recentUserMessages = updatedSession.messages
                    .slice(0, -1)
                    .filter((m) => m.role === Role.USER && m.content?.trim())
                    .slice(-3)
                    .map((m) => m.content.trim());

                setIsRoutingSkill(true);
                try {
                    const resolution = await resolveAutoSkillForPrompt({
                        prompt: text,
                        allSkills: availableSkills,
                        recentUserMessages,
                        mode: currentModeRef.current,
                        hasAttachments: attachments.length > 0,
                        signal: abortControllerRef.current?.signal,
                    });
                    activeSkill = resolution.skill;
                    if (activeSkill && (resolution.source === 'auto-local' || resolution.source === 'auto-ai')) {
                        autoSkillMeta = {
                            skill: activeSkill,
                            source: resolution.source,
                            reason: resolution.reason,
                        };
                    }
                    setLastAutoPickedSkillBySession((prev) => ({
                        ...prev,
                        [updatedSession.id]: activeSkill,
                    }));
                } finally {
                    setIsRoutingSkill(false);
                }
            } else if (sessionSkillId) {
                activeSkill = resolveSkillForSession
                    ? resolveSkillForSession(sessionSkillId)
                    : resolveActiveSkill(sessionSkillId);
            }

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
                          currentTags: updatedSession.tags,
                          query: text,
                          sessions: sessionsRef.current,
                          projects: projectsRef.current,
                      })
                    : undefined;

            const artifactContext =
                currentModeRef.current !== AppMode.IMAGE
                    ? getArtifactContextRef.current?.()
                    : undefined;

            // For chat streaming, we use the updated session state
            const fullResponseText = await processChatStream(
                text,
                attachments,
                updatedSession.id,
                updatedSession.messages,
                activeSkill,
                autoSkillMeta,
                {
                    projectContext,
                    recallContext,
                    artifactContext,
                    currentTags: updatedSession.tags,
                    currentProjectTags: activeProject?.presetTags,
                }
            );

            if (fullResponseText && onAssistantReplyCompleteRef.current) {
                try {
                    await onAssistantReplyCompleteRef.current(fullResponseText);
                } catch (syncErr) {
                    console.warn('Artifact reply auto-sync failed:', syncErr);
                }
            }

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

            // Auto-tag untagged chats after first exchange based on folder templates & custom folders
            if (isFirstUserMessage && fullResponseText && sessionActions.updateSessionTags) {
                const latestSession = sessionActions.getSession?.(updatedSession.id) ?? updatedSession;
                if ((latestSession.tags?.length ?? 0) === 0) {
                    const sessionWithReply: Session = {
                        ...latestSession,
                        messages: [
                            ...updatedSession.messages,
                            createMessage(Role.MODEL, fullResponseText),
                        ],
                    };
                    const autoTagResult = generateSessionTemplateAutoTags(
                        sessionWithReply,
                        projectsRef.current,
                        { maxTags: 3 }
                    );
                    if (autoTagResult.tags.length > 0) {
                        sessionActions.updateSessionTags(updatedSession.id, autoTagResult.tags).catch(() => {});
                    }
                }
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
            setIsRoutingSkill(false);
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
        if (targetIndex === -1 || session.messages[targetIndex].role !== Role.USER) return;
        if (!newText.trim()) return;

        const originalAttachments = session.messages[targetIndex].attachments || [];
        // Rewind to just before the edited message
        const newMessages = session.messages.slice(0, targetIndex);

        await sessionActions.setSessionMessages(session.id, newMessages);

        setTimeout(() => {
            sendMessage(newText, originalAttachments);
        }, 50);
    }, [sessionActions, sendMessage]);

    const deleteMessage = useCallback(async (msgId: string) => {
        const session = sessionActions.getCurrentSession();
        if (!session) return { removedReply: false, removedCount: 0 };

        const target = session.messages.find((m) => m.id === msgId);
        const result = target?.role === Role.MODEL
            ? removeSingleModelMessage(session.messages, msgId)
            : removeUserMessageWithReply(session.messages, msgId);
        if (result.removedCount === 0) return result;

        await sessionActions.setSessionMessages(session.id, result.nextMessages);
        return result;
    }, [sessionActions]);

    return {
        isLoading,
        isRoutingSkill,
        error,
        autoPickedSkillsByMsgId,
        fallbackNoticesByMsgId,
        lastAutoPickedSkillBySession,
        sendMessage,
        stopGeneration,
        retryMessage,
        editMessage,
        deleteMessage,
        memorySuggestions,
        saveMemorySuggestion,
        saveAllMemorySuggestions,
        dismissMemorySuggestion,
        clearMemorySuggestions,
    };
};