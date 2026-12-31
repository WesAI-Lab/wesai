import {
  collection,
  doc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { v4 as uuidv4 } from 'uuid';
import { auth, db, handleFirestoreError, OperationType, trackFirestoreOps } from './firebase';
import type { ArtifactKind } from '../contexts/ArtifactContext';
import type { TemplateCategory } from '../data/artifactTemplates';
import { normalizeTemplateTags } from '../utils/templatePublishUtils';

export const USER_TEMPLATES_CHANGE_EVENT = 'wesai-user-templates-changed';

export type ExtendedTemplateCategory = TemplateCategory | 'documents' | 'code' | 'other';
export type TemplateVisibility = 'private' | 'public';
export type TemplateArtifactKind = Exclude<ArtifactKind, 'pdf'>;

export interface UserTemplateRecord {
  id: string;
  userId: string;
  title: string;
  summary: string;
  followUpHint: string;
  category: ExtendedTemplateCategory;
  kind: TemplateArtifactKind;
  language: string;
  fileName: string;
  content: string;
  tags?: string[];
  visibility: TemplateVisibility;
  publicTemplateId?: string;
  forkedFromId?: string;
  createdAt: number;
  updatedAt: number;
}

export interface PublicTemplateRecord {
  id: string;
  ownerId: string;
  title: string;
  summary: string;
  followUpHint: string;
  category: ExtendedTemplateCategory;
  kind: TemplateArtifactKind;
  language: string;
  fileName: string;
  content: string;
  tags?: string[];
  creatorName?: string;
  starCount: number;
  forkCount: number;
  createdAt: number;
  updatedAt: number;
}

export const TEMPLATE_MAX_TITLE_LEN = 120;
export const TEMPLATE_MAX_SUMMARY_LEN = 320;
export const TEMPLATE_MAX_HINT_LEN = 400;
export const TEMPLATE_MAX_FILENAME_LEN = 160;
export const TEMPLATE_MAX_LANGUAGE_LEN = 32;
export const TEMPLATE_MAX_CONTENT_LEN = 100000;
export const TEMPLATE_MAX_CREATOR_NAME_LEN = 60;
export const TEMPLATE_MAX_COUNTER = 1_000_000;
export const TEMPLATE_EMAIL_PATTERN = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const MAX_FETCH_TEMPLATES = 50;
const MAX_FETCH_RECEIPTS = 200;

const LS_USER_PREFIX = 'wesai_user_templates_';
const LS_PUBLIC_KEY = 'wesai_public_templates_cache';
const LS_STARRED_PREFIX = 'wesai_starred_templates_';
const LS_FORKED_PREFIX = 'wesai_forked_templates_';
const ID_REGEX = /^[a-zA-Z0-9_\-]+$/;

export function looksLikeEmail(value: string): boolean {
  return TEMPLATE_EMAIL_PATTERN.test(value.trim());
}

export function sanitizePublicCreatorName(raw?: string | null): string {
  const cleaned = (raw ?? '').trim().replace(/\s+/g, ' ').slice(0, TEMPLATE_MAX_CREATOR_NAME_LEN);
  if (!cleaned || looksLikeEmail(cleaned)) return '';
  return cleaned;
}

export function normalizeTemplateCount(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 0;
  return Math.min(TEMPLATE_MAX_COUNTER, Math.max(0, Math.floor(raw)));
}

const VALID_CATEGORIES = new Set<ExtendedTemplateCategory>([
  'dashboards',
  'data-tools',
  'productivity',
  'finance',
  'documents',
  'code',
  'other',
]);

const VALID_KINDS = new Set<TemplateArtifactKind>(['html', 'svg', 'csv', 'markdown', 'code']);

export const EXTENDED_TEMPLATE_CATEGORIES: ReadonlyArray<{ id: 'all' | ExtendedTemplateCategory; label: string; shortLabel: string }> = [
  { id: 'all', label: 'All templates', shortLabel: 'All' },
  { id: 'dashboards', label: 'Dashboards', shortLabel: 'Charts' },
  { id: 'data-tools', label: 'Data tools', shortLabel: 'Data' },
  { id: 'documents', label: 'Documents', shortLabel: 'Docs' },
  { id: 'code', label: 'Code', shortLabel: 'Code' },
  { id: 'productivity', label: 'Productivity', shortLabel: 'Tasks' },
  { id: 'finance', label: 'Finance', shortLabel: 'Finance' },
  { id: 'other', label: 'Other', shortLabel: 'Other' },
];

export function getTemplateCategoryLabel(category: string): string {
  const match = EXTENDED_TEMPLATE_CATEGORIES.find((c) => c.id === category);
  return match ? match.label : 'Custom';
}

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  return Date.now();
}

