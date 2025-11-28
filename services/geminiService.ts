import { GoogleGenAI, GenerateContentResponse, Part, Content } from "@google/genai";
import { Message, Role, Attachment, AppMode } from '../types';
import { getSystemInstruction, TEXT_MODEL, IMAGE_MODEL, VIDEO_MODEL, THINKING_MODEL, SEARCH_MODEL, FAST_MODEL } from '../constants';

const CONNECT_TIMEOUT_MS = 15000; // 15s timeout for initial handshake

const getClient = () => {
  // Check local storage for user override first
  const localKey = typeof window !== 'undefined' ? localStorage.getItem('wesai_custom_api_key') : null;

  // We check localKey, then import.meta.env.VITE_API_KEY, then fallbacks.
  // Cast import.meta to any to avoid TS error about 'env' property
  const apiKey = localKey || (import.meta as any).env?.VITE_API_KEY || process.env.VITE_API_KEY || process.env.API_KEY;
  
  if (!apiKey) {
    throw new Error("API Key not found. Please set VITE_API_KEY in your environment or configure a custom key in settings.");
  }
  return new GoogleGenAI({ apiKey });
};

/**
 * Converts internal message history into the specific Content format required by Gemini 2.5/3.0.
 * Handles attachment binding and role mapping.
 */
const convertHistoryToGeminiParts = (history: Message[]): Content[] => {
    return history
    .filter(m => m.type !== 'error')
    .map(m => {
      const parts: Part[] = [];
      
      // Add attachments first (images/video) - Gemini prefers media before text
      if (m.attachments && m.attachments.length > 0) {
        m.attachments.forEach(att => {
          parts.push({
            inlineData: {
              mimeType: att.mimeType,
              data: att.data
            }
          });
        });
      }
      
      // Add text content
      if (m.content) {
        parts.push({ text: m.content });
      }

      return {
        role: m.role === Role.USER ? 'user' : 'model',
        parts: parts
      };
    });
};

