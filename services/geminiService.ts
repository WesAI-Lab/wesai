import { GoogleGenAI, GenerateContentResponse, Part } from "@google/genai";
import { Message, Attachment, AppMode } from '../types';
import { IMAGE_MODEL, STREAMING_UPDATE_INTERVAL_MS } from '../constants';
import { 
    convertHistoryToGeminiParts, 
    constructChatConfig, 
    parseGeminiError, 
    formatGroundingMetadata,
    establishChatStream 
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
  onChunk: (text: string) => void,
  userName: string = "Partner",
  mode: AppMode = AppMode.CHAT,
  signal?: AbortSignal
): Promise<string> => {
  const ai = getClient();
  
  // Convert internal history to Gemini format using optimized helper
  const historyParts = convertHistoryToGeminiParts(history);

  // Check for video in current or history
  const hasVideo = attachments.some(att => att.mimeType.startsWith('video/')) || 
                   history.some(m => m.attachments?.some(a => a.mimeType.startsWith('video/')));
  
  // Use Helper to build Model & Chat Config (System Instructions + Neural Imprint)
  // CRITICAL: Pass newMessage so the system instruction can detect the Founder Password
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

  let accumulatedGroundingChunks: any[] = [];
  let fullText = "";
  
  try {
      // Execute stream with retry logic, using the extracted connection helper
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
        if (signal?.aborted) {
            break; // Stop processing stream
        }

        const c = chunk as GenerateContentResponse;
        try {
            if (c.text) {
                fullText += c.text;
                
                // Optimization: Throttle UI updates based on constants
                const now = Date.now();
                if (now - lastChunkEmitTime > STREAMING_UPDATE_INTERVAL_MS) {
                    onChunk(fullText);
                    lastChunkEmitTime = now;
                }
            }
            // Collect grounding metadata
            if (c.candidates?.[0]?.groundingMetadata?.groundingChunks) {
                accumulatedGroundingChunks.push(...c.candidates[0].groundingMetadata.groundingChunks);
            }
        } catch (e) {
            console.warn("Skipping malformed or blocked chunk", e);
        }
      }
  } catch (err: any) {
      // If user aborted, we just return what we have so far
      if (signal?.aborted) {
          return fullText;
      }
      console.error("Stream failed after retries:", err);
      throw err;
  }
  
  // Ensure the final state is always emitted after the stream finishes
  onChunk(fullText);

  // Post-processing: Append Grounding Sources if available using utility
  if (accumulatedGroundingChunks.length > 0 && !signal?.aborted) {
      const sourcesMarkdown = formatGroundingMetadata(accumulatedGroundingChunks);
      if (sourcesMarkdown) {
          fullText += sourcesMarkdown;
          onChunk(fullText);
      }
  }

  return fullText;
};

export const generateImage = async (prompt: string): Promise<{ url: string, mimeType: string }> => {
  const ai = getClient();

  try {
      // Using gemini-2.5-flash-image for generation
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

      // 1. Check for valid image data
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
      
      // 2. Check for Safety Blocks / Refusals
      const textPart = candidate?.content?.parts?.find(p => p.text);
      if (textPart && textPart.text) {
          // Model returned text instead of image (usually a refusal)
          throw new Error(`Model Refusal: ${textPart.text}`);
      }
      
      // Check finish reason if no content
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
      // Use shared error parser
      const cleanError = parseGeminiError(e);
      throw new Error(cleanError);
  }
};