function safeId(prefix: string, candidate?: string): string {
  if (candidate && ID_REGEX.test(candidate) && candidate.length >= 1 && candidate.length <= 128) {
    return candidate;
  }
  return `${prefix}_${uuidv4()}`;
}

function normalizeCategory(raw: unknown): ExtendedTemplateCategory {
  if (typeof raw === 'string' && VALID_CATEGORIES.has(raw as ExtendedTemplateCategory)) {
    return raw as ExtendedTemplateCategory;
  }
  return 'other';
}

function normalizeKind(raw: unknown): TemplateArtifactKind {
  if (typeof raw === 'string' && VALID_KINDS.has(raw as TemplateArtifactKind)) {
    return raw as TemplateArtifactKind;
  }
  return 'code';
}

function readUserCache(uid: string): UserTemplateRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(`${LS_USER_PREFIX}${uid}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((t): t is UserTemplateRecord => Boolean(t && typeof t.id === 'string' && typeof t.content === 'string'));
  } catch {
    return [];
  }
}

function writeUserCache(uid: string, items: UserTemplateRecord[]) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(`${LS_USER_PREFIX}${uid}`, JSON.stringify(items.slice(0, MAX_FETCH_TEMPLATES)));
    window.dispatchEvent(new CustomEvent(USER_TEMPLATES_CHANGE_EVENT));
  } catch {
    // Ignore storage quota errors
  }
}

function readPublicCache(): PublicTemplateRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(LS_PUBLIC_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((t): t is PublicTemplateRecord => Boolean(t && typeof t.id === 'string' && typeof t.content === 'string'));
  } catch {
    return [];
  }
}

function writePublicCache(items: PublicTemplateRecord[]) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(LS_PUBLIC_KEY, JSON.stringify(items.slice(0, MAX_FETCH_TEMPLATES)));
  } catch {
    // Ignore storage quota errors
  }
}

function readIdSetCache(prefix: string, uid: string): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = localStorage.getItem(`${prefix}${uid}`);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((v): v is string => typeof v === 'string' && ID_REGEX.test(v)));
  } catch {
    return new Set();
  }
}

function writeIdSetCache(prefix: string, uid: string, ids: ReadonlySet<string>) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(`${prefix}${uid}`, JSON.stringify(Array.from(ids).slice(0, MAX_FETCH_RECEIPTS)));
  } catch {
    // Ignore storage quota errors
  }
}

export function getCachedUserTemplates(userId?: string): UserTemplateRecord[] {
  const uid = userId || auth.currentUser?.uid;
  if (!uid) return [];
  return readUserCache(uid);
}

export function getCachedPublicTemplates(): PublicTemplateRecord[] {
  return readPublicCache();
}

export function getCachedStarredTemplateIds(userId?: string): Set<string> {
  const uid = userId || auth.currentUser?.uid;
  if (!uid) return new Set();
  return readIdSetCache(LS_STARRED_PREFIX, uid);
}

export function getCachedForkedTemplateIds(userId?: string): Set<string> {
  const uid = userId || auth.currentUser?.uid;
  if (!uid) return new Set();
  return readIdSetCache(LS_FORKED_PREFIX, uid);
}

function updateCachedPublicCounter(
  publicTemplateId: string,
  field: 'starCount' | 'forkCount',
  delta: number
): void {
  const prev = readPublicCache();
  let changed = false;
  const next = prev.map((t) => {
    if (t.id !== publicTemplateId) return t;
    changed = true;
    const current = normalizeTemplateCount(t[field]);
    const updatedVal = Math.min(TEMPLATE_MAX_COUNTER, Math.max(0, current + delta));
    return { ...t, [field]: updatedVal };
  });
  if (changed) writePublicCache(next);
}

export async function loadUserTemplates(userId?: string): Promise<UserTemplateRecord[]> {
  await auth.authStateReady();
  const uid = auth.currentUser?.uid || userId;
  if (!uid) return [];

  const cached = readUserCache(uid);
  if (!auth.currentUser || !auth.currentUser.emailVerified) {
    return cached;
  }

  try {
    const q = query(
      collection(db, 'users', uid, 'templates'),
      where('userId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(MAX_FETCH_TEMPLATES)
    );
    const snap = await getDocs(q);
    trackFirestoreOps('read', Math.max(1, snap.docs.length));

    const items: UserTemplateRecord[] = snap.docs.map((docSnap) => {
      const d = docSnap.data();
      const tags = normalizeTemplateTags(Array.isArray(d.tags) ? d.tags : undefined);
      return {
        id: docSnap.id,
        userId: String(d.userId || uid),
        title: String(d.title || 'Untitled Template').slice(0, TEMPLATE_MAX_TITLE_LEN),
        summary: String(d.summary || '').slice(0, TEMPLATE_MAX_SUMMARY_LEN),
        followUpHint: String(d.followUpHint || '').slice(0, TEMPLATE_MAX_HINT_LEN),
        category: normalizeCategory(d.category),
        kind: normalizeKind(d.kind),
        language: String(d.language || 'text').slice(0, TEMPLATE_MAX_LANGUAGE_LEN),
        fileName: String(d.fileName || 'template.txt').slice(0, TEMPLATE_MAX_FILENAME_LEN),
        content: typeof d.content === 'string' ? d.content : '',
        ...(tags.length ? { tags } : {}),
        visibility: d.visibility === 'public' ? 'public' : 'private',
        ...(typeof d.publicTemplateId === 'string' && d.publicTemplateId ? { publicTemplateId: d.publicTemplateId } : {}),
        ...(typeof d.forkedFromId === 'string' && d.forkedFromId ? { forkedFromId: d.forkedFromId } : {}),
        createdAt: toMillis(d.createdAt),
        updatedAt: toMillis(d.updatedAt),
      };
    });

    writeUserCache(uid, items);
    return items;
  } catch (err) {
    console.warn('Could not load user templates from cloud, using cache:', err);
    return cached;
  }
}

export async function loadPublicTemplates(): Promise<PublicTemplateRecord[]> {
  const cached = readPublicCache();
  try {
    const q = query(
      collection(db, 'publicTemplates'),
      orderBy('updatedAt', 'desc'),
      limit(MAX_FETCH_TEMPLATES)
    );
    const snap = await getDocs(q);
    trackFirestoreOps('read', Math.max(1, snap.docs.length));

    const items: PublicTemplateRecord[] = snap.docs.map((docSnap) => {
      const d = docSnap.data();
      const creatorName = sanitizePublicCreatorName(typeof d.creatorName === 'string' ? d.creatorName : '');
      const tags = normalizeTemplateTags(Array.isArray(d.tags) ? d.tags : undefined);
      return {
        id: docSnap.id,
        ownerId: String(d.ownerId || ''),
        title: String(d.title || 'Untitled Template').slice(0, TEMPLATE_MAX_TITLE_LEN),
        summary: String(d.summary || '').slice(0, TEMPLATE_MAX_SUMMARY_LEN),
        followUpHint: String(d.followUpHint || '').slice(0, TEMPLATE_MAX_HINT_LEN),
        category: normalizeCategory(d.category),
        kind: normalizeKind(d.kind),
        language: String(d.language || 'text').slice(0, TEMPLATE_MAX_LANGUAGE_LEN),
        fileName: String(d.fileName || 'template.txt').slice(0, TEMPLATE_MAX_FILENAME_LEN),
        content: typeof d.content === 'string' ? d.content : '',
        ...(tags.length ? { tags } : {}),
        ...(creatorName ? { creatorName } : {}),
        starCount: normalizeTemplateCount(d.starCount),
        forkCount: normalizeTemplateCount(d.forkCount),
        createdAt: toMillis(d.createdAt),
        updatedAt: toMillis(d.updatedAt),
      };
    });

    writePublicCache(items);
    return items;
  } catch (err) {
    console.warn('Could not load public templates, using cache:', err);
    return cached;
  }
}

export async function loadUserStarredTemplateIds(userId?: string): Promise<Set<string>> {
  await auth.authStateReady();
  const uid = auth.currentUser?.uid || userId;
  if (!uid) return new Set();

  const cached = readIdSetCache(LS_STARRED_PREFIX, uid);
  if (!auth.currentUser || !auth.currentUser.emailVerified) {
    return cached;
  }

  try {
    const q = query(
      collection(db, 'users', uid, 'starredTemplates'),
      where('userId', '==', uid),
      limit(MAX_FETCH_RECEIPTS)
    );
    const snap = await getDocs(q);
    trackFirestoreOps('read', Math.max(1, snap.docs.length));
    const ids = new Set<string>();
    for (const docSnap of snap.docs) {
      if (ID_REGEX.test(docSnap.id)) ids.add(docSnap.id);
    }
    writeIdSetCache(LS_STARRED_PREFIX, uid, ids);
    return ids;
  } catch (err) {
    console.warn('Could not load starred templates, using cache:', err);
    return cached;
  }
}

export async function loadUserForkedTemplateIds(userId?: string): Promise<Set<string>> {
  await auth.authStateReady();
  const uid = auth.currentUser?.uid || userId;
  if (!uid) return new Set();

  const cached = readIdSetCache(LS_FORKED_PREFIX, uid);
  if (!auth.currentUser || !auth.currentUser.emailVerified) {
    return cached;
  }

  try {
    const q = query(
      collection(db, 'users', uid, 'forkedTemplates'),
      where('userId', '==', uid),
      limit(MAX_FETCH_RECEIPTS)
    );
    const snap = await getDocs(q);
    trackFirestoreOps('read', Math.max(1, snap.docs.length));
    const ids = new Set<string>();
    for (const docSnap of snap.docs) {
      if (ID_REGEX.test(docSnap.id)) ids.add(docSnap.id);
    }
    writeIdSetCache(LS_FORKED_PREFIX, uid, ids);
    return ids;
  } catch (err) {
    console.warn('Could not load forked templates, using cache:', err);
    return cached;
  }
}

export interface PublishTemplateInput {
  userId?: string;
  title: string;
  summary: string;
  followUpHint: string;
  category: ExtendedTemplateCategory;
  kind: TemplateArtifactKind;
  language: string;
  fileName: string;
  content: string;
  tags?: string[];
  visibility: TemplateVisibility;
  /** Optional public display name when visibility is public (empty string = anonymous). */
  creatorName?: string;
  /** Optional source publicTemplates ID when forking from the community catalog. */
  forkedFromId?: string;
  /** Set true if the user already recorded a fork receipt for forkedFromId. */
  alreadyForked?: boolean;
}

export async function publishArtifactTemplate(input: PublishTemplateInput): Promise<UserTemplateRecord> {
  const uid = auth.currentUser?.uid || input.userId;
  if (!uid) {
    throw new Error('Sign in required to publish templates.');
  }

  const cleanTitle = input.title.trim().slice(0, TEMPLATE_MAX_TITLE_LEN);
  if (!cleanTitle) {
    throw new Error('Template title is required.');
  }
  const cleanFileName = input.fileName.trim().slice(0, TEMPLATE_MAX_FILENAME_LEN);
  if (!cleanFileName) {
    throw new Error('Template filename is required.');
  }
  const cleanContent = input.content.slice(0, TEMPLATE_MAX_CONTENT_LEN);
  if (!cleanContent.trim()) {
    throw new Error('Cannot publish an empty artifact as a template.');
  }
  const rawCreator = (input.creatorName ?? '').trim();
  if (input.visibility === 'public' && rawCreator && looksLikeEmail(rawCreator)) {
    throw new Error('Use a display name or handle instead of an email address.');
  }
  const cleanCreatorName = input.visibility === 'public' ? sanitizePublicCreatorName(rawCreator) : '';
  const cleanForkedFromId =
    input.forkedFromId && ID_REGEX.test(input.forkedFromId) && input.forkedFromId.length <= 128
      ? input.forkedFromId
      : undefined;
  const cleanTags = normalizeTemplateTags(input.tags);

  const now = Date.now();
  const id = safeId('tpl');
  const publicTemplateId = input.visibility === 'public' ? safeId('ptpl') : undefined;
  const record: UserTemplateRecord = {
    id,
    userId: uid,
    title: cleanTitle,
    summary: input.summary.trim().slice(0, TEMPLATE_MAX_SUMMARY_LEN),
    followUpHint: input.followUpHint.trim().slice(0, TEMPLATE_MAX_HINT_LEN),
    category: normalizeCategory(input.category),
    kind: normalizeKind(input.kind),
    language: (input.language.trim() || 'text').slice(0, TEMPLATE_MAX_LANGUAGE_LEN),
    fileName: cleanFileName,
    content: cleanContent,
    ...(cleanTags.length ? { tags: cleanTags } : {}),
    visibility: input.visibility,
    ...(publicTemplateId ? { publicTemplateId } : {}),
    ...(cleanForkedFromId ? { forkedFromId: cleanForkedFromId } : {}),
    createdAt: now,
    updatedAt: now,
  };

  const shouldRecordFork = Boolean(
    cleanForkedFromId &&
    !input.alreadyForked &&
    auth.currentUser &&
    auth.currentUser.emailVerified
  );

  // Snapshot caches for rollback if the atomic cloud commit fails
  const prevUser = readUserCache(uid);
  const prevPub = readPublicCache();
  const prevForked = readIdSetCache(LS_FORKED_PREFIX, uid);

  writeUserCache(uid, [record, ...prevUser.filter((t) => t.id !== record.id)]);

  if (publicTemplateId) {
    const publicRecord: PublicTemplateRecord = {
      id: publicTemplateId,
      ownerId: uid,
      title: record.title,
      summary: record.summary,
      followUpHint: record.followUpHint,
      category: record.category,
      kind: record.kind,
      language: record.language,
      fileName: record.fileName,
      content: record.content,
      ...(cleanTags.length ? { tags: cleanTags } : {}),
      ...(cleanCreatorName ? { creatorName: cleanCreatorName } : {}),
      starCount: 0,
      forkCount: 0,
      createdAt: now,
      updatedAt: now,
    };
    writePublicCache([publicRecord, ...prevPub.filter((t) => t.id !== publicTemplateId)]);
  }

  if (!auth.currentUser || !auth.currentUser.emailVerified) {
    return record;
  }

  if (shouldRecordFork && cleanForkedFromId) {
    const nextForked = new Set(prevForked);
    nextForked.add(cleanForkedFromId);
    writeIdSetCache(LS_FORKED_PREFIX, uid, nextForked);
    updateCachedPublicCounter(cleanForkedFromId, 'forkCount', 1);
  }

  const userPath = `users/${uid}/templates/${record.id}`;
  try {
    const batch = writeBatch(db);
    let ops = 0;

    if (publicTemplateId) {
      batch.set(doc(db, 'publicTemplates', publicTemplateId), {
        id: publicTemplateId,
        ownerId: uid,
        title: record.title,
        summary: record.summary,
        followUpHint: record.followUpHint,
        category: record.category,
        kind: record.kind,
        language: record.language,
        fileName: record.fileName,
        content: record.content,
        ...(cleanTags.length ? { tags: cleanTags } : {}),
        creatorName: cleanCreatorName,
        starCount: 0,
        forkCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      ops++;
    }

    batch.set(doc(db, 'users', uid, 'templates', record.id), {
      id: record.id,
      userId: uid,
      title: record.title,
      summary: record.summary,
      followUpHint: record.followUpHint,
      category: record.category,
      kind: record.kind,
      language: record.language,
      fileName: record.fileName,
      content: record.content,
      ...(cleanTags.length ? { tags: cleanTags } : {}),
      visibility: record.visibility,
      ...(publicTemplateId ? { publicTemplateId } : {}),
      ...(cleanForkedFromId ? { forkedFromId: cleanForkedFromId } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    ops++;

    if (shouldRecordFork && cleanForkedFromId) {
      batch.set(doc(db, 'users', uid, 'forkedTemplates', cleanForkedFromId), {
        templateId: cleanForkedFromId,
        userId: uid,
        forkTemplateId: record.id,
        createdAt: serverTimestamp(),
      });
      batch.update(doc(db, 'publicTemplates', cleanForkedFromId), {
        forkCount: increment(1),
      });
      ops += 2;
    }

    await batch.commit();
    trackFirestoreOps('write', ops);
  } catch (err) {
    // Roll back optimistic cache updates on failure
    writeUserCache(uid, prevUser);
    writePublicCache(prevPub);
    writeIdSetCache(LS_FORKED_PREFIX, uid, prevForked);
    trackFirestoreOps('error', 1);
    handleFirestoreError(err, OperationType.WRITE, userPath);
  }

  return record;
}

export async function toggleTemplateVisibility(
  template: UserTemplateRecord,
  nextVisibility: TemplateVisibility,
  creatorName?: string
): Promise<UserTemplateRecord> {
  const uid = auth.currentUser?.uid || template.userId;
  if (!uid) throw new Error('Sign in required to update template visibility.');
  if (template.visibility === nextVisibility) return template;

  const now = Date.now();
  const nextPublicId: string | undefined = nextVisibility === 'public'
    ? (template.publicTemplateId || safeId('ptpl'))
    : '';
  const cleanCreatorName = nextVisibility === 'public'
    ? sanitizePublicCreatorName(creatorName ?? auth.currentUser?.displayName ?? '')
    : '';
  const cleanTags = normalizeTemplateTags(template.tags);

  const updated: UserTemplateRecord = {
    ...template,
    visibility: nextVisibility,
    publicTemplateId: nextVisibility === 'public' ? nextPublicId : undefined,
    updatedAt: now,
  };

  const prevUser = readUserCache(uid);
  const prevPub = readPublicCache();
  writeUserCache(uid, prevUser.map((t) => (t.id === template.id ? updated : t)));

  if (nextVisibility === 'public' && nextPublicId) {
    const pubRecord: PublicTemplateRecord = {
      id: nextPublicId,
      ownerId: uid,
      title: updated.title,
      summary: updated.summary,
      followUpHint: updated.followUpHint,
      category: updated.category,
      kind: updated.kind,
      language: updated.language,
      fileName: updated.fileName,
      content: updated.content,
      ...(cleanTags.length ? { tags: cleanTags } : {}),
      ...(cleanCreatorName ? { creatorName: cleanCreatorName } : {}),
      starCount: 0,
      forkCount: 0,
      createdAt: updated.createdAt,
      updatedAt: now,
    };
    writePublicCache([pubRecord, ...prevPub.filter((t) => t.id !== nextPublicId)]);
  } else if (template.publicTemplateId) {
    writePublicCache(prevPub.filter((t) => t.id !== template.publicTemplateId));
  }

  if (!auth.currentUser || !auth.currentUser.emailVerified) {
    return updated;
  }

  const userPath = `users/${uid}/templates/${template.id}`;
  try {
    const batch = writeBatch(db);
    let deletes = 0;

    if (nextVisibility === 'public' && nextPublicId) {
      batch.set(doc(db, 'publicTemplates', nextPublicId), {
        id: nextPublicId,
        ownerId: uid,
        title: updated.title,
        summary: updated.summary,
        followUpHint: updated.followUpHint,
        category: updated.category,
        kind: updated.kind,
        language: updated.language,
        fileName: updated.fileName,
        content: updated.content,
        ...(cleanTags.length ? { tags: cleanTags } : {}),
        creatorName: cleanCreatorName,
        starCount: 0,
        forkCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (template.publicTemplateId) {
      batch.delete(doc(db, 'publicTemplates', template.publicTemplateId));
      deletes = 1;
    }

    batch.update(doc(db, 'users', uid, 'templates', template.id), {
      visibility: nextVisibility,
      publicTemplateId: nextVisibility === 'public' ? nextPublicId : '',
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    trackFirestoreOps('write', nextVisibility === 'public' && nextPublicId ? 2 : 1);
    if (deletes) trackFirestoreOps('delete', deletes);
  } catch (err) {
    writeUserCache(uid, prevUser);
    writePublicCache(prevPub);
    trackFirestoreOps('error', 1);
    handleFirestoreError(err, OperationType.UPDATE, userPath);
  }

  return updated;
}

export interface UpdateTemplateInput {
  title: string;
  summary: string;
  followUpHint: string;
  category: ExtendedTemplateCategory;
  kind: TemplateArtifactKind;
  language: string;
  fileName: string;
  content: string;
  tags?: string[];
  /** Optional public creator display name (empty string hides attribution). */
  creatorName?: string;
}

export async function updateUserTemplate(
  template: UserTemplateRecord,
  input: UpdateTemplateInput
): Promise<UserTemplateRecord> {
  const uid = auth.currentUser?.uid || template.userId;
  if (!uid) {
    throw new Error('Sign in required to update templates.');
  }

  const cleanTitle = input.title.trim().slice(0, TEMPLATE_MAX_TITLE_LEN);
  if (!cleanTitle) {
    throw new Error('Template title is required.');
  }
  const cleanFileName = input.fileName.trim().slice(0, TEMPLATE_MAX_FILENAME_LEN);
  if (!cleanFileName) {
    throw new Error('Template filename is required.');
  }
  const cleanContent = input.content.slice(0, TEMPLATE_MAX_CONTENT_LEN);
  if (!cleanContent.trim()) {
    throw new Error('Template content cannot be empty.');
  }
  const shouldUpdateCreator = template.visibility === 'public' && input.creatorName !== undefined;
  const rawCreator = (input.creatorName ?? '').trim();
  if (shouldUpdateCreator && rawCreator && looksLikeEmail(rawCreator)) {
    throw new Error('Use a display name or handle instead of an email address.');
  }
  const cleanCreatorName = shouldUpdateCreator ? sanitizePublicCreatorName(rawCreator) : '';
  const hasTagsUpdate = input.tags !== undefined;
  const nextTags = hasTagsUpdate
    ? normalizeTemplateTags(input.tags)
    : normalizeTemplateTags(template.tags);

  const now = Date.now();
  const updated: UserTemplateRecord = {
    ...template,
    title: cleanTitle,
    summary: input.summary.trim().slice(0, TEMPLATE_MAX_SUMMARY_LEN),
    followUpHint: input.followUpHint.trim().slice(0, TEMPLATE_MAX_HINT_LEN),
    category: normalizeCategory(input.category),
    kind: normalizeKind(input.kind),
    language: (input.language.trim() || 'text').slice(0, TEMPLATE_MAX_LANGUAGE_LEN),
    fileName: cleanFileName,
    content: cleanContent,
    ...(nextTags.length ? { tags: nextTags } : {}),
    updatedAt: now,
  };
  if (hasTagsUpdate && nextTags.length === 0) {
    delete updated.tags;
  }

  // Write-through local cache immediately
  const prevUser = readUserCache(uid);
  const prevPub = readPublicCache();
  writeUserCache(uid, prevUser.map((t) => (t.id === template.id ? updated : t)));

  if (template.visibility === 'public' && template.publicTemplateId) {
    const existingPub = prevPub.find((t) => t.id === template.publicTemplateId);
    const nextCreator = shouldUpdateCreator
      ? (cleanCreatorName || undefined)
      : existingPub?.creatorName;
    const pubRecord: PublicTemplateRecord = {
      id: template.publicTemplateId,
      ownerId: uid,
      title: updated.title,
      summary: updated.summary,
      followUpHint: updated.followUpHint,
      category: updated.category,
      kind: updated.kind,
      language: updated.language,
      fileName: updated.fileName,
      content: updated.content,
      ...(nextTags.length ? { tags: nextTags } : {}),
      ...(nextCreator ? { creatorName: nextCreator } : {}),
      starCount: normalizeTemplateCount(existingPub?.starCount),
      forkCount: normalizeTemplateCount(existingPub?.forkCount),
      createdAt: updated.createdAt,
      updatedAt: now,
    };
    writePublicCache([pubRecord, ...prevPub.filter((t) => t.id !== template.publicTemplateId)]);
  }

  if (!auth.currentUser || !auth.currentUser.emailVerified) {
    return updated;
  }

  const userPath = `users/${uid}/templates/${template.id}`;
  try {
    const batch = writeBatch(db);
    let writes = 1;

    if (template.visibility === 'public' && template.publicTemplateId) {
      batch.update(doc(db, 'publicTemplates', template.publicTemplateId), {
        title: updated.title,
        summary: updated.summary,
        followUpHint: updated.followUpHint,
        category: updated.category,
        kind: updated.kind,
        language: updated.language,
        fileName: updated.fileName,
        content: updated.content,
        ...(hasTagsUpdate ? { tags: nextTags } : {}),
        ...(shouldUpdateCreator ? { creatorName: cleanCreatorName } : {}),
        updatedAt: serverTimestamp(),
      });
      writes = 2;
    }

    batch.update(doc(db, 'users', uid, 'templates', template.id), {
      title: updated.title,
      summary: updated.summary,
      followUpHint: updated.followUpHint,
      category: updated.category,
      kind: updated.kind,
      language: updated.language,
      fileName: updated.fileName,
      content: updated.content,
      ...(hasTagsUpdate ? { tags: nextTags } : {}),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    trackFirestoreOps('write', writes);
  } catch (err) {
    writeUserCache(uid, prevUser);
    writePublicCache(prevPub);
    trackFirestoreOps('error', 1);
    handleFirestoreError(err, OperationType.UPDATE, userPath);
  }

  return updated;
}

export async function togglePublicTemplateStar(
  publicTemplateId: string,
  nextStarred: boolean,
  userId?: string
): Promise<void> {
  if (!ID_REGEX.test(publicTemplateId)) {
    throw new Error('Invalid template ID.');
  }
  const uid = auth.currentUser?.uid || userId;
  if (!uid || !auth.currentUser || !auth.currentUser.emailVerified) {
    throw new Error('Sign in with a verified account to star community templates.');
  }

  const prevStarred = readIdSetCache(LS_STARRED_PREFIX, uid);
  const prevPub = readPublicCache();
  const nextSet = new Set(prevStarred);
  if (nextStarred) {
    nextSet.add(publicTemplateId);
  } else {
    nextSet.delete(publicTemplateId);
  }
  writeIdSetCache(LS_STARRED_PREFIX, uid, nextSet);
  updateCachedPublicCounter(publicTemplateId, 'starCount', nextStarred ? 1 : -1);

  const starRef = doc(db, 'users', uid, 'starredTemplates', publicTemplateId);
  const pubRef = doc(db, 'publicTemplates', publicTemplateId);
  try {
    const batch = writeBatch(db);
    if (nextStarred) {
      batch.set(starRef, {
        templateId: publicTemplateId,
        userId: uid,
        createdAt: serverTimestamp(),
      });
      batch.update(pubRef, {
        starCount: increment(1),
      });
    } else {
      batch.delete(starRef);
      batch.update(pubRef, {
        starCount: increment(-1),
      });
    }
    await batch.commit();
    trackFirestoreOps('write', nextStarred ? 2 : 1);
    if (!nextStarred) trackFirestoreOps('delete', 1);
  } catch (err) {
    writeIdSetCache(LS_STARRED_PREFIX, uid, prevStarred);
    writePublicCache(prevPub);
    trackFirestoreOps('error', 1);
    handleFirestoreError(err, OperationType.WRITE, `publicTemplates/${publicTemplateId}`);
  }
}

export async function deleteUserTemplate(template: UserTemplateRecord): Promise<void> {
  const uid = auth.currentUser?.uid || template.userId;
  if (!uid) return;

  writeUserCache(uid, readUserCache(uid).filter((t) => t.id !== template.id));
  if (template.publicTemplateId) {
    writePublicCache(readPublicCache().filter((t) => t.id !== template.publicTemplateId));
  }

  if (!auth.currentUser || !auth.currentUser.emailVerified) return;

  const userPath = `users/${uid}/templates/${template.id}`;
  try {
    const batch = writeBatch(db);
    let deletes = 1;

    if (template.publicTemplateId) {
      batch.delete(doc(db, 'publicTemplates', template.publicTemplateId));
      deletes = 2;
    }

    batch.delete(doc(db, 'users', uid, 'templates', template.id));
    await batch.commit();
    trackFirestoreOps('delete', deletes);
  } catch (err) {
    trackFirestoreOps('error', 1);
    handleFirestoreError(err, OperationType.DELETE, userPath);
  }
}
