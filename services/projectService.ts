import {
  collection,
  doc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  limit,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore';
import { v4 as uuidv4 } from 'uuid';
import { Project, ProjectDraftInput } from '../types';
import {
  MAX_PROJECTS,
  normalizeProjectPresetTags,
  sanitizeProjectColor,
  sanitizeProjectDraft,
  sanitizeProjectId,
} from '../utils/projectUtils';
import { ensureUserProfileDoc } from './authService';
import { auth, db, OperationType, handleFirestoreError, trackFirestoreOps } from './firebase';
import {
  SCOPED_STORAGE_KEYS,
  readScopedStorageItem,
  removeScopedStorageItem,
  writeScopedStorageItem,
} from '../utils/scopedStorage';

const LS_PROJECTS_KEY = SCOPED_STORAGE_KEYS.projects;
const LS_ACTIVE_PROJECT_FILTER_KEY = SCOPED_STORAGE_KEYS.activeProjectFilter;
export const PROJECTS_CHANGE_EVENT = 'wesai-projects-change';

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  return Date.now();
}

function getWindowStorage(): Storage | null {
  return typeof window !== 'undefined' ? window.localStorage : null;
}

function resolveProjectUid(uid?: string | null): string | null {
  return uid || auth.currentUser?.uid || null;
}

function emitProjectsChange() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(PROJECTS_CHANGE_EVENT));
  }
}

