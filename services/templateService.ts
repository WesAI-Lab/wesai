import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { v4 as uuidv4 } from 'uuid';
import { auth, db, handleFirestoreError, OperationType, trackFirestoreOps } from './firebase';
import type { ArtifactKind } from '../contexts/ArtifactContext';
import type { TemplateCategory } from '../data/artifactTemplates';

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
  visibility: TemplateVisibility;
  publicTemplateId?: string;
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
  createdAt: number;
  updatedAt: number;
}

export const TEMPLATE_MAX_TITLE_LEN = 120;
export const TEMPLATE_MAX_SUMMARY_LEN = 320;
export const TEMPLATE_MAX_HINT_LEN = 400;
export const TEMPLATE_MAX_FILENAME_LEN = 160;
export const TEMPLATE_MAX_LANGUAGE_LEN = 32;
export const TEMPLATE_MAX_CONTENT_LEN = 100000;
const MAX_FETCH_TEMPLATES = 50;

const LS_USER_PREFIX = 'wesai_user_templates_';
const LS_PUBLIC_KEY = 'wesai_public_templates_cache';
const ID_REGEX = /^[a-zA-Z0-9_\-]+$/;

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

export function getCachedUserTemplates(userId?: string): UserTemplateRecord[] {
  const uid = userId || auth.currentUser?.uid;
  if (!uid) return [];
  return readUserCache(uid);
}

