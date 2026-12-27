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
  where,
} from 'firebase/firestore';
import { v4 as uuidv4 } from 'uuid';
import { auth, db, handleFirestoreError, OperationType, trackFirestoreOps } from './firebase';
import { computeArtifactKey, getNextVersionNumber } from '../utils/artifactVersionUtils';

export { computeArtifactKey, getNextVersionNumber };

export interface ArtifactVersion {
  id: string;
  userId: string;
  artifactKey: string;
  title: string;
  language: string;
  versionNumber: number;
  label?: string;
  content: string;
  createdAt: number;
  updatedAt: number;
}

const LS_PREFIX = 'wesai_artifact_versions_';
const MAX_VERSIONS_PER_ARTIFACT = 20;
const MAX_CONTENT_LEN = 100000;
const MAX_TITLE_LEN = 160;
const MAX_LABEL_LEN = 120;
const ID_REGEX = /^[a-zA-Z0-9_\-]+$/;

function getCacheKey(uid: string, artifactKey: string): string {
  return `${LS_PREFIX}${uid}_${artifactKey}`;
}

function readLocalCache(uid: string, artifactKey: string): ArtifactVersion[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(getCacheKey(uid, artifactKey));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((v): v is ArtifactVersion => Boolean(v && typeof v.id === 'string' && typeof v.content === 'string'))
      .sort((a, b) => b.versionNumber - a.versionNumber);
  } catch {
    return [];
  }
}

function writeLocalCache(uid: string, artifactKey: string, versions: ArtifactVersion[]) {
  if (typeof window === 'undefined') return;
  try {
    const sorted = [...versions]
      .sort((a, b) => b.versionNumber - a.versionNumber)
      .slice(0, MAX_VERSIONS_PER_ARTIFACT);
    localStorage.setItem(getCacheKey(uid, artifactKey), JSON.stringify(sorted));
  } catch {
    // Ignore storage quota errors
  }
}

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  return Date.now();
}

function safeId(candidate?: string): string {
  if (candidate && ID_REGEX.test(candidate) && candidate.length >= 1 && candidate.length <= 128) {
    return candidate;
  }
  return `av_${uuidv4()}`;
}

export function getCachedArtifactVersions(userId: string | undefined, artifactKey: string): ArtifactVersion[] {
  const uid = userId || auth.currentUser?.uid;
  if (!uid || !artifactKey) return [];
  return readLocalCache(uid, artifactKey);
}

export async function loadArtifactVersions(
  userId: string | undefined,
  artifactKey: string
): Promise<ArtifactVersion[]> {
  await auth.authStateReady();
  const uid = auth.currentUser?.uid || userId;
  if (!uid || !artifactKey) return [];

  const cached = readLocalCache(uid, artifactKey);
  if (!auth.currentUser || !auth.currentUser.emailVerified) {
    return cached;
  }

  const colPath = `users/${uid}/artifactVersions`;
  try {
    const q = query(
      collection(db, 'users', uid, 'artifactVersions'),
      where('userId', '==', uid),
      where('artifactKey', '==', artifactKey),
      orderBy('versionNumber', 'desc'),
      limit(MAX_VERSIONS_PER_ARTIFACT)
    );
    const snap = await getDocs(q);
    trackFirestoreOps('read', Math.max(1, snap.docs.length));

    const versions: ArtifactVersion[] = snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        id: docSnap.id,
        userId: String(d.userId || uid),
        artifactKey: String(d.artifactKey || artifactKey),
        title: String(d.title || 'artifact.html').slice(0, MAX_TITLE_LEN),
        language: String(d.language || 'html').slice(0, 32),
        versionNumber: typeof d.versionNumber === 'number' ? d.versionNumber : 1,
        ...(typeof d.label === 'string' && d.label.trim() ? { label: d.label.slice(0, MAX_LABEL_LEN) } : {}),
        content: typeof d.content === 'string' ? d.content : '',
        createdAt: toMillis(d.createdAt),
        updatedAt: toMillis(d.updatedAt),
      };
    });

    versions.sort((a, b) => b.versionNumber - a.versionNumber);
    writeLocalCache(uid, artifactKey, versions);
    return versions;
  } catch (err) {
    // Fallback gracefully to local cache if index is still building or offline
    if (cached.length > 0) {
      return cached;
    }
    console.warn('Artifact version cloud load failed, using local cache:', err);
    return cached;
  }
}

export async function saveArtifactVersion(params: {
  userId?: string;
  artifactKey: string;
  title: string;
  language: string;
  content: string;
  label?: string;
  versionNumber: number;
}): Promise<ArtifactVersion> {
  const uid = auth.currentUser?.uid || params.userId;
  if (!uid) {
    throw new Error('Sign in required to save artifact versions.');
  }

  const now = Date.now();
  const id = safeId();
  const cleanTitle = (params.title || 'artifact.html').trim().slice(0, MAX_TITLE_LEN) || 'artifact.html';
  const cleanLang = (params.language || 'html').trim().slice(0, 32) || 'html';
  const cleanLabel = params.label?.trim().slice(0, MAX_LABEL_LEN);
  const cleanContent = (params.content || '').slice(0, MAX_CONTENT_LEN);

  const record: ArtifactVersion = {
    id,
    userId: uid,
    artifactKey: params.artifactKey,
    title: cleanTitle,
    language: cleanLang,
    versionNumber: Math.max(1, Math.min(10000, Math.floor(params.versionNumber))),
    ...(cleanLabel ? { label: cleanLabel } : {}),
    content: cleanContent,
    createdAt: now,
    updatedAt: now,
  };

  // Write-through local cache immediately
  const existingLocal = readLocalCache(uid, params.artifactKey);
  writeLocalCache(uid, params.artifactKey, [record, ...existingLocal.filter((v) => v.id !== id)]);

  if (!auth.currentUser || !auth.currentUser.emailVerified) {
    return record;
  }

  const docPath = `users/${uid}/artifactVersions/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'artifactVersions', id), {
      id: record.id,
      userId: uid,
      artifactKey: record.artifactKey,
      title: record.title,
      language: record.language,
      versionNumber: record.versionNumber,
      ...(record.label ? { label: record.label } : {}),
      content: record.content,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    trackFirestoreOps('write', 1);
  } catch (err) {
    trackFirestoreOps('error', 1);
    handleFirestoreError(err, OperationType.CREATE, docPath);
  }

  return record;
}

export async function deleteArtifactVersion(
  userId: string | undefined,
  artifactKey: string,
  versionId: string
): Promise<void> {
  const uid = auth.currentUser?.uid || userId;
  if (!uid) return;

  const existingLocal = readLocalCache(uid, artifactKey);
  writeLocalCache(uid, artifactKey, existingLocal.filter((v) => v.id !== versionId));

  if (!auth.currentUser || !auth.currentUser.emailVerified) return;

  const docPath = `users/${uid}/artifactVersions/${versionId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'artifactVersions', versionId));
    trackFirestoreOps('delete', 1);
  } catch (err) {
    trackFirestoreOps('error', 1);
    handleFirestoreError(err, OperationType.DELETE, docPath);
  }
}
