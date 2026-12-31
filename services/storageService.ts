import {
  collection,
  doc,
  getDoc,
  getDocs,
  writeBatch,
  query,
  where,
  orderBy,
  limit,
  startAfter,
  serverTimestamp,
  Timestamp,
  type QueryConstraint,
  type QueryDocumentSnapshot,
  type DocumentData,
} from 'firebase/firestore';
import { v4 as uuidv4 } from 'uuid';
import { Session, Message, Role, MessageType, GroundingSource } from '../types';
import { auth, db, OperationType, handleFirestoreError, trackFirestoreOps } from './firebase';
import { sanitizeSkillId } from '../utils/skillUtils';
import { sanitizeProjectId } from '../utils/projectUtils';
import {
  CLOUD_IMAGE_PLACEHOLDER,
  mergeCloudMessagesWithLocalImages,
  writeSessionsCacheWithQuotaFallback,
} from '../utils/sessionHydrationUtils';

const LS_CACHE_KEY = 'wesai_sessions_cache';
const MAX_LOCAL_SESSIONS = 50;
const DEFAULT_SESSIONS_PAGE_SIZE = 25;
const DEFAULT_MESSAGES_PAGE_SIZE = 50;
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
const knownSessions = new Map<string, { title: string; mode: string; pinned: boolean; archived: boolean; tagsKey: string; skillId: string; projectId: string }>();
const knownMessages = new Map<string, Map<string, { content: string; groundingHash: string }>>();
const sessionSaveQueues = new Map<string, Promise<void>>();

// Track whether messages have been loaded from Firestore for a given session
const loadedSessionMessages = new Set<string>();
const pendingNewSessions = new Set<string>();
let hasCloudSessionsSync = false;

export function isSessionMessagesLoaded(sessionId: string): boolean {
  if (!sessionId) return false;
  return loadedSessionMessages.has(sanitizeId(sessionId));
}

