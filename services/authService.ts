import {
  User,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import { doc, runTransaction, updateDoc, serverTimestamp } from 'firebase/firestore';
import { auth, db, googleProvider, OperationType, handleFirestoreError } from './firebase';
import { UserProfile } from '../types';
import { clearSkillsLocalCache, persistDefaultSkillCache } from './skillsService';
import { resetTracking } from './storageService';
import {
  SCOPED_STORAGE_KEYS,
  clearAllAccountScopedStorage,
  readScopedStorageItem,
  removeScopedStorageItem,
  writeScopedStorageItem,
} from '../utils/scopedStorage';

const ID_REGEX = /^[a-zA-Z0-9_\-]+$/;
const MAX_DISPLAY_NAME = 120;
const MAX_EMAIL = 320;
const MAX_PHOTO_URL = 2048;
export const MAX_CUSTOM_AVATAR_LEN = 48000;
const AVATAR_DATA_URL_REGEX = /^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/;
export const AVATAR_UPDATED_EVENT = 'wesai-avatar-updated';

export interface CachedUserProfileFields {
  customInstruction?: string;
  defaultSkillId?: string;
  memoryEnabled?: boolean;
  memorySummary?: string;
  customAvatar?: string;
}

// Deduplicate concurrent profile sync calls (e.g. onAuthStateChanged + signInWithPopup)
const inFlightProfileSync = new Map<string, Promise<void>>();
const syncedProfileUids = new Set<string>();
const cachedProfileFields = new Map<string, CachedUserProfileFields>();
let lastObservedUid: string | null = null;

function getWindowStorage(): Storage | null {
  return typeof window !== 'undefined' ? window.localStorage : null;
}

export function getCachedCustomInstruction(uid?: string | null): string {
  const activeUid = uid ?? auth.currentUser?.uid;
  return readScopedStorageItem(getWindowStorage(), SCOPED_STORAGE_KEYS.customInstruction, activeUid) || '';
}

export function persistCustomInstructionCache(
  instruction: string | null | undefined,
  uid?: string | null
): void {
  const activeUid = uid ?? auth.currentUser?.uid;
  const storage = getWindowStorage();
  const trimmed = (instruction || '').trim().slice(0, 8000);
  if (trimmed) {
    writeScopedStorageItem(storage, SCOPED_STORAGE_KEYS.customInstruction, activeUid, trimmed);
  } else {
    removeScopedStorageItem(storage, SCOPED_STORAGE_KEYS.customInstruction, activeUid, {
      removeLegacyUnscoped: true,
    });
  }
}

export function isValidAvatarDataUrl(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= MAX_CUSTOM_AVATAR_LEN &&
    AVATAR_DATA_URL_REGEX.test(value)
  );
}

export function getCachedCustomAvatar(uid?: string | null): string | null {
  const activeUid = uid ?? auth.currentUser?.uid;
  const cached = readScopedStorageItem(getWindowStorage(), SCOPED_STORAGE_KEYS.userAvatar, activeUid);
  if (isValidAvatarDataUrl(cached)) return cached;
  return activeUid ? (cachedProfileFields.get(activeUid)?.customAvatar || null) : null;
}

export function persistCustomAvatarCache(
  avatar: string | null | undefined,
  uid?: string | null
): void {
  const activeUid = uid ?? auth.currentUser?.uid;
  const storage = getWindowStorage();
  if (isValidAvatarDataUrl(avatar)) {
    writeScopedStorageItem(storage, SCOPED_STORAGE_KEYS.userAvatar, activeUid, avatar);
  } else {
    removeScopedStorageItem(storage, SCOPED_STORAGE_KEYS.userAvatar, activeUid, {
      removeLegacyUnscoped: true,
    });
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(AVATAR_UPDATED_EVENT, {
        detail: { uid: activeUid || null, customAvatar: isValidAvatarDataUrl(avatar) ? avatar : null },
      })
    );
  }
}

export function getCachedUserProfileFields(uid: string): CachedUserProfileFields | null {
  return cachedProfileFields.get(uid) ?? null;
}

export function patchCachedUserProfileFields(
  uid: string,
  patch: Partial<CachedUserProfileFields>
): void {
  const existing = cachedProfileFields.get(uid) ?? {};
  cachedProfileFields.set(uid, { ...existing, ...patch });
}

