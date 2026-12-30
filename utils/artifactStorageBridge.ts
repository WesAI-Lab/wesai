/**
 * Parent-side per-artifact persistence bridge.
 * Allows sandboxed preview iframes (without `allow-same-origin`) to persist their own
 * app data (e.g., checked tasks, filters, drafts) in a strictly isolated parent bucket
 * keyed by `artifactKey`, surviving code edits, version restores, and page reloads.
 */

const STORAGE_PREFIX = 'wesai_artifact_data:';
const MAX_KEYS = 100;
const MAX_KEY_LENGTH = 160;
const MAX_VALUE_LENGTH = 32_000;
const MAX_TOTAL_BYTES = 200_000;

export type ArtifactStorageSnapshot = Record<string, string>;

export type ArtifactStorageBridgeMessage =
  | { type: 'WESAI_STORAGE_SET'; key: string; value: string }
  | { type: 'WESAI_STORAGE_REMOVE'; key: string }
  | { type: 'WESAI_STORAGE_CLEAR' };

function storageKeyForArtifact(artifactKey: string): string {
  const safe = artifactKey.trim().replace(/[^a-zA-Z0-9_:.-]/g, '_').slice(0, 120);
  return `${STORAGE_PREFIX}${safe}`;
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
  backend: Storage | null = typeof window !== 'undefined' ? window.localStorage : null
): ArtifactStorageSnapshot {
  if (!artifactKey || !backend) return {};
  try {
    const raw = backend.getItem(storageKeyForArtifact(artifactKey));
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
  backend: Storage | null = typeof window !== 'undefined' ? window.localStorage : null
): boolean {
  if (!artifactKey || !backend) return false;
  const bucketKey = storageKeyForArtifact(artifactKey);

  try {
    if (message.type === 'WESAI_STORAGE_CLEAR') {
      backend.removeItem(bucketKey);
      return true;
    }

    const current = readArtifactStorageSnapshot(artifactKey, backend);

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
  backend: Storage | null = typeof window !== 'undefined' ? window.localStorage : null
): void {
  if (!artifactKey || !backend) return;
  try {
    backend.removeItem(storageKeyForArtifact(artifactKey));
  } catch {
    // Ignore storage errors
  }
}

export function hasArtifactStorageData(
  artifactKey?: string | null,
  backend: Storage | null = typeof window !== 'undefined' ? window.localStorage : null
): boolean {
  return Object.keys(readArtifactStorageSnapshot(artifactKey, backend)).length > 0;
}

/**
 * Generates an inline script snippet that seeds the iframe's localStorage shim
 * synchronously before user code executes, avoiding async hydration flashes.
 */
export function buildStorageSeedScript(snapshot: ArtifactStorageSnapshot): string {
  const safeJson = JSON.stringify(snapshot || {}).replace(/</g, '\\u003c').replace(/<\/(script)/gi, '<\\/$1');
  return `<script>window.__WESAI_STORAGE_SEED__ = ${safeJson}; window.__WESAI_STORAGE_BRIDGED__ = true;</script>`;
}
