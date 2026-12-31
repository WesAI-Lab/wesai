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
import {
  isValidPrivateArtifactId,
  normalizePrivateArtifactKind,
  PRIVATE_ARTIFACT_MAX_CONTENT_LEN,
  PRIVATE_ARTIFACT_MAX_FILENAME_LEN,
  PRIVATE_ARTIFACT_MAX_LANGUAGE_LEN,
  PRIVATE_ARTIFACT_MAX_NOTE_LEN,
  PRIVATE_ARTIFACT_MAX_SOURCE_SESSION_TITLE_LEN,
  PRIVATE_ARTIFACT_MAX_TITLE_LEN,
  sanitizePrivateArtifactInput,
  upsertPrivateArtifactList,
  type PrivateArtifactKind,
  type PrivateArtifactRecord,
} from '../utils/privateArtifactUtils';
import {
  readScopedStorageItem,
  SCOPED_STORAGE_KEYS,
  writeScopedStorageItem,
} from '../utils/scopedStorage';

export const PRIVATE_ARTIFACTS_CHANGE_EVENT = 'wesai-private-artifacts-changed';

const MAX_FETCH_PRIVATE_ARTIFACTS = 100;

function emitPrivateArtifactsChange() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(PRIVATE_ARTIFACTS_CHANGE_EVENT));
  }
}

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  return Date.now();
}

function safeId(prefix: string, candidate?: string): string {
  if (candidate && isValidPrivateArtifactId(candidate)) {
    return candidate;
  }
  return `${prefix}_${uuidv4()}`;
}

function readLocalCache(uid: string): PrivateArtifactRecord[] {
  if (typeof window === 'undefined' || !uid) return [];
  try {
    const raw = readScopedStorageItem(
      window.localStorage,
      SCOPED_STORAGE_KEYS.privateArtifacts,
      uid
    );
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is PrivateArtifactRecord =>
          Boolean(item && typeof item.id === 'string' && typeof item.content === 'string')
      )
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  } catch {
    return [];
  }
}

function writeLocalCache(uid: string, items: PrivateArtifactRecord[]): void {
  if (typeof window === 'undefined' || !uid) return;
  const sorted = [...items]
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
    .slice(0, MAX_FETCH_PRIVATE_ARTIFACTS);
  writeScopedStorageItem(
    window.localStorage,
    SCOPED_STORAGE_KEYS.privateArtifacts,
    uid,
    JSON.stringify(sorted)
  );
  emitPrivateArtifactsChange();
}

export function getCachedPrivateArtifacts(userId?: string): PrivateArtifactRecord[] {
  const uid = userId || auth.currentUser?.uid;
  if (!uid) return [];
  return readLocalCache(uid);
}

