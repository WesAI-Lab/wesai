import {
  collection,
  doc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
  query,
  where,
  orderBy,
  limit,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore';
import { v4 as uuidv4 } from 'uuid';
import { Session, Message, Role, MessageType, GroundingSource } from '../types';
import { auth, db, OperationType, handleFirestoreError, trackFirestoreOps } from './firebase';

const LS_CACHE_KEY = 'wesai_sessions_cache';
const MAX_LOCAL_SESSIONS = 50;
const MAX_CLOUD_SESSIONS = 50;
const MAX_CLOUD_MESSAGES = 200;

// Blueprint-synchronized validation bounds (verbatim from firebase-blueprint.json)
const ID_REGEX = /^[a-zA-Z0-9_\-]+$/;
const MAX_TITLE_LEN = 120;
const MAX_CONTENT_LEN = 100000;
const MAX_GROUNDING_ITEMS = 20;
const MAX_ATTACHMENT_ITEMS = 10;
const ALLOWED_MODES = new Set(['chat', 'image', 'video', 'thinking', 'search', 'fast', 'live']);
const ALLOWED_ROLES = new Set(['user', 'model', 'system']);
const ALLOWED_TYPES = new Set(['text', 'image', 'error']);

let memoryCache: Session[] | null = null;
let cacheOwnerUid: string | null = null;

// Track which session/message documents already exist in Firestore to issue targeted updates
const knownSessions = new Map<string, { title: string; mode: string }>();
const knownMessages = new Map<string, Map<string, { content: string; groundingHash: string }>>();
const sessionSaveQueues = new Map<string, Promise<void>>();

function resetTracking() {
  knownSessions.clear();
  knownMessages.clear();
  sessionSaveQueues.clear();
  memoryCache = null;
  cacheOwnerUid = null;
}

function getCacheKeyForUser(uid: string) {
  return `${LS_CACHE_KEY}_${uid}`;
}

function updateCache(sessions: Session[], uid?: string) {
  const sorted = [...sessions].sort((a, b) => b.updatedAt - a.updatedAt);
  memoryCache = sorted;
  const activeUid = uid || auth.currentUser?.uid || cacheOwnerUid;
  if (activeUid) cacheOwnerUid = activeUid;

  if (typeof window !== 'undefined' && activeUid) {
    try {
      localStorage.setItem(
        getCacheKeyForUser(activeUid),
        JSON.stringify(sorted.slice(0, MAX_LOCAL_SESSIONS))
      );
    } catch (e) {
      console.warn('Failed to save sessions to LocalStorage', e);
    }
  }
}

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  return Date.now();
}

function sanitizeId(id: string): string {
  const cleaned = id.trim();
  if (ID_REGEX.test(cleaned) && cleaned.length >= 1 && cleaned.length <= 128) {
    return cleaned;
  }
  return uuidv4();
}

function sanitizeTitle(title: string): string {
  const cleaned = (title || 'New Conversation').trim().slice(0, MAX_TITLE_LEN);
  return cleaned || 'New Conversation';
}

function sanitizeMode(mode: string): Session['mode'] {
  return (ALLOWED_MODES.has(mode) ? mode : 'chat') as Session['mode'];
}

function sanitizeContentForCloud(msg: Message): string {
  const content = typeof msg.content === 'string' ? msg.content : '';
  if (content.length <= MAX_CONTENT_LEN) return content;
  // Avoid exceeding Firestore's 1MB limit on large generated base64 images
  if (msg.type === MessageType.IMAGE && content.startsWith('data:')) {
    return '[Generated image stored locally on this device]';
  }
  return content.slice(0, MAX_CONTENT_LEN);
}

function sanitizeGrounding(items?: GroundingSource[]): GroundingSource[] | undefined {
  if (!Array.isArray(items) || items.length === 0) return undefined;
  return items
    .filter((item) => item && typeof item.uri === 'string' && typeof item.title === 'string')
    .slice(0, MAX_GROUNDING_ITEMS)
    .map((item) => ({ uri: item.uri.slice(0, 2048), title: item.title.slice(0, 300) }));
}

