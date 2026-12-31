/**
 * Parent-side per-artifact persistence bridge.
 * Allows sandboxed preview iframes (without `allow-same-origin`) to persist their own
 * app data (e.g., checked tasks, filters, drafts) in an account-scoped parent bucket
 * keyed by `(userId, artifactKey)`, surviving code edits, version restores, and page reloads.
 */

const STORAGE_PREFIX = 'wesai_artifact_data:';
const GUEST_SCOPE = 'guest';
const MAX_KEYS = 100;
const MAX_KEY_LENGTH = 160;
const MAX_VALUE_LENGTH = 32_000;
const MAX_TOTAL_BYTES = 200_000;

export type ArtifactStorageSnapshot = Record<string, string>;

export type ArtifactStorageBridgeMessage =
  | { type: 'WESAI_STORAGE_SET'; key: string; value: string }
  | { type: 'WESAI_STORAGE_REMOVE'; key: string }
  | { type: 'WESAI_STORAGE_CLEAR' };

export interface ArtifactStorageOptions {
  backend?: Storage | null;
  userId?: string | null;
}

function defaultBackend(): Storage | null {
  return typeof window !== 'undefined' ? window.localStorage : null;
}

function resolveOptions(
  backendOrOptions?: Storage | null | ArtifactStorageOptions
): { backend: Storage | null; userId: string | null } {
  if (backendOrOptions === null) {
    return { backend: null, userId: null };
  }
  if (backendOrOptions === undefined) {
    return { backend: defaultBackend(), userId: null };
  }
  // Duck-type Storage vs ArtifactStorageOptions
  if (typeof (backendOrOptions as Storage).getItem === 'function') {
    return { backend: backendOrOptions as Storage, userId: null };
  }
  const opts = backendOrOptions as ArtifactStorageOptions;
  return {
    backend: opts.backend === undefined ? defaultBackend() : opts.backend,
    userId: typeof opts.userId === 'string' && opts.userId.trim() ? opts.userId.trim() : null,
  };
}

function sanitizeScopeSegment(userId?: string | null): string {
  if (!userId || !userId.trim()) return GUEST_SCOPE;
  return userId.trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || GUEST_SCOPE;
}

export function buildArtifactStorageBucketKey(
  artifactKey: string,
  userId?: string | null
): string {
  const scope = sanitizeScopeSegment(userId);
  const safe = artifactKey.trim().replace(/[^a-zA-Z0-9_.-]/g, '_').slice(0, 120);
  return `${STORAGE_PREFIX}${scope}:${safe}`;
}

export function isValidStorageBridgeMessage(raw: unknown): raw is ArtifactStorageBridgeMessage {
  if (!raw || typeof raw !== 'object') return false;
  const data = raw as Record<string, unknown>;
  if (data.type === 'WESAI_STORAGE_CLEAR') return true;
  if (data.type === 'WESAI_STORAGE_REMOVE') {
    return typeof data.key === 'string' && data.key.length > 0 && data.key.length <= MAX_KEY_LENGTH;
  }
  if (data.type === 'WESAI_STORAGE_SET') {
    return (
      typeof data.key === 'string' &&
      data.key.length > 0 &&
      data.key.length <= MAX_KEY_LENGTH &&
      typeof data.value === 'string' &&
      data.value.length <= MAX_VALUE_LENGTH
    );
  }
  return false;
}

export function readArtifactStorageSnapshot(
  artifactKey?: string | null,
  backendOrOptions?: Storage | null | ArtifactStorageOptions
): ArtifactStorageSnapshot {
  const { backend, userId } = resolveOptions(backendOrOptions);
  if (!artifactKey || !backend) return {};
  try {
    const raw = backend.getItem(buildArtifactStorageBucketKey(artifactKey, userId));
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: ArtifactStorageSnapshot = {};
    let count = 0;
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (count >= MAX_KEYS) break;
      if (
        typeof k === 'string' &&
        k.length > 0 &&
        k.length <= MAX_KEY_LENGTH &&
        typeof v === 'string' &&
        v.length <= MAX_VALUE_LENGTH
      ) {
        out[k] = v;
        count += 1;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function applyArtifactStorageMutation(
  artifactKey: string,
  message: ArtifactStorageBridgeMessage,
  backendOrOptions?: Storage | null | ArtifactStorageOptions
): boolean {
  const { backend, userId } = resolveOptions(backendOrOptions);
  if (!artifactKey || !backend) return false;
  const bucketKey = buildArtifactStorageBucketKey(artifactKey, userId);

  try {
    if (message.type === 'WESAI_STORAGE_CLEAR') {
      backend.removeItem(bucketKey);
      return true;
    }

    const current = readArtifactStorageSnapshot(artifactKey, { backend, userId });

    if (message.type === 'WESAI_STORAGE_REMOVE') {
      if (!Object.prototype.hasOwnProperty.call(current, message.key)) return false;
      delete current[message.key];
      if (Object.keys(current).length === 0) {
        backend.removeItem(bucketKey);
      } else {
        backend.setItem(bucketKey, JSON.stringify(current));
      }
      return true;
    }

    // WESAI_STORAGE_SET
    if (!Object.prototype.hasOwnProperty.call(current, message.key) && Object.keys(current).length >= MAX_KEYS) {
      return false;
    }
    current[message.key] = message.value;
    const serialized = JSON.stringify(current);
    if (serialized.length > MAX_TOTAL_BYTES) {
      return false;
    }
    backend.setItem(bucketKey, serialized);
    return true;
  } catch {
    return false;
  }
}

export function clearArtifactStorage(
  artifactKey?: string | null,
  backendOrOptions?: Storage | null | ArtifactStorageOptions
): void {
  const { backend, userId } = resolveOptions(backendOrOptions);
  if (!artifactKey || !backend) return;
  try {
    backend.removeItem(buildArtifactStorageBucketKey(artifactKey, userId));
  } catch {
    // Ignore storage errors
  }
}

export function hasArtifactStorageData(
  artifactKey?: string | null,
  backendOrOptions?: Storage | null | ArtifactStorageOptions
): boolean {
  return Object.keys(readArtifactStorageSnapshot(artifactKey, backendOrOptions)).length > 0;
}

/**
 * Generates an inline script snippet that seeds the iframe's localStorage shim
 * synchronously before user code executes, avoiding async hydration flashes.
 */
export function buildStorageSeedScript(snapshot: ArtifactStorageSnapshot): string {
  const safeJson = JSON.stringify(snapshot || {}).replace(/</g, '\\u003c').replace(/<\/(script)/gi, '<\\/$1');
  return `<script>window.__WESAI_STORAGE_SEED__ = ${safeJson}; window.__WESAI_STORAGE_BRIDGED__ = true;</script>`;
}