export function getCachedProjects(uid?: string | null): Project[] {
  try {
    const raw = readScopedStorageItem(getWindowStorage(), LS_PROJECTS_KEY, resolveProjectUid(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function persistProjectsCache(projects: Project[], uid?: string | null) {
  const storage = getWindowStorage();
  if (!storage) return;
  try {
    const json = JSON.stringify(projects.slice(0, MAX_PROJECTS));
    writeScopedStorageItem(storage, LS_PROJECTS_KEY, resolveProjectUid(uid), json);
  } catch {
    // Ignore storage quota errors
  }
  emitProjectsChange();
}

export function getCachedActiveProjectFilter(uid?: string | null): string {
  const raw =
    readScopedStorageItem(
      getWindowStorage(),
      LS_ACTIVE_PROJECT_FILTER_KEY,
      resolveProjectUid(uid)
    ) ?? '';
  return sanitizeProjectId(raw);
}

export function persistActiveProjectFilter(projectId: string | null | undefined, uid?: string | null): string {
  const clean = sanitizeProjectId(projectId);
  const storage = getWindowStorage();
  if (!storage) return clean;
  const activeUid = resolveProjectUid(uid);
  if (clean) {
    writeScopedStorageItem(storage, LS_ACTIVE_PROJECT_FILTER_KEY, activeUid, clean);
  } else {
    removeScopedStorageItem(storage, LS_ACTIVE_PROJECT_FILTER_KEY, activeUid, {
      removeLegacyUnscoped: true,
    });
  }
  return clean;
}

export function clearProjectsLocalCache(uid?: string | null) {
  const storage = getWindowStorage();
  if (!storage) return;
  removeScopedStorageItem(storage, LS_PROJECTS_KEY, uid, { removeLegacyUnscoped: true });
  removeScopedStorageItem(storage, LS_ACTIVE_PROJECT_FILTER_KEY, uid, {
    removeLegacyUnscoped: true,
  });
  emitProjectsChange();
}

function mapProjectDoc(id: string, data: Record<string, any>): Project {
  return {
    id,
    name: typeof data.name === 'string' && data.name.trim() ? data.name : 'Untitled Project',
    description: typeof data.description === 'string' ? data.description : '',
    instructions: typeof data.instructions === 'string' ? data.instructions : '',
    notes: typeof data.notes === 'string' ? data.notes : '',
    color: sanitizeProjectColor(data.color),
    presetTags: normalizeProjectPresetTags(data.presetTags),
    createdAt: toMillis(data.createdAt),
    updatedAt: toMillis(data.updatedAt),
  };
}

export async function loadProjects(): Promise<Project[]> {
  await auth.authStateReady();
  const fbUser = auth.currentUser;
  if (!fbUser) {
    return getCachedProjects();
  }

  const uid = fbUser.uid;
  const projectsPath = `users/${uid}/projects`;
  try {
    const q = query(
      collection(db, 'users', uid, 'projects'),
      where('userId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(MAX_PROJECTS)
    );
    const snap = await getDocs(q);
    trackFirestoreOps('read', Math.max(1, snap.size));

    const projects = snap.docs.map((pDoc) => mapProjectDoc(pDoc.id, pDoc.data()));

    persistProjectsCache(projects, uid);
    return projects;
  } catch (err) {
    trackFirestoreOps('error', 1);
    handleFirestoreError(err, OperationType.LIST, projectsPath);
  }
}

export async function createProject(draft: ProjectDraftInput): Promise<Project> {
  const clean = sanitizeProjectDraft(draft);
  const fbUser = auth.currentUser;
  const existing = getCachedProjects(fbUser?.uid);
  if (existing.length >= MAX_PROJECTS) {
    throw new Error(`Project limit reached (${MAX_PROJECTS}). Delete an older project first.`);
  }

  const now = Date.now();
  const id = uuidv4();
  const project: Project = {
    id,
    name: clean.name,
    description: clean.description,
    instructions: clean.instructions,
    notes: clean.notes,
    color: clean.color,
    presetTags: clean.presetTags,
    createdAt: now,
    updatedAt: now,
  };

  persistProjectsCache([project, ...existing], fbUser?.uid);

  if (!fbUser || !fbUser.emailVerified) return project;

  await ensureUserProfileDoc(fbUser);
  const projectPath = `users/${fbUser.uid}/projects/${project.id}`;
  try {
    trackFirestoreOps('write', 1);
    await setDoc(doc(db, 'users', fbUser.uid, 'projects', project.id), {
      id: project.id,
      userId: fbUser.uid,
      name: clean.name,
      description: clean.description,
      instructions: clean.instructions,
      notes: clean.notes,
      color: clean.color,
      presetTags: clean.presetTags,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    trackFirestoreOps('error', 1);
    handleFirestoreError(err, OperationType.CREATE, projectPath);
  }

  return project;
}

export async function updateProject(id: string, draft: ProjectDraftInput): Promise<Project> {
  const cleanId = sanitizeProjectId(id);
  if (!cleanId) throw new Error('Invalid project ID.');
  const clean = sanitizeProjectDraft(draft);

  const fbUser = auth.currentUser;
  const now = Date.now();
  const existingList = getCachedProjects(fbUser?.uid);
  const prev = existingList.find((p) => p.id === cleanId);

  const updatedProject: Project = {
    id: cleanId,
    name: clean.name,
    description: clean.description,
    instructions: clean.instructions,
    notes: clean.notes,
    color: clean.color,
    presetTags: clean.presetTags,
    createdAt: prev?.createdAt ?? now,
    updatedAt: now,
  };

  persistProjectsCache(
    existingList.map((p) => (p.id === cleanId ? updatedProject : p)),
    fbUser?.uid
  );

  if (!fbUser || !fbUser.emailVerified) return updatedProject;

  const projectPath = `users/${fbUser.uid}/projects/${cleanId}`;
  try {
    trackFirestoreOps('write', 1);
    await updateDoc(doc(db, 'users', fbUser.uid, 'projects', cleanId), {
      name: clean.name,
      description: clean.description,
      instructions: clean.instructions,
      notes: clean.notes,
      color: clean.color,
      presetTags: clean.presetTags,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    trackFirestoreOps('error', 1);
    handleFirestoreError(err, OperationType.UPDATE, projectPath);
  }

  return updatedProject;
}

export async function deleteProject(id: string): Promise<void> {
  const cleanId = sanitizeProjectId(id);
  if (!cleanId) return;

  const fbUser = auth.currentUser;
  const remaining = getCachedProjects(fbUser?.uid).filter((p) => p.id !== cleanId);
  persistProjectsCache(remaining, fbUser?.uid);

  if (getCachedActiveProjectFilter(fbUser?.uid) === cleanId) {
    persistActiveProjectFilter('', fbUser?.uid);
  }

  if (!fbUser || !fbUser.emailVerified) return;

  const projectPath = `users/${fbUser.uid}/projects/${cleanId}`;
  try {
    trackFirestoreOps('delete', 1);
    await deleteDoc(doc(db, 'users', fbUser.uid, 'projects', cleanId));
  } catch (err) {
    trackFirestoreOps('error', 1);
    handleFirestoreError(err, OperationType.DELETE, projectPath);
  }
}
