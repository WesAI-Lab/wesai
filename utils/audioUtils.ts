/**
 * Audio processing utilities for the Gemini Live API.
 * Handles PCM encoding/decoding and 16kHz <-> 24kHz resampling constraints.
 */

export interface AudioPcmBlob {
  data: string;
  mimeType: string;
}

export const PCM_16K_RATE = 16000;
export const PCM_24K_RATE = 24000;

/**
 * Decodes raw base64 string to Uint8Array bytes.
 */
export function decodeBase64(base64: string): Uint8Array {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

/**
 * Encodes Uint8Array bytes to base64 string.
 */
export function encodeBase64(bytes: Uint8Array): string {
  let binary = '';
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * Converts Float32 audio data (from Web Audio API) to Int16 PCM (for Gemini API).
 * Also performs the necessary scaling.
 */
export function float32ToInt16PCM(float32Data: Float32Array): Int16Array {
    const int16Data = new Int16Array(float32Data.length);
    for (let i = 0; i < float32Data.length; i++) {
        const s = Math.max(-1, Math.min(1, float32Data[i]));
        int16Data[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
    }
    return int16Data;
}

/**
 * Creates a Gemini-compatible Blob from Float32 audio data.
 * Resamples implicitly if the source context matches target rate, 
 * otherwise assumes caller handled resampling (simplification for ScriptProcessor).
 */
export function createAudioBlob(data: Float32Array): AudioPcmBlob {
  const int16Data = float32ToInt16PCM(data);
  const bytes = new Uint8Array(int16Data.buffer);
  
  return {
    data: encodeBase64(bytes),
    mimeType: 'audio/pcm;rate=16000',
  };
}

/**
 * Decodes raw PCM data from the API into an AudioBuffer for playback.
 */
export async function decodeAudioData(
  data: Uint8Array,
  ctx: AudioContext,
  sampleRate: number = PCM_24K_RATE,
  numChannels: number = 1,
): Promise<AudioBuffer> {
  const dataInt16 = new Int16Array(data.buffer);
  const frameCount = dataInt16.length / numChannels;
  const buffer = ctx.createBuffer(numChannels, frameCount, sampleRate);

  for (let channel = 0; channel < numChannels; channel++) {
    const channelData = buffer.getChannelData(channel);
    for (let i = 0; i < frameCount; i++) {
      channelData[i] = dataInt16[i * numChannels + channel] / 32768.0;
    }
  }
  return buffer;
}

/**
 * Analyzes audio frequency data for visualizers.
 */
export const getAudioLevel = (analyser: AnalyserNode, dataArray: Uint8Array): number => {
    analyser.getByteFrequencyData(dataArray);
    
    // Calculate average volume
    let sum = 0;
    // We only care about lower frequencies for voice mostly
    const binCount = Math.floor(analyser.frequencyBinCount / 2); 
    
    for (let i = 0; i < binCount; i++) {
        sum += dataArray[i];
    }
    return sum / binCount / 255; // Normalized 0-1
};

/**
 * Factory to create safe AudioContexts for browser environments.
 */
export const initializeAudioContexts = () => {
    const AudioCtor = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtor) {
        throw new Error("Web Audio API not supported in this browser");
    }
    
    const input = new AudioCtor({ sampleRate: PCM_16K_RATE });
    const output = new AudioCtor({ sampleRate: PCM_24K_RATE });
    
    return { input, output };
};