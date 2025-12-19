import { GoogleGenAI, GenerateContentResponse } from "@google/genai";
import { Message, Attachment, AppMode, GroundingSource } from '../types';
import { IMAGE_MODEL, STREAMING_UPDATE_INTERVAL_MS } from '../constants';
import { constructChatConfig } from '../utils/geminiConfig';
import { 
    convertHistoryToGeminiParts, 
    establishChatStream,
    prepareContentParts,
    StreamAggregator,
    parseGeminiError
} from '../utils/geminiUtils';
import { retryOperation } from '../utils/asyncUtils';

const MAX_RETRIES = 4;
const BASE_RETRY_DELAY_MS = 1500;

const getClient = () => {
  // 1. Check strict process.env (AI Studio Injection)
  let apiKey = (process.env as any).API_KEY;

  // 2. Fallback check for Vite/Vercel standard env vars
  if (!apiKey && (import.meta as any).env) {
    apiKey = (import.meta as any).env.VITE_API_KEY;
  }

  if (!apiKey) {
    throw new Error("PROTOCOL_ERROR: Secure Protocol Not Established. Please configure your API key in Settings.");
  }
  return new GoogleGenAI({ apiKey });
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
  const historyParts = convertHistoryToGeminiParts(history);
  const hasVideo = attachments.some(att => att.mimeType.startsWith('video/')) || 
                   history.some(m => m.attachments?.some(a => a.mimeType.startsWith('video/')));
  
  const { model, chatConfig } = constructChatConfig(mode, hasVideo, userName, newMessage);
  const parts = prepareContentParts(newMessage, attachments);
  const aggregator = new StreamAggregator();
  
  try {
      const responseStream = await retryOperation(
          () => establishChatStream(ai, model, historyParts, chatConfig, parts),
          {
              maxRetries: MAX_RETRIES,
              baseDelay: BASE_RETRY_DELAY_MS,
              signal: signal,
              isRetryable: (e: any) => {
                  const msg = e.message?.toLowerCase() || "";
                  // Only retry on transient environmental errors, never on protocol/billing/key errors
                  if (msg.includes('protocol_error') || msg.includes('project_error') || msg.includes('billing_error')) {
                      return false;
                  }
                  return (
                      msg.includes('network') || 
                      msg.includes('fetch failed') ||
                      msg.includes('timeout') ||
                      msg.includes('429') ||
                      msg.includes('quota') ||
                      msg.includes('overloaded') ||
                      e.status === 503 || 
                      e.status === 429
                  );
              }
          }
      );

      let lastChunkEmitTime = 0;
      for await (const chunk of responseStream) {
        if (signal?.aborted) break;
        try {
            aggregator.append(chunk as GenerateContentResponse);
            const now = Date.now();
            if (now - lastChunkEmitTime > STREAMING_UPDATE_INTERVAL_MS) {
                onChunk(aggregator.text, aggregator.metadata);
                lastChunkEmitTime = now;
            }
        } catch (e) {
            console.warn("Skipping chunk", e);
        }
      }
  } catch (err: any) {
      if (signal?.aborted) {
          return { text: aggregator.text, metadata: aggregator.metadata, toolCalls: aggregator.toolCalls };
      }
      const cleanError = parseGeminiError(err);
      throw new Error(cleanError);
  }
  
  onChunk(aggregator.text, aggregator.metadata);
  return { text: aggregator.text, metadata: aggregator.metadata, toolCalls: aggregator.toolCalls };
};

export const generateImage = async (prompt: string): Promise<{ url: string, mimeType: string }> => {
  const ai = getClient();
  try {
      const response = await ai.models.generateContent({
        model: IMAGE_MODEL,
        contents: { parts: [{ text: prompt }] },
        config: { imageConfig: { aspectRatio: "1:1" } }
      });
      const candidate = response.candidates?.[0];
      if (candidate?.content?.parts) {
          for (const part of candidate.content.parts) {
            if (part.inlineData) {
              const base64Str = part.inlineData.data;
              const mime = part.inlineData.mimeType || 'image/png';
              return { url: `data:${mime};base64,${base64Str}`, mimeType: mime };
            }
          }
      }
      const textPart = candidate?.content?.parts?.find(p => p.text);
      if (textPart && textPart.text) throw new Error(`Model Refusal: ${textPart.text}`);
      if (candidate?.finishReason === 'SAFETY') throw new Error("Blocked by safety filters.");
      throw new Error("No image generated.");
  } catch (e: any) {
      const cleanError = parseGeminiError(e);
      throw new Error(cleanError);
  }
};