import { GoogleGenAI, GenerateContentResponse, Part, Content } from "@google/genai";
import { Message, Role, Attachment, AppMode, UsageMetadata } from '../types';
import { getSystemInstruction, TEXT_MODEL, IMAGE_MODEL, VIDEO_MODEL, THINKING_MODEL, SEARCH_MODEL, FAST_MODEL, STREAMING_UPDATE_INTERVAL_MS } from '../constants';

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
 * Converts internal message history into the specific Content format required by Gemini.
 * OPTIMIZATION: Uses a single-pass reduce instead of map/filter chains for efficiency.
 */
const convertHistoryToGeminiParts = (history: Message[]): Content[] => {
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
const getModelConfiguration = (mode: AppMode, hasVideo: boolean) => {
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

interface StreamResponseResult {
  text: string;
  usage?: UsageMetadata;
}

export const streamChatResponse = async (
  history: Message[],
  newMessage: string,
  attachments: Attachment[],
  onChunk: (text: string) => void,
  userName: string = "Partner",
  mode: AppMode = AppMode.CHAT,
  signal?: AbortSignal
): Promise<StreamResponseResult> => {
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

  let responseStream: AsyncIterable<GenerateContentResponse> | null = null;
  let lastError: Error | null = null;

  // Retry Loop
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
      if (signal?.aborted) throw new Error("Aborted by user");

      try {
          // Re-create chat session on every attempt to ensure clean state
          const chat = ai.chats.create({
            model: model,
            history: historyParts,
            config: chatConfig
          });

          // Use sendMessageStream with a Timeout Race
          const streamPromise = chat.sendMessageStream({ message: parts });
          
          const timeoutPromise = new Promise<never>((_, reject) => {
              setTimeout(() => reject(new Error("Network Timeout: The model took too long to begin responding.")), CONNECT_TIMEOUT_MS);
          });

          // Race the stream start against the timeout
          responseStream = await Promise.race([streamPromise, timeoutPromise]);
          
          // If we got here, connection is established
          break; 
      } catch (e: any) {
          if (signal?.aborted) throw new Error("Aborted by user");
          
          lastError = e;
          
          // Determine if error is retryable (Network, 5xx, 429)
          const isRetryable = 
              e.message?.includes('network') || 
              e.message?.includes('fetch failed') ||
              e.message?.includes('Timeout') ||
              e.status === 503 || 
              e.status === 429;
              
          if (attempt === MAX_RETRIES || !isRetryable) {
              console.error(`Gemini Streaming Error (Attempt ${attempt}/${MAX_RETRIES}):`, e);
              throw e;
          }

          const delay = BASE_RETRY_DELAY_MS * Math.pow(2, attempt - 1); // 1s, 2s, 4s
          console.warn(`Gemini API connection attempt ${attempt} failed. Retrying in ${delay}ms...`, e.message);
          await new Promise(resolve => setTimeout(resolve, delay));
      }
  }

  if (!responseStream) {
      throw lastError || new Error("Failed to establish stream connection.");
  }

  let fullText = "";
  let accumulatedGroundingChunks: any[] = [];
  let usageMetadata: UsageMetadata | undefined;
  let lastChunkEmitTime = 0;

  try {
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
            
            // Collect usage metadata (often arrives in the final chunk)
            if (c.usageMetadata) {
                usageMetadata = {
                    promptTokenCount: c.usageMetadata.promptTokenCount,
                    candidatesTokenCount: c.usageMetadata.candidatesTokenCount,
                    totalTokenCount: c.usageMetadata.totalTokenCount
                };
            }
        } catch (e) {
            console.warn("Skipping malformed or blocked chunk", e);
        }
      }
  } catch (streamError: any) {
      // If user aborted, we just return what we have so far
      if (signal?.aborted) {
          return { text: fullText, usage: usageMetadata };
      }
      // If stream breaks mid-transmission, we throw to let the UI know it was interrupted
      console.error("Stream interrupted during transmission:", streamError);
      throw streamError;
  }
  
  // Ensure the final state is always emitted after the stream finishes
  onChunk(fullText);

  // Post-processing: Append Grounding Sources if available
  if (accumulatedGroundingChunks.length > 0 && !signal?.aborted) {
      const sources = accumulatedGroundingChunks
        .filter((chunk: any) => chunk.web?.uri && chunk.web?.title)
        .map((chunk: any) => ({ uri: chunk.web.uri, title: chunk.web.title }));
        
      // Deduplicate sources based on URI
      const uniqueSources = Array.from(new Map(sources.map((s:any) => [s.uri, s])).values());
      
      if (uniqueSources.length > 0) {
          const sourcesMarkdown = `\n\n---\n**Sources:**\n${uniqueSources.map((s: any) => `* [${s.title}](${s.uri})`).join('\n')}`;
          fullText += sourcesMarkdown;
          onChunk(fullText);
      }
  }

  return { text: fullText, usage: usageMetadata };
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
                           throw new Error("Image Generation Unavailable: The Free Tier limit for this model is 0. Please check your billing.");
                       }
                       
                       const retryInfo = errDetails.details?.find((d: any) => d.retryDelay);
                       if (retryInfo) {
                           throw new Error(`System Busy: Please retry in ${retryInfo.retryDelay}.`);
                       }
                       
                       throw new Error("Quota Exceeded: You have hit the rate limit. Please try again later.");
                   }
                   
                   if (errDetails.message) {
                       throw new Error(errDetails.message);
                   }
              }
          } catch (parseErr) {
              // Fallback to original message if parsing fails
          }
      }

      if (msg.includes("429") || msg.toLowerCase().includes("quota")) {
           throw new Error("High traffic or quota exceeded. Please try again later.");
      }
      
      throw new Error(msg);
  }
};