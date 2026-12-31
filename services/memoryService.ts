import {
  collection,
  doc,
  getDocs,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
  query,
  where,
  orderBy,
  limit,
  startAfter,
  serverTimestamp,
  Timestamp,
  type QueryConstraint,
} from 'firebase/firestore';
import { v4 as uuidv4 } from 'uuid';
import { auth, db, OperationType, handleFirestoreError, trackFirestoreOps } from './firebase';
import {
  ensureUserProfileDoc,
  getCachedUserProfileFields,
  getCurrentUserIdToken,
  patchCachedUserProfileFields,
} from './authService';
import { getStoredGeminiModelSelection } from '../utils/geminiModelRouting';
import {
  completeLocalLlamaPrompt,
  getLocalLlamaPreference,
} from './localLlamaService';
import {
  executeWithLocalFallback,
  parseMemorySuggestionList,
} from '../utils/localFallbackRouting';
import {
  buildMemorySummaryPrompts,
  cleanGeneratedMemorySummary,
  normalizeSummaryMemories,
} from '../utils/memorySummaryUtils';
import {
  buildMemoryCleanupPrompts,
  normalizeCleanupCandidates,
  parseAndValidateCleanupProposals,
  planMemoryMergeBatchOperations,
  type MemoryMergeProposal,
} from '../utils/memoryCleanupUtils';
import { getCachedProjects } from './projectService';
import { normalizeSessionTags } from '../utils/sessionUtils';
import { generateMemoryTemplateTags } from '../utils/templateAutoTagUtils';
import type { Project } from '../types';

export type MemorySource = 'manual' | 'import' | 'chat';

export const MEMORIES_CHANGE_EVENT = 'wesai-memories-change';

export const MEMORY_TAGS = ['Preference', 'Context', 'Goal', 'Work', 'Personal'] as const;
export type MemoryTag = (typeof MEMORY_TAGS)[number];

export function inferMemoryTag(content: string): MemoryTag {
  const lower = content.toLowerCase();
  if (/(prefer|like|love|hate|always|never|favorite|style)/.test(lower)) return 'Preference';
  if (/(goal|aim|plan|objective|trying to|achieve|want to|transition|upskill)/.test(lower)) return 'Goal';
  if (/(work|project|code|stack|tech|repo|app|client|company|business|crm|lead|ticket|support|operations)/.test(lower)) return 'Work';
  if (/(personal|home|family|hobby|life|weekend|pet)/.test(lower)) return 'Personal';
  return 'Context';
}

export interface MemoryEntry {
  id: string;
  content: string;
  source: MemorySource;
  tag: MemoryTag;
  contextTags?: string[];
  createdAt: number;
  updatedAt: number;
}

const LS_MEMORIES_KEY = 'wesai_memories_cache';
const LS_MEMORY_ENABLED_KEY = 'wesai_memory_enabled';
const LS_MEMORY_AUTO_EXTRACT_KEY = 'wesai_memory_auto_extract';
const LS_MEMORY_SUMMARY_KEY = 'wesai_memory_summary';
const DEFAULT_MEMORIES_PAGE_SIZE = 50;
const MAX_MEMORIES = 100;
const MAX_MEMORY_LEN = 2000;
const MAX_SUMMARY_LEN = 4000;
const MAX_CONTEXT_LEN = 8000;

export const IMPORT_MEMORY_PROMPT = `You are helping me import context from one AI assistant to another. Your job is to go through our past conversations and sum up what you know about me.

In the output, please avoid using any first-person pronouns (I, my, me, mine) and any second-person pronouns (you, your, yours). Instead, refer to the individual you have learned about as "the user" or use neutral phrasing.

Include concise bullet points covering:
- Background, role, and expertise
- Current projects, tools, and tech stack
- Goals and recurring workflows
- Communication style and response preferences
- Notable constraints, priorities, or ongoing interests`;

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  return Date.now();
}

function getCacheKey(base: string, uid?: string | null): string {
  const activeUid = uid || auth.currentUser?.uid;
  return activeUid ? `${base}_${activeUid}` : base;
}

export function getCachedMemoryEnabled(uid?: string | null): boolean {
  if (typeof window === 'undefined') return true;
  const raw =
    localStorage.getItem(getCacheKey(LS_MEMORY_ENABLED_KEY, uid)) ??
    localStorage.getItem(LS_MEMORY_ENABLED_KEY);
  return raw === null ? true : raw === 'true';
}