function sanitizeAttachmentsForCloud(msg: Message): Array<{ mimeType: string; fileName?: string; data: string }> | undefined {
  if (!Array.isArray(msg.attachments) || msg.attachments.length === 0) return undefined;
  // Keep compact attachment metadata/small payloads only so docs stay well below 1MB
  return msg.attachments.slice(0, MAX_ATTACHMENT_ITEMS).map((att) => ({
    mimeType: typeof att.mimeType === 'string' ? att.mimeType.slice(0, 128) : 'application/octet-stream',
    ...(att.fileName ? { fileName: String(att.fileName).slice(0, 255) } : {}),
    data: typeof att.data === 'string' && att.data.length <= 20000 ? att.data : '',
  }));
}

function groundingFingerprint(items?: GroundingSource[]): string {
  if (!items || items.length === 0) return '';
  return items.map((i) => `${i.uri}|${i.title}`).join(';');
}

function getAuthenticatedUid(explicitUserId?: string): string | null {
  const current = auth.currentUser;
  if (!current || !current.emailVerified) return null;
  if (explicitUserId && explicitUserId !== current.uid) return current.uid;
  return current.uid;
}

export const loadSessions = async (forceRefresh = false): Promise<Session[]> => {
  await auth.authStateReady();
  const uid = auth.currentUser?.uid;
  if (!uid) {
    resetTracking();
    return [];
  }

  if (cacheOwnerUid !== uid) {
    resetTracking();
    cacheOwnerUid = uid;
  }

  if (!forceRefresh && memoryCache && memoryCache.length > 0) {
    return memoryCache;
  }

  // Hydrate instant local cache if available while syncing from Firestore
  let localFallback: Session[] = [];
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(getCacheKeyForUser(uid));
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) localFallback = parsed;
      }
    } catch {
      // Ignore corrupt cache
    }
  }

  const sessionsPath = `users/${uid}/sessions`;
  try {
    const sessionsQuery = query(
      collection(db, 'users', uid, 'sessions'),
      where('userId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(MAX_CLOUD_SESSIONS)
    );
    const snap = await getDocs(sessionsQuery);
    trackFirestoreOps('read', Math.max(1, snap.docs.length));
    const sessions: Session[] = [];

    for (const sessionDoc of snap.docs) {
      const data = sessionDoc.data();
      const sessionId = sessionDoc.id;
      const mode = sanitizeMode(String(data.mode || 'chat'));
      const title = sanitizeTitle(String(data.title || 'New Conversation'));

      knownSessions.set(sessionId, { title, mode });

      const messagesPath = `users/${uid}/sessions/${sessionId}/messages`;
      let messages: Message[] = [];
      try {
        const msgQuery = query(
          collection(db, 'users', uid, 'sessions', sessionId, 'messages'),
          where('userId', '==', uid),
          orderBy('timestamp', 'asc'),
          limit(MAX_CLOUD_MESSAGES)
        );
        const msgSnap = await getDocs(msgQuery);
        trackFirestoreOps('read', Math.max(1, msgSnap.docs.length));
        const msgMap = new Map<string, { content: string; groundingHash: string }>();

        messages = msgSnap.docs.map((mDoc) => {
          const md = mDoc.data();
          const role = (ALLOWED_ROLES.has(md.role) ? md.role : Role.MODEL) as Role;
          const type = (ALLOWED_TYPES.has(md.type) ? md.type : MessageType.TEXT) as MessageType;
          const grounding = sanitizeGrounding(md.groundingMetadata);
          const content = typeof md.content === 'string' ? md.content : '';
          msgMap.set(mDoc.id, { content, groundingHash: groundingFingerprint(grounding) });

          return {
            id: mDoc.id,
            role,
            type,
            content,
            timestamp: typeof md.timestamp === 'number' ? md.timestamp : toMillis(md.createdAt),
            ...(grounding ? { groundingMetadata: grounding } : {}),
          };
        });
        knownMessages.set(sessionId, msgMap);
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, messagesPath);
      }

      sessions.push({
        id: sessionId,
        title,
        mode,
        messages,
        createdAt: toMillis(data.createdAt),
        updatedAt: toMillis(data.updatedAt),
      });
    }

    updateCache(sessions, uid);
    return sessions;
  } catch (err) {
    // If offline or initial rules propagation fails, surface structured error for diagnostics
    if (localFallback.length > 0) {
      updateCache(localFallback, uid);
      console.warn('Firestore session load failed, using local cache:', err);
      return localFallback;
    }
    handleFirestoreError(err, OperationType.LIST, sessionsPath);
  }
};

