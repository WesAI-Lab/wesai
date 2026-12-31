/**
 * Pure, browser-independent helpers for artifact versioning keys and numbers.
 */

/**
 * Computes a deterministic 16-hex-character fingerprint (dual 32-bit FNV-1a)
 * across the entire artifact string so identically prefixed manifests/files
 * still resolve to distinct IDs.
 */
export function hashArtifactContent(content: string): string {
  const str = String(content ?? '');
  let h1 = 2166136261;
  let h2 = 2166136261 ^ 0x9e3779b9;
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 16777619);
    h2 ^= code + (i & 0xff);
    h2 = Math.imul(h2, 16777619);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function computeArtifactKey(input: {
  id: string;
  sessionId?: string;
  messageId?: string;
  fileName?: string | null;
  title: string;
}): string {
  const sessionSegment = input.sessionId || 'workspace';
  const slugLabel = input.fileName || input.title || input.id;
  const slugSource = `${sessionSegment}__${slugLabel}`;
  const hashSource = [
    sessionSegment,
    input.messageId || '',
    input.id || '',
    input.fileName || '',
    input.title || '',
  ].join('__');

  // Simple FNV-1a 32-bit hash for collision resistance across session, message, id, and filename
  let hash = 2166136261;
  for (let i = 0; i < hashSource.length; i++) {
    hash ^= hashSource.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hashHex = (hash >>> 0).toString(16).padStart(8, '0');
  const slug = slugSource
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

/**
 * Normalizes line endings (CRLF/CR -> LF) and strips trailing spaces/tabs per line
 * plus trailing blank lines at the end of the document, while preserving leading
 * indentation and internal content.
 */
export function normalizeVersionContent(content: string): string {
  return String(content ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n+$/g, '');
}

/**
 * Returns true when two artifact content strings represent a meaningful change
 * after ignoring line-ending and trailing-whitespace differences.
 */
export function hasVersionContentChanged(nextContent: string, baselineContent: string): boolean {
  return normalizeVersionContent(nextContent) !== normalizeVersionContent(baselineContent);
}

/**
 * Guards version hydration against legacy key collisions: only accepts a loaded
 * version history when the opened artifact's source content matches at least one
 * saved snapshot in that chain. Mismatched histories return [] so unrelated apps
 * cannot be overwritten.
 */
export function selectMatchedArtifactVersions<T extends { content: string }>(
  versions: readonly T[],
  sourceContent: string
): T[] {
  if (!versions.length || !normalizeVersionContent(sourceContent)) return [];
  const matchesLineage = versions.some(
    (ver) => !hasVersionContentChanged(ver.content, sourceContent)
  );
  return matchesLineage ? [...versions] : [];
}