export async function loadPrivateArtifacts(userId?: string): Promise<PrivateArtifactRecord[]> {
  await auth.authStateReady();
  const uid = auth.currentUser?.uid || userId;
  if (!uid) return [];

  const cached = readLocalCache(uid);
  if (!auth.currentUser || !auth.currentUser.emailVerified) {
    return cached;
  }

  try {
    const q = query(
      collection(db, 'users', uid, 'artifacts'),
      where('userId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(MAX_FETCH_PRIVATE_ARTIFACTS)
    );
    const snap = await getDocs(q);
    trackFirestoreOps('read', Math.max(1, snap.docs.length));

    const items: PrivateArtifactRecord[] = snap.docs.map((docSnap) => {
      const d = docSnap.data();
      const id = docSnap.id;
      return {
        id,
        userId: String(d.userId || uid),
        artifactKey: isValidPrivateArtifactId(d.artifactKey) ? d.artifactKey : `pa_key_${id}`,
        title: String(d.title || 'Saved Artifact').slice(0, PRIVATE_ARTIFACT_MAX_TITLE_LEN),
        fileName: String(d.fileName || 'artifact.txt').slice(
          0,
          PRIVATE_ARTIFACT_MAX_FILENAME_LEN
        ),
        kind: normalizePrivateArtifactKind(d.kind),
        language: String(d.language || 'text').slice(0, PRIVATE_ARTIFACT_MAX_LANGUAGE_LEN),
        content: typeof d.content === 'string' ? d.content : '',
        ...(typeof d.note === 'string' && d.note.trim()
          ? { note: d.note.slice(0, PRIVATE_ARTIFACT_MAX_NOTE_LEN) }
          : {}),
        ...(isValidPrivateArtifactId(d.sourceSessionId)
          ? { sourceSessionId: d.sourceSessionId }
          : {}),
        ...(typeof d.sourceSessionTitle === 'string' && d.sourceSessionTitle.trim()
          ? {
              sourceSessionTitle: d.sourceSessionTitle.slice(
                0,
                PRIVATE_ARTIFACT_MAX_SOURCE_SESSION_TITLE_LEN
              ),
            }
          : {}),
        ...(isValidPrivateArtifactId(d.publishedTemplateId)
          ? { publishedTemplateId: d.publishedTemplateId }
          : {}),
        ...(isValidPrivateArtifactId(d.projectId) ? { projectId: d.projectId } : {}),
        createdAt: toMillis(d.createdAt),
        updatedAt: toMillis(d.updatedAt),
      };
    });

    items.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    writeLocalCache(uid, items);
    return items;
  } catch (err) {
    console.warn('Could not load private artifacts from cloud, using local cache:', err);
    return cached;
  }
}

export interface SavePrivateArtifactInput {
  userId?: string;
  existingId?: string;
  artifactKey?: string;
  title?: string | null;
  fileName?: string | null;
  kind?: PrivateArtifactKind;
  language?: string | null;
  content: string;
  note?: string | null;
  sourceSessionId?: string | null;
  sourceSessionTitle?: string | null;
  publishedTemplateId?: string | null;
  projectId?: string | null;
}

export async function savePrivateArtifact(
  input: SavePrivateArtifactInput
): Promise<PrivateArtifactRecord> {
  const uid = auth.currentUser?.uid || input.userId;
  if (!uid) {
    throw new Error('Sign in required to save private artifacts.');
  }

  const sanitized = sanitizePrivateArtifactInput(input);
  const existingLocal = readLocalCache(uid);
  const existingMatch =
    input.existingId && isValidPrivateArtifactId(input.existingId)
      ? existingLocal.find((item) => item.id === input.existingId)
      : undefined;

  const isUpdate = Boolean(existingMatch && input.existingId);
  const id = isUpdate && input.existingId ? input.existingId : safeId('pa');
  const artifactKey = isUpdate && existingMatch
    ? existingMatch.artifactKey
    : safeId('pa_key', input.artifactKey);

  const resolvedPublishedTemplateId =
    input.publishedTemplateId !== undefined
      ? sanitized.publishedTemplateId
      : existingMatch?.publishedTemplateId;

  const resolvedProjectId =
    input.projectId !== undefined ? sanitized.projectId : existingMatch?.projectId;

  const now = Date.now();
  const record: PrivateArtifactRecord = {
    id,
    userId: uid,
    artifactKey,
    title: sanitized.title,
    fileName: sanitized.fileName,
    kind: sanitized.kind,
    language: sanitized.language,
    content: sanitized.content.slice(0, PRIVATE_ARTIFACT_MAX_CONTENT_LEN),
    ...(sanitized.note
      ? { note: sanitized.note }
      : isUpdate && existingMatch?.note
        ? { note: existingMatch.note }
        : {}),
    ...(sanitized.sourceSessionId
      ? { sourceSessionId: sanitized.sourceSessionId }
      : isUpdate && existingMatch?.sourceSessionId
        ? { sourceSessionId: existingMatch.sourceSessionId }
        : {}),
    ...(sanitized.sourceSessionTitle
      ? { sourceSessionTitle: sanitized.sourceSessionTitle }
      : isUpdate && existingMatch?.sourceSessionTitle
        ? { sourceSessionTitle: existingMatch.sourceSessionTitle }
        : {}),
    ...(resolvedPublishedTemplateId ? { publishedTemplateId: resolvedPublishedTemplateId } : {}),
    ...(resolvedProjectId ? { projectId: resolvedProjectId } : {}),
    createdAt: existingMatch?.createdAt ?? now,
    updatedAt: now,
  };

  // Write-through local cache immediately
  writeLocalCache(uid, upsertPrivateArtifactList(existingLocal, record, MAX_FETCH_PRIVATE_ARTIFACTS));

  if (!auth.currentUser || !auth.currentUser.emailVerified) {
    return record;
  }

  const docPath = `users/${uid}/artifacts/${id}`;
  try {
    if (isUpdate) {
      await updateDoc(doc(db, 'users', uid, 'artifacts', id), {
        title: record.title,
        fileName: record.fileName,
        kind: record.kind,
        language: record.language,
        content: record.content,
        note: record.note ?? '',
        ...(input.publishedTemplateId !== undefined
          ? { publishedTemplateId: resolvedPublishedTemplateId ?? '' }
          : {}),
        ...(input.projectId !== undefined
          ? { projectId: resolvedProjectId ?? '' }
          : {}),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'users', uid, 'artifacts', id), {
        id: record.id,
        userId: uid,
        artifactKey: record.artifactKey,
        title: record.title,
        fileName: record.fileName,
        kind: record.kind,
        language: record.language,
        content: record.content,
        ...(record.note ? { note: record.note } : {}),
        ...(record.sourceSessionId ? { sourceSessionId: record.sourceSessionId } : {}),
        ...(record.sourceSessionTitle ? { sourceSessionTitle: record.sourceSessionTitle } : {}),
        ...(record.publishedTemplateId ? { publishedTemplateId: record.publishedTemplateId } : {}),
        ...(record.projectId ? { projectId: record.projectId } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    trackFirestoreOps('write', 1);
  } catch (err) {
    // Roll back optimistic cache update on cloud error unless update hit not-found (fallback to create)
    writeLocalCache(uid, existingLocal);
    trackFirestoreOps('error', 1);
    handleFirestoreError(err, isUpdate ? OperationType.UPDATE : OperationType.CREATE, docPath);
  }

  return record;
}

export async function linkPrivateArtifactToTemplate(
  userId: string | undefined,
  artifactId: string,
  templateId: string
): Promise<PrivateArtifactRecord | null> {
  const uid = auth.currentUser?.uid || userId;
  if (!uid || !isValidPrivateArtifactId(artifactId)) return null;
  const cleanTemplateId =
    templateId && isValidPrivateArtifactId(templateId) ? templateId : '';

  const existingLocal = readLocalCache(uid);
  const existing = existingLocal.find((item) => item.id === artifactId);
  if (!existing) return null;

  const updated: PrivateArtifactRecord = {
    ...existing,
    publishedTemplateId: cleanTemplateId || undefined,
    updatedAt: Date.now(),
  };
  writeLocalCache(uid, upsertPrivateArtifactList(existingLocal, updated, MAX_FETCH_PRIVATE_ARTIFACTS));

  if (!auth.currentUser || !auth.currentUser.emailVerified) {
    return updated;
  }

  const docPath = `users/${uid}/artifacts/${artifactId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'artifacts', artifactId), {
      publishedTemplateId: cleanTemplateId,
      updatedAt: serverTimestamp(),
    });
    trackFirestoreOps('write', 1);
  } catch (err) {
    writeLocalCache(uid, existingLocal);
    trackFirestoreOps('error', 1);
    handleFirestoreError(err, OperationType.UPDATE, docPath);
  }

  return updated;
}

export async function assignPrivateArtifactToProject(
  userId: string | undefined,
  artifactId: string,
  projectId: string | null
): Promise<PrivateArtifactRecord | null> {
  const uid = auth.currentUser?.uid || userId;
  if (!uid || !isValidPrivateArtifactId(artifactId)) return null;
  const trimmedProjectId = (projectId ?? '').trim();
  const cleanProjectId =
    trimmedProjectId && isValidPrivateArtifactId(trimmedProjectId) ? trimmedProjectId : '';

  const existingLocal = readLocalCache(uid);
  const existing = existingLocal.find((item) => item.id === artifactId);
  if (!existing) return null;

  const updated: PrivateArtifactRecord = {
    ...existing,
    ...(cleanProjectId ? { projectId: cleanProjectId } : { projectId: undefined }),
    updatedAt: Date.now(),
  };
  if (!cleanProjectId) {
    delete updated.projectId;
  }

  writeLocalCache(
    uid,
    upsertPrivateArtifactList(existingLocal, updated, MAX_FETCH_PRIVATE_ARTIFACTS)
  );

  if (!auth.currentUser || !auth.currentUser.emailVerified) {
    return updated;
  }

  const docPath = `users/${uid}/artifacts/${artifactId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'artifacts', artifactId), {
      projectId: cleanProjectId,
      updatedAt: serverTimestamp(),
    });
    trackFirestoreOps('write', 1);
  } catch (err) {
    writeLocalCache(uid, existingLocal);
    trackFirestoreOps('error', 1);
    handleFirestoreError(err, OperationType.UPDATE, docPath);
  }

  return updated;
}

export async function detachProjectFromPrivateArtifacts(
  userId: string | undefined,
  projectId: string
): Promise<void> {
  const uid = auth.currentUser?.uid || userId;
  const cleanProjectId = (projectId ?? '').trim();
  if (!uid || !isValidPrivateArtifactId(cleanProjectId)) return;

  const existingLocal = readLocalCache(uid);
  const affected = existingLocal.filter((item) => item.projectId === cleanProjectId);
  if (affected.length === 0) return;

  const nextList = existingLocal.map((item) => {
    if (item.projectId !== cleanProjectId) return item;
    const copy = { ...item };
    delete copy.projectId;
    return copy;
  });
  writeLocalCache(uid, nextList);

  if (!auth.currentUser || !auth.currentUser.emailVerified) return;

  await Promise.all(
    affected.map(async (item) => {
      try {
        await updateDoc(doc(db, 'users', uid, 'artifacts', item.id), {
          projectId: '',
          updatedAt: serverTimestamp(),
        });
        trackFirestoreOps('write', 1);
      } catch (err) {
        trackFirestoreOps('error', 1);
        console.warn(`Could not detach project ${cleanProjectId} from private artifact ${item.id}:`, err);
      }
    })
  );
}

export async function deletePrivateArtifact(
  userId: string | undefined,
  artifactId: string
): Promise<void> {
  const uid = auth.currentUser?.uid || userId;
  if (!uid || !isValidPrivateArtifactId(artifactId)) return;

  const existingLocal = readLocalCache(uid);
  writeLocalCache(
    uid,
    existingLocal.filter((item) => item.id !== artifactId)
  );

  if (!auth.currentUser || !auth.currentUser.emailVerified) return;

  const docPath = `users/${uid}/artifacts/${artifactId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'artifacts', artifactId));
    trackFirestoreOps('delete', 1);
  } catch (err) {
    writeLocalCache(uid, existingLocal);
    trackFirestoreOps('error', 1);
    handleFirestoreError(err, OperationType.DELETE, docPath);
  }
}

