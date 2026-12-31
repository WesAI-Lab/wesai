import {
  collection,
  deleteDoc,
  doc,
  getDoc,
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
  isShareableArtifactKind,
  isValidShareId,
  MAX_SHARED_CONTENT_LEN,
  MAX_SHARED_FILE_NAME_LEN,
  MAX_SHARED_LANGUAGE_LEN,
  MAX_SHARED_TITLE_LEN,
  sanitizeSharedArtifactInput,
  type ShareableArtifactKind,
} from '../utils/sharedArtifactUtils';

export interface SharedArtifact {
  id: string;
  ownerId: string;
  title: string;
  kind: ShareableArtifactKind;
  language: string;
  fileName?: string;
  content: string;
  createdAt: number;
  updatedAt: number;
}

export interface CachedSharePointer {
  shareId: string;
  updatedAt: number;
}

export const SHARED_ARTIFACTS_CHANGE_EVENT = 'wesai-shared-artifacts-changed';

function notifySharedArtifactsChanged() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SHARED_ARTIFACTS_CHANGE_EVENT));
  }
}

const LS_PREFIX = 'wesai_shared_artifact_';

function getCacheKey(userId: string, artifactKey: string): string {
  return `${LS_PREFIX}${userId}_${artifactKey}`;
}

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  return Date.now();
}