export function resetTracking() {
  knownSessions.clear();
  knownMessages.clear();
  sessionSaveQueues.clear();
  loadedSessionMessages.clear();
  pendingNewSessions.clear();
  memoryCache = null;
  cacheOwnerUid = null;
  hasCloudSessionsSync = false;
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
    const saved = writeSessionsCacheWithQuotaFallback(
      localStorage,
      getCacheKeyForUser(activeUid),
      sorted,
      MAX_LOCAL_SESSIONS
    );
    if (!saved) {
      console.warn('LocalStorage quota full: keeping session cache in memory only.');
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

function sanitizeTags(tags?: unknown): string[] {
  if (!Array.isArray(tags)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of tags) {
    if (typeof raw !== 'string') continue;
    const clean = raw
      .trim()
      .replace(/^#+/, '')
      .toLowerCase()
      .replace(/\s+/g, '-')
      .replace(/[^a-z0-9\-_]/g, '')
      .slice(0, 24);
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
      if (out.length >= 5) break;
    }
  }
  return out;
}

function tagsKey(tags: string[]): string {
  return tags.join('|');
}

function sanitizeContentForCloud(msg: Message): string {
  const content = typeof msg.content === 'string' ? msg.content : '';
  if (content.length <= MAX_CONTENT_LEN) return content;
  // Avoid exceeding Firestore's 1MB limit on large generated base64 images
  if (msg.type === MessageType.IMAGE && content.startsWith('data:')) {
    return CLOUD_IMAGE_PLACEHOLDER;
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

/**
 * Loads messages for a single session on demand, bounding reads to only what the UI needs.
 * Uses pagination limit and caches messages in memory.
 */
export const loadSessionMessages = async (
  sessionId: string,
  options?: {
    pageSize?: number;
    beforeTimestamp?: number;
    forceRefresh?: boolean;
  }
): Promise<Message[]> => {
  await auth.authStateReady();
  const uid = auth.currentUser?.uid;
  if (!uid || !sessionId) return [];

  const cleanSessionId = sanitizeId(sessionId);
  const pageSize = Math.min(options?.pageSize ?? DEFAULT_MESSAGES_PAGE_SIZE, MAX_CLOUD_MESSAGES);
  const messagesPath = `users/${uid}/sessions/${cleanSessionId}/messages`;

  // Return cached messages if already hydrated and no force refresh requested
  if (!options?.forceRefresh && loadedSessionMessages.has(cleanSessionId) && !options?.beforeTimestamp) {
    const cachedSession = memoryCache?.find((s) => s.id === cleanSessionId);
    if (cachedSession && cachedSession.messages.length > 0) {
      return cachedSession.messages;
    }
  }

  try {
    const queryConstraints: QueryConstraint[] = [
      where('userId', '==', uid),
      orderBy('timestamp', 'desc'),
    ];

    if (typeof options?.beforeTimestamp === 'number') {
      // Page the N messages immediately preceding the oldest loaded message
      queryConstraints.push(where('timestamp', '<', options.beforeTimestamp));
    }

    queryConstraints.push(limit(pageSize));

    const msgQuery = query(
      collection(db, 'users', uid, 'sessions', cleanSessionId, 'messages'),
      ...queryConstraints
    );

    const msgSnap = await getDocs(msgQuery);
    trackFirestoreOps('read', Math.max(1, msgSnap.docs.length));

    const msgMap = knownMessages.get(cleanSessionId) ?? new Map<string, { content: string; groundingHash: string }>();
    const cloudMessages: Message[] = msgSnap.docs
      .slice()
      .reverse()
      .map((mDoc) => {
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

    knownMessages.set(cleanSessionId, msgMap);
    loadedSessionMessages.add(cleanSessionId);

    const existingSession = memoryCache?.find((s) => s.id === cleanSessionId);
    let localMessages: Message[] = existingSession?.messages ?? [];
    if (localMessages.length === 0 && typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem(getCacheKeyForUser(uid));
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            const match = parsed.find((s: any) => s && s.id === cleanSessionId);
            if (match && Array.isArray(match.messages)) {
              localMessages = match.messages;
            }
          }
        }
      } catch {
        // Ignore corrupt cache
      }
    }

    const hydratedSlice = mergeCloudMessagesWithLocalImages(cloudMessages, localMessages);
    const mergedForCache = mergeCloudMessagesWithLocalImages(cloudMessages, localMessages, {
      beforeTimestamp: options?.beforeTimestamp,
    });

    // Update session in memory cache
    if (memoryCache && existingSession) {
      const idx = memoryCache.findIndex((s) => s.id === cleanSessionId);
      if (idx >= 0) {
        const updated = { ...existingSession, messages: mergedForCache };
        const nextCache = [...memoryCache];
        nextCache[idx] = updated;
        updateCache(nextCache, uid);
      }
    }

    return hydratedSlice;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, messagesPath);
    return [];
  }
};

/**
 * Loads conversation sessions with lazy message hydration:
 * Only reads the session metadata documents initially (saving N queries),
 * and only loads messages for the single active session being viewed.
 */
export const loadSessions = async (
  forceRefresh = false,
  activeSessionId?: string | null
): Promise<Session[]> => {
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

  if (!forceRefresh && hasCloudSessionsSync && memoryCache && memoryCache.length > 0) {
    // If active session needs messages loaded, load only that active session
    if (activeSessionId && !loadedSessionMessages.has(activeSessionId)) {
      await loadSessionMessages(activeSessionId);
    }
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
      limit(DEFAULT_SESSIONS_PAGE_SIZE)
    );
    const snap = await getDocs(sessionsQuery);
    trackFirestoreOps('read', Math.max(1, snap.docs.length));
    const sessions: Session[] = [];

    // Map existing cached messages to preserve offline/cached state
    const cachedSessionMap = new Map<string, Message[]>();
    if (memoryCache) {
      for (const s of memoryCache) {
        if (s.messages && s.messages.length > 0) {
          cachedSessionMap.set(s.id, s.messages);
        }
      }
    }
    for (const lf of localFallback) {
      if (!cachedSessionMap.has(lf.id) && lf.messages && lf.messages.length > 0) {
        cachedSessionMap.set(lf.id, lf.messages);
      }
    }

    for (const sessionDoc of snap.docs) {
      const data = sessionDoc.data();
      const sessionId = sessionDoc.id;
      const mode = sanitizeMode(String(data.mode || 'chat'));
      const title = sanitizeTitle(String(data.title || 'New Conversation'));
      const pinned = Boolean(data.pinned);
      const archived = Boolean(data.archived);
      const tags = sanitizeTags(data.tags);
      const skillId = sanitizeSkillId(data.skillId);
      const projectId = sanitizeProjectId(data.projectId);

      knownSessions.set(sessionId, { title, mode, pinned, archived, tagsKey: tagsKey(tags), skillId, projectId });

      // Inactive sessions reuse local/memory messages without issuing network queries
      const existingMessages = cachedSessionMap.get(sessionId) || [];

      sessions.push({
        id: sessionId,
        title,
        mode,
        pinned,
        archived,
        tags,
        ...(skillId ? { skillId } : {}),
        ...(projectId ? { projectId } : {}),
        messages: existingMessages,
        createdAt: toMillis(data.createdAt),
        updatedAt: toMillis(data.updatedAt),
      });
    }

    hasCloudSessionsSync = true;
    updateCache(sessions, uid);

    // Eagerly fetch messages ONLY for the single active session (or first session if none specified)
    const targetSessionId = activeSessionId || (sessions.length > 0 ? sessions[0].id : null);
    if (targetSessionId) {
      let targetIdx = sessions.findIndex((s) => s.id === targetSessionId);
      if (targetIdx < 0 && activeSessionId) {
        const directSession = await loadSessionById(activeSessionId);
        if (directSession) {
          sessions.unshift(directSession);
          targetIdx = 0;
        }
      }
      if (targetIdx >= 0) {
        const messages = await loadSessionMessages(targetSessionId, { forceRefresh: true });
        sessions[targetIdx] = { ...sessions[targetIdx], messages };
        updateCache(sessions, uid);
      }
    }

    return sessions;
  } catch (err) {
    if (localFallback.length > 0) {
      updateCache(localFallback, uid);
      console.warn('Firestore session load failed, using local cache:', err);
      return localFallback;
    }
    handleFirestoreError(err, OperationType.LIST, sessionsPath);
    return [];
  }
};

/**
 * Fetches a single session metadata document + messages directly by ID (used for ?session=<id> deep-links).
 */
export const loadSessionById = async (sessionId: string): Promise<Session | null> => {
  await auth.authStateReady();
  const uid = auth.currentUser?.uid;
  const cleanId = sanitizeId(sessionId);
  if (!uid || !cleanId || !ID_REGEX.test(cleanId)) return null;

  const sessionPath = `users/${uid}/sessions/${cleanId}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'sessions', cleanId));
    trackFirestoreOps('read', 1);
    if (!snap.exists()) return null;

    const data = snap.data();
    const mode = sanitizeMode(String(data.mode || 'chat'));
    const title = sanitizeTitle(String(data.title || 'New Conversation'));
    const pinned = Boolean(data.pinned);
    const archived = Boolean(data.archived);
    const tags = sanitizeTags(data.tags);
    const skillId = sanitizeSkillId(data.skillId);
    const projectId = sanitizeProjectId(data.projectId);

    knownSessions.set(cleanId, {
      title,
      mode,
      pinned,
      archived,
      tagsKey: tagsKey(tags),
      skillId,
      projectId,
    });

    const messages = await loadSessionMessages(cleanId, { forceRefresh: true });
    return {
      id: cleanId,
      title,
      mode,
      pinned,
      archived,
      tags,
      ...(skillId ? { skillId } : {}),
      ...(projectId ? { projectId } : {}),
      messages,
      createdAt: toMillis(data.createdAt),
      updatedAt: toMillis(data.updatedAt),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, sessionPath);
    return null;
  }
};

/**
 * Paginates older sessions cursor-based using updatedAt and doc ID.
 */
export const loadSessionsPage = async (options: {
  pageSize?: number;
  cursorUpdatedAt?: number;
}): Promise<{ sessions: Session[]; hasMore: boolean }> => {
  await auth.authStateReady();
  const uid = auth.currentUser?.uid;
  if (!uid) return { sessions: [], hasMore: false };

  const pageSize = Math.min(options.pageSize ?? DEFAULT_SESSIONS_PAGE_SIZE, MAX_CLOUD_SESSIONS);
  const sessionsPath = `users/${uid}/sessions`;

  try {
    const queryConstraints: QueryConstraint[] = [
      where('userId', '==', uid),
      orderBy('updatedAt', 'desc'),
    ];

    if (typeof options.cursorUpdatedAt === 'number') {
      const cursorTimestamp = Timestamp.fromMillis(options.cursorUpdatedAt);
      queryConstraints.push(startAfter(cursorTimestamp));
    }

    queryConstraints.push(limit(pageSize + 1));

    const snap = await getDocs(
      query(collection(db, 'users', uid, 'sessions'), ...queryConstraints)
    );

    trackFirestoreOps('read', Math.max(1, snap.docs.length));
    const hasMore = snap.docs.length > pageSize;
    const docs = snap.docs.slice(0, pageSize);

    const sessions: Session[] = docs.map((docSnap) => {
      const data = docSnap.data();
      const sessionId = docSnap.id;
      const title = sanitizeTitle(String(data.title || 'New Conversation'));
      const mode = sanitizeMode(String(data.mode || 'chat'));
      const pinned = Boolean(data.pinned);
      const archived = Boolean(data.archived);
      const tags = sanitizeTags(data.tags);
      const skillId = sanitizeSkillId(data.skillId);
      const projectId = sanitizeProjectId(data.projectId);
      knownSessions.set(sessionId, { title, mode, pinned, archived, tagsKey: tagsKey(tags), skillId, projectId });

      return {
        id: sessionId,
        title,
        mode,
        pinned,
        archived,
        tags,
        ...(skillId ? { skillId } : {}),
        ...(projectId ? { projectId } : {}),
        messages: [],
        createdAt: toMillis(data.createdAt),
        updatedAt: toMillis(data.updatedAt),
      };
    });

    return { sessions, hasMore };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, sessionsPath);
    return { sessions: [], hasMore: false };
  }
};

export interface ExportSessionsProgress {
  loadedSessions: number;
  hydratedSessions: number;
  totalToHydrate: number;
}

async function fetchAllMessagesForExport(
  uid: string,
  sessionId: string,
  localMessages: readonly Message[]
): Promise<Message[]> {
  const cleanId = sanitizeId(sessionId);
  const allDocs: QueryDocumentSnapshot<DocumentData>[] = [];
  let lastDoc: QueryDocumentSnapshot<DocumentData> | null = null;
  const maxPages = 10;

  for (let page = 0; page < maxPages; page++) {
    const constraints: QueryConstraint[] = [
      where('userId', '==', uid),
      orderBy('timestamp', 'desc'),
      ...(lastDoc ? [startAfter(lastDoc)] : []),
      limit(MAX_CLOUD_MESSAGES),
    ];
    const snap = await getDocs(
      query(collection(db, 'users', uid, 'sessions', cleanId, 'messages'), ...constraints)
    );
    trackFirestoreOps('read', Math.max(1, snap.docs.length));
    allDocs.push(...snap.docs);
    if (snap.docs.length < MAX_CLOUD_MESSAGES) break;
    lastDoc = snap.docs[snap.docs.length - 1];
  }

  const cloudMessages: Message[] = allDocs
    .slice()
    .reverse()
    .map((mDoc) => {
      const md = mDoc.data();
      const role = (ALLOWED_ROLES.has(md.role) ? md.role : Role.MODEL) as Role;
      const type = (ALLOWED_TYPES.has(md.type) ? md.type : MessageType.TEXT) as MessageType;
      const grounding = sanitizeGrounding(md.groundingMetadata);
      const content = typeof md.content === 'string' ? md.content : '';
      return {
        id: mDoc.id,
        role,
        type,
        content,
        timestamp: typeof md.timestamp === 'number' ? md.timestamp : toMillis(md.createdAt),
        ...(grounding ? { groundingMetadata: grounding } : {}),
      };
    });

  return mergeCloudMessagesWithLocalImages(cloudMessages, localMessages);
}

/**
 * Paginates through ALL user sessions in Firestore and hydrates messages for any unvisited
 * threads (while preserving locally cached generated images) so conversation exports are complete.
 */
export const loadAllSessionsForExport = async (
  inMemorySessions: readonly Session[] = [],
  onProgress?: (progress: ExportSessionsProgress) => void
): Promise<Session[]> => {
  await auth.authStateReady();
  const uid = auth.currentUser?.uid;

  const localMessageMap = new Map<string, Message[]>();
  const seedSources: readonly Session[] = inMemorySessions.length > 0 ? inMemorySessions : (memoryCache ?? []);
  for (const s of seedSources) {
    if (s.messages && s.messages.length > 0) {
      localMessageMap.set(s.id, s.messages);
    }
  }

  if (!uid) {
    return [...seedSources].sort((a, b) => b.updatedAt - a.updatedAt);
  }

  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(getCacheKeyForUser(uid));
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          for (const s of parsed) {
            if (s && typeof s.id === 'string' && Array.isArray(s.messages) && s.messages.length > 0 && !localMessageMap.has(s.id)) {
              localMessageMap.set(s.id, s.messages);
            }
          }
        }
      }
    } catch {
      // Ignore corrupt cache
    }
  }

  const sessionsPath = `users/${uid}/sessions`;
  try {
    const allSessions: Session[] = [];
    const seenSessionIds = new Set<string>();
    let lastDoc: QueryDocumentSnapshot<DocumentData> | null = null;
    const pageSize = MAX_CLOUD_SESSIONS;
    const maxPages = 15; // Up to 750 sessions safely

    for (let page = 0; page < maxPages; page++) {
      const constraints: QueryConstraint[] = [
        where('userId', '==', uid),
        orderBy('updatedAt', 'desc'),
        ...(lastDoc ? [startAfter(lastDoc)] : []),
        limit(pageSize),
      ];
      const snap = await getDocs(query(collection(db, 'users', uid, 'sessions'), ...constraints));
      trackFirestoreOps('read', Math.max(1, snap.docs.length));

      for (const docSnap of snap.docs) {
        if (seenSessionIds.has(docSnap.id)) continue;
        seenSessionIds.add(docSnap.id);
        const data = docSnap.data();
        const title = sanitizeTitle(String(data.title || 'New Conversation'));
        const mode = sanitizeMode(String(data.mode || 'chat'));
        const pinned = Boolean(data.pinned);
        const archived = Boolean(data.archived);
        const tags = sanitizeTags(data.tags);
        const skillId = sanitizeSkillId(data.skillId);
        const projectId = sanitizeProjectId(data.projectId);

        allSessions.push({
          id: docSnap.id,
          title,
          mode,
          pinned,
          archived,
          tags,
          ...(skillId ? { skillId } : {}),
          ...(projectId ? { projectId } : {}),
          messages: localMessageMap.get(docSnap.id) || [],
          createdAt: toMillis(data.createdAt),
          updatedAt: toMillis(data.updatedAt),
        });
      }

      onProgress?.({
        loadedSessions: allSessions.length,
        hydratedSessions: 0,
        totalToHydrate: allSessions.length,
      });

      if (snap.docs.length < pageSize) break;
      lastDoc = snap.docs[snap.docs.length - 1];
    }

    // Include any local-only unsynced sessions (if offline/pending)
    for (const seed of seedSources) {
      if (!seenSessionIds.has(seed.id)) {
        allSessions.push(seed);
      }
    }

    const needHydration = allSessions.filter(
      (s) => !loadedSessionMessages.has(s.id) || s.messages.length === 0
    );
    let hydratedCount = allSessions.length - needHydration.length;
    onProgress?.({
      loadedSessions: allSessions.length,
      hydratedSessions: hydratedCount,
      totalToHydrate: allSessions.length,
    });

    const CONCURRENCY = 4;
    for (let i = 0; i < needHydration.length; i += CONCURRENCY) {
      const chunk = needHydration.slice(i, i + CONCURRENCY);
      await Promise.all(
        chunk.map(async (target) => {
          try {
            const fullMsgs = await fetchAllMessagesForExport(
              uid,
              target.id,
              localMessageMap.get(target.id) || target.messages
            );
            target.messages = fullMsgs;
          } catch {
            // Keep any cached messages if a single thread fetch fails
          } finally {
            hydratedCount += 1;
            onProgress?.({
              loadedSessions: allSessions.length,
              hydratedSessions: hydratedCount,
              totalToHydrate: allSessions.length,
            });
          }
        })
      );
    }

    return allSessions.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch (err) {
    if (seedSources.length > 0) {
      console.warn('Firestore full export failed, exporting local sessions:', err);
      return [...seedSources].sort((a, b) => b.updatedAt - a.updatedAt);
    }
    handleFirestoreError(err, OperationType.LIST, sessionsPath);
    return [];
  }
};

export interface SaveSessionOptions {
  metadataOnly?: boolean;
}

type KnownSessionMeta = {
  title: string;
  mode: string;
  pinned: boolean;
  archived: boolean;
  tagsKey: string;
  skillId: string;
  projectId: string;
};

async function lookupExistingSessionMeta(
  uid: string,
  sessionId: string
): Promise<KnownSessionMeta | null> {
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'sessions', sessionId));
    trackFirestoreOps('read', 1);
    if (!snap.exists()) return null;
    const data = snap.data();
    const meta: KnownSessionMeta = {
      title: sanitizeTitle(String(data.title || 'New Conversation')),
      mode: sanitizeMode(String(data.mode || 'chat')),
      pinned: Boolean(data.pinned),
      archived: Boolean(data.archived),
      tagsKey: tagsKey(sanitizeTags(data.tags)),
      skillId: sanitizeSkillId(data.skillId),
      projectId: sanitizeProjectId(data.projectId),
    };
    knownSessions.set(sessionId, meta);
    return meta;
  } catch {
    return null;
  }
}

async function hydrateKnownMessagesForSession(uid: string, sessionId: string): Promise<void> {
  try {
    const q = query(
      collection(db, 'users', uid, 'sessions', sessionId, 'messages'),
      where('userId', '==', uid),
      limit(MAX_CLOUD_MESSAGES)
    );
    const snap = await getDocs(q);
    trackFirestoreOps('read', Math.max(1, snap.docs.length));
    const msgMap =
      knownMessages.get(sessionId) ?? new Map<string, { content: string; groundingHash: string }>();
    for (const mDoc of snap.docs) {
      const md = mDoc.data();
      const grounding = sanitizeGrounding(md.groundingMetadata);
      const content = typeof md.content === 'string' ? md.content : '';
      msgMap.set(mDoc.id, { content, groundingHash: groundingFingerprint(grounding) });
    }
    knownMessages.set(sessionId, msgMap);
    loadedSessionMessages.add(sessionId);
  } catch {
    // Let normal write error handling surface any real permission/network failures
  }
}

/**
 * Saves a session and (unless metadataOnly) its messages atomically in a single writeBatch.
 * All writes (session set/update, message additions/updates/deletions, and updatedAt)
 * are committed together in one atomic round-trip.
 */
export const saveSession = async (
  session: Session,
  userId?: string,
  options?: SaveSessionOptions
): Promise<void> => {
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
  const pinned = Boolean(session.pinned);
  const archived = Boolean(session.archived);
  const tags = sanitizeTags(session.tags);
  const tKey = tagsKey(tags);
  const skillId = sanitizeSkillId(session.skillId);
  const projectId = sanitizeProjectId(session.projectId);
  const sessionPath = `users/${uid}/sessions/${sessionId}`;
  const sessionRef = doc(db, 'users', uid, 'sessions', sessionId);

  const previousWrite = sessionSaveQueues.get(sessionId) ?? Promise.resolve();
  const nextWrite = previousWrite
    .catch(() => {
      // Keep the queue moving even if a prior write failed
    })
    .then(async () => {
      // Ensure we never issue batch.set() with createdAt on an existing Firestore session doc
      let existingMeta = knownSessions.get(sessionId);
      if (!existingMeta && !pendingNewSessions.has(sessionId)) {
        existingMeta = (await lookupExistingSessionMeta(uid, sessionId)) ?? undefined;
      }

      const skipMessages = Boolean(options?.metadataOnly && existingMeta);

      // Ensure existing cloud message IDs are known before diffing messages so we update rather than overwrite with set()
      if (!skipMessages && existingMeta && !loadedSessionMessages.has(sessionId)) {
        await hydrateKnownMessagesForSession(uid, sessionId);
      }

      const batch = writeBatch(db);
      let batchOpsCount = 0;

      // 1. Stage parent session doc write into the batch
      const nextMeta: KnownSessionMeta = {
        title,
        mode,
        pinned,
        archived,
        tagsKey: tKey,
        skillId,
        projectId,
      };
      const metaChanged =
        !existingMeta ||
        existingMeta.title !== title ||
        existingMeta.mode !== mode ||
        existingMeta.pinned !== pinned ||
        existingMeta.archived !== archived ||
        existingMeta.tagsKey !== tKey ||
        existingMeta.skillId !== skillId ||
        existingMeta.projectId !== projectId;

      if (!existingMeta) {
        batch.set(sessionRef, {
          id: sessionId,
          userId: uid,
          title,
          mode,
          pinned,
          archived,
          tags,
          ...(skillId ? { skillId } : {}),
          ...(projectId ? { projectId } : {}),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batchOpsCount++;
      } else if (metaChanged) {
        batch.update(sessionRef, {
          title,
          mode,
          pinned,
          archived,
          tags,
          skillId,
          projectId,
          updatedAt: serverTimestamp(),
        });
        batchOpsCount++;
      }

      // 2. Stage messages subcollection changes (create new, update changed, delete removed)
      const baseMsgMap = knownMessages.get(sessionId);
      const stagedMsgMap = new Map(baseMsgMap ?? []);

      if (!skipMessages) {
        const activeMessageIds = new Set<string>();

        for (const msg of session.messages.slice(-MAX_CLOUD_MESSAGES)) {
          const messageId = sanitizeId(msg.id);
          activeMessageIds.add(messageId);
          const content = sanitizeContentForCloud(msg);
          const role = ALLOWED_ROLES.has(msg.role) ? msg.role : Role.MODEL;
          const type = ALLOWED_TYPES.has(msg.type) ? msg.type : MessageType.TEXT;
          const grounding = sanitizeGrounding(msg.groundingMetadata);
          const gHash = groundingFingerprint(grounding);
          const timestamp =
            typeof msg.timestamp === 'number' && Number.isFinite(msg.timestamp) && msg.timestamp >= 0
              ? msg.timestamp
              : Date.now();

          const msgRef = doc(db, 'users', uid, 'sessions', sessionId, 'messages', messageId);
          const prev = stagedMsgMap.get(messageId);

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
            stagedMsgMap.set(messageId, { content, groundingHash: gHash });
            batchOpsCount++;
          } else if (prev.content !== content || prev.groundingHash !== gHash) {
            batch.update(msgRef, {
              content,
              ...(grounding ? { groundingMetadata: grounding } : {}),
              updatedAt: serverTimestamp(),
            });
            stagedMsgMap.set(messageId, { content, groundingHash: gHash });
            batchOpsCount++;
          }
        }

        // Stage deletions for messages removed by edit/retry/clear thread
        for (const existingMsgId of Array.from(stagedMsgMap.keys())) {
          if (!activeMessageIds.has(existingMsgId)) {
            const msgRef = doc(db, 'users', uid, 'sessions', sessionId, 'messages', existingMsgId);
            batch.delete(msgRef);
            stagedMsgMap.delete(existingMsgId);
            batchOpsCount++;
          }
        }
      }

      // If messages were added or updated, bump parent session updatedAt in the same batch
      if (batchOpsCount > 0) {
        if (!skipMessages && existingMeta && !metaChanged) {
          batch.update(sessionRef, { updatedAt: serverTimestamp() });
          batchOpsCount++;
        }

        try {
          await batch.commit();
          trackFirestoreOps('write', batchOpsCount);
          knownSessions.set(sessionId, nextMeta);
          pendingNewSessions.delete(sessionId);
          if (!skipMessages) {
            knownMessages.set(sessionId, stagedMsgMap);
            loadedSessionMessages.add(sessionId);
          }
        } catch (err) {
          trackFirestoreOps('error', 1);
          handleFirestoreError(err, OperationType.WRITE, `${sessionPath}`);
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

/**
 * Atomically deletes a session and all its messages in a single unified writeBatch.
 */
export const deleteSession = async (id: string): Promise<void> => {
  const uid = getAuthenticatedUid();
  if (memoryCache) {
    updateCache(memoryCache.filter((s) => s.id !== id), uid ?? undefined);
  }
  if (!uid) return;

  const sessionId = sanitizeId(id);
  const sessionPath = `users/${uid}/sessions/${sessionId}`;
  const DELETE_CHUNK_SIZE = 450;

  try {
    // Delete messages in bounded batches until none remain so large threads never orphan docs
    while (true) {
      const msgQuery = query(
        collection(db, 'users', uid, 'sessions', sessionId, 'messages'),
        where('userId', '==', uid),
        limit(DELETE_CHUNK_SIZE)
      );
      const msgSnap = await getDocs(msgQuery);
      trackFirestoreOps('read', Math.max(1, msgSnap.docs.length));

      const batch = writeBatch(db);
      msgSnap.docs.forEach((mDoc) => batch.delete(mDoc.ref));

      const isFinalChunk = msgSnap.docs.length < DELETE_CHUNK_SIZE;
      if (isFinalChunk) {
        batch.delete(doc(db, 'users', uid, 'sessions', sessionId));
      }

      await batch.commit();
      trackFirestoreOps('delete', msgSnap.docs.length + (isFinalChunk ? 1 : 0));

      if (isFinalChunk) break;
    }

    knownSessions.delete(sessionId);
    knownMessages.delete(sessionId);
    loadedSessionMessages.delete(sessionId);
  } catch (err) {
    trackFirestoreOps('error', 1);
    handleFirestoreError(err, OperationType.DELETE, sessionPath);
  }
};

/**
 * Deletes all sessions and their messages in bounded loops so >50 sessions are fully removed.
 */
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
    const deletedIds = new Set<string>();
    for (const cachedId of cachedIds) {
      deletedIds.add(cachedId);
      await deleteSession(cachedId);
    }

    while (true) {
      const snap = await getDocs(
        query(collection(db, 'users', uid, 'sessions'), where('userId', '==', uid), limit(MAX_CLOUD_SESSIONS))
      );
      trackFirestoreOps('read', Math.max(1, snap.docs.length));
      const remainingIds = snap.docs.map((d) => d.id).filter((id) => !deletedIds.has(id));
      if (remainingIds.length === 0) break;
      for (const id of remainingIds) {
        deletedIds.add(id);
        await deleteSession(id);
      }
      if (snap.docs.length < MAX_CLOUD_SESSIONS) break;
    }
    resetTracking();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, sessionsPath);
  }
};

export const createNewSession = (
  mode: 'chat' | 'image' | 'video' | 'thinking' | 'search' | 'fast' = 'chat',
  skillId?: string,
  projectId?: string,
  tags?: string[]
): Session => {
  const id = uuidv4();
  pendingNewSessions.add(id);
  const cleanSkillId = sanitizeSkillId(skillId);
  const cleanProjectId = sanitizeProjectId(projectId);
  const cleanTags = sanitizeTags(tags);
  return {
    id,
    title: 'New Conversation',
    messages: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
    mode,
    ...(cleanTags.length > 0 ? { tags: cleanTags } : {}),
    ...(cleanSkillId ? { skillId: cleanSkillId } : {}),
    ...(cleanProjectId ? { projectId: cleanProjectId } : {}),
  };
};

export const updateSessionTitle = async (
  _id: string,
  newTitle: string,
  currentSession: Session,
  userId?: string
) => {
  const updatedSession = { ...currentSession, title: sanitizeTitle(newTitle) };
  await saveSession(updatedSession, userId, { metadataOnly: true });
};
