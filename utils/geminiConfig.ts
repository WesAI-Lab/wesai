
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
 */
export const isImageIntent = (text: string): boolean => {
    const t = text.toLowerCase();
    return (
        /generate (an? )?(image|picture|photo|art|visual)/i.test(t) ||
        /create (an? )?(image|picture|photo|art|visual)/i.test(t) ||
        /draw (an? )?(picture|image|sketch)/i.test(t) ||
        /^image of/i.test(t)
    );
};

/**
 * Configuration map for Model Selection Logic
 */
export const getModelConfiguration = (mode: AppMode, hasVideo: boolean, currentMessage: string = "") => {
    // If video content is present, use the designated video model (now Flash for analysis)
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
                    // Adjusted budget for Gemini 2.5 Flash (Max 24576)
                    thinkingConfig: { thinkingBudget: 16000 }, 
                    temperature: 1.0 
                }
            };
        case AppMode.LIVE:
             return { model: LIVE_MODEL, config: {} };
        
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
                model: SEARCH_MODEL,
                config: { 
                    tools: [{ googleSearch: {} }],
                    temperature: 0.7 
                }
            };

        case AppMode.CHAT:
        case AppMode.FAST:
        default:
            // Dynamic tool selection:
            // If user explicitly asks for search or image generation
            if (isImageIntent(currentMessage)) {
                return {
                    model: TEXT_MODEL,
                    config: { 
                        tools: [{ functionDeclarations: [generateImageTool] }],
                        temperature: 0.7 
                    }
                };
            }

            // In general chat, we don't force googleSearch unless it's the SEARCH mode
            // to maximize reliability and speed for multimodal inputs.
            return {
                model: TEXT_MODEL,
                config: { 
                    temperature: 0.7 
                }
            };
    }
};

export const constructChatConfig = (mode: AppMode, hasVideo: boolean, userName: string, currentMessage: string = "") => {
    const { model, config: baseChatConfig } = getModelConfiguration(mode, hasVideo, currentMessage);
    const systemInstruction = getSystemInstruction(userName, currentMessage);
    const customInstruction = typeof window !== 'undefined' ? localStorage.getItem('wesai_custom_instruction') : null;

    const finalSystemInstruction = customInstruction 
        ? `${systemInstruction}\n\n**User Custom Protocol:**\n${customInstruction}` 
        : systemInstruction;

    const chatConfig = {
        ...baseChatConfig,
        systemInstruction: finalSystemInstruction,
    };

    return { model, chatConfig };
};