export function getCachedAutoExtractEnabled(uid?: string | null): boolean {
  if (typeof window === 'undefined') return true;
  const raw =
    localStorage.getItem(getCacheKey(LS_MEMORY_AUTO_EXTRACT_KEY, uid)) ??
    localStorage.getItem(LS_MEMORY_AUTO_EXTRACT_KEY);
  return raw === null ? true : raw === 'true';
}

export function setAutoExtractEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  const uid = auth.currentUser?.uid;
  localStorage.setItem(getCacheKey(LS_MEMORY_AUTO_EXTRACT_KEY, uid), String(enabled));
  localStorage.setItem(LS_MEMORY_AUTO_EXTRACT_KEY, String(enabled));
}

export function getCachedMemorySummary(uid?: string | null): string {
  if (typeof window === 'undefined') return '';
  return (
    localStorage.getItem(getCacheKey(LS_MEMORY_SUMMARY_KEY, uid)) ??
    localStorage.getItem(LS_MEMORY_SUMMARY_KEY) ??
    ''
  );
}

export function getCachedMemories(uid?: string | null): MemoryEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw =
      localStorage.getItem(getCacheKey(LS_MEMORIES_KEY, uid)) ??
      localStorage.getItem(LS_MEMORIES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function persistMemoryCache(entries: MemoryEntry[], uid?: string | null) {
  if (typeof window === 'undefined') return;
  try {
    const json = JSON.stringify(entries.slice(0, MAX_MEMORIES));
    localStorage.setItem(getCacheKey(LS_MEMORIES_KEY, uid), json);
    localStorage.setItem(LS_MEMORIES_KEY, json);
    window.dispatchEvent(new CustomEvent(MEMORIES_CHANGE_EVENT));
  } catch {
    // Ignore storage quota errors
  }
}

function persistMemoryEnabledCache(enabled: boolean, uid?: string | null) {
  if (typeof window === 'undefined') return;
  localStorage.setItem(getCacheKey(LS_MEMORY_ENABLED_KEY, uid), String(enabled));
  localStorage.setItem(LS_MEMORY_ENABLED_KEY, String(enabled));
}

function persistMemorySummaryCache(summary: string, uid?: string | null) {
  if (typeof window === 'undefined') return;
  localStorage.setItem(getCacheKey(LS_MEMORY_SUMMARY_KEY, uid), summary);
  localStorage.setItem(LS_MEMORY_SUMMARY_KEY, summary);
}

/**
 * Builds the compact prompt context injected into chat requests when Memory is enabled.
 * Prioritizes memories whose template contextTags match the active chat or project.
 */
export function buildMemoryPromptContext(options?: {
  currentTags?: readonly string[];
  currentProjectTags?: readonly string[];
  query?: string;
}): string | undefined {
  if (!getCachedMemoryEnabled()) return undefined;
  const entries = getCachedMemories();
  if (entries.length === 0) return undefined;

  const activeTags = new Set(
    normalizeSessionTags([
      ...(options?.currentTags ?? []),
      ...(options?.currentProjectTags ?? []),
    ])
  );
  const queryWords = (options?.query || '')
    .toLowerCase()
    .split(/[^a-z0-9\-_]+/)
    .filter((w) => w.length >= 3);

  const orderedEntries =
    activeTags.size > 0 || queryWords.length > 0
      ? [...entries]
          .map((e, idx) => {
            const cTags = normalizeSessionTags(e.contextTags);
            let score = 0;
            for (const t of cTags) {
              if (activeTags.has(t)) score += 10;
            }
            const lowerContent = e.content.toLowerCase();
            for (const w of queryWords) {
              if (lowerContent.includes(w)) score += 2;
            }
            return { entry: e, score, idx };
          })
          .sort((a, b) => b.score - a.score || a.idx - b.idx)
          .map((item) => item.entry)
      : entries;

  const lines = orderedEntries.map((e) => {
    const cTags = normalizeSessionTags(e.contextTags);
    const tagPrefix = cTags.length > 0 ? `[${cTags.map((t) => `#${t}`).join(' ')}] ` : '';
    return `- ${tagPrefix}${e.content.trim()}`;
  });
  const summary = getCachedMemorySummary().trim();
  const blocks: string[] = [];
  if (summary) {
    blocks.push(`Summary:\n${summary}`);
  }
  blocks.push(`Saved Facts:\n${lines.join('\n')}`);
  const combined = blocks.join('\n\n').slice(0, MAX_CONTEXT_LEN);
  return combined || undefined;
}

/**
 * Splits a pasted block of imported AI memory notes into individual clean entries.
 */
export function parseImportedMemories(rawText: string): string[] {
  const cleaned = rawText.replace(/\r\n/g, '\n').trim();
  if (!cleaned) return [];

  const lines = cleaned.split('\n');
  const bulletItems: string[] = [];
  let hasListFormat = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const bulletMatch = trimmed.match(/^(?:[-*•]|\d+[.)])\s+(.+)$/);
    if (bulletMatch) {
      hasListFormat = true;
      const item = bulletMatch[1].trim().slice(0, MAX_MEMORY_LEN);
      if (item.length >= 3) bulletItems.push(item);
    } else if (/^#{1,4}\s+/.test(trimmed)) {
      continue;
    } else if (hasListFormat && bulletItems.length > 0 && trimmed.length < 180) {
      const merged = `${bulletItems[bulletItems.length - 1]} ${trimmed}`.slice(0, MAX_MEMORY_LEN);
      bulletItems[bulletItems.length - 1] = merged;
    } else if (trimmed.length >= 8) {
      bulletItems.push(trimmed.slice(0, MAX_MEMORY_LEN));
    }
  }

  // Deduplicate case-insensitively
  const unique = new Map<string, string>();
  for (const item of bulletItems) {
    const key = item.toLowerCase();
    if (!unique.has(key)) unique.set(key, item);
  }
  return Array.from(unique.values()).slice(0, 60);
}