export const streamChatResponse = async (
  history: Message[],
  newMessage: string,
  attachments: Attachment[],
  onChunk: (text: string) => void,
  userName: string = "Partner",
  mode: AppMode = AppMode.CHAT
): Promise<string> => {
  const ai = getClient();
  
  // Convert internal history to Gemini format using helper
  const historyParts = convertHistoryToGeminiParts(history);

  // Determine which model to use.
  // Check for video in current or history
  const hasVideo = attachments.some(att => att.mimeType.startsWith('video/')) || 
                   history.some(m => m.attachments?.some(a => a.mimeType.startsWith('video/')));
  
  let model = TEXT_MODEL;
  let chatConfig: any = {
      systemInstruction: getSystemInstruction(userName), // We'll add custom instructions below
      temperature: 0.7,
  };
  
  // Model Selection Logic
  if (mode === AppMode.THINKING) {
      model = THINKING_MODEL;
      chatConfig.thinkingConfig = { thinkingBudget: 32768 };
      // Note: Do not set maxOutputTokens when thinkingBudget is set, unless you want to limit the post-thinking output.
      // For this requirement, we avoid setting maxOutputTokens.
  } else if (mode === AppMode.SEARCH) {
      model = SEARCH_MODEL;
      chatConfig.tools = [{ googleSearch: {} }];
      // Do NOT set responseMimeType or responseSchema when using googleSearch
  } else if (mode === AppMode.FAST) {
      model = FAST_MODEL;
  } else if (hasVideo || mode === AppMode.VIDEO) {
      model = VIDEO_MODEL;
  } else {
      model = TEXT_MODEL;
  }

  // Handle Custom User Instructions
  // Combine the core persona with user's custom "Neural Imprint" from settings
  const customInstruction = typeof window !== 'undefined' ? localStorage.getItem('wesai_custom_instruction') : null;
  const finalSystemInstruction = customInstruction 
    ? `${chatConfig.systemInstruction}\n\n**User Custom Protocol:**\n${customInstruction}` 
    : chatConfig.systemInstruction;
    
  chatConfig.systemInstruction = finalSystemInstruction;

  const chat = ai.chats.create({
    model: model,
    history: historyParts,
    config: chatConfig
  });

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

  // Use sendMessageStream with a Timeout Race
  // This prevents the UI from hanging indefinitely if the API accepts the request but never sends chunks
  const streamPromise = chat.sendMessageStream({ message: parts });
  
  const timeoutPromise = new Promise<never>((_, reject) => {
      setTimeout(() => reject(new Error("Network Timeout: The model took too long to begin responding.")), CONNECT_TIMEOUT_MS);
  });

  // Race the stream start against the timeout
  const responseStream = await Promise.race([streamPromise, timeoutPromise]);

  let fullText = "";
  let accumulatedGroundingChunks: any[] = [];
  let lastChunkEmitTime = 0;

  for await (const chunk of responseStream) {
    const c = chunk as GenerateContentResponse;
    try {
        if (c.text) {
            fullText += c.text;
            
            // Optimization: Throttle UI updates to ~30fps (33ms) to prevent main thread blocking
            // on high-speed streams, while ensuring the UI stays responsive.
            const now = Date.now();
            if (now - lastChunkEmitTime > 33) {
                onChunk(fullText);
                lastChunkEmitTime = now;
            }
        }
        // Collect grounding metadata from candidates
        if (c.candidates?.[0]?.groundingMetadata?.groundingChunks) {
            accumulatedGroundingChunks.push(...c.candidates[0].groundingMetadata.groundingChunks);
        }
    } catch (e) {
        // Suppress specific "candidate" errors from SDK if model blocks content
        // This ensures the stream doesn't crash the UI loop
        console.warn("Skipping malformed or blocked chunk", e);
    }
  }
  
  // Ensure the final state is always emitted after the stream finishes
  onChunk(fullText);

  // Post-processing: Append Grounding Sources if available
  if (accumulatedGroundingChunks.length > 0) {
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

  return fullText;
};

export const generateImage = async (prompt: string): Promise<{ url: string, mimeType: string }> => {
  const ai = getClient();

  try {
      // Using gemini-2.5-flash-image for generation
      // We MUST provide imageConfig to reliably trigger the image generation capability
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
      
      // If no image found, check if the model returned a text refusal (e.g. "I cannot generate that...")
      const textPart = response.candidates?.[0]?.content?.parts?.find(p => p.text);
      if (textPart && textPart.text) {
          throw new Error(`Model Refusal: ${textPart.text}`);
      }
      
      throw new Error("No image generated. The prompt might have violated safety guidelines.");

  } catch (e: any) {
      console.error("Gemini Image Gen Error:", e);
      let msg = e.message || "Unknown error";
      
      // Attempt to parse the raw error message from the SDK (often includes full JSON)
      const jsonMatch = msg.match(/\{.*"error":.*\}/s);
      
      if (jsonMatch) {
          try {
              const parsed = JSON.parse(jsonMatch[0]);
              const errDetails = parsed.error;
              
              if (errDetails) {
                   // Check for Quota/Rate Limit (429)
                   if (errDetails.code === 429 || errDetails.status === 'RESOURCE_EXHAUSTED') {
                       // Check if it's a "limit: 0" issue (Feature unavailable/Empty Quota)
                       const stringified = JSON.stringify(errDetails);
                       if (stringified.includes("limit: 0")) {
                           throw new Error("Image Generation Unavailable: The Free Tier limit for this model is 0. Please check your billing.");
                       }
                       
                       // Check for retry delay
                       const retryInfo = errDetails.details?.find((d: any) => d.retryDelay);
                       if (retryInfo) {
                           throw new Error(`System Busy: Please retry in ${retryInfo.retryDelay}.`);
                       }
                       
                       throw new Error("Quota Exceeded: You have hit the rate limit. Please try again later.");
                   }
                   
                   // Use the detailed message from Google if available
                   if (errDetails.message) {
                       throw new Error(errDetails.message);
                   }
              }
          } catch (parseErr) {
              // Parsing failed, stick to original logic below
          }
      }

      // Fallback check for keywords if JSON parsing failed or wasn't applicable
      if (msg.includes("429") || msg.toLowerCase().includes("quota")) {
           throw new Error("High traffic or quota exceeded. Please try again later.");
      }
      
      // Throw the cleaned up error
      throw new Error(msg);
  }
};