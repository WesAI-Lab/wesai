/**
 * Pure, browser-independent helpers for artifact versioning keys and numbers.
 */
export function computeArtifactKey(input: {
  id: string;
  sessionId?: string;
  messageId?: string;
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