/**
 * Loads user memory preferences and a bounded page of recent memories.
 */
export async function loadMemoryState(options?: { forceRefresh?: boolean }): Promise<{
  memories: MemoryEntry[];
  enabled: boolean;
  summary: string;
}> {
  await auth.authStateReady();
  const fbUser = auth.currentUser;
  if (!fbUser) {
    return {
      memories: getCachedMemories(),
      enabled: getCachedMemoryEnabled(),
      summary: getCachedMemorySummary(),
    };
  }

  const uid = fbUser.uid;
  let enabled = getCachedMemoryEnabled(uid);
  let summary = getCachedMemorySummary(uid);

  const cachedProfile = !options?.forceRefresh ? getCachedUserProfileFields(uid) : null;
  if (cachedProfile) {
    if (typeof cachedProfile.memoryEnabled === 'boolean') {
      enabled = cachedProfile.memoryEnabled;
      persistMemoryEnabledCache(enabled, uid);
    }
    if (typeof cachedProfile.memorySummary === 'string') {
      summary = cachedProfile.memorySummary;
      persistMemorySummaryCache(summary, uid);
    }
  } else {
    // Fetch user preferences (memoryEnabled, memorySummary) only when not already hydrated
    const userPath = `users/${uid}`;
    try {
      trackFirestoreOps('read', 1);
      const userSnap = await getDoc(doc(db, 'users', uid));
      if (userSnap.exists()) {
        const data = userSnap.data();
        if (typeof data.memoryEnabled === 'boolean') {
          enabled = data.memoryEnabled;
          persistMemoryEnabledCache(enabled, uid);
          patchCachedUserProfileFields(uid, { memoryEnabled: enabled });
        }
        if (typeof data.memorySummary === 'string') {
          summary = data.memorySummary;
          persistMemorySummaryCache(summary, uid);
          patchCachedUserProfileFields(uid, { memorySummary: summary });
        }
      }
    } catch (err) {
      trackFirestoreOps('error', 1);
      handleFirestoreError(err, OperationType.GET, userPath);
    }
  }

  // Fetch bounded page of memories subcollection
  const memoriesPath = `users/${uid}/memories`;
  try {
    const q = query(
      collection(db, 'users', uid, 'memories'),
      where('userId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(DEFAULT_MEMORIES_PAGE_SIZE)
    );
    const snap = await getDocs(q);
    trackFirestoreOps('read', Math.max(1, snap.size));
    const memories: MemoryEntry[] = snap.docs.map((mDoc) => {
      const d = mDoc.data();
      const content = typeof d.content === 'string' ? d.content : '';
      const tag = (typeof d.tag === 'string' && d.tag ? d.tag : inferMemoryTag(content)) as MemoryTag;
      const contextTags = normalizeSessionTags(Array.isArray(d.contextTags) ? d.contextTags : undefined);
      return {
        id: mDoc.id,
        content,
        source: (d.source === 'import' || d.source === 'chat' ? d.source : 'manual') as MemorySource,
        tag,
        ...(contextTags.length > 0 ? { contextTags } : {}),
        createdAt: toMillis(d.createdAt),
        updatedAt: toMillis(d.updatedAt),
      };
    });
    persistMemoryCache(memories, uid);
    return { memories, enabled, summary };
  } catch (err) {
    trackFirestoreOps('error', 1);
    handleFirestoreError(err, OperationType.LIST, memoriesPath);
  }
}

/**
 * Paginates older memories cursor-based using updatedAt.
 */
export async function loadMemoriesPage(options: {
  pageSize?: number;
  cursorUpdatedAt?: number;
}): Promise<{ memories: MemoryEntry[]; hasMore: boolean }> {
  await auth.authStateReady();
  const fbUser = auth.currentUser;
  if (!fbUser) return { memories: [], hasMore: false };

  const uid = fbUser.uid;
  const pageSize = Math.min(options.pageSize ?? DEFAULT_MEMORIES_PAGE_SIZE, MAX_MEMORIES);
  const memoriesPath = `users/${uid}/memories`;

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
      query(collection(db, 'users', uid, 'memories'), ...queryConstraints)
    );

    trackFirestoreOps('read', Math.max(1, snap.size));
    const hasMore = snap.docs.length > pageSize;
    const docs = snap.docs.slice(0, pageSize);

    const memories: MemoryEntry[] = docs.map((mDoc) => {
      const d = mDoc.data();
      const content = typeof d.content === 'string' ? d.content : '';
      const tag = (typeof d.tag === 'string' && d.tag ? d.tag : inferMemoryTag(content)) as MemoryTag;
      const contextTags = normalizeSessionTags(Array.isArray(d.contextTags) ? d.contextTags : undefined);
      return {
        id: mDoc.id,
        content,
        source: (d.source === 'import' || d.source === 'chat' ? d.source : 'manual') as MemorySource,
        tag,
        ...(contextTags.length > 0 ? { contextTags } : {}),
        createdAt: toMillis(d.createdAt),
        updatedAt: toMillis(d.updatedAt),
      };
    });

    return { memories, hasMore };
  } catch (err) {
    trackFirestoreOps('error', 1);
    handleFirestoreError(err, OperationType.LIST, memoriesPath);
    return { memories: [], hasMore: false };
  }
}

