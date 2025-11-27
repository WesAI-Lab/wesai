import { GoogleGenAI, GenerateContentResponse, Part } from "@google/genai";
import { Message, Role, Attachment } from '../types';
import { WESAI_SYSTEM_INSTRUCTION, TEXT_MODEL, IMAGE_MODEL } from '../constants';

const getClient = () => {
  // Update: API Key retrieval to support VITE_ prefix (standard for Vite)
  // We check import.meta.env.VITE_API_KEY first, then fallbacks.
  const apiKey = import.meta.env.VITE_API_KEY || process.env.VITE_API_KEY || process.env.API_KEY;
  
  if (!apiKey) {
    throw new Error("API Key not found. Please set VITE_API_KEY in your environment.");
  }
  return new GoogleGenAI({ apiKey });
};

export const streamChatResponse = async (
  history: Message[],
  newMessage: string,
  attachments: Attachment[],
  onChunk: (text: string) => void
): Promise<string> => {
  const ai = getClient();
  
  // Convert internal history to Gemini format
  // We filter out error messages and image-only responses from history for text context if needed
  // But for simple chat, we just map basic turns.
  const historyParts = history
    .filter(m => m.type !== 'error')
    .map(m => ({
      role: m.role === Role.USER ? 'user' : 'model',
      parts: [{ text: m.content }]
    }));

  const chat = ai.chats.create({
    model: TEXT_MODEL,
    history: historyParts,
    config: {
      systemInstruction: WESAI_SYSTEM_INSTRUCTION,
      temperature: 0.7,
    }
  });

  // Construct current message parts (Text + optional Images)
  const parts: Part[] = [{ text: newMessage }];
  
  // If user uploaded images for analysis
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

  // Use sendMessageStream. Note: sendMessageStream only accepts 'message' which can be string or Part[]
  const responseStream = await chat.sendMessageStream({ 
    message: parts.length === 1 && parts[0].text ? parts[0].text : parts 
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
        // This ensures the stream doesn't crash the UI loop
        console.warn("Skipping malformed or blocked chunk", e);
    }
  }

  return fullText;
};

export const generateImage = async (prompt: string): Promise<{ url: string, mimeType: string }> => {
  const ai = getClient();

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
      throw new Error(`Generation failed: ${textPart.text}`);
  }
  
  throw new Error("No image generated. The prompt might have violated safety guidelines.");
};