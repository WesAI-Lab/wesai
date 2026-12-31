import { Message, MessageType, Session } from '../types';

export const CLOUD_IMAGE_PLACEHOLDER = '[Generated image stored locally on this device]';

/**
 * Merges messages fetched from Firestore with locally cached messages for the same session.
 * - Preserves locally cached generated `data:` image URLs when Firestore stores only the
 *   `[Generated image stored locally on this device]` placeholder due to the 1MB doc limit.
 * - When `beforeTimestamp` pagination is used, prepends older cloud messages cleanly while
 *   deduplicating by message ID.
 */
export function mergeCloudMessagesWithLocalImages(
  cloudMessages: Message[],
  localMessages: readonly Message[] = [],
  options?: { beforeTimestamp?: number }
): Message[] {
  const localById = new Map<string, Message>();
  for (const localMsg of localMessages) {
    if (localMsg && typeof localMsg.id === 'string') {
      localById.set(localMsg.id, localMsg);
    }
  }

  const hydratedCloud = cloudMessages.map((cloudMsg) => {
    if (
      cloudMsg.type === MessageType.IMAGE &&
      cloudMsg.content === CLOUD_IMAGE_PLACEHOLDER
    ) {
      const localMatch = localById.get(cloudMsg.id);
      if (localMatch && typeof localMatch.content === 'string' && localMatch.content.startsWith('data:')) {
        return {
          ...cloudMsg,
          content: localMatch.content,
        };
      }
    }
    return cloudMsg;
  });

  if (typeof options?.beforeTimestamp !== 'number') {
    return hydratedCloud;
  }

  const seenIds = new Set(hydratedCloud.map((m) => m.id));
  const remainingLocal = localMessages.filter((m) => !seenIds.has(m.id));
  return [...hydratedCloud, ...remainingLocal];
}

/**
 * Prepares sessions JSON for localStorage with progressive compaction on large image payloads
 * or high session counts so QuotaExceededError never prevents saving recent conversations.
 */
export function writeSessionsCacheWithQuotaFallback(
  storage: Pick<Storage, 'setItem'>,
  cacheKey: string,
  sessions: readonly Session[],
  maxSessions = 50
): boolean {
  const slice = sessions.slice(0, maxSessions);

  // Attempt 1: full fidelity cache
  try {
    storage.setItem(cacheKey, JSON.stringify(slice));
    return true;
  } catch {
    // Fall through to progressive compaction
  }

  // Attempt 2: preserve active (index 0) session's data images, strip bulky data URLs from older sessions
  try {
    const compactedOlder = slice.map((session, idx) => {
      if (idx === 0) return session;
      return {
        ...session,
        messages: session.messages.map((m) =>
          m.type === MessageType.IMAGE && typeof m.content === 'string' && m.content.startsWith('data:')
            ? { ...m, content: CLOUD_IMAGE_PLACEHOLDER }
            : m
        ),
      };
    });
    storage.setItem(cacheKey, JSON.stringify(compactedOlder));
    return true;
  } catch {
    // Fall through to aggressive trim
  }

  // Attempt 3: strip bulky inline images across older sessions & reduce cached session count
  for (const cap of [25, 10, 3]) {
    try {
      const trimmed = slice.slice(0, cap).map((session) => ({
        ...session,
        messages: session.messages.map((m) =>
          typeof m.content === 'string' && m.content.length > 50_000 && m.content.startsWith('data:')
            ? { ...m, content: CLOUD_IMAGE_PLACEHOLDER }
            : m
        ),
      }));
      storage.setItem(cacheKey, JSON.stringify(trimmed));
      return true;
    } catch {
      // Try smaller cap
    }
  }

  return false;
}