export async function setMemoryEnabled(enabled: boolean): Promise<void> {
  const fbUser = auth.currentUser;
  persistMemoryEnabledCache(enabled, fbUser?.uid);
  if (!fbUser || !fbUser.emailVerified) return;

  await ensureUserProfileDoc(fbUser);
  const userPath = `users/${fbUser.uid}`;
  try {
    trackFirestoreOps('write', 1);
    await updateDoc(doc(db, 'users', fbUser.uid), {
      memoryEnabled: enabled,
      updatedAt: serverTimestamp(),
    });
    patchCachedUserProfileFields(fbUser.uid, { memoryEnabled: enabled });
  } catch (err) {
    trackFirestoreOps('error', 1);
    handleFirestoreError(err, OperationType.UPDATE, userPath);
  }
}

export async function saveMemorySummary(summary: string): Promise<string> {
  const trimmed = summary.trim().slice(0, MAX_SUMMARY_LEN);
  const fbUser = auth.currentUser;
  persistMemorySummaryCache(trimmed, fbUser?.uid);
  if (!fbUser || !fbUser.emailVerified) return trimmed;

  await ensureUserProfileDoc(fbUser);
  const userPath = `users/${fbUser.uid}`;
  try {
    trackFirestoreOps('write', 1);
    await updateDoc(doc(db, 'users', fbUser.uid), {
      memorySummary: trimmed,
      updatedAt: serverTimestamp(),
    });
    patchCachedUserProfileFields(fbUser.uid, { memorySummary: trimmed });
  } catch (err) {
    trackFirestoreOps('error', 1);
    handleFirestoreError(err, OperationType.UPDATE, userPath);
  }
  return trimmed;
}

