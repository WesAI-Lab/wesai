import { GoogleGenAI, GenerateContentResponse, Part } from "@google/genai";
import { Message, Attachment, AppMode, GroundingSource } from '../types';
import { IMAGE_MODEL, STREAMING_UPDATE_INTERVAL_MS } from '../constants';
import { 
    convertHistoryToGeminiParts, 
    constructChatConfig, 
    parseGeminiError, 
    processGroundingMetadata,
    establishChatStream,
    processStreamChunk
} from '../utils/geminiUtils';
import { retryOperation } from '../utils/asyncUtils';

const MAX_RETRIES = 3;
const BASE_RETRY_DELAY_MS = 1000;

// Singleton Client Cache
let clientInstance: GoogleGenAI | null = null;
let lastUsedKey: string | null = null;

const getClient = () => {
  // Check local storage for user override first
  const localKey = typeof window !== 'undefined' ? localStorage.getItem('wesai_custom_api_key') : null;

  // We check localKey, then import.meta.env.VITE_API_KEY, then fallbacks.
  const apiKey = localKey || (import.meta as any).env?.VITE_API_KEY || process.env.VITE_API_KEY || process.env.API_KEY;
  
  if (!apiKey) {
    throw new Error("API Key not found. Please set VITE_API_KEY in your environment or configure a custom key in settings.");
  }

  // Return cached instance if key hasn't changed
  if (clientInstance && lastUsedKey === apiKey) {
    return clientInstance;
  }

  // Create new instance and cache it
  clientInstance = new GoogleGenAI({ apiKey });
  lastUsedKey = apiKey;
  
  return clientInstance;
};

export const streamChatResponse = async (
  history: Message[],
  newMessage: string,
  attachments: Attachment[],
  onChunk: (text: string, metadata?: GroundingSource[]) => void,
  userName: string = "Partner",
  mode: AppMode = AppMode.CHAT,
  signal?: AbortSignal
): Promise<{ text: string, metadata: GroundingSource[], toolCalls: any[] }> => {
  const ai = getClient();
  
  // Convert internal history to Gemini format using optimized helper
  const historyParts = convertHistoryToGeminiParts(history);

  // Check for video in current or history
  const hasVideo = attachments.some(att => att.mimeType.startsWith('video/')) || 
                   history.some(m => m.attachments?.some(a => a.mimeType.startsWith('video/')));
  
  // Use Helper to build Model & Chat Config
  const { model, chatConfig } = constructChatConfig(mode, hasVideo, userName, newMessage);

  // Construct current message parts (Optional Images/Videos + Text)
  const parts: Part[] = [];
  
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
  
  if (newMessage) {
    parts.push({ text: newMessage });
  }

  // OPTIMIZATION: Use Map for O(1) deduplication instead of filtering arrays repeatedly
  const uniqueSourcesMap = new Map<string, GroundingSource>();
  let fullText = "";
  const toolCalls: any[] = [];
  
  try {
      const responseStream = await retryOperation(
          () => establishChatStream(ai, model, historyParts, chatConfig, parts),
          {
              maxRetries: MAX_RETRIES,
              baseDelay: BASE_RETRY_DELAY_MS,
              signal: signal,
              isRetryable: (e: any) => 
                  e.message?.includes('network') || 
                  e.message?.includes('fetch failed') ||
                  e.message?.includes('Timeout') ||
                  e.status === 503 || 
                  e.status === 429
          }
      );

      let lastChunkEmitTime = 0;

      for await (const chunk of responseStream) {
        if (signal?.aborted) break;

        try {
            // Use the utility to extract clean data from the chunk
            const { text, groundingChunks, toolCalls: calls } = processStreamChunk(chunk as GenerateContentResponse);

            // 1. Text Accumulation
            if (text) {
                fullText += text;
            }
            
            // 2. Metadata Accumulation (Optimized)
            if (groundingChunks.length > 0) {
                // Extract sources from ONLY the new chunks
                const newSources = processGroundingMetadata(groundingChunks);
                
                // Merge into Map (deduplication)
                newSources.forEach(source => {
                    if (!uniqueSourcesMap.has(source.uri)) {
                        uniqueSourcesMap.set(source.uri, source);
                    }
                });
            }

            // 3. Tool Call Accumulation
            if (calls.length > 0) {
                toolCalls.push(...calls);
            }

            // Optimization: Throttle UI updates
            const now = Date.now();
            if (now - lastChunkEmitTime > STREAMING_UPDATE_INTERVAL_MS) {
                // Emit current text state and current unique metadata
                onChunk(fullText, Array.from(uniqueSourcesMap.values()));
                lastChunkEmitTime = now;
            }
            
        } catch (e) {
            console.warn("Skipping malformed or blocked chunk", e);
        }
      }
  } catch (err: any) {
      if (signal?.aborted) {
          return { text: fullText, metadata: Array.from(uniqueSourcesMap.values()), toolCalls };
      }
      console.error("Stream failed after retries:", err);
      throw err;
  }
  
  const finalMetadata = Array.from(uniqueSourcesMap.values());

  // Ensure the final state is always emitted after the stream finishes
  onChunk(fullText, finalMetadata);

  return { text: fullText, metadata: finalMetadata, toolCalls };
};

export const generateImage = async (prompt: string): Promise<{ url: string, mimeType: string }> => {
  const ai = getClient();

  try {
      const response = await ai.models.generateContent({
        model: IMAGE_MODEL,
        contents: {
          parts: [{ text: prompt }]
        },
        config: {
            imageConfig: {
                aspectRatio: "1:1",
            }
        }
      });

      const candidate = response.candidates?.[0];

      if (candidate?.content?.parts) {
          for (const part of candidate.content.parts) {
            if (part.inlineData) {
              const base64Str = part.inlineData.data;
              const mime = part.inlineData.mimeType || 'image/png';
              return {
                url: `data:${mime};base64,${base64Str}`,
                mimeType: mime
              };
            }
          }
      }
      
      const textPart = candidate?.content?.parts?.find(p => p.text);
      if (textPart && textPart.text) {
          throw new Error(`Model Refusal: ${textPart.text}`);
      }
      
      if (candidate?.finishReason) {
         if (candidate.finishReason === 'SAFETY') {
             throw new Error("Image generation blocked by safety filters. Please try a different prompt.");
         }
         if (candidate.finishReason === 'RECITATION') {
             throw new Error("Image generation blocked due to copyright concerns.");
         }
      }
      
      throw new Error("No image generated. The prompt might be too complex or violated safety guidelines.");

  } catch (e: any) {
      console.error("Gemini Image Gen Error:", e);
      const cleanError = parseGeminiError(e);
      throw new Error(cleanError);
  }
};