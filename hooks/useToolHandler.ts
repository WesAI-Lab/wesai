import { useCallback } from 'react';
import { generateImage } from '../services/geminiService';
import { createMessage } from '../utils/appUtils';
import { Role, MessageType, Message } from '../types';

interface SessionActions {
    addMessage: (sessionId: string, message: Message, updateTitle?: boolean) => Promise<any>;
}

export const useToolHandler = (sessionActions: SessionActions) => {
    
    /**
     * Handles the specific logic for generating images and injecting them into the chat.
     */
    const processImageRequest = useCallback(async (
        prompt: string, 
        sessionId: string
    ) => {
        try {
            // Generate the image using the service
            const result = await generateImage(prompt);
            
            // Create a structured message for the image
            const aiMsg = createMessage(Role.MODEL, result.url, MessageType.IMAGE);
            
            // Inject into session
            await sessionActions.addMessage(sessionId, aiMsg);
        } catch (err: any) {
            console.error("Tool Execution Failed: Image Gen", err);
            
            // Graceful error handling in the UI
            const errorMsg = createMessage(
                Role.SYSTEM, 
                `**Image Generation Failed:** ${err.message}`, 
                MessageType.ERROR
            );
            await sessionActions.addMessage(sessionId, errorMsg);
        }
    }, [sessionActions]);

    /**
     * The main switchboard for executing tool calls returned by the Model.
     * Decouples the "Tool Finding" loop from the "Chat Stream".
     */
    const executeToolCalls = useCallback(async (toolCalls: any[], sessionId: string) => {
        if (!toolCalls || toolCalls.length === 0) return;

        // Process sequentially to maintain conversation order
        for (const call of toolCalls) {
            switch (call.name) {
                case 'generate_image':
                    if (call.args && call.args.prompt) {
                        const prompt = call.args.prompt as string;
                        await processImageRequest(prompt, sessionId);
                    }
                    break;
                
                // Future expansion:
                // case 'google_search': ...
                // case 'execute_python': ...
                
                default:
                    console.warn(`Unknown tool call detected: ${call.name}`);
                    break;
            }
        }
    }, [processImageRequest]);

    return {
        executeToolCalls
    };
};