import { FunctionDeclaration, Type } from "@google/genai";
import { AppMode } from '../types';
import { 
    VIDEO_MODEL, 
    THINKING_MODEL, 
    SEARCH_MODEL, 
    TEXT_MODEL,
    LIVE_MODEL
} from '../constants';
import { getSystemInstruction } from './promptUtils';

// --- Tool Definitions ---

export const generateImageTool: FunctionDeclaration = {
    name: "generate_image",
    description: "Generates an image based on a text prompt. Use this when the user asks to draw, create, or generate an image.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        prompt: {
          type: Type.STRING,
          description: "The detailed description of the image to generate."
        }
      },
      required: ["prompt"]
    }
};

/**
 * Helper to detect image generation intent from the prompt.
 * Used to exclusively enable the Image Tool and disable Search to prevent API conflicts.
 */
export const isImageIntent = (text: string): boolean => {
    const t = text.toLowerCase();
    // Check for strong creation verbs + nouns
    return (
        /generate (an? )?(image|picture|photo|art|visual)/i.test(t) ||
        /create (an? )?(image|picture|photo|art|visual)/i.test(t) ||
        /draw (an? )?(picture|image|sketch)/i.test(t) ||
        // Handle specific requests like "image of a cat"
        /^image of/i.test(t)
    );
};

/**
 * Configuration map for Model Selection Logic
 * Centralizes the logic for which model and config to use based on the active AppMode
 */
export const getModelConfiguration = (mode: AppMode, hasVideo: boolean, currentMessage: string = "") => {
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
                    // Adjusted for Gemini 2.5 Flash limits.
                    thinkingConfig: { thinkingBudget: 16000 },
                    temperature: 0.7 
                }
            };
        case AppMode.LIVE:
             // Live is handled by a separate WebSocket hook, but config provided here for reference
             return { model: LIVE_MODEL, config: {} };
        
        // Explicit Modes: Force specific tools
        case AppMode.IMAGE:
             return {
                model: TEXT_MODEL,
                config: { 
                    tools: [{ functionDeclarations: [generateImageTool] }],
                    temperature: 0.7 
                }
            };
        case AppMode.SEARCH:
             return {
                model: TEXT_MODEL,
                config: { 
                    tools: [{ googleSearch: {} }],
                    temperature: 0.7 
                }
            };

        // Generalist Modes: Dynamic Intent Detection
        case AppMode.CHAT:
        case AppMode.FAST:
        default:
            // CRITICAL: We must mutually exclude Google Search and Function Declarations
            // to avoid "INVALID_ARGUMENT: Tool use with function calling is unsupported".
            
            if (isImageIntent(currentMessage)) {
                return {
                    model: TEXT_MODEL,
                    config: { 
                        tools: [{ functionDeclarations: [generateImageTool] }],
                        temperature: 0.7 
                    }
                };
            }

            // Default to Search enabled for general queries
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
    // 1. Get Base Model & Config (Passing currentMessage for Tool Selection)
    const { model, config: baseChatConfig } = getModelConfiguration(mode, hasVideo, currentMessage);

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