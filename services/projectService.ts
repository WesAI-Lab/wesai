import {
  collection,
  doc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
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

const LS_PROJECTS_KEY = 'wesai_projects_cache';
const LS_ACTIVE_PROJECT_FILTER_KEY = 'wesai_active_project_filter';
export const PROJECTS_CHANGE_EVENT = 'wesai-projects-change';

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  return Date.now();
}

function getCacheKey(base: string, uid?: string | null): string {
  const activeUid = uid || auth.currentUser?.uid;
  return activeUid ? `${base}_${activeUid}` : base;
}

function emitProjectsChange() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(PROJECTS_CHANGE_EVENT));
  }
}

export function getCachedProjects(uid?: string | null): Project[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw =
      localStorage.getItem(getCacheKey(LS_PROJECTS_KEY, uid)) ??
      localStorage.getItem(LS_PROJECTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function persistProjectsCache(projects: Project[], uid?: string | null) {
  if (typeof window === 'undefined') return;
  try {
    const json = JSON.stringify(projects.slice(0, MAX_PROJECTS));
    localStorage.setItem(getCacheKey(LS_PROJECTS_KEY, uid), json);
    localStorage.setItem(LS_PROJECTS_KEY, json);
  } catch {
    // Ignore storage quota errors
  }
  emitProjectsChange();
}

export function getCachedActiveProjectFilter(uid?: string | null): string {
  if (typeof window === 'undefined') return '';
  const raw =
    localStorage.getItem(getCacheKey(LS_ACTIVE_PROJECT_FILTER_KEY, uid)) ??
    localStorage.getItem(LS_ACTIVE_PROJECT_FILTER_KEY) ??
    '';
  return sanitizeProjectId(raw);
}

export function persistActiveProjectFilter(projectId: string | null | undefined, uid?: string | null): string {
  const clean = sanitizeProjectId(projectId);
  if (typeof window === 'undefined') return clean;
  const scopedKey = getCacheKey(LS_ACTIVE_PROJECT_FILTER_KEY, uid);
  if (clean) {
    localStorage.setItem(scopedKey, clean);
    localStorage.setItem(LS_ACTIVE_PROJECT_FILTER_KEY, clean);
  } else {
    localStorage.removeItem(scopedKey);
    localStorage.removeItem(LS_ACTIVE_PROJECT_FILTER_KEY);
  }
  return clean;
}

export function clearProjectsLocalCache(uid?: string | null) {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(LS_PROJECTS_KEY);
  localStorage.removeItem(LS_ACTIVE_PROJECT_FILTER_KEY);
  if (uid) {
    localStorage.removeItem(`${LS_PROJECTS_KEY}_${uid}`);
    localStorage.removeItem(`${LS_ACTIVE_PROJECT_FILTER_KEY}_${uid}`);
  }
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
      limit(MAX_PROJECTS)
    );
    const snap = await getDocs(q);
    trackFirestoreOps('read', Math.max(1, snap.size));

    const projects = snap.docs
      .map((pDoc) => mapProjectDoc(pDoc.id, pDoc.data()))
      .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));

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
