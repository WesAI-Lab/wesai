import { useState, useEffect, useRef, useCallback } from 'react';
import {
  createAudioBlob,
  decodeBase64,
  decodeAudioData,
  PCM_24K_RATE,
  initializeAudioContexts,
} from '../utils/audioUtils';

interface UseLiveSessionProps {
  onClose: () => void;
}

export const useLiveSession = ({ onClose }: UseLiveSessionProps) => {
  const [status, setStatus] = useState<'connecting' | 'connected' | 'error' | 'disconnected'>(
    'disconnected'
  );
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

  // Connection references
  const wsRef = useRef<WebSocket | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const sourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const mountedRef = useRef(true);
  const cleaningUpRef = useRef(false);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const teardownResources = useCallback(() => {
    if (wsRef.current) {
      try {
        wsRef.current.onopen = null;
        wsRef.current.onmessage = null;
        wsRef.current.onerror = null;
        wsRef.current.onclose = null;
        if (
          wsRef.current.readyState === WebSocket.OPEN ||
          wsRef.current.readyState === WebSocket.CONNECTING
        ) {
          wsRef.current.close();
        }
      } catch {
        // Ignore socket teardown errors
      }
      wsRef.current = null;
    }

    if (inputSourceRef.current) {
      try {
        inputSourceRef.current.disconnect();
        inputSourceRef.current.mediaStream.getTracks().forEach((t) => t.stop());
      } catch {
        // Ignore media track teardown errors
      }
      inputSourceRef.current = null;
    }

    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
        processorRef.current.onaudioprocess = null;
      } catch {
        // Ignore processor teardown errors
      }
      processorRef.current = null;
    }

    sourcesRef.current.forEach((src) => {
      try {
        src.stop();
      } catch {
        // Already stopped
      }
    });
    sourcesRef.current.clear();
    nextStartTimeRef.current = 0;

    if (inputContextRef.current && inputContextRef.current.state !== 'closed') {
      inputContextRef.current.close().catch(() => {});
    }
    inputContextRef.current = null;

    if (outputContextRef.current && outputContextRef.current.state !== 'closed') {
      outputContextRef.current.close().catch(() => {});
    }
    outputContextRef.current = null;
  }, []);

  const connect = useCallback(async () => {
    try {
      cleaningUpRef.current = false;
      setStatus('connecting');
      setErrorMsg(null);

      // 1. Initialize Audio Contexts
      const { input, output } = initializeAudioContexts();
      inputContextRef.current = input;
      outputContextRef.current = output;

      // 2. Setup Output Chain (Audio -> Analyser -> Speakers)
      outputNodeRef.current = output.createGain();
      analyserRef.current = output.createAnalyser();
      analyserRef.current.fftSize = 256;
      analyserRef.current.smoothingTimeConstant = 0.5;

      outputNodeRef.current.connect(analyserRef.current);
      analyserRef.current.connect(output.destination);

      // 3. Connect to Server WebSocket Live Bridge
      const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${wsProtocol}//${window.location.host}/api/live`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      let micStarted = false;
      const startMicrophone = async () => {
        if (micStarted || !mountedRef.current || cleaningUpRef.current) return;
        micStarted = true;
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          if (!inputContextRef.current || !mountedRef.current || cleaningUpRef.current) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }

          inputSourceRef.current = inputContextRef.current.createMediaStreamSource(stream);
          processorRef.current = inputContextRef.current.createScriptProcessor(4096, 1, 1);

          processorRef.current.onaudioprocess = (e) => {
            if (!mountedRef.current || ws.readyState !== WebSocket.OPEN) return;
            const inputData = e.inputBuffer.getChannelData(0);
            const pcmBlob = createAudioBlob(inputData);
            ws.send(JSON.stringify({ audio: pcmBlob.data }));
          };

          inputSourceRef.current.connect(processorRef.current);
          processorRef.current.connect(inputContextRef.current.destination);
        } catch (err) {
          console.error('Mic Access Error:', err);
          if (mountedRef.current) {
            setErrorMsg('Microphone access denied');
            setStatus('error');
          }
        }
      };

      ws.onmessage = async (event) => {
        let msg: any;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }

        if (msg.type === 'status') {
          if (msg.status === 'connected' && mountedRef.current) {
            setStatus('connected');
            await startMicrophone();
          } else if (msg.status === 'disconnected' && mountedRef.current) {
            setStatus('disconnected');
          }
          return;
        }

        if (msg.type === 'error') {
          if (mountedRef.current) {
            setErrorMsg(msg.error || 'Connection error occurred');
            setStatus('error');
          }
          return;
        }

        if (msg.type === 'audio' && msg.audio && outputContextRef.current && outputNodeRef.current) {
          const ctx = outputContextRef.current;
          const audioBytes = decodeBase64(msg.audio);
          const audioBuffer = await decodeAudioData(audioBytes, ctx, PCM_24K_RATE);

          const source = ctx.createBufferSource();
          source.buffer = audioBuffer;
          source.connect(outputNodeRef.current);

          const currentTime = ctx.currentTime;
          if (nextStartTimeRef.current < currentTime) {
            nextStartTimeRef.current = currentTime;
          }

          source.start(nextStartTimeRef.current);
          nextStartTimeRef.current += audioBuffer.duration;

          sourcesRef.current.add(source);
          source.onended = () => sourcesRef.current.delete(source);
          return;
        }

        if (msg.type === 'interrupted') {
          sourcesRef.current.forEach((src) => {
            try {
              src.stop();
            } catch {
              // Already stopped
            }
          });
          sourcesRef.current.clear();
          nextStartTimeRef.current = 0;
        }
      };

      ws.onerror = () => {
        if (mountedRef.current && !cleaningUpRef.current) {
          setErrorMsg('Connection error occurred');
          setStatus('error');
        }
      };

      ws.onclose = () => {
        if (mountedRef.current && !cleaningUpRef.current) {
          setStatus((prev) => (prev === 'error' ? 'error' : 'disconnected'));
        }
      };
    } catch (err: any) {
      console.error('Connection Failed:', err);
      if (mountedRef.current) {
        setErrorMsg(err?.message || 'Failed to connect to Live API');
        setStatus('error');
      }
    }
  }, []);

  const disconnect = useCallback(() => {
    cleaningUpRef.current = true;
    teardownResources();
    setStatus('disconnected');
    onCloseRef.current();
  }, [teardownResources]);

  // Volume polling for visualizer
  useEffect(() => {
    if (status !== 'connected') return;

    const interval = setInterval(() => {
      if (analyserRef.current) {
        const dataArray = new Uint8Array(analyserRef.current.frequencyBinCount);
        analyserRef.current.getByteFrequencyData(dataArray);

        let sum = 0;
        for (let i = 0; i < dataArray.length; i++) sum += dataArray[i];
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
      cleaningUpRef.current = true;
      teardownResources();
    };
  }, [connect, teardownResources]);

  return { status, volume, errorMsg, disconnect };
};