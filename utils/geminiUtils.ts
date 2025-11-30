import { Message, Role, AppMode } from '../types';
import { Content, Part, GoogleGenAI } from "@google/genai";
import { 
    VIDEO_MODEL, 
    THINKING_MODEL, 
    SEARCH_MODEL, 
    FAST_MODEL, 
    TEXT_MODEL
} from '../constants';
import { getSystemInstruction } from './promptUtils';

const CONNECT_TIMEOUT_MS = 15000; // 15s timeout for initial handshake

/**
 * Converts internal message history into the specific Content format required by Gemini.
 * OPTIMIZATION: Uses a single-pass reduce instead of map/filter chains for efficiency.
 */
export const convertHistoryToGeminiParts = (history: Message[]): Content[] => {
    return history.reduce<Content[]>((acc, m) => {
        // Skip error messages or system alerts
        if (m.type === 'error') return acc;

        const parts: Part[] = [];

        // 1. Add attachments (Images/Videos) - Gemini prefers media first
        if (m.attachments?.length) {
            m.attachments.forEach(att => {
                parts.push({
                    inlineData: {
                        mimeType: att.mimeType,
                        data: att.data
                    }
                });
            });
        }

        // 2. Add text content
        if (m.content) {
            parts.push({ text: m.content });
        }

        // 3. Validation: Only add if there is actual content (Gemini rejects empty parts lists)
        if (parts.length > 0) {
            acc.push({
                role: m.role === Role.USER ? 'user' : 'model',
                parts: parts
            });
        }

        return acc;
    }, []);
};

/**
 * Configuration map for Model Selection Logic
 * Centralizes the logic for which model and config to use based on the active AppMode
 */
export const getModelConfiguration = (mode: AppMode, hasVideo: boolean) => {
    // If video content is present, force Video Model regardless of mode (unless specialized logic overrides)
    if (hasVideo || mode === AppMode.VIDEO) {
        return {
            model: VIDEO_MODEL,
            config: { temperature: 0.7 }
        };
    }

    switch (mode) {
        case AppMode.THINKING:
            return {
                model: THINKING_MODEL,
                config: { 
                    // Adjusted for Gemini 2.5 Flash limits (Max 24,576). 
                    // Setting to 16,000 to be safe and leave room for output tokens.
                    thinkingConfig: { thinkingBudget: 16000 },
                    temperature: 0.7 
                }
            };
        case AppMode.FAST:
            return {
                model: FAST_MODEL,
                config: { temperature: 0.7 }
            };
        case AppMode.SEARCH: 
            // Legacy/Fallback: Even if UI removes it, we handle it just in case
            return {
                model: SEARCH_MODEL,
                config: { 
                    tools: [{ googleSearch: {} }],
                    temperature: 0.7 
                }
            };
        case AppMode.CHAT:
        default:
            // Native Search Integration: We now enable search tools by default in standard chat.
            // The model determines when to use it.
            return {
                model: TEXT_MODEL,
                config: { 
                    tools: [{ googleSearch: {} }],
                    temperature: 0.7 
                }
            };
    }
};

/**
 * Builds the complete chat configuration object, including system instructions
 * and user-defined "Neural Imprint" overrides.
 */
export const constructChatConfig = (mode: AppMode, hasVideo: boolean, userName: string, currentMessage: string = "") => {
    // 1. Get Base Model & Config
    const { model, config: baseChatConfig } = getModelConfiguration(mode, hasVideo);

    // 2. Generate Base System Instruction (passing currentMessage for Founder Password check)
    const systemInstruction = getSystemInstruction(userName, currentMessage);

    // 3. Retrieve Custom "Neural Imprint" from Storage
    const customInstruction = typeof window !== 'undefined' ? localStorage.getItem('wesai_custom_instruction') : null;

    // 4. Combine Instructions
    const finalSystemInstruction = customInstruction 
        ? `${systemInstruction}\n\n**User Custom Protocol:**\n${customInstruction}` 
        : systemInstruction;

    // 5. Construct Final Config
    const chatConfig = {
        ...baseChatConfig,
        systemInstruction: finalSystemInstruction,
    };

    return { model, chatConfig };
};

/**
 * Helper to establish the chat stream with timeout logic.
 * Encapsulates the handshake process to keep the main service clean.
 */
export const establishChatStream = async (
    ai: GoogleGenAI, 
    model: string, 
    historyParts: any[], 
    chatConfig: any, 
    messageParts: Part[]
) => {
    // Re-create chat session on every attempt to ensure clean state
    const chat = ai.chats.create({
      model: model,
      history: historyParts,
      config: chatConfig
    });

    // Use sendMessageStream with a Timeout Race
    const streamPromise = chat.sendMessageStream({ message: messageParts });
    
    const timeoutPromise = new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error("Network Timeout: The model took too long to begin responding.")), CONNECT_TIMEOUT_MS);
    });

    // Race the stream start against the timeout
    return Promise.race([streamPromise, timeoutPromise]);
};

/**
 * Robust error parsing for Gemini API responses.
 * Handles nested JSON errors, quota limits, and generic network issues.
 */
export const parseGeminiError = (e: any): string => {
    let msg = e.message || "Unknown error";
      
    // Attempt to parse nested JSON error structures often returned by the SDK/API
    const jsonMatch = msg.match(/\{.*"error":.*\}/s);
    
    if (jsonMatch) {
        try {
            const parsed = JSON.parse(jsonMatch[0]);
            const errDetails = parsed.error;
            
            if (errDetails) {
                 if (errDetails.code === 429 || errDetails.status === 'RESOURCE_EXHAUSTED') {
                     const stringified = JSON.stringify(errDetails);
                     if (stringified.includes("limit: 0")) {
                         return "Service Unavailable: The Free Tier limit for this model is 0. Please check your billing.";
                     }
                     
                     const retryInfo = errDetails.details?.find((d: any) => d.retryDelay);
                     if (retryInfo) {
                         return `System Busy: Please retry in ${retryInfo.retryDelay}.`;
                     }
                     
                     return "Quota Exceeded: You have hit the rate limit. Please try again later.";
                 }
                 
                 if (errDetails.message) {
                     return errDetails.message;
                 }
            }
        } catch (parseErr) {
            // Fallback to original message if parsing fails
        }
    }

    if (msg.includes("429") || msg.toLowerCase().includes("quota")) {
         return "High traffic or quota exceeded. Please try again later.";
    }
    
    return msg;
};

/**
 * Processes raw grounding chunks into a clean list of sources.
 * Used to populate the GroundingSources component.
 */
export const processGroundingMetadata = (groundingChunks: any[]) => {
    if (!groundingChunks || groundingChunks.length === 0) return [];

    const sources = groundingChunks
        .filter((chunk: any) => chunk.web?.uri && chunk.web?.title)
        .map((chunk: any) => ({ uri: chunk.web.uri, title: chunk.web.title }));
      
    // Deduplicate sources based on URI
    const uniqueSources = Array.from(new Map(sources.map((s:any) => [s.uri, s])).values());
    
    return uniqueSources;
};