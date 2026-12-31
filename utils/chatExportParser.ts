import { v4 as uuidv4 } from 'uuid';
import { MessageType, Role, type Session } from '../types';

const MAX_SESSIONS = 25;
const MAX_MESSAGES_PER_SESSION = 80;
const MAX_CONTENT_LENGTH = 40000;
const MAX_TITLE_LENGTH = 120;

interface RawStandardMessage {
  role?: unknown;
  content?: unknown;
  timestamp?: unknown;
}

interface RawChatGptNode {
  message?: {
    author?: { role?: unknown };
    content?: { parts?: unknown };
    create_time?: unknown;
  };
}

/**
 * Parse a WesAI / standard chat export JSON array or ChatGPT conversations export
 * into normalized Session objects ready for import.
 */
export function parseChatExportJson(rawText: string): Session[] {
  const parsed = JSON.parse(rawText) as
    | unknown[]
    | { sessions?: unknown; conversations?: unknown }
    | null;
  const sessions: Session[] = [];

  const items = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.sessions)
      ? parsed.sessions
      : Array.isArray(parsed?.conversations)
        ? parsed.conversations
        : [];

  for (const rawItem of items.slice(0, MAX_SESSIONS)) {
    if (!rawItem || typeof rawItem !== 'object') continue;
    const item = rawItem as {
      title?: unknown;
      messages?: unknown;
      mapping?: unknown;
    };

    const title =
      String(item.title || 'Imported Chat')
        .trim()
        .slice(0, MAX_TITLE_LENGTH) || 'Imported Chat';
    const messages: Session['messages'] = [];

    // Format A: WesAI / standard { messages: [{ role, content }] }
    if (Array.isArray(item.messages)) {
      for (const rawMessage of item.messages.slice(-MAX_MESSAGES_PER_SESSION)) {
        const m = rawMessage as RawStandardMessage | null;
        const text = typeof m?.content === 'string' ? m.content.trim() : '';
        if (!text) continue;
        const role =
          m?.role === 'user' ? Role.USER : m?.role === 'system' ? Role.SYSTEM : Role.MODEL;
        messages.push({
          id: uuidv4(),
          role,
          type: MessageType.TEXT,
          content: text.slice(0, MAX_CONTENT_LENGTH),
          timestamp: typeof m?.timestamp === 'number' ? m.timestamp : Date.now(),
        });
      }
    }
    // Format B: ChatGPT export { mapping: { [id]: { message: { author, content: { parts } } } } }
    else if (item.mapping && typeof item.mapping === 'object') {
      const nodes = Object.values(item.mapping as Record<string, RawChatGptNode>)
        .map((n) => n?.message)
        .filter(
          (m): m is NonNullable<RawChatGptNode['message']> =>
            Boolean(
              m &&
                (m.author?.role === 'user' || m.author?.role === 'assistant') &&
                Array.isArray(m.content?.parts)
            )
        )
        .sort(
          (a, b) =>
            (typeof a.create_time === 'number' ? a.create_time : 0) -
            (typeof b.create_time === 'number' ? b.create_time : 0)
        );

      for (const m of nodes.slice(-MAX_MESSAGES_PER_SESSION)) {
        const parts = m.content?.parts as unknown[];
        const text = parts
          .filter((p): p is string => typeof p === 'string')
          .join('\n')
          .trim();
        if (!text) continue;
        messages.push({
          id: uuidv4(),
          role: m.author?.role === 'user' ? Role.USER : Role.MODEL,
          type: MessageType.TEXT,
          content: text.slice(0, MAX_CONTENT_LENGTH),
          timestamp:
            typeof m.create_time === 'number' ? Math.round(m.create_time * 1000) : Date.now(),
        });
      }
    }

    if (messages.length > 0) {
      const createdAt = messages[0].timestamp;
      const updatedAt = messages[messages.length - 1].timestamp;
      sessions.push({
        id: uuidv4(),
        title,
        mode: 'chat',
        messages,
        createdAt,
        updatedAt,
      });
    }
  }

  return sessions;
}