export function getCachedSharePointer(
  userId: string | undefined,
  artifactKey: string
): CachedSharePointer | null {
  const uid = userId || auth.currentUser?.uid;
  if (!uid || !artifactKey || typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(getCacheKey(uid, artifactKey));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.shareId === 'string' && isValidShareId(parsed.shareId)) {
      return {
        shareId: parsed.shareId,
        updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

function setCachedSharePointer(
  userId: string,
  artifactKey: string,
  pointer: CachedSharePointer | null
) {
  if (!userId || !artifactKey || typeof window === 'undefined') return;
  try {
    const key = getCacheKey(userId, artifactKey);
    if (!pointer) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, JSON.stringify(pointer));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export async function publishSharedArtifact(params: {
  userId?: string;
  artifactKey: string;
  existingShareId?: string | null;
  title: string;
  kind: string;
  language: string;
  fileName?: string;
  content: string;
}): Promise<SharedArtifact> {
  await auth.authStateReady();
  const currentUser = auth.currentUser;
  const uid = currentUser?.uid || params.userId;
  if (!currentUser || !uid) {
    throw new Error('Sign in to publish a shareable link.');
  }
  if (!currentUser.emailVerified) {
    throw new Error('Please verify your email address before publishing a shared link.');
  }

  const sanitized = sanitizeSharedArtifactInput({
    title: params.title,
    kind: params.kind,
    language: params.language,
    fileName: params.fileName,
    content: params.content,
  });

  const existingId =
    params.existingShareId && isValidShareId(params.existingShareId)
      ? params.existingShareId
      : null;
  const shareId = existingId || `sh_${uuidv4()}`;
  const docPath = `sharedArtifacts/${shareId}`;
  const ref = doc(db, 'sharedArtifacts', shareId);
  const now = Date.now();

  try {
    if (existingId) {
      await updateDoc(ref, {
        title: sanitized.title,
        kind: sanitized.kind,
        language: sanitized.language,
        ...(sanitized.fileName ? { fileName: sanitized.fileName } : {}),
        content: sanitized.content,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id: shareId,
        ownerId: uid,
        title: sanitized.title,
        kind: sanitized.kind,
        language: sanitized.language,
        ...(sanitized.fileName ? { fileName: sanitized.fileName } : {}),
        content: sanitized.content,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    trackFirestoreOps('write', 1);
  } catch (err) {
    trackFirestoreOps('error', 1);
    handleFirestoreError(
      err,
      existingId ? OperationType.UPDATE : OperationType.CREATE,
      docPath
    );
  }

  setCachedSharePointer(uid, params.artifactKey, { shareId, updatedAt: now });
  notifySharedArtifactsChanged();

  return {
    id: shareId,
    ownerId: uid,
    ...sanitized,
    createdAt: now,
    updatedAt: now,
  };
}

export async function getSharedArtifact(shareId: string): Promise<SharedArtifact | null> {
  if (!isValidShareId(shareId)) {
    return null;
  }

  const docPath = `sharedArtifacts/${shareId}`;
  try {
    const snap = await getDoc(doc(db, 'sharedArtifacts', shareId));
    trackFirestoreOps('read', 1);
    if (!snap.exists()) return null;

    const d = snap.data();
    if (!isShareableArtifactKind(d.kind) || typeof d.content !== 'string') {
      return null;
    }

    return {
      id: snap.id,
      ownerId: String(d.ownerId || ''),
      title: String(d.title || 'Shared Artifact').slice(0, MAX_SHARED_TITLE_LEN),
      kind: d.kind,
      language: String(d.language || d.kind).slice(0, MAX_SHARED_LANGUAGE_LEN),
      ...(typeof d.fileName === 'string' && d.fileName.trim()
        ? { fileName: d.fileName.slice(0, MAX_SHARED_FILE_NAME_LEN) }
        : {}),
      content: d.content.slice(0, MAX_SHARED_CONTENT_LEN),
      createdAt: toMillis(d.createdAt),
      updatedAt: toMillis(d.updatedAt),
    };
  } catch (err) {
    trackFirestoreOps('error', 1);
    handleFirestoreError(err, OperationType.GET, docPath);
  }
}

export async function revokeSharedArtifact(
  userId: string | undefined,
  artifactKey: string,
  shareId: string
): Promise<void> {
  await auth.authStateReady();
  const currentUser = auth.currentUser;
  const uid = currentUser?.uid || userId;
  if (!currentUser || !uid || !isValidShareId(shareId)) {
    throw new Error('Sign in to revoke this share link.');
  }

  const docPath = `sharedArtifacts/${shareId}`;
  try {
    await deleteDoc(doc(db, 'sharedArtifacts', shareId));
    trackFirestoreOps('delete', 1);
  } catch (err) {
    trackFirestoreOps('error', 1);
    handleFirestoreError(err, OperationType.DELETE, docPath);
  }

  setCachedSharePointer(uid, artifactKey, null);
  notifySharedArtifactsChanged();
}

function clearCachedSharePointersByShareId(userId: string, shareId: string) {
  if (!userId || !shareId || typeof window === 'undefined') return;
  try {
    const prefix = `${LS_PREFIX}${userId}_`;
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith(prefix)) continue;
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      try {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.shareId === shareId) {
          keysToRemove.push(key);
        }
      } catch {
        // Ignore malformed cache entries
      }
    }
    for (const key of keysToRemove) {
      localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage access errors
  }
}

export async function listUserSharedArtifacts(
  userId?: string,
  maxItems = 50
): Promise<SharedArtifact[]> {
  await auth.authStateReady();
  const currentUser = auth.currentUser;
  const uid = currentUser?.uid || userId;
  if (!currentUser || !uid) {
    return [];
  }

  const boundedLimit = Math.max(1, Math.min(100, Math.floor(maxItems)));
  const q = query(
    collection(db, 'sharedArtifacts'),
    where('ownerId', '==', uid),
    orderBy('updatedAt', 'desc'),
    limit(boundedLimit)
  );

  try {
    const snap = await getDocs(q);
    trackFirestoreOps('read', Math.max(1, snap.size));

    const results: SharedArtifact[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      if (!isShareableArtifactKind(d.kind) || typeof d.content !== 'string') {
        return;
      }
      results.push({
        id: docSnap.id,
        ownerId: String(d.ownerId || uid),
        title: String(d.title || 'Shared Artifact').slice(0, MAX_SHARED_TITLE_LEN),
        kind: d.kind,
        language: String(d.language || d.kind).slice(0, MAX_SHARED_LANGUAGE_LEN),
        ...(typeof d.fileName === 'string' && d.fileName.trim()
          ? { fileName: d.fileName.slice(0, MAX_SHARED_FILE_NAME_LEN) }
          : {}),
        content: d.content.slice(0, MAX_SHARED_CONTENT_LEN),
        createdAt: toMillis(d.createdAt),
        updatedAt: toMillis(d.updatedAt),
      });
    });

    results.sort((a, b) => b.updatedAt - a.updatedAt || a.title.localeCompare(b.title));
    return results;
  } catch (err) {
    trackFirestoreOps('error', 1);
    handleFirestoreError(err, OperationType.LIST, 'sharedArtifacts');
  }
}

export async function revokeSharedArtifactById(
  userId: string | undefined,
  shareId: string
): Promise<void> {
  await auth.authStateReady();
  const currentUser = auth.currentUser;
  const uid = currentUser?.uid || userId;
  if (!currentUser || !uid || !isValidShareId(shareId)) {
    throw new Error('Sign in to revoke this share link.');
  }

  const docPath = `sharedArtifacts/${shareId}`;
  try {
    await deleteDoc(doc(db, 'sharedArtifacts', shareId));
    trackFirestoreOps('delete', 1);
  } catch (err) {
    trackFirestoreOps('error', 1);
    handleFirestoreError(err, OperationType.DELETE, docPath);
  }

  clearCachedSharePointersByShareId(uid, shareId);
  notifySharedArtifactsChanged();
}