export function getCachedPublicTemplates(): PublicTemplateRecord[] {
  return readPublicCache();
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
        visibility: d.visibility === 'public' ? 'public' : 'private',
        ...(typeof d.publicTemplateId === 'string' && d.publicTemplateId ? { publicTemplateId: d.publicTemplateId } : {}),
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
  visibility: TemplateVisibility;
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
    visibility: input.visibility,
    ...(publicTemplateId ? { publicTemplateId } : {}),
    createdAt: now,
    updatedAt: now,
  };

  // Write-through local cache immediately
  const prevUser = readUserCache(uid);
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
      createdAt: now,
      updatedAt: now,
    };
    const prevPub = readPublicCache();
    writePublicCache([publicRecord, ...prevPub.filter((t) => t.id !== publicTemplateId)]);
  }

  if (!auth.currentUser || !auth.currentUser.emailVerified) {
    return record;
  }

  if (publicTemplateId) {
    const pubPath = `publicTemplates/${publicTemplateId}`;
    try {
      await setDoc(doc(db, 'publicTemplates', publicTemplateId), {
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
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      trackFirestoreOps('write', 1);
    } catch (err) {
      trackFirestoreOps('error', 1);
      handleFirestoreError(err, OperationType.CREATE, pubPath);
    }
  }

  const userPath = `users/${uid}/templates/${record.id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'templates', record.id), {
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
      visibility: record.visibility,
      ...(publicTemplateId ? { publicTemplateId } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    trackFirestoreOps('write', 1);
  } catch (err) {
    trackFirestoreOps('error', 1);
    handleFirestoreError(err, OperationType.CREATE, userPath);
  }

  return record;
}

export async function toggleTemplateVisibility(
  template: UserTemplateRecord,
  nextVisibility: TemplateVisibility
): Promise<UserTemplateRecord> {
  const uid = auth.currentUser?.uid || template.userId;
  if (!uid) throw new Error('Sign in required to update template visibility.');
  if (template.visibility === nextVisibility) return template;

  const now = Date.now();
  let nextPublicId: string | undefined = nextVisibility === 'public'
    ? (template.publicTemplateId || safeId('ptpl'))
    : '';

  const updated: UserTemplateRecord = {
    ...template,
    visibility: nextVisibility,
    publicTemplateId: nextVisibility === 'public' ? nextPublicId : undefined,
    updatedAt: now,
  };

  const prevUser = readUserCache(uid);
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
      createdAt: updated.createdAt,
      updatedAt: now,
    };
    const prevPub = readPublicCache();
    writePublicCache([pubRecord, ...prevPub.filter((t) => t.id !== nextPublicId)]);
  } else if (template.publicTemplateId) {
    writePublicCache(readPublicCache().filter((t) => t.id !== template.publicTemplateId));
  }

  if (!auth.currentUser || !auth.currentUser.emailVerified) {
    return updated;
  }

  if (nextVisibility === 'public' && nextPublicId) {
    const pubPath = `publicTemplates/${nextPublicId}`;
    try {
      await setDoc(doc(db, 'publicTemplates', nextPublicId), {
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
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      trackFirestoreOps('write', 1);
    } catch (err) {
      trackFirestoreOps('error', 1);
      handleFirestoreError(err, OperationType.CREATE, pubPath);
    }
  } else if (template.publicTemplateId) {
    const pubPath = `publicTemplates/${template.publicTemplateId}`;
    try {
      await deleteDoc(doc(db, 'publicTemplates', template.publicTemplateId));
      trackFirestoreOps('delete', 1);
    } catch (err) {
      console.warn('Could not remove public template mirror:', pubPath, err);
    }
  }

  const userPath = `users/${uid}/templates/${template.id}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'templates', template.id), {
      visibility: nextVisibility,
      publicTemplateId: nextVisibility === 'public' ? nextPublicId : '',
      updatedAt: serverTimestamp(),
    });
    trackFirestoreOps('write', 1);
  } catch (err) {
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
    updatedAt: now,
  };

  // Write-through local cache immediately
  const prevUser = readUserCache(uid);
  writeUserCache(uid, prevUser.map((t) => (t.id === template.id ? updated : t)));

  if (template.visibility === 'public' && template.publicTemplateId) {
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
      createdAt: updated.createdAt,
      updatedAt: now,
    };
    const prevPub = readPublicCache();
    writePublicCache([pubRecord, ...prevPub.filter((t) => t.id !== template.publicTemplateId)]);
  }

  if (!auth.currentUser || !auth.currentUser.emailVerified) {
    return updated;
  }

  if (template.visibility === 'public' && template.publicTemplateId) {
    const pubPath = `publicTemplates/${template.publicTemplateId}`;
    try {
      await updateDoc(doc(db, 'publicTemplates', template.publicTemplateId), {
        title: updated.title,
        summary: updated.summary,
        followUpHint: updated.followUpHint,
        category: updated.category,
        kind: updated.kind,
        language: updated.language,
        fileName: updated.fileName,
        content: updated.content,
        updatedAt: serverTimestamp(),
      });
      trackFirestoreOps('write', 1);
    } catch (err) {
      trackFirestoreOps('error', 1);
      handleFirestoreError(err, OperationType.UPDATE, pubPath);
    }
  }

  const userPath = `users/${uid}/templates/${template.id}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'templates', template.id), {
      title: updated.title,
      summary: updated.summary,
      followUpHint: updated.followUpHint,
      category: updated.category,
      kind: updated.kind,
      language: updated.language,
      fileName: updated.fileName,
      content: updated.content,
      updatedAt: serverTimestamp(),
    });
    trackFirestoreOps('write', 1);
  } catch (err) {
    trackFirestoreOps('error', 1);
    handleFirestoreError(err, OperationType.UPDATE, userPath);
  }

  return updated;
}

export async function deleteUserTemplate(template: UserTemplateRecord): Promise<void> {
  const uid = auth.currentUser?.uid || template.userId;
  if (!uid) return;

  writeUserCache(uid, readUserCache(uid).filter((t) => t.id !== template.id));
  if (template.publicTemplateId) {
    writePublicCache(readPublicCache().filter((t) => t.id !== template.publicTemplateId));
  }

  if (!auth.currentUser || !auth.currentUser.emailVerified) return;

  if (template.publicTemplateId) {
    try {
      await deleteDoc(doc(db, 'publicTemplates', template.publicTemplateId));
      trackFirestoreOps('delete', 1);
    } catch (err) {
      console.warn('Could not delete mirrored public template:', err);
    }
  }

  const userPath = `users/${uid}/templates/${template.id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'templates', template.id));
    trackFirestoreOps('delete', 1);
  } catch (err) {
    trackFirestoreOps('error', 1);
    handleFirestoreError(err, OperationType.DELETE, userPath);
  }
}