function clearAccountLocalState(uid?: string | null): void {
  resetTracking();
  if (uid) {
    syncedProfileUids.delete(uid);
    inFlightProfileSync.delete(uid);
    cachedProfileFields.delete(uid);
  } else {
    syncedProfileUids.clear();
    inFlightProfileSync.clear();
    cachedProfileFields.clear();
  }
  const storage = getWindowStorage();
  if (storage) {
    clearAllAccountScopedStorage(storage, uid);
    clearSkillsLocalCache(uid ?? undefined);
  }
}

export type AuthSession = {
  user: UserProfile;
};

export type AuthEvent = 'SIGNED_IN' | 'SIGNED_OUT' | 'INITIAL_SESSION';
export type AuthListener = (event: AuthEvent, session: AuthSession | null) => void;

function mapFirebaseUser(fbUser: User): UserProfile {
  return {
    id: fbUser.uid,
    email: fbUser.email ?? undefined,
    user_metadata: {
      full_name: fbUser.displayName ?? undefined,
      avatar_url: fbUser.photoURL ?? undefined,
    },
    aud: 'authenticated',
    created_at: fbUser.metadata.creationTime ?? new Date().toISOString(),
  };
}

function sanitizeDisplayName(raw: string | null | undefined, email: string): string {
  const fallback = email.split('@')[0] || 'Partner';
  const cleaned = (raw || fallback).trim().slice(0, MAX_DISPLAY_NAME);
  return cleaned || 'Partner';
}

