import { Message, Role, AppMode } from '../types';
import { Content, Part } from "@google/genai";
import { 
    VIDEO_MODEL, 
    THINKING_MODEL, 
    SEARCH_MODEL, 
    FAST_MODEL, 
    TEXT_MODEL 
} from '../constants';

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
                    thinkingConfig: { thinkingBudget: 32768 },
                    temperature: 0.7 
                }
            };
        case AppMode.SEARCH:
            return {
                model: SEARCH_MODEL,
                config: { 
                    tools: [{ googleSearch: {} }],
                    temperature: 0.7 
                }
            };
        case AppMode.FAST:
            return {
                model: FAST_MODEL,
                config: { temperature: 0.7 }
            };
        case AppMode.CHAT:
        default:
            return {
                model: TEXT_MODEL,
                config: { temperature: 0.7 }
            };
    }
};