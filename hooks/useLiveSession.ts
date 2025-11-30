import { useState, useEffect, useRef, useCallback } from 'react';
import { GoogleGenAI, LiveServerMessage, Modality } from '@google/genai';
import { LIVE_MODEL } from '../constants';
import { createAudioBlob, decodeBase64, decodeAudioData, PCM_16K_RATE, PCM_24K_RATE } from '../utils/audioUtils';

interface UseLiveSessionProps {
    apiKey: string | undefined;
    onClose: () => void;
}

export const useLiveSession = ({ apiKey, onClose }: UseLiveSessionProps) => {
    const [status, setStatus] = useState<'connecting' | 'connected' | 'error' | 'disconnected'>('disconnected');
    const [volume, setVolume] = useState(0); // 0 to 1
    const [errorMsg, setErrorMsg] = useState<string | null>(null);

    // Audio Contexts
    const inputContextRef = useRef<AudioContext | null>(null);
    const outputContextRef = useRef<AudioContext | null>(null);
    
    // Audio Nodes
    const analyserRef = useRef<AnalyserNode | null>(null);
    const inputSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
    const processorRef = useRef<ScriptProcessorNode | null>(null);
    const outputNodeRef = useRef<GainNode | null>(null);
    
    // State references
    const sessionRef = useRef<any>(null);
    const nextStartTimeRef = useRef<number>(0);
    const sourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
    const mountedRef = useRef(true);

    const connect = useCallback(async () => {
        if (!apiKey) {
            setErrorMsg("API Key required for Live Mode");
            setStatus('error');
            return;
        }

        try {
            setStatus('connecting');
            setErrorMsg(null);

            // 1. Initialize Audio Contexts
            inputContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: PCM_16K_RATE });
            outputContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: PCM_24K_RATE });

            // 2. Setup Output Chain (Audio -> Analyser -> Speakers)
            outputNodeRef.current = outputContextRef.current.createGain();
            analyserRef.current = outputContextRef.current.createAnalyser();
            analyserRef.current.fftSize = 256;
            analyserRef.current.smoothingTimeConstant = 0.5;
            
            outputNodeRef.current.connect(analyserRef.current);
            analyserRef.current.connect(outputContextRef.current.destination);

            // 3. Initialize Gemini Client
            const ai = new GoogleGenAI({ apiKey });
            
            // 4. Connect to Live API
            // Note: We use a promise wrapper to handle the session resolution within the audio callback
            let resolveSession: (s: any) => void;
            const sessionPromise = new Promise<any>(resolve => { resolveSession = resolve; });

            const session = await ai.live.connect({
                model: LIVE_MODEL,
                config: {
                    responseModalities: [Modality.AUDIO],
                    speechConfig: {
                        voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Zephyr' } }, // Zephyr is a good generalist voice
                    },
                    systemInstruction: "You are WesAI, a helpful and strategic AI partner. Keep responses concise and conversational.",
                },
                callbacks: {
                    onopen: async () => {
                        console.log("Gemini Live Connected");
                        if (mountedRef.current) setStatus('connected');
                        
                        // Setup Input Stream (Mic -> Processor -> Gemini)
                        try {
                            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
                            if (!inputContextRef.current) return;

                            inputSourceRef.current = inputContextRef.current.createMediaStreamSource(stream);
                            // 4096 buffer size is a balance between latency and performance
                            processorRef.current = inputContextRef.current.createScriptProcessor(4096, 1, 1);
                            
                            processorRef.current.onaudioprocess = (e) => {
                                const inputData = e.inputBuffer.getChannelData(0);
                                const pcmBlob = createAudioBlob(inputData);
                                
                                sessionPromise.then(sess => {
                                    if (mountedRef.current && status !== 'disconnected') {
                                        sess.sendRealtimeInput({ media: pcmBlob });
                                    }
                                });
                            };

                            inputSourceRef.current.connect(processorRef.current);
                            processorRef.current.connect(inputContextRef.current.destination);
                            
                            // Resolve the session for the audio processor
                            resolveSession(session);

                        } catch (err) {
                            console.error("Mic Access Error:", err);
                            setErrorMsg("Microphone access denied");
                            setStatus('error');
                        }
                    },
                    onmessage: async (msg: LiveServerMessage) => {
                        // Handle Audio Output
                        const base64Audio = msg.serverContent?.modelTurn?.parts?.[0]?.inlineData?.data;
                        if (base64Audio && outputContextRef.current && outputNodeRef.current) {
                            const ctx = outputContextRef.current;
                            const audioBytes = decodeBase64(base64Audio);
                            const audioBuffer = await decodeAudioData(audioBytes, ctx, PCM_24K_RATE);
                            
                            // Schedule Playback
                            const source = ctx.createBufferSource();
                            source.buffer = audioBuffer;
                            source.connect(outputNodeRef.current!);
                            
                            // Gapless logic
                            const currentTime = ctx.currentTime;
                            if (nextStartTimeRef.current < currentTime) {
                                nextStartTimeRef.current = currentTime;
                            }
                            
                            source.start(nextStartTimeRef.current);
                            nextStartTimeRef.current += audioBuffer.duration;
                            
                            sourcesRef.current.add(source);
                            source.onended = () => sourcesRef.current.delete(source);
                        }

                        // Handle Interruption
                        if (msg.serverContent?.interrupted) {
                            sourcesRef.current.forEach(src => src.stop());
                            sourcesRef.current.clear();
                            nextStartTimeRef.current = 0;
                        }
                    },
                    onclose: () => {
                        console.log("Gemini Live Closed");
                        if (mountedRef.current) setStatus('disconnected');
                    },
                    onerror: (err) => {
                        console.error("Gemini Live Error:", err);
                        if (mountedRef.current) {
                            setErrorMsg("Connection error occurred");
                            setStatus('error');
                        }
                    }
                }
            });

            sessionRef.current = session;

        } catch (err: any) {
            console.error("Connection Failed:", err);
            setErrorMsg(err.message || "Failed to connect to Live API");
            setStatus('error');
        }
    }, [apiKey]);

    const disconnect = useCallback(() => {
        // Cleanup Gemini Session
        // sessionRef.current?.close() is not strictly exposed on the interface sometimes, 
        // but we assume the SDK handles cleanup if we stop sending.
        // Actually, the interface often has a close method, or we just let it timeout/disconnect.
        // We mainly need to stop the audio processing.
        
        // Cleanup Audio
        if (inputSourceRef.current) {
            inputSourceRef.current.disconnect();
            inputSourceRef.current.mediaStream.getTracks().forEach(t => t.stop());
        }
        if (processorRef.current) {
            processorRef.current.disconnect();
            processorRef.current.onaudioprocess = null;
        }
        
        sourcesRef.current.forEach(src => src.stop());
        sourcesRef.current.clear();

        if (inputContextRef.current?.state !== 'closed') inputContextRef.current?.close();
        if (outputContextRef.current?.state !== 'closed') outputContextRef.current?.close();

        setStatus('disconnected');
        sessionRef.current = null;
        onClose();
    }, [onClose]);

    // Volume polling for visualizer
    useEffect(() => {
        if (status !== 'connected') return;
        
        const interval = setInterval(() => {
            if (analyserRef.current) {
                const dataArray = new Uint8Array(analyserRef.current.frequencyBinCount);
                analyserRef.current.getByteFrequencyData(dataArray);
                
                // Calc avg volume
                let sum = 0;
                for(let i=0; i<dataArray.length; i++) sum += dataArray[i];
                const avg = sum / dataArray.length / 255;
                setVolume(avg);
            }
        }, 50);

        return () => clearInterval(interval);
    }, [status]);

    useEffect(() => {
        mountedRef.current = true;
        connect();
        return () => {
            mountedRef.current = false;
            disconnect();
        };
    }, [connect, disconnect]);

    return { status, volume, errorMsg, disconnect };
};