export async function addMemory(
  content: string,
  source: MemorySource = 'manual',
  tag?: MemoryTag,
  explicitContextTags?: string[]
): Promise<MemoryEntry> {
  const cleaned = content.trim().slice(0, MAX_MEMORY_LEN);
  if (!cleaned) {
    throw new Error('Memory text cannot be empty.');
  }

  const fbUser = auth.currentUser;
  const now = Date.now();
  const resolvedTag = tag || inferMemoryTag(cleaned);
  const cachedProjects = getCachedProjects(fbUser?.uid);
  const resolvedContextTags =
    explicitContextTags !== undefined
      ? normalizeSessionTags(explicitContextTags)
      : generateMemoryTemplateTags(cleaned, cachedProjects).tags;

  const entry: MemoryEntry = {
    id: uuidv4(),
    content: cleaned,
    source,
    tag: resolvedTag,
    ...(resolvedContextTags.length > 0 ? { contextTags: resolvedContextTags } : {}),
    createdAt: now,
    updatedAt: now,
  };

  const nextCache = [entry, ...getCachedMemories(fbUser?.uid)];
  persistMemoryCache(nextCache, fbUser?.uid);

  if (!fbUser || !fbUser.emailVerified) return entry;

  const memPath = `users/${fbUser.uid}/memories/${entry.id}`;
  try {
    trackFirestoreOps('write', 1);
    await setDoc(doc(db, 'users', fbUser.uid, 'memories', entry.id), {
      id: entry.id,
      userId: fbUser.uid,
      content: entry.content,
      source: entry.source,
      tag: entry.tag,
      ...(resolvedContextTags.length > 0 ? { contextTags: resolvedContextTags } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    trackFirestoreOps('error', 1);
    handleFirestoreError(err, OperationType.CREATE, memPath);
  }
  return entry;
}

export async function addMemoriesBulk(
  items: string[],
  source: MemorySource = 'import'
): Promise<MemoryEntry[]> {
  const cleanedItems = items
    .map((s) => s.trim().slice(0, MAX_MEMORY_LEN))
    .filter((s) => s.length >= 1)
    .slice(0, 60);

  if (cleanedItems.length === 0) return [];

  const fbUser = auth.currentUser;
  const now = Date.now();
  const cachedProjects = getCachedProjects(fbUser?.uid);
  const entries: MemoryEntry[] = cleanedItems.map((content, idx) => {
    const contextTags = generateMemoryTemplateTags(content, cachedProjects).tags;
    return {
      id: uuidv4(),
      content,
      source,
      tag: inferMemoryTag(content),
      ...(contextTags.length > 0 ? { contextTags } : {}),
      createdAt: now + idx,
      updatedAt: now + idx,
    };
  });

  const nextCache = [...entries.slice().reverse(), ...getCachedMemories(fbUser?.uid)];
  persistMemoryCache(nextCache, fbUser?.uid);

  if (!fbUser || !fbUser.emailVerified) return entries;

  const memPath = `users/${fbUser.uid}/memories`;
  try {
    const batch = writeBatch(db);
    for (const entry of entries) {
      batch.set(doc(db, 'users', fbUser.uid, 'memories', entry.id), {
        id: entry.id,
        userId: fbUser.uid,
        content: entry.content,
        source: entry.source,
        tag: entry.tag,
        ...(entry.contextTags && entry.contextTags.length > 0 ? { contextTags: entry.contextTags } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    trackFirestoreOps('write', entries.length);
    await batch.commit();
  } catch (err) {
    trackFirestoreOps('error', 1);
    handleFirestoreError(err, OperationType.WRITE, memPath);
  }
  return entries;
}

export async function updateMemory(
  id: string,
  content: string,
  tag?: MemoryTag,
  explicitContextTags?: string[]
): Promise<string[]> {
  const cleaned = content.trim().slice(0, MAX_MEMORY_LEN);
  if (!cleaned) return [];

  const fbUser = auth.currentUser;
  const resolvedTag = tag || inferMemoryTag(cleaned);
  const cachedProjects = getCachedProjects(fbUser?.uid);
  const existingEntry = getCachedMemories(fbUser?.uid).find((m) => m.id === id);
  const resolvedContextTags =
    explicitContextTags !== undefined
      ? normalizeSessionTags(explicitContextTags)
      : generateMemoryTemplateTags(cleaned, cachedProjects, existingEntry?.contextTags).tags;

  const updated = getCachedMemories(fbUser?.uid).map((m) =>
    m.id === id
      ? {
          ...m,
          content: cleaned,
          tag: resolvedTag,
          contextTags: resolvedContextTags,
          updatedAt: Date.now(),
        }
      : m
  );
  persistMemoryCache(updated, fbUser?.uid);

  if (!fbUser || !fbUser.emailVerified) return resolvedContextTags;

  const memPath = `users/${fbUser.uid}/memories/${id}`;
  try {
    trackFirestoreOps('write', 1);
    await updateDoc(doc(db, 'users', fbUser.uid, 'memories', id), {
      content: cleaned,
      tag: resolvedTag,
      contextTags: resolvedContextTags,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    trackFirestoreOps('error', 1);
    handleFirestoreError(err, OperationType.UPDATE, memPath);
  }
  return resolvedContextTags;
}

/**
 * Generates folder-template connection tags for existing memories in one batch.
 */
export async function autoTagMemoriesBatch(
  customProjects?: readonly Project[]
): Promise<{ memories: MemoryEntry[]; updatedCount: number; tagsAdded: number }> {
  const fbUser = auth.currentUser;
  const current = getCachedMemories(fbUser?.uid);
  if (current.length === 0) {
    return { memories: current, updatedCount: 0, tagsAdded: 0 };
  }

  const projects = customProjects ?? getCachedProjects(fbUser?.uid);
  const updates: Array<{ id: string; contextTags: string[]; addedCount: number }> = [];
  const nextById = new Map<string, string[]>();

  for (const entry of current) {
    const existingTags = normalizeSessionTags(entry.contextTags);
    if (existingTags.length >= 5) continue;
    const result = generateMemoryTemplateTags(entry.content, projects, existingTags);
    if (result.added.length > 0) {
      updates.push({ id: entry.id, contextTags: result.tags, addedCount: result.added.length });
      nextById.set(entry.id, result.tags);
    }
  }

  if (updates.length === 0) {
    return { memories: current, updatedCount: 0, tagsAdded: 0 };
  }

  const now = Date.now();
  const nextMemories = current.map((m) =>
    nextById.has(m.id) ? { ...m, contextTags: nextById.get(m.id)!, updatedAt: now } : m
  );
  persistMemoryCache(nextMemories, fbUser?.uid);

  const tagsAdded = updates.reduce((sum, u) => sum + u.addedCount, 0);
  if (!fbUser || !fbUser.emailVerified) {
    return { memories: nextMemories, updatedCount: updates.length, tagsAdded };
  }

  const memoriesPath = `users/${fbUser.uid}/memories`;
  try {
    const batch = writeBatch(db);
    for (const u of updates) {
      batch.update(doc(db, 'users', fbUser.uid, 'memories', u.id), {
        contextTags: u.contextTags,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    trackFirestoreOps('write', updates.length);
  } catch (err) {
    trackFirestoreOps('error', 1);
    handleFirestoreError(err, OperationType.WRITE, memoriesPath);
  }

  return { memories: nextMemories, updatedCount: updates.length, tagsAdded };
}

export async function deleteMemory(id: string): Promise<void> {
  const fbUser = auth.currentUser;
  const remaining = getCachedMemories(fbUser?.uid).filter((m) => m.id !== id);
  persistMemoryCache(remaining, fbUser?.uid);

  if (!fbUser || !fbUser.emailVerified) return;

  const memPath = `users/${fbUser.uid}/memories/${id}`;
  try {
    trackFirestoreOps('delete', 1);
    await deleteDoc(doc(db, 'users', fbUser.uid, 'memories', id));
  } catch (err) {
    trackFirestoreOps('error', 1);
    handleFirestoreError(err, OperationType.DELETE, memPath);
  }
}

/**
 * Atomically clears all memories and resets user memorySummary in a single unified writeBatch.
 */
export async function clearAllMemories(): Promise<void> {
  const fbUser = auth.currentUser;
  persistMemoryCache([], fbUser?.uid);
  persistMemorySummaryCache('', fbUser?.uid);

  if (!fbUser || !fbUser.emailVerified) return;

  const memoriesPath = `users/${fbUser.uid}/memories`;
  const DELETE_CHUNK_SIZE = 450;
  try {
    await ensureUserProfileDoc(fbUser);

    while (true) {
      const snap = await getDocs(
        query(
          collection(db, 'users', fbUser.uid, 'memories'),
          where('userId', '==', fbUser.uid),
          limit(DELETE_CHUNK_SIZE)
        )
      );
      trackFirestoreOps('read', Math.max(1, snap.size));

      const isFinalChunk = snap.size < DELETE_CHUNK_SIZE;
      const batch = writeBatch(db);
      snap.docs.forEach((mDoc) => batch.delete(mDoc.ref));
      if (isFinalChunk) {
        // Atomic batch includes user profile memorySummary reset
        batch.update(doc(db, 'users', fbUser.uid), {
          memorySummary: '',
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
      if (snap.size > 0) trackFirestoreOps('delete', snap.size);
      if (isFinalChunk) {
        trackFirestoreOps('write', 1);
        patchCachedUserProfileFields(fbUser.uid, { memorySummary: '' });
        break;
      }
    }
  } catch (err) {
    trackFirestoreOps('error', 1);
    handleFirestoreError(err, OperationType.DELETE, memoriesPath);
  }
}

export async function generateMemorySummary(
  memories: MemoryEntry[],
  userName?: string,
  options?: {
    customInstruction?: string;
    previousSummary?: string;
  }
): Promise<string> {
  const normalizedMemories = normalizeSummaryMemories(
    memories.map((m) => ({
      content: m.content,
      source: m.source,
      updatedAt: m.updatedAt || m.createdAt,
    }))
  );
  if (normalizedMemories.length === 0) {
    throw new Error('Add at least one memory before generating a summary.');
  }

  const preferredModel = getStoredGeminiModelSelection() ?? undefined;
  const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
  const preferLocal = getLocalLlamaPreference();
  const canLocal = typeof window !== 'undefined' && normalizedMemories.length > 0;
  const customInstruction =
    options?.customInstruction ??
    (typeof window !== 'undefined' ? localStorage.getItem('wesai_custom_instruction') || '' : '');
  const previousSummary = options?.previousSummary ?? getCachedMemorySummary();

  const { result: summaryText } = await executeWithLocalFallback({
    preferLocal,
    isOnline,
    allowLocalPrimary: canLocal,
    allowLocalFallback: canLocal,
    runRemote: async () => {
      const idToken = await getCurrentUserIdToken();
      const response = await fetch('/api/gemini/memory/summary', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({
          memories: normalizedMemories,
          userName,
          customInstruction: customInstruction.trim() || undefined,
          previousSummary: previousSummary.trim() || undefined,
          preferredModel,
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data?.summary) {
        throw new Error(data?.error || 'Could not generate memory summary.');
      }

      return cleanGeneratedMemorySummary(String(data.summary));
    },
    runLocal: async () => {
      const { systemInstruction, prompt } = buildMemorySummaryPrompts({
        memories: normalizedMemories,
        userName,
        customInstruction,
        previousSummary,
      });

      const completion = await completeLocalLlamaPrompt({
        systemPrompt: systemInstruction,
        prompt,
        maxTokens: 700,
        temperature: 0.35,
      });
      const cleaned = cleanGeneratedMemorySummary(completion.text);
      if (!cleaned) {
        throw new Error('Local model returned an empty memory summary.');
      }
      return cleaned;
    },
  });

  return saveMemorySummary(summaryText);
}

export async function extractChatMemorySuggestions(
  userMessage: string,
  assistantMessage: string
): Promise<string[]> {
  if (!getCachedMemoryEnabled() || !getCachedAutoExtractEnabled()) return [];
  if (userMessage.trim().length < 8 || assistantMessage.trim().length < 20) return [];

  try {
    const existing = getCachedMemories();
    const existingContents = existing.map((m) => m.content);
    const preferredModel = getStoredGeminiModelSelection() ?? undefined;
    const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
    const preferLocal = getLocalLlamaPreference();
    const canLocal = typeof window !== 'undefined';

    const { result } = await executeWithLocalFallback({
      preferLocal,
      isOnline,
      allowLocalPrimary: canLocal,
      allowLocalFallback: canLocal,
      runRemote: async () => {
        const idToken = await getCurrentUserIdToken();
        const response = await fetch('/api/gemini/memory/extract', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
          },
          body: JSON.stringify({
            userMessage: userMessage.slice(0, 2000),
            assistantMessage: assistantMessage.slice(0, 2000),
            existingMemories: existingContents,
            preferredModel,
          }),
        });
        if (!response.ok) {
          throw new Error(`Memory extract failed (${response.status}).`);
        }
        const data = await response.json().catch(() => ({}));
        if (!Array.isArray(data?.suggestions)) return [];

        const existingSet = new Set(existingContents.map((m) => m.trim().toLowerCase()));
        return data.suggestions
          .filter((s: unknown): s is string => typeof s === 'string' && s.trim().length >= 6)
          .map((s: string) => s.trim())
          .filter((s: string) => !existingSet.has(s.toLowerCase()))
          .slice(0, 3);
      },
      runLocal: async () => {
        const prompt = `Identify 0 to 3 durable, helpful facts about the user revealed in this chat exchange that are worth remembering for future conversations (such as their role, ongoing project, preferred tech stack, tools, workflow, goals, or communication preference).

Rules:
- Return ONLY JSON matching: {"suggestions": ["..."]}
- Write each item as a single concise, neutral statement (under 140 chars), avoiding first-person pronouns (e.g., "Prefers TypeScript with React and Vite").
- Return {"suggestions": []} if nothing durable was shared, if the user was only asking a one-off question, or if all points are already covered below.
- Never include passwords, API keys, tokens, or sensitive personal data.

Already saved memories:
${existingContents.length > 0 ? existingContents.slice(0, 80).map((m) => `- ${m}`).join('\n') : '(none)'}

Exchange:
User: ${userMessage.trim().slice(0, 2000)}
Assistant: ${assistantMessage.trim().slice(0, 2000)}`;

        const completion = await completeLocalLlamaPrompt({
          prompt,
          maxTokens: 256,
          temperature: 0.2,
        });
        return parseMemorySuggestionList(completion.text, existingContents);
      },
    });

    return result;
  } catch {
    return [];
  }
}

export async function proposeMemoryCleanup(
  memories: MemoryEntry[]
): Promise<MemoryMergeProposal[]> {
  const candidates = normalizeCleanupCandidates(
    memories.map((m) => ({
      id: m.id,
      content: m.content,
      source: m.source,
      updatedAt: m.updatedAt || m.createdAt,
    }))
  );
  if (candidates.length < 2) {
    return [];
  }

  const preferredModel = getStoredGeminiModelSelection() ?? undefined;
  const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
  const preferLocal = getLocalLlamaPreference();
  const canLocal = typeof window !== 'undefined';

  const { result } = await executeWithLocalFallback({
    preferLocal,
    isOnline,
    allowLocalPrimary: canLocal,
    allowLocalFallback: canLocal,
    runRemote: async () => {
      const idToken = await getCurrentUserIdToken();
      const response = await fetch('/api/gemini/memory/cleanup', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({
          memories: candidates,
          preferredModel,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data?.error || 'Could not scan memories for duplicates.');
      }
      return parseAndValidateCleanupProposals(data?.groups, candidates);
    },
    runLocal: async () => {
      const { systemInstruction, prompt } = buildMemoryCleanupPrompts(candidates);
      const completion = await completeLocalLlamaPrompt({
        systemPrompt: systemInstruction,
        prompt,
        maxTokens: 900,
        temperature: 0.2,
      });
      return parseAndValidateCleanupProposals(completion.text, candidates);
    },
  });

  return result;
}

export async function applyMemoryCleanupBatch(
  acceptedGroups: MemoryMergeProposal[]
): Promise<MemoryEntry[]> {
  const fbUser = auth.currentUser;
  const current = getCachedMemories(fbUser?.uid);
  const plan = planMemoryMergeBatchOperations(acceptedGroups, current);

  if (plan.updates.length === 0) {
    return current;
  }

  const now = Date.now();
  const updateMap = new Map(plan.updates.map((u) => [u.id, u.content]));
  const deleteSet = new Set(plan.deleteIds);

  const nextMemories = current
    .filter((m) => !deleteSet.has(m.id))
    .map((m) =>
      updateMap.has(m.id)
        ? { ...m, content: updateMap.get(m.id)!, updatedAt: now }
        : m
    );

  persistMemoryCache(nextMemories, fbUser?.uid);

  if (!fbUser || !fbUser.emailVerified) {
    return nextMemories;
  }

  const memoriesPath = `users/${fbUser.uid}/memories`;
  try {
    const batch = writeBatch(db);
    for (const u of plan.updates) {
      batch.update(doc(db, 'users', fbUser.uid, 'memories', u.id), {
        content: u.content,
        updatedAt: serverTimestamp(),
      });
    }
    for (const deleteId of plan.deleteIds) {
      batch.delete(doc(db, 'users', fbUser.uid, 'memories', deleteId));
    }
    await batch.commit();
    trackFirestoreOps('write', plan.updates.length);
    if (plan.deleteIds.length > 0) {
      trackFirestoreOps('delete', plan.deleteIds.length);
    }
  } catch (err) {
    trackFirestoreOps('error', 1);
    handleFirestoreError(err, OperationType.WRITE, memoriesPath);
  }

  return nextMemories;
}