export async function ensureUserProfileDoc(fbUser: User): Promise<void> {
  if (!ID_REGEX.test(fbUser.uid) || !fbUser.email || !fbUser.emailVerified) {
    return;
  }

  // Already synced during this session — avoid redundant reads/writes
  if (syncedProfileUids.has(fbUser.uid)) {
    return;
  }

  const existingPromise = inFlightProfileSync.get(fbUser.uid);
  if (existingPromise) {
    return existingPromise;
  }

  const userPath = `users/${fbUser.uid}`;
  const userRef = doc(db, 'users', fbUser.uid);
  const email = fbUser.email.slice(0, MAX_EMAIL);
  const displayName = sanitizeDisplayName(fbUser.displayName, email);
  const photoURL =
    fbUser.photoURL && fbUser.photoURL.length <= MAX_PHOTO_URL ? fbUser.photoURL : undefined;

  const syncTask = (async () => {
    let opType: OperationType = OperationType.GET;
    try {
      let cachedInstruction: string | null = null;
      let cachedDefaultSkillId: string | null = null;
      let cachedCustomAvatar: string | null | undefined = undefined;
      const profileSnapshot: CachedUserProfileFields = {};
      await runTransaction(db, async (transaction) => {
        opType = OperationType.GET;
        const snap = await transaction.get(userRef);

        if (!snap.exists()) {
          opType = OperationType.CREATE;
          transaction.set(userRef, {
            userId: fbUser.uid,
            email,
            displayName,
            ...(photoURL ? { photoURL } : {}),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          const data = snap.data();
          if (typeof data.customInstruction === 'string' && data.customInstruction.trim()) {
            cachedInstruction = data.customInstruction.trim();
            profileSnapshot.customInstruction = cachedInstruction;
          }
          if (typeof data.defaultSkillId === 'string') {
            cachedDefaultSkillId = data.defaultSkillId.trim();
            profileSnapshot.defaultSkillId = cachedDefaultSkillId;
          }
          if (typeof data.memoryEnabled === 'boolean') {
            profileSnapshot.memoryEnabled = data.memoryEnabled;
          }
          if (typeof data.memorySummary === 'string') {
            profileSnapshot.memorySummary = data.memorySummary;
          }
          if (typeof data.customAvatar === 'string') {
            if (isValidAvatarDataUrl(data.customAvatar)) {
              cachedCustomAvatar = data.customAvatar;
              profileSnapshot.customAvatar = data.customAvatar;
            } else if (data.customAvatar === '') {
              cachedCustomAvatar = null;
            }
          }
          const needsUpdate =
            data.displayName !== displayName ||
            (photoURL !== undefined && data.photoURL !== photoURL);
          if (needsUpdate) {
            opType = OperationType.UPDATE;
            transaction.update(userRef, {
              displayName,
              ...(photoURL ? { photoURL } : {}),
              updatedAt: serverTimestamp(),
            });
          }
        }
      });

      cachedProfileFields.set(fbUser.uid, profileSnapshot);
      if (typeof window !== 'undefined') {
        persistCustomInstructionCache(cachedInstruction, fbUser.uid);
        if (cachedCustomAvatar !== undefined) {
          persistCustomAvatarCache(cachedCustomAvatar, fbUser.uid);
        }
      }
      if (cachedDefaultSkillId !== null && typeof window !== 'undefined') {
        persistDefaultSkillCache(cachedDefaultSkillId, fbUser.uid);
      }
      syncedProfileUids.add(fbUser.uid);
    } catch (error) {
      handleFirestoreError(error, opType, userPath);
    } finally {
      inFlightProfileSync.delete(fbUser.uid);
    }
  })();

  inFlightProfileSync.set(fbUser.uid, syncTask);
  return syncTask;
}

export async function saveCustomInstructionToCloud(instruction: string | null): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified) return;

  await ensureUserProfileDoc(fbUser);

  const userPath = `users/${fbUser.uid}`;
  const userRef = doc(db, 'users', fbUser.uid);
  const trimmed = (instruction || '').trim().slice(0, 8000);

  try {
    await updateDoc(userRef, {
      customInstruction: trimmed,
      updatedAt: serverTimestamp(),
    });
    patchCachedUserProfileFields(fbUser.uid, { customInstruction: trimmed });
    persistCustomInstructionCache(trimmed, fbUser.uid);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

export async function saveCustomAvatarToCloud(avatarDataUrl: string | null): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser) return;
  if (avatarDataUrl !== null && !isValidAvatarDataUrl(avatarDataUrl)) {
    throw new Error('Profile photo is too large or in an unsupported format.');
  }
  if (!fbUser.emailVerified) {
    persistCustomAvatarCache(avatarDataUrl, fbUser.uid);
    return;
  }

  await ensureUserProfileDoc(fbUser);

  const userPath = `users/${fbUser.uid}`;
  const userRef = doc(db, 'users', fbUser.uid);
  const nextAvatar = avatarDataUrl ?? '';

  try {
    await updateDoc(userRef, {
      customAvatar: nextAvatar,
      updatedAt: serverTimestamp(),
    });
    patchCachedUserProfileFields(fbUser.uid, { customAvatar: nextAvatar || undefined });
    persistCustomAvatarCache(avatarDataUrl, fbUser.uid);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

export async function getSession(): Promise<AuthSession | null> {
  await auth.authStateReady();
  const fbUser = auth.currentUser;
  return fbUser ? { user: mapFirebaseUser(fbUser) } : null;
}

export async function getCurrentUserIdToken(): Promise<string | null> {
  try {
    await auth.authStateReady();
    const fbUser = auth.currentUser;
    if (!fbUser) return null;
    return await fbUser.getIdToken();
  } catch {
    return null;
  }
}

export async function signInWithGoogle(): Promise<AuthSession> {
  const result = await signInWithPopup(auth, googleProvider);
  await ensureUserProfileDoc(result.user).catch((err) => {
    console.warn('Could not sync user profile document on sign-in:', err);
  });
  return { user: mapFirebaseUser(result.user) };
}

export async function switchGoogleAccount(): Promise<AuthSession> {
  const previousUid = auth.currentUser?.uid;
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const result = await signInWithPopup(auth, provider);
  if (previousUid && result.user.uid !== previousUid && lastObservedUid !== result.user.uid) {
    clearAccountLocalState(previousUid);
    lastObservedUid = result.user.uid;
  }
  await ensureUserProfileDoc(result.user).catch((err) => {
    console.warn('Could not sync user profile document on account switch:', err);
  });
  return { user: mapFirebaseUser(result.user) };
}

export async function signOut(): Promise<void> {
  const uid = auth.currentUser?.uid;
  await firebaseSignOut(auth);
  lastObservedUid = null;
  clearAccountLocalState(uid);
}

export function onAuthStateChange(callback: AuthListener): () => void {
  return onAuthStateChanged(auth, (fbUser) => {
    if (fbUser) {
      if (lastObservedUid && lastObservedUid !== fbUser.uid) {
        clearAccountLocalState(lastObservedUid);
      }
      lastObservedUid = fbUser.uid;
      ensureUserProfileDoc(fbUser).catch((err) => {
        console.warn('Could not sync user profile document:', err);
      });
      callback('SIGNED_IN', { user: mapFirebaseUser(fbUser) });
    } else {
      lastObservedUid = null;
      callback('SIGNED_OUT', null);
    }
  });
}
