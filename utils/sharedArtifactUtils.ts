export type ShareableArtifactKind = 'html' | 'svg' | 'markdown' | 'csv' | 'code';

export const SHAREABLE_ARTIFACT_KINDS: readonly ShareableArtifactKind[] = [
  'html',
  'svg',
  'markdown',
  'csv',
  'code',
] as const;

export const SHARED_ARTIFACT_ID_REGEX = /^[a-zA-Z0-9_\-]+$/;
export const MAX_SHARED_TITLE_LEN = 160;
export const MAX_SHARED_FILE_NAME_LEN = 160;
export const MAX_SHARED_LANGUAGE_LEN = 32;
export const MAX_SHARED_CONTENT_LEN = 100_000;

export function isValidShareId(id: string): boolean {
  return (
    typeof id === 'string' &&
    id.length >= 1 &&
    id.length <= 128 &&
    SHARED_ARTIFACT_ID_REGEX.test(id)
  );
}

export function isShareableArtifactKind(kind: unknown): kind is ShareableArtifactKind {
  return (
    typeof kind === 'string' &&
    (SHAREABLE_ARTIFACT_KINDS as readonly string[]).includes(kind)
  );
}

export function parseShareIdFromPathname(pathname: string): string | null {
  if (typeof pathname !== 'string') return null;
  const normalized = pathname.replace(/\/+$/, '');
  const match = normalized.match(/^\/share\/([^/]+)$/);
  if (!match) return null;
  const candidate = match[1].trim();
  return isValidShareId(candidate) ? candidate : null;
}

export function buildShareUrl(origin: string, shareId: string): string {
  const cleanOrigin = (origin || '').replace(/\/+$/, '');
  if (!isValidShareId(shareId)) {
    throw new Error('Invalid share link identifier.');
  }
  return `${cleanOrigin}/share/${encodeURIComponent(shareId)}`;
}

export interface SanitizedSharedArtifactInput {
  title: string;
  kind: ShareableArtifactKind;
  language: string;
  fileName?: string;
  content: string;
}

export function sanitizeSharedArtifactInput(raw: {
  title?: string;
  kind?: string;
  language?: string;
  fileName?: string;
  content?: string;
}): SanitizedSharedArtifactInput {
  if (!isShareableArtifactKind(raw.kind)) {
    throw new Error('Only HTML, SVG, Markdown, CSV, and code artifacts can be shared.');
  }

  const content = typeof raw.content === 'string' ? raw.content : '';
  if (!content.trim()) {
    throw new Error('Cannot share an empty artifact.');
  }
  if (content.length > MAX_SHARED_CONTENT_LEN) {
    throw new Error(
      `Artifact content exceeds the ${Math.round(MAX_SHARED_CONTENT_LEN / 1000)}KB sharing limit.`
    );
  }

  const title = (typeof raw.title === 'string' ? raw.title : '')
    .trim()
    .slice(0, MAX_SHARED_TITLE_LEN) || 'Shared Artifact';
  const language = (typeof raw.language === 'string' ? raw.language : '')
    .trim()
    .slice(0, MAX_SHARED_LANGUAGE_LEN) || raw.kind;
  const trimmedFileName = (typeof raw.fileName === 'string' ? raw.fileName : '')
    .trim()
    .slice(0, MAX_SHARED_FILE_NAME_LEN);

  return {
    title,
    kind: raw.kind,
    language,
    ...(trimmedFileName ? { fileName: trimmedFileName } : {}),
    content,
  };
}
