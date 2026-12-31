import {
  collection,
  doc,
  getDocs,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  limit,
  writeBatch,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore';
import { v4 as uuidv4 } from 'uuid';
import { SKILL_TEMPLATES } from '../data/skills';
import { Skill, SkillCategory, SkillModeHint } from '../types';
import {
  ALLOWED_SKILL_CATEGORIES,
  ALLOWED_SKILL_MODES,
  MAX_CUSTOM_SKILLS,
  SkillDraftInput,
  resolveSkillById,
  sanitizeSkillDraft,
  sanitizeSkillId,
} from '../utils/skillUtils';
import {
  ensureUserProfileDoc,
  getCachedUserProfileFields,
  patchCachedUserProfileFields,
} from './authService';
import { auth, db, OperationType, handleFirestoreError, trackFirestoreOps } from './firebase';

const LS_CUSTOM_SKILLS_KEY = 'wesai_custom_skills_cache';
const LS_DEFAULT_SKILL_KEY = 'wesai_default_skill_id';
export const SKILLS_CHANGE_EVENT = 'wesai-skills-change';

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  return Date.now();
}

function getCacheKey(base: string, uid?: string | null): string {
  const activeUid = uid || auth.currentUser?.uid;
  return activeUid ? `${base}_${activeUid}` : base;
}

function emitSkillsChange() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SKILLS_CHANGE_EVENT));
  }
}

