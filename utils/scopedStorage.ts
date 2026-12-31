export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const SCOPED_STORAGE_KEYS = {
  customInstruction: 'wesai_custom_instruction',
  sessions: 'wesai_sessions_cache',
  userAvatar: 'wesai_user_avatar',
  memories: 'wesai_memories_cache',
  memoryEnabled: 'wesai_memory_enabled',
  memoryAutoExtract: 'wesai_memory_auto_extract',
  memorySummary: 'wesai_memory_summary',
  customSkills: 'wesai_custom_skills_cache',
  defaultSkill: 'wesai_default_skill_id',
  projects: 'wesai_projects_cache',
  activeProjectFilter: 'wesai_active_project_filter',
  workspaceRecallEnabled: 'wesai_workspace_recall_enabled',
} as const;

export function normalizeStorageUid(uid?: string | null): string | null {
  if (typeof uid !== 'string') return null;
  const trimmed = uid.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function buildScopedStorageKey(baseKey: string, uid?: string | null): string | null {
  const cleanUid = normalizeStorageUid(uid);
  return cleanUid ? `${baseKey}_${cleanUid}` : null;
}

export function readScopedStorageItem(
  storage: StorageLike | null | undefined,
  baseKey: string,
  uid?: string | null
): string | null {
  if (!storage) return null;
  const scopedKey = buildScopedStorageKey(baseKey, uid);
  if (!scopedKey) return null;
  try {
    return storage.getItem(scopedKey);
  } catch {
    return null;
  }
}

export function writeScopedStorageItem(
  storage: StorageLike | null | undefined,
  baseKey: string,
  uid: string | null | undefined,
  value: string
): boolean {
  if (!storage) return false;
  const scopedKey = buildScopedStorageKey(baseKey, uid);
  if (!scopedKey) return false;
  try {
    storage.setItem(scopedKey, value);
    return true;
  } catch {
    return false;
  }
}

export function removeScopedStorageItem(
  storage: StorageLike | null | undefined,
  baseKey: string,
  uid?: string | null,
  options?: { removeLegacyUnscoped?: boolean }
): void {
  if (!storage) return;
  const scopedKey = buildScopedStorageKey(baseKey, uid);
  try {
    if (scopedKey) {
      storage.removeItem(scopedKey);
    }
    if (options?.removeLegacyUnscoped) {
      storage.removeItem(baseKey);
    }
  } catch {
    // Ignore storage removal errors
  }
}

export function clearAllAccountScopedStorage(
  storage: StorageLike | null | undefined,
  uid?: string | null
): void {
  if (!storage) return;
  for (const baseKey of Object.values(SCOPED_STORAGE_KEYS)) {
    removeScopedStorageItem(storage, baseKey, uid, { removeLegacyUnscoped: true });
  }
}
