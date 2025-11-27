import { GoogleGenAI, GenerateContentResponse, Part } from "@google/genai";
import { Message, Role, Attachment } from '../types';
import { getSystemInstruction, TEXT_MODEL, IMAGE_MODEL, VIDEO_MODEL } from '../constants';

// Safe accessor for environment variables
const getEnv = (key: string) => {
  try {
    // @ts-ignore
    if (typeof import.meta !== 'undefined' && import.meta.env) {
       // @ts-ignore
       return import.meta.env[key];
    }
  } catch (e) {}
  
  if (typeof process !== 'undefined' && process.env) {
    return process.env[key];
  }
  return undefined;
};

const getClient = () => {
  const apiKey = getEnv('VITE_API_KEY') || getEnv('API_KEY');
  
  if (!apiKey) {
    throw new Error("API Key not found. Please set VITE_API_KEY in your environment.");
  }
  return new GoogleGenAI({ apiKey });
};

/**
 * Parses GoogleGenAI errors to provide user-friendly messages.
 */
const parseGeminiError = (e: any): Error => {
  console.error("Gemini API Error:", e);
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
                       return new Error("Feature Unavailable: The Free Tier limit for this model is 0. Please check your billing.");
                   }
                   
                   // Check for retry delay
                   const retryInfo = errDetails.details?.find((d: any) => d.retryDelay);
                   if (retryInfo) {
                       return new Error(`System Busy: Please retry in ${retryInfo.retryDelay}.`);
                   }
                   
                   return new Error("Quota Exceeded: You have hit the rate limit. Please try again later.");
               }
               
               // Use the detailed message from Google if available
               if (errDetails.message) {
                   return new Error(errDetails.message);
               }
          }
      } catch (parseErr) {
          // Parsing failed, stick to original logic below
      }
  }

  // Fallback check for keywords if JSON parsing failed or wasn't applicable
  if (msg.includes("429") || msg.toLowerCase().includes("quota")) {
       return new Error("High traffic or quota exceeded. Please try again later.");
  }
  
  return new Error(msg);
};

export const streamChatResponse = async (
  history: Message[],
  newMessage: string,
  attachments: Attachment[],
  onChunk: (text: string) => void,
  userName: string = "Partner"
): Promise<string> => {
  const ai = getClient();
  
  // Convert internal history to Gemini format
  const historyParts = history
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

  // Determine which model to use.
  const hasVideoInCurrent = attachments.some(att => att.mimeType.startsWith('video/'));
  const hasVideoInHistory = history.some(m => m.attachments?.some(a => a.mimeType.startsWith('video/')));
  
  const model = (hasVideoInCurrent || hasVideoInHistory) ? VIDEO_MODEL : TEXT_MODEL;

  const chat = ai.chats.create({
    model: model,
    history: historyParts,
    config: {
      systemInstruction: getSystemInstruction(userName),
      temperature: 0.7,
    }
  });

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

  try {
    const responseStream = await chat.sendMessageStream({ 
      message: parts
    });

    let fullText = "";

    for await (const chunk of responseStream) {
      const c = chunk as GenerateContentResponse;
      try {
          if (c.text) {
              fullText += c.text;
              onChunk(fullText);
          }
      } catch (e) {
          // Suppress specific "candidate" errors from SDK if model blocks content
          console.warn("Skipping malformed or blocked chunk", e);
      }
    }

    return fullText;
  } catch (error: any) {
    throw parseGeminiError(error);
  }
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
      
      // If no image found, check if the model returned a text refusal
      const textPart = response.candidates?.[0]?.content?.parts?.find(p => p.text);
      if (textPart && textPart.text) {
          throw new Error(`Model Refusal: ${textPart.text}`);
      }
      
      throw new Error("No image generated. The prompt might have violated safety guidelines.");

  } catch (e: any) {
      throw parseGeminiError(e);
  }
};

/**
 * Generates a short title for a session based on the user's first message.
 */
export const generateSessionTitle = async (message: string): Promise<string> => {
  if (!message || message.length < 2) return "New Conversation";
  
  const ai = getClient();
  try {
    const response = await ai.models.generateContent({
      model: TEXT_MODEL,
      contents: `Generate a concise, engaging 3-6 word title for a chat session that starts with this user message. Output ONLY the title, no quotes, no preamble. Message: "${message.substring(0, 500)}"`,
      config: {
        temperature: 0.7,
        maxOutputTokens: 20
      }
    });
    return response.text?.trim() || "New Conversation";
  } catch (e) {
    console.error("Failed to generate title:", e);
    return "New Conversation";
  }
};