export function getCachedCustomSkills(uid?: string | null): Skill[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw =
      localStorage.getItem(getCacheKey(LS_CUSTOM_SKILLS_KEY, uid)) ??
      localStorage.getItem(LS_CUSTOM_SKILLS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function getCachedDefaultSkillId(uid?: string | null): string {
  if (typeof window === 'undefined') return '';
  const raw =
    localStorage.getItem(getCacheKey(LS_DEFAULT_SKILL_KEY, uid)) ??
    localStorage.getItem(LS_DEFAULT_SKILL_KEY) ??
    '';
  return sanitizeSkillId(raw);
}

export function persistDefaultSkillCache(skillId: string, uid?: string | null) {
  if (typeof window === 'undefined') return;
  const clean = sanitizeSkillId(skillId);
  const scopedKey = getCacheKey(LS_DEFAULT_SKILL_KEY, uid);
  if (clean) {
    localStorage.setItem(scopedKey, clean);
    localStorage.setItem(LS_DEFAULT_SKILL_KEY, clean);
  } else {
    localStorage.removeItem(scopedKey);
    localStorage.removeItem(LS_DEFAULT_SKILL_KEY);
  }
  emitSkillsChange();
}

function persistCustomSkillsCache(skills: Skill[], uid?: string | null) {
  if (typeof window === 'undefined') return;
  try {
    const json = JSON.stringify(skills.slice(0, MAX_CUSTOM_SKILLS));
    localStorage.setItem(getCacheKey(LS_CUSTOM_SKILLS_KEY, uid), json);
    localStorage.setItem(LS_CUSTOM_SKILLS_KEY, json);
  } catch {
    // Ignore storage quota errors
  }
  emitSkillsChange();
}

export function clearSkillsLocalCache(uid?: string | null) {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(LS_CUSTOM_SKILLS_KEY);
  localStorage.removeItem(LS_DEFAULT_SKILL_KEY);
  if (uid) {
    localStorage.removeItem(`${LS_CUSTOM_SKILLS_KEY}_${uid}`);
    localStorage.removeItem(`${LS_DEFAULT_SKILL_KEY}_${uid}`);
  }
  emitSkillsChange();
}

export function resolveActiveSkill(
  sessionSkillId?: string | null,
  uid?: string | null
): Skill | null {
  const customSkills = getCachedCustomSkills(uid);
  if (sessionSkillId !== undefined) {
    return resolveSkillById(sessionSkillId, customSkills, SKILL_TEMPLATES);
  }
  const defaultId = getCachedDefaultSkillId(uid);
  return resolveSkillById(defaultId, customSkills, SKILL_TEMPLATES);
}

function mapSkillDoc(id: string, data: Record<string, any>): Skill {
  const category = ALLOWED_SKILL_CATEGORIES.has(data.category as SkillCategory)
    ? (data.category as SkillCategory)
    : 'custom';
  const recommendedMode = ALLOWED_SKILL_MODES.has(data.recommendedMode as SkillModeHint)
    ? (data.recommendedMode as SkillModeHint)
    : undefined;
  const sourceTemplateId = sanitizeSkillId(data.sourceTemplateId);

  return {
    id,
    name: typeof data.name === 'string' ? data.name : 'Custom Skill',
    description: typeof data.description === 'string' ? data.description : '',
    category,
    instructions: typeof data.instructions === 'string' ? data.instructions : '',
    ...(typeof data.starterPrompt === 'string' && data.starterPrompt
      ? { starterPrompt: data.starterPrompt }
      : {}),
    ...(recommendedMode ? { recommendedMode } : {}),
    ...(sourceTemplateId ? { sourceTemplateId } : {}),
    isBuiltIn: false,
    createdAt: toMillis(data.createdAt),
    updatedAt: toMillis(data.updatedAt),
  };
}

export async function loadSkillsState(options?: { forceRefresh?: boolean }): Promise<{
  customSkills: Skill[];
  defaultSkillId: string;
}> {
  await auth.authStateReady();
  const fbUser = auth.currentUser;
  if (!fbUser) {
    return {
      customSkills: getCachedCustomSkills(),
      defaultSkillId: getCachedDefaultSkillId(),
    };
  }

  const uid = fbUser.uid;
  let defaultSkillId = getCachedDefaultSkillId(uid);

  const cachedProfile = !options?.forceRefresh ? getCachedUserProfileFields(uid) : null;
  if (cachedProfile && typeof cachedProfile.defaultSkillId === 'string') {
    defaultSkillId = sanitizeSkillId(cachedProfile.defaultSkillId);
    persistDefaultSkillCache(defaultSkillId, uid);
  } else if (!cachedProfile) {
    const userPath = `users/${uid}`;
    try {
      trackFirestoreOps('read', 1);
      const userSnap = await getDoc(doc(db, 'users', uid));
      if (userSnap.exists()) {
        const data = userSnap.data();
        if (typeof data.defaultSkillId === 'string') {
          defaultSkillId = sanitizeSkillId(data.defaultSkillId);
          persistDefaultSkillCache(defaultSkillId, uid);
          patchCachedUserProfileFields(uid, { defaultSkillId });
        }
      }
    } catch (err) {
      trackFirestoreOps('error', 1);
      handleFirestoreError(err, OperationType.GET, userPath);
    }
  }

  const skillsPath = `users/${uid}/skills`;
  try {
    const q = query(
      collection(db, 'users', uid, 'skills'),
      where('userId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(MAX_CUSTOM_SKILLS)
    );
    const snap = await getDocs(q);
    trackFirestoreOps('read', Math.max(1, snap.size));

    const customSkills = snap.docs.map((sDoc) => mapSkillDoc(sDoc.id, sDoc.data()));

    persistCustomSkillsCache(customSkills, uid);
    return { customSkills, defaultSkillId };
  } catch (err) {
    trackFirestoreOps('error', 1);
    handleFirestoreError(err, OperationType.LIST, skillsPath);
  }
}

export async function setDefaultSkillId(skillId: string | null): Promise<string> {
  const cleanId = sanitizeSkillId(skillId);
  const fbUser = auth.currentUser;
  persistDefaultSkillCache(cleanId, fbUser?.uid);

  if (!fbUser || !fbUser.emailVerified) return cleanId;

  await ensureUserProfileDoc(fbUser);
  const userPath = `users/${fbUser.uid}`;
  try {
    trackFirestoreOps('write', 1);
    await updateDoc(doc(db, 'users', fbUser.uid), {
      defaultSkillId: cleanId,
      updatedAt: serverTimestamp(),
    });
    patchCachedUserProfileFields(fbUser.uid, { defaultSkillId: cleanId });
  } catch (err) {
    trackFirestoreOps('error', 1);
    handleFirestoreError(err, OperationType.UPDATE, userPath);
  }
  return cleanId;
}

export async function createCustomSkill(draft: SkillDraftInput): Promise<Skill> {
  const clean = sanitizeSkillDraft(draft);
  const fbUser = auth.currentUser;
  const now = Date.now();
  const id = uuidv4();

  const skill: Skill = {
    id,
    name: clean.name,
    description: clean.description,
    category: clean.category,
    instructions: clean.instructions,
    ...(clean.starterPrompt ? { starterPrompt: clean.starterPrompt } : {}),
    ...(clean.recommendedMode ? { recommendedMode: clean.recommendedMode } : {}),
    ...(clean.sourceTemplateId ? { sourceTemplateId: clean.sourceTemplateId } : {}),
    isBuiltIn: false,
    createdAt: now,
    updatedAt: now,
  };

  const existing = getCachedCustomSkills(fbUser?.uid);
  persistCustomSkillsCache([skill, ...existing], fbUser?.uid);

  if (!fbUser || !fbUser.emailVerified) return skill;

  await ensureUserProfileDoc(fbUser);
  const skillPath = `users/${fbUser.uid}/skills/${skill.id}`;
  try {
    trackFirestoreOps('write', 1);
    await setDoc(doc(db, 'users', fbUser.uid, 'skills', skill.id), {
      id: skill.id,
      userId: fbUser.uid,
      name: clean.name,
      description: clean.description,
      category: clean.category,
      instructions: clean.instructions,
      ...(clean.starterPrompt ? { starterPrompt: clean.starterPrompt } : {}),
      ...(clean.recommendedMode ? { recommendedMode: clean.recommendedMode } : {}),
      ...(clean.sourceTemplateId ? { sourceTemplateId: clean.sourceTemplateId } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    trackFirestoreOps('error', 1);
    handleFirestoreError(err, OperationType.CREATE, skillPath);
  }

  return skill;
}

export async function updateCustomSkill(id: string, draft: SkillDraftInput): Promise<Skill> {
  const cleanId = sanitizeSkillId(id);
  if (!cleanId) throw new Error('Invalid skill ID.');
  const clean = sanitizeSkillDraft(draft);

  const fbUser = auth.currentUser;
  const now = Date.now();
  const existingList = getCachedCustomSkills(fbUser?.uid);
  const prev = existingList.find((s) => s.id === cleanId);

  const updatedSkill: Skill = {
    id: cleanId,
    name: clean.name,
    description: clean.description,
    category: clean.category,
    instructions: clean.instructions,
    ...(clean.starterPrompt ? { starterPrompt: clean.starterPrompt } : {}),
    ...(clean.recommendedMode ? { recommendedMode: clean.recommendedMode } : {}),
    ...(prev?.sourceTemplateId ? { sourceTemplateId: prev.sourceTemplateId } : {}),
    isBuiltIn: false,
    createdAt: prev?.createdAt ?? now,
    updatedAt: now,
  };

  persistCustomSkillsCache(
    existingList.map((s) => (s.id === cleanId ? updatedSkill : s)),
    fbUser?.uid
  );

  if (!fbUser || !fbUser.emailVerified) return updatedSkill;

  const skillPath = `users/${fbUser.uid}/skills/${cleanId}`;
  try {
    trackFirestoreOps('write', 1);
    await updateDoc(doc(db, 'users', fbUser.uid, 'skills', cleanId), {
      name: clean.name,
      description: clean.description,
      category: clean.category,
      instructions: clean.instructions,
      starterPrompt: clean.starterPrompt ?? '',
      recommendedMode: clean.recommendedMode ?? '',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    trackFirestoreOps('error', 1);
    handleFirestoreError(err, OperationType.UPDATE, skillPath);
  }

  return updatedSkill;
}

export async function deleteCustomSkill(id: string): Promise<void> {
  const cleanId = sanitizeSkillId(id);
  if (!cleanId) return;

  const fbUser = auth.currentUser;
  const remaining = getCachedCustomSkills(fbUser?.uid).filter((s) => s.id !== cleanId);
  persistCustomSkillsCache(remaining, fbUser?.uid);

  const wasDefault = getCachedDefaultSkillId(fbUser?.uid) === cleanId;
  if (wasDefault) {
    persistDefaultSkillCache('', fbUser?.uid);
  }

  if (!fbUser || !fbUser.emailVerified) return;

  const skillPath = `users/${fbUser.uid}/skills/${cleanId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'users', fbUser.uid, 'skills', cleanId));
    if (wasDefault) {
      batch.update(doc(db, 'users', fbUser.uid), {
        defaultSkillId: '',
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    trackFirestoreOps('delete', 1);
    if (wasDefault) {
      trackFirestoreOps('write', 1);
      patchCachedUserProfileFields(fbUser.uid, { defaultSkillId: '' });
    }
  } catch (err) {
    trackFirestoreOps('error', 1);
    handleFirestoreError(err, OperationType.DELETE, skillPath);
  }
}
