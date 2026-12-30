import type http from 'node:http';
import { WebSocketServer, type WebSocket } from 'ws';
import { Modality, type LiveServerMessage } from '@google/genai';
import { LIVE_MODEL } from './config';
import { parseGeminiError, type GeminiCore } from './geminiCore';
import { attachLiveBridge } from '../utils/runtimeReliability';
import { redactStringSecrets } from '../utils/requestLogger';

const MAX_CONCURRENT_LIVE_SESSIONS = 20;
const MAX_CONCURRENT_LIVE_PER_IP = 3;

export function isSameOriginUpgrade(req: http.IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const hostHeader = String(req.headers.host || '').toLowerCase();
    const forwardedHost = String(req.headers['x-forwarded-host'] || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    return (
      originHost === hostHeader ||
      (forwardedHost.length > 0 && originHost === forwardedHost)
    );
  } catch {
    return false;
  }
}

function getUpgradeClientIp(req: http.IncomingMessage): string {
  const forwarded = String(req.headers['x-forwarded-for'] || '')
    .split(',')[0]
    .trim();
  return forwarded || req.socket.remoteAddress || 'unknown';
}

export function attachLiveWebSocketServer(
  httpServer: http.Server,
  geminiCore: GeminiCore
): void {
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 1024 * 1024, // 1 MB max frame
  });

  let activeTotal = 0;
  const activeByIp = new Map<string, number>();

  httpServer.on('upgrade', (req, socket, head) => {
    let pathname = '';
    try {
      pathname = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`).pathname;
    } catch {
      socket.destroy();
      return;
    }

    if (pathname !== '/api/live') {
      return;
    }

    if (!isSameOriginUpgrade(req)) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
      socket.destroy();
      return;
    }

    const clientIp = getUpgradeClientIp(req);
    const currentForIp = activeByIp.get(clientIp) ?? 0;
    if (
      activeTotal >= MAX_CONCURRENT_LIVE_SESSIONS ||
      currentForIp >= MAX_CONCURRENT_LIVE_PER_IP
    ) {
      socket.write('HTTP/1.1 429 Too Many Requests\r\n\r\n');
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });

  wss.on('connection', async (clientWs: WebSocket, req: http.IncomingMessage) => {
    const clientIp = getUpgradeClientIp(req);
    activeTotal += 1;
    activeByIp.set(clientIp, (activeByIp.get(clientIp) ?? 0) + 1);

    let released = false;
    const releaseSlot = () => {
      if (released) return;
      released = true;
      activeTotal = Math.max(0, activeTotal - 1);
      const remaining = (activeByIp.get(clientIp) ?? 1) - 1;
      if (remaining <= 0) {
        activeByIp.delete(clientIp);
      } else {
        activeByIp.set(clientIp, remaining);
      }
    };

    clientWs.once('close', releaseSlot);
    clientWs.once('error', releaseSlot);

    await attachLiveBridge({
      clientWs,
      connectUpstream: (callbacks) => {
        const { liveAi } = geminiCore.ensureClients(LIVE_MODEL);
        return liveAi.live.connect({
          model: LIVE_MODEL,
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Zephyr' } },
            },
            systemInstruction:
              'You are WesAI, a helpful and strategic AI partner. Keep responses concise and conversational.',
          },
          callbacks: {
            onopen: callbacks.onopen,
            onmessage: (msg: LiveServerMessage) => callbacks.onmessage?.(msg),
            onclose: callbacks.onclose,
            onerror: callbacks.onerror,
          },
        });
      },
      onUpstreamError: (err: any) => {
        console.error(
          JSON.stringify({
            ts: new Date().toISOString(),
            level: 'error',
            event: 'gemini_live_upstream_error',
            error: redactStringSecrets(String(err?.message || err)),
          })
        );
      },
      formatError: (err) => parseGeminiError(err),
    });
  });
}
