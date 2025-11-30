import { Message, Role, Attachment, GroundingSource } from '../types';
import { Content, Part, GoogleGenAI, GenerateContentResponse } from "@google/genai";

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
 * Prepares the content parts for the *current* message to be sent.
 * Handles mixing text with attachments (images, PDFs, video).
 */
export const prepareContentParts = (text: string, attachments: Attachment[]): Part[] => {
    const parts: Part[] = [];
  
    // Gemini prefers media/attachments to appear before text prompts
    if (attachments && attachments.length > 0) {
        attachments.forEach(att => {
            parts.push({
                inlineData: {
                    mimeType: att.mimeType,
                    data: att.data
                }
            });
        });
    }
  
    if (text) {
        parts.push({ text: text });
    }

    return parts;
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

export interface StreamChunkData {
    text: string | undefined;
    groundingChunks: any[];
    toolCalls: any[];
}

/**
 * Extracts relevant data from a raw Gemini stream chunk.
 * Centralizes the logic for "what contains what" to keep the service layer clean.
 */
export const processStreamChunk = (chunk: GenerateContentResponse): StreamChunkData => {
    const result: StreamChunkData = {
        text: undefined,
        groundingChunks: [],
        toolCalls: []
    };

    // 1. Extract Text
    if (chunk.text) {
        result.text = chunk.text;
    }

    // 2. Extract Grounding Metadata
    if (chunk.candidates?.[0]?.groundingMetadata?.groundingChunks) {
        result.groundingChunks = chunk.candidates[0].groundingMetadata.groundingChunks;
    }

    // 3. Extract Function Calls
    if (chunk.functionCalls) {
        result.toolCalls = chunk.functionCalls;
    }

    return result;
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
export const processGroundingMetadata = (groundingChunks: any[]): GroundingSource[] => {
    if (!groundingChunks || groundingChunks.length === 0) return [];

    const sources = groundingChunks
        .filter((chunk: any) => chunk.web?.uri && chunk.web?.title)
        .map((chunk: any) => ({ uri: chunk.web.uri, title: chunk.web.title }));
      
    // Deduplicate sources based on URI
    const uniqueSources = Array.from(new Map(sources.map((s:any) => [s.uri, s])).values());
    
    return uniqueSources;
};

/**
 * Encapsulates the logic for accumulating streaming data.
 * Handles text concatenation, metadata deduplication, and tool call collection.
 */
export class StreamAggregator {
  private _fullText: string = "";
  private _uniqueSourcesMap = new Map<string, GroundingSource>();
  private _toolCalls: any[] = [];

  /**
   * Ingests a raw chunk from the Gemini API and updates internal state.
   */
  append(chunk: GenerateContentResponse) {
    const { text, groundingChunks, toolCalls } = processStreamChunk(chunk);
    
    // Accumulate Text
    if (text) {
        this._fullText += text;
    }
    
    // Accumulate & Deduplicate Metadata
    if (groundingChunks.length > 0) {
       const newSources = processGroundingMetadata(groundingChunks);
       newSources.forEach(s => {
         if (!this._uniqueSourcesMap.has(s.uri)) {
           this._uniqueSourcesMap.set(s.uri, s);
         }
       });
    }

    // Accumulate Tool Calls
    if (toolCalls.length > 0) {
      this._toolCalls.push(...toolCalls);
    }
  }

  get text() { return this._fullText; }
  get metadata() { return Array.from(this._uniqueSourcesMap.values()); }
  get toolCalls() { return this._toolCalls; }
}