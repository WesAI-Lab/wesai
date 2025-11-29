
import { GoogleGenAI, GenerateContentResponse, Part } from "@google/genai";
import { Message, Attachment, AppMode } from '../types';
import { getSystemInstruction, IMAGE_MODEL, STREAMING_UPDATE_INTERVAL_MS } from '../constants';
import { convertHistoryToGeminiParts, getModelConfiguration, parseGeminiError, formatGroundingMetadata } from '../utils/geminiUtils';
import { retryOperation } from '../utils/asyncUtils';

const CONNECT_TIMEOUT_MS = 15000; // 15s timeout for initial handshake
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

/**
 * Helper to establish the chat stream with timeout logic.
 */
const establishChatStream = async (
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
  
  // Determine Model & Base Config using helper
  const { model, config: baseChatConfig } = getModelConfiguration(mode, hasVideo);

  // Initialize Chat Config with Base settings + System Instruction
  const chatConfig: any = {
      ...baseChatConfig,
      systemInstruction: getSystemInstruction(userName), 
  };
  
  // Handle Custom User Instructions (Neural Imprint)
  const customInstruction = typeof window !== 'undefined' ? localStorage.getItem('wesai_custom_instruction') : null;
  const finalSystemInstruction = customInstruction 
    ? `${chatConfig.systemInstruction}\n\n**User Custom Protocol:**\n${customInstruction}` 
    : chatConfig.systemInstruction;
    
  chatConfig.systemInstruction = finalSystemInstruction;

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
      // Execute stream with retry logic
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

      // Iterate to find the image part
      for (const part of response.candidates?.[0]?.content?.parts || []) {
        if (part.inlineData) {
          const base64Str = part.inlineData.data;
          const mime = part.inlineData.mimeType || 'image/png';
          return {
            url: `data:${mime};base64,${base64Str}`,
            mimeType: mime
          };
        }
      }
      
      const textPart = response.candidates?.[0]?.content?.parts?.find(p => p.text);
      if (textPart && textPart.text) {
          throw new Error(`Model Refusal: ${textPart.text}`);
      }
      
      throw new Error("No image generated. The prompt might have violated safety guidelines.");

  } catch (e: any) {
      console.error("Gemini Image Gen Error:", e);
      // Use shared error parser
      const cleanError = parseGeminiError(e);
      throw new Error(cleanError);
  }
};
