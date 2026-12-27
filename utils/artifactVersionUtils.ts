/**
 * Pure, browser-independent helpers for artifact versioning keys and numbers.
 */
export function computeArtifactKey(input: {
  id: string;
  sessionId?: string;
  fileName?: string | null;
  title: string;
}): string {
  const raw = `${input.sessionId || 'workspace'}__${input.fileName || input.title || input.id}`;
  // Simple FNV-1a 32-bit hash for collision resistance even when sanitized prefix matches
  let hash = 2166136261;
  for (let i = 0; i < raw.length; i++) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hashHex = (hash >>> 0).toString(16).padStart(8, '0');
  const slug = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72);
  return `art_${slug || 'html'}_${hashHex}`;
}

export function getNextVersionNumber(versions: Array<{ versionNumber: number }>): number {
  if (!versions.length) return 1;
  let max = 0;
  for (const v of versions) {
    if (Number.isFinite(v.versionNumber) && v.versionNumber > max) {
      max = Math.floor(v.versionNumber);
    }
  }
  return max + 1;
}