export const saveSession = async (session: Session, userId?: string): Promise<void> => {
  const uid = getAuthenticatedUid(userId);

  // Optimistic local cache write-through
  const current = memoryCache ? [...memoryCache] : [];
  const index = current.findIndex((s) => s.id === session.id);
  if (index >= 0) {
    current[index] = session;
  } else {
    current.unshift(session);
  }
  updateCache(current, uid ?? undefined);

  if (!uid) return;

  const sessionId = sanitizeId(session.id);
  const title = sanitizeTitle(session.title);
  const mode = sanitizeMode(session.mode);
  const sessionPath = `users/${uid}/sessions/${sessionId}`;
  const sessionRef = doc(db, 'users', uid, 'sessions', sessionId);

  const previousWrite = sessionSaveQueues.get(sessionId) ?? Promise.resolve();
  const nextWrite = previousWrite
    .catch(() => {
      // Keep the queue moving even if a prior write failed
    })
    .then(async () => {
      // 1. Ensure parent session doc exists/is updated FIRST (required by Master Gate rule)
      try {
        const existingMeta = knownSessions.get(sessionId);
        if (!existingMeta) {
          await setDoc(sessionRef, {
            id: sessionId,
            userId: uid,
            title,
            mode,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          trackFirestoreOps('write', 1);
          knownSessions.set(sessionId, { title, mode });
        } else if (existingMeta.title !== title || existingMeta.mode !== mode) {
          await updateDoc(sessionRef, {
            title,
            mode,
            updatedAt: serverTimestamp(),
          });
          trackFirestoreOps('write', 1);
          knownSessions.set(sessionId, { title, mode });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, sessionPath);
      }

      // 2. Sync messages subcollection (create new, update changed, delete removed)
      const msgMap = knownMessages.get(sessionId) ?? new Map<string, { content: string; groundingHash: string }>();
      knownMessages.set(sessionId, msgMap);

      const activeMessageIds = new Set<string>();
      const batch = writeBatch(db);
      let hasBatchOps = false;

      for (const msg of session.messages.slice(-MAX_CLOUD_MESSAGES)) {
        const messageId = sanitizeId(msg.id);
        activeMessageIds.add(messageId);
        const content = sanitizeContentForCloud(msg);
        const role = ALLOWED_ROLES.has(msg.role) ? msg.role : Role.MODEL;
        const type = ALLOWED_TYPES.has(msg.type) ? msg.type : MessageType.TEXT;
        const grounding = sanitizeGrounding(msg.groundingMetadata);
        const gHash = groundingFingerprint(grounding);
        const timestamp = typeof msg.timestamp === 'number' && Number.isFinite(msg.timestamp) && msg.timestamp >= 0
          ? msg.timestamp
          : Date.now();

        const msgRef = doc(db, 'users', uid, 'sessions', sessionId, 'messages', messageId);
        const prev = msgMap.get(messageId);

        if (!prev) {
          const attachments = sanitizeAttachmentsForCloud(msg);
          batch.set(msgRef, {
            id: messageId,
            userId: uid,
            sessionId,
            role,
            type,
            content,
            timestamp,
            ...(grounding ? { groundingMetadata: grounding } : {}),
            ...(attachments ? { attachments } : {}),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          msgMap.set(messageId, { content, groundingHash: gHash });
          hasBatchOps = true;
        } else if (prev.content !== content || prev.groundingHash !== gHash) {
          batch.update(msgRef, {
            content,
            ...(grounding ? { groundingMetadata: grounding } : {}),
            updatedAt: serverTimestamp(),
          });
          msgMap.set(messageId, { content, groundingHash: gHash });
          hasBatchOps = true;
        }
      }

      // Delete messages removed by edit/retry/clear thread
      for (const existingMsgId of Array.from(msgMap.keys())) {
        if (!activeMessageIds.has(existingMsgId)) {
          const msgRef = doc(db, 'users', uid, 'sessions', sessionId, 'messages', existingMsgId);
          batch.delete(msgRef);
          msgMap.delete(existingMsgId);
          hasBatchOps = true;
        }
      }

      if (hasBatchOps) {
        // Also bump session updatedAt for ordering consistency
        batch.update(sessionRef, { updatedAt: serverTimestamp() });
        try {
          await batch.commit();
          trackFirestoreOps('write', 1);
        } catch (err) {
          trackFirestoreOps('error', 1);
          handleFirestoreError(err, OperationType.WRITE, `${sessionPath}/messages`);
        }
      }
    });

  sessionSaveQueues.set(sessionId, nextWrite);
  try {
    await nextWrite;
  } finally {
    if (sessionSaveQueues.get(sessionId) === nextWrite) {
      sessionSaveQueues.delete(sessionId);
    }
  }
};

export const deleteSession = async (id: string): Promise<void> => {
  const uid = getAuthenticatedUid();
  if (memoryCache) {
    updateCache(memoryCache.filter((s) => s.id !== id), uid ?? undefined);
  }
  if (!uid) return;

  const sessionId = sanitizeId(id);
  const sessionPath = `users/${uid}/sessions/${sessionId}`;

  try {
    // Delete messages subcollection first so no orphaned records remain
    const msgQuery = query(
      collection(db, 'users', uid, 'sessions', sessionId, 'messages'),
      where('userId', '==', uid),
      limit(MAX_CLOUD_MESSAGES)
    );
    const msgSnap = await getDocs(msgQuery);
    trackFirestoreOps('read', Math.max(1, msgSnap.docs.length));
    if (!msgSnap.empty) {
      const batch = writeBatch(db);
      msgSnap.docs.forEach((mDoc) => batch.delete(mDoc.ref));
      await batch.commit();
      trackFirestoreOps('delete', msgSnap.docs.length);
    }

    await deleteDoc(doc(db, 'users', uid, 'sessions', sessionId));
    trackFirestoreOps('delete', 1);
    knownSessions.delete(sessionId);
    knownMessages.delete(sessionId);
  } catch (err) {
    trackFirestoreOps('error', 1);
    handleFirestoreError(err, OperationType.DELETE, sessionPath);
  }
};

export const deleteAllSessions = async (): Promise<void> => {
  const uid = getAuthenticatedUid();
  const cachedIds = memoryCache ? memoryCache.map((s) => s.id) : [];

  memoryCache = [];
  if (typeof window !== 'undefined' && uid) {
    localStorage.removeItem(getCacheKeyForUser(uid));
  }
  if (!uid) return;

  const sessionsPath = `users/${uid}/sessions`;
  try {
    const snap = await getDocs(
      query(collection(db, 'users', uid, 'sessions'), where('userId', '==', uid), limit(MAX_CLOUD_SESSIONS))
    );
    const ids = Array.from(new Set([...cachedIds, ...snap.docs.map((d) => d.id)]));
    for (const id of ids) {
      await deleteSession(id);
    }
    knownSessions.clear();
    knownMessages.clear();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, sessionsPath);
  }
};

export const createNewSession = (
  mode: 'chat' | 'image' | 'video' | 'thinking' | 'search' | 'fast' = 'chat'
): Session => {
  return {
    id: uuidv4(),
    title: 'New Conversation',
    messages: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
    mode,
  };
};

export const updateSessionTitle = async (
  id: string,
  newTitle: string,
  currentSession: Session,
  userId?: string
) => {
  const updatedSession = { ...currentSession, title: sanitizeTitle(newTitle) };
  await saveSession(updatedSession, userId);
};
