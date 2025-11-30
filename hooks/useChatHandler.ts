import { useState, useCallback, useRef, useEffect } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { AppMode, Message, Role, MessageType, Attachment, GroundingSource } from '../types';
import { streamChatResponse, generateImage } from '../services/geminiService';
import { STREAMING_UPDATE_INTERVAL_MS } from '../constants';
import { createMessage } from '../utils/appUtils';

interface SessionActions {
    getCurrentSession: () => any;
    addMessage: (sessionId: string, message: Message, updateTitle?: boolean) => Promise<any>;
    updateMessageContent: (sessionId: string, messageId: string, content: string, isFinal: boolean, metadata?: GroundingSource[]) => void;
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
    const currentModeRef = useRef(currentMode);
    useEffect(() => { currentModeRef.current = currentMode; }, [currentMode]);

    const stopGeneration = useCallback(() => {
        if (abortControllerRef.current) {
            abortControllerRef.current.abort();
            abortControllerRef.current = null;
            setIsLoading(false);
        }
    }, []);

    // --- Internal Logic Handlers ---

    const processImageRequest = async (
        text: string, 
        updatedSessionId: string
    ) => {
        try {
            // Add a temporary "Generating..." indicator could be done here if needed
            // But we'll just show the result when done
            const result = await generateImage(text);
            
            // Use Factory for Image Message
            const aiMsg = createMessage(Role.MODEL, result.url, MessageType.IMAGE);
            await sessionActions.addMessage(updatedSessionId, aiMsg);
        } catch (err: any) {
            // If image generation fails, we should let the user know, but maybe as a system error message
            console.error("Image generation failed", err);
             const errorMsg = createMessage(Role.SYSTEM, `**Image Generation Failed:** ${err.message}`, MessageType.ERROR);
             await sessionActions.addMessage(updatedSessionId, errorMsg);
        }
    };

    const processChatStream = async (
        text: string, 
        attachments: Attachment[], 
        updatedSessionId: string,
        currentMessages: Message[]
    ) => {
        const aiMsgId = uuidv4();
        // Use Factory for Placeholder
        const placeholderMsg = createMessage(Role.MODEL, '', MessageType.TEXT, undefined, aiMsgId);

        // Add placeholder for streaming
        await sessionActions.addMessage(updatedSessionId, placeholderMsg);

        let lastUpdate = 0;

        const { text: fullResponseText, metadata, toolCalls } = await streamChatResponse(
            currentMessages, // Pass the messages *before* the placeholder (or inclusive, depending on utils)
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
            abortControllerRef.current?.signal
        );

        // Final save with complete text and metadata
        sessionActions.updateMessageContent(updatedSessionId, aiMsgId, fullResponseText, true, metadata);

        // --- Handle Tool Calls (e.g., Image Generation) ---
        if (toolCalls && toolCalls.length > 0) {
            for (const call of toolCalls) {
                if (call.name === 'generate_image' && call.args && call.args.prompt) {
                    const prompt = call.args.prompt as string;
                    await processImageRequest(prompt, updatedSessionId);
                }
            }
        }
    };

    // --- Main Actions ---

    const sendMessage = useCallback(async (text: string, attachments: Attachment[]) => {
        const session = sessionActions.getCurrentSession();
        if (!session) return;

        // Reset state for new request
        if (abortControllerRef.current) abortControllerRef.current.abort();
        abortControllerRef.current = new AbortController();
        setError(null);
        setIsLoading(true);
        if (onSendStart) onSendStart();

        // 1. Add User Message via Factory
        const userMsg = createMessage(Role.USER, text, MessageType.TEXT, attachments);

        // We optimistically add the message to the UI
        const updatedSession = await sessionActions.addMessage(session.id, userMsg, true);
        if (!updatedSession) return;

        try {
            // For chat streaming, we use the updated session state
            // Unified Chat mode now handles text, search, and image generation automatically
            await processChatStream(text, attachments, updatedSession.id, updatedSession.messages);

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