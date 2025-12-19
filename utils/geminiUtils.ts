import { Message, Role, Attachment, GroundingSource } from '../types';
import { Content, Part, GoogleGenAI, GenerateContentResponse } from "@google/genai";

const CONNECT_TIMEOUT_MS = 15000; // 15s timeout for initial handshake

/**
 * Converts internal message history into the specific Content format required by Gemini.
 */
export const convertHistoryToGeminiParts = (history: Message[]): Content[] => {
    return history.reduce<Content[]>((acc, m) => {
        if (m.type === 'error') return acc;
        const parts: Part[] = [];
        if (m.attachments?.length) {
            m.attachments.forEach(att => {
                parts.push({
                    inlineData: { mimeType: att.mimeType, data: att.data }
                });
            });
        }
        if (m.content) {
            parts.push({ text: m.content });
        }
        if (parts.length > 0) {
            acc.push({
                role: m.role === Role.USER ? 'user' : 'model',
                parts: parts
            });
        }
        return acc;
    }, []);
};

export const prepareContentParts = (text: string, attachments: Attachment[]): Part[] => {
    const parts: Part[] = [];
    if (attachments && attachments.length > 0) {
        attachments.forEach(att => {
            parts.push({
                inlineData: { mimeType: att.mimeType, data: att.data }
            });
        });
    }
    if (text) {
        parts.push({ text: text });
    }
    return parts;
};

export const establishChatStream = async (
    ai: GoogleGenAI, 
    model: string, 
    historyParts: any[], 
    chatConfig: any, 
    messageParts: Part[]
) => {
    const chat = ai.chats.create({
      model: model,
      history: historyParts,
      config: chatConfig
    });

    const streamPromise = chat.sendMessageStream({ message: messageParts });
    const timeoutPromise = new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error("NETWORK_TIMEOUT: The model took too long to begin responding.")), CONNECT_TIMEOUT_MS);
    });

    return Promise.race([streamPromise, timeoutPromise]);
};

export interface StreamChunkData {
    text: string | undefined;
    groundingChunks: any[];
    toolCalls: any[];
}

export const processStreamChunk = (chunk: GenerateContentResponse): StreamChunkData => {
    const result: StreamChunkData = {
        text: undefined,
        groundingChunks: [],
        toolCalls: []
    };
    if (chunk.text) {
        result.text = chunk.text;
    }
    if (chunk.candidates?.[0]?.groundingMetadata?.groundingChunks) {
        result.groundingChunks = chunk.candidates[0].groundingMetadata.groundingChunks;
    }
    if (chunk.functionCalls) {
        result.toolCalls = chunk.functionCalls;
    }
    return result;
};

/**
 * Robust error parsing for Gemini API responses.
 * Now detects identity and protocol errors specifically.
 */
export const parseGeminiError = (e: any): string => {
    let msg = e.message || "Unknown error";
    const lowerMsg = msg.toLowerCase();

    // 1. Check for specific identity/protocol errors
    if (lowerMsg.includes("api key not found") || lowerMsg.includes("invalid api key")) {
        return "PROTOCOL_ERROR: Your API key is invalid or has been revoked. Please re-authenticate in Settings.";
    }
    if (lowerMsg.includes("requested entity was not found")) {
        return "PROJECT_ERROR: The Google Cloud project associated with your key was not found. Please ensure your project is active and has billing enabled.";
    }
    if (lowerMsg.includes("billing") || lowerMsg.includes("not enabled")) {
        return "BILLING_ERROR: This feature requires a paid Google Cloud project. Please check your billing settings at ai.google.dev.";
    }

    // 2. Parse nested JSON error structures
    const jsonMatch = msg.match(/\{.*"error":.*\}/s);
    if (jsonMatch) {
        try {
            const parsed = JSON.parse(jsonMatch[0]);
            const errDetails = parsed.error;
            if (errDetails) {
                 if (errDetails.code === 429 || errDetails.status === 'RESOURCE_EXHAUSTED') {
                     return "QUOTA_ERROR: You have hit the rate limit for this model. Please wait a moment and try again.";
                 }
                 if (errDetails.message) return errDetails.message;
            }
        } catch (parseErr) {}
    }

    // 3. Status Code specific messages
    if (e.status === 503 || lowerMsg.includes("overloaded")) {
        return "SERVER_BUSY: The model is currently overloaded. WesAI will attempt to retry automatically.";
    }
    if (lowerMsg.includes("network_timeout") || lowerMsg.includes("fetch failed")) {
        return "NETWORK_ERROR: Connection timed out. Please check your internet connection.";
    }
    
    return msg;
};

export const processGroundingMetadata = (groundingChunks: any[]): GroundingSource[] => {
    if (!groundingChunks || groundingChunks.length === 0) return [];
    const sources = groundingChunks
        .filter((chunk: any) => chunk.web?.uri && chunk.web?.title)
        .map((chunk: any) => ({ uri: chunk.web.uri, title: chunk.web.title }));
    const uniqueSources = Array.from(new Map(sources.map((s:any) => [s.uri, s])).values());
    return uniqueSources;
};

export class StreamAggregator {
  private _fullText: string = "";
  private _uniqueSourcesMap = new Map<string, GroundingSource>();
  private _toolCalls: any[] = [];

  append(chunk: GenerateContentResponse) {
    const { text, groundingChunks, toolCalls } = processStreamChunk(chunk);
    if (text) this._fullText += text;
    if (groundingChunks.length > 0) {
       const newSources = processGroundingMetadata(groundingChunks);
       newSources.forEach(s => {
         if (!this._uniqueSourcesMap.has(s.uri)) this._uniqueSourcesMap.set(s.uri, s);
       });
    }
    if (toolCalls.length > 0) this._toolCalls.push(...toolCalls);
  }

  get text() { return this._fullText; }
  get metadata() { return Array.from(this._uniqueSourcesMap.values()); }
  get toolCalls() { return this._toolCalls; }
}