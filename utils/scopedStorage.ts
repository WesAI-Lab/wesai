export interface StorageLike {
  length?: number;
  key?(index: number): string | null;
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
  userTemplates: 'wesai_user_templates',
  starredTemplates: 'wesai_starred_templates',
  forkedTemplates: 'wesai_forked_templates',
  templatesFavorites: 'wesai_templates_favorites_v1',
  artifactsFavorites: 'wesai_artifacts_favorites_v1',
  pinnedSkills: 'wesai_pinned_skills_v1',
  privateArtifacts: 'wesai_private_artifacts_cache',
  backgroundJobs: 'wesai_background_jobs',
  sidebarPrefs: 'wesai_sidebar_prefs_v2',
} as const;

/**
 * Dynamic uid-prefixed keys that store multiple sub-entries per user (e.g. per-artifact).
 */
export const ACCOUNT_SCOPED_DYNAMIC_PREFIXES = [
  'wesai_artifact_versions_',
  'wesai_shared_artifact_',
] as const;

/**
 * Legacy or shared non-uid-suffixed account cache keys cleared when signing out.
 * Intentionally excludes device UI prefs (theme, accent palette, tour, model selection).
 */
export const LEGACY_ACCOUNT_CACHE_KEYS = [
  'wesai_public_templates_cache',
] as const;

const ARTIFACT_DATA_PREFIX = 'wesai_artifact_data:';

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

function collectStorageKeys(storage: StorageLike): string[] {
  if (typeof storage.length !== 'number' || typeof storage.key !== 'function') {
    return [];
  }
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    try {
      const k = storage.key(i);
      if (typeof k === 'string' && k.length > 0) {
        keys.push(k);
      }
    } catch {
      // Ignore iteration errors on broken storage proxies
    }
  }
  return keys;
}

function sanitizeBridgeUidSegment(uid: string): string {
  return uid.trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
}

/**
 * Removes all account-scoped localStorage entries for the given uid (or legacy unscoped keys).
 * Preserves entries belonging to other uids as well as device-wide UI preferences
 * (theme, accent palette, onboarding tour, local game high scores).
 */
export function clearAllAccountScopedStorage(
  storage: StorageLike | null | undefined,
  uid?: string | null
): void {
  if (!storage) return;
  const cleanUid = normalizeStorageUid(uid);

  for (const baseKey of Object.values(SCOPED_STORAGE_KEYS)) {
    removeScopedStorageItem(storage, baseKey, cleanUid, { removeLegacyUnscoped: true });
  }

  // Keys using colon separator for uid scoping (sandbox AI enabled toggle)
  if (cleanUid) {
    try {
      storage.removeItem(`wesai_ai_enabled:${cleanUid}`);
    } catch {
      // Ignore
    }
  }

  for (const legacyKey of LEGACY_ACCOUNT_CACHE_KEYS) {
    try {
      storage.removeItem(legacyKey);
    } catch {
      // Ignore
    }
  }

  // Sweep dynamic prefix buckets when storage supports key enumeration
  const allKeys = collectStorageKeys(storage);
  if (allKeys.length === 0) return;

  const userDynamicPrefixes = cleanUid
    ? ACCOUNT_SCOPED_DYNAMIC_PREFIXES.map((prefix) => `${prefix}${cleanUid}_`)
    : [];
  const userBridgePrefix = cleanUid
    ? `${ARTIFACT_DATA_PREFIX}${sanitizeBridgeUidSegment(cleanUid)}:`
    : null;

  for (const key of allKeys) {
    const matchesDynamic =
      userDynamicPrefixes.some((prefix) => key.startsWith(prefix)) ||
      (userBridgePrefix !== null && key.startsWith(userBridgePrefix));

    // Clean legacy unscoped artifact bridge data (`wesai_artifact_data:<artifactKey>` where `<artifactKey>`
    // contains no uid namespace separator, i.e. not `guest:` and not `<uid>:`).
    let isLegacyUnscopedBridge = false;
    if (key.startsWith(ARTIFACT_DATA_PREFIX)) {
      const rest = key.slice(ARTIFACT_DATA_PREFIX.length);
      if (!rest.includes(':')) {
        isLegacyUnscopedBridge = true;
      }
    }

    if (matchesDynamic || isLegacyUnscopedBridge) {
      try {
        storage.removeItem(key);
      } catch {
        // Ignore removal error
      }
    }
  }
}
