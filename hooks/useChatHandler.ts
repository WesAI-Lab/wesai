
import { useState, useCallback, useRef, useEffect } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { AppMode, Message, Role, MessageType, Attachment } from '../types';
import { streamChatResponse, generateImage } from '../services/geminiService';
import { STREAMING_UPDATE_INTERVAL_MS } from '../constants';

interface SessionActions {
    getCurrentSession: () => any;
    addMessage: (sessionId: string, message: Message, updateTitle?: boolean) => Promise<any>;
    updateMessageContent: (sessionId: string, messageId: string, content: string, isFinal: boolean) => void;
    setSessionMessages: (sessionId: string, messages: Message[]) => Promise<void>;
}

interface UseChatHandlerProps {
    sessionActions: SessionActions;
    userName: string;
    currentMode: AppMode;
    onSendStart?: () => void;
}

/**
 * Orchestrates the chat interaction logic, including sending messages,
 * handling streaming responses, image generation, retries, and editing.
 */
export const useChatHandler = ({
    sessionActions,
    userName,
    currentMode,
    onSendStart
}: UseChatHandlerProps) => {
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const abortControllerRef = useRef<AbortController | null>(null);
    
    // Use a ref for currentMode to access the latest value inside async callbacks
    // without triggering unnecessary re-creations of the sendMessage function.
    const currentModeRef = useRef(currentMode);
    useEffect(() => { currentModeRef.current = currentMode; }, [currentMode]);

    const stopGeneration = useCallback(() => {
        if (abortControllerRef.current) {
            abortControllerRef.current.abort();
            abortControllerRef.current = null;
            setIsLoading(false);
        }
    }, []);

    const sendMessage = useCallback(async (text: string, attachments: Attachment[]) => {
        const session = sessionActions.getCurrentSession();
        if (!session) return;

        // Reset state for new request
        if (abortControllerRef.current) abortControllerRef.current.abort();
        abortControllerRef.current = new AbortController();
        setError(null);
        setIsLoading(true);
        if (onSendStart) onSendStart();

        // 1. Add User Message
        const userMsg: Message = {
            id: uuidv4(),
            role: Role.USER,
            content: text,
            type: MessageType.TEXT,
            timestamp: Date.now(),
            attachments: attachments
        };

        const updatedSession = await sessionActions.addMessage(session.id, userMsg, true);
        if (!updatedSession) return;

        try {
            const mode = currentModeRef.current;

            // 2A. Image Generation Mode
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
            // 2B. Standard Chat / Reasoning / Video Analysis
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

                const fullResponseText = await streamChatResponse(
                    updatedSession.messages,
                    text,
                    attachments,
                    (chunkText) => {
                        const now = Date.now();
                        // Throttle UI updates
                        if (now - lastUpdate > STREAMING_UPDATE_INTERVAL_MS) {
                            lastUpdate = now;
                            sessionActions.updateMessageContent(updatedSession.id, aiMsgId, chunkText, false);
                        }
                    },
                    userName,
                    mode,
                    abortControllerRef.current?.signal
                );

                // Final save
                sessionActions.updateMessageContent(updatedSession.id, aiMsgId, fullResponseText, true);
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

    }, [sessionActions, userName, onSendStart]);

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
        editMessage
    };
};
