import type { ArtifactKind } from '../contexts/ArtifactContext';

export const MAX_ARTIFACT_FILENAME_LEN = 160;
export const MAX_ARTIFACT_EXTENSION_LEN = 16;

export interface ExtensionMeta {
  ext: string;
  label: string;
  language: string;
  kind: Exclude<ArtifactKind, 'pdf'>;
  mimeType: string;
}

export const COMMON_ARTIFACT_EXTENSIONS: readonly ExtensionMeta[] = [
  { ext: 'html', label: 'HTML (.html)', language: 'html', kind: 'html', mimeType: 'text/html;charset=utf-8;' },
  { ext: 'md', label: 'Markdown (.md)', language: 'markdown', kind: 'markdown', mimeType: 'text/markdown;charset=utf-8;' },
  { ext: 'txt', label: 'Text (.txt)', language: 'text', kind: 'code', mimeType: 'text/plain;charset=utf-8;' },
  { ext: 'svg', label: 'SVG (.svg)', language: 'svg', kind: 'svg', mimeType: 'image/svg+xml;charset=utf-8;' },
  { ext: 'csv', label: 'CSV (.csv)', language: 'csv', kind: 'csv', mimeType: 'text/csv;charset=utf-8;' },
  { ext: 'json', label: 'JSON (.json)', language: 'json', kind: 'code', mimeType: 'application/json;charset=utf-8;' },
  { ext: 'js', label: 'JavaScript (.js)', language: 'javascript', kind: 'code', mimeType: 'text/javascript;charset=utf-8;' },
  { ext: 'jsx', label: 'JSX (.jsx)', language: 'jsx', kind: 'code', mimeType: 'text/javascript;charset=utf-8;' },
  { ext: 'ts', label: 'TypeScript (.ts)', language: 'typescript', kind: 'code', mimeType: 'text/plain;charset=utf-8;' },
  { ext: 'tsx', label: 'TSX (.tsx)', language: 'tsx', kind: 'code', mimeType: 'text/plain;charset=utf-8;' },
  { ext: 'py', label: 'Python (.py)', language: 'python', kind: 'code', mimeType: 'text/x-python;charset=utf-8;' },
  { ext: 'css', label: 'CSS (.css)', language: 'css', kind: 'code', mimeType: 'text/css;charset=utf-8;' },
  { ext: 'sql', label: 'SQL (.sql)', language: 'sql', kind: 'code', mimeType: 'text/plain;charset=utf-8;' },
  { ext: 'xml', label: 'XML (.xml)', language: 'xml', kind: 'code', mimeType: 'text/xml;charset=utf-8;' },
  { ext: 'yaml', label: 'YAML (.yaml)', language: 'yaml', kind: 'code', mimeType: 'text/plain;charset=utf-8;' },
  { ext: 'sh', label: 'Shell (.sh)', language: 'bash', kind: 'code', mimeType: 'text/plain;charset=utf-8;' },
  { ext: 'go', label: 'Go (.go)', language: 'go', kind: 'code', mimeType: 'text/plain;charset=utf-8;' },
  { ext: 'rs', label: 'Rust (.rs)', language: 'rust', kind: 'code', mimeType: 'text/plain;charset=utf-8;' },
  { ext: 'java', label: 'Java (.java)', language: 'java', kind: 'code', mimeType: 'text/plain;charset=utf-8;' },
  { ext: 'c', label: 'C (.c)', language: 'c', kind: 'code', mimeType: 'text/plain;charset=utf-8;' },
  { ext: 'cpp', label: 'C++ (.cpp)', language: 'cpp', kind: 'code', mimeType: 'text/plain;charset=utf-8;' },
  { ext: 'cs', label: 'C# (.cs)', language: 'csharp', kind: 'code', mimeType: 'text/plain;charset=utf-8;' },
  { ext: 'php', label: 'PHP (.php)', language: 'php', kind: 'code', mimeType: 'text/plain;charset=utf-8;' },
  { ext: 'rb', label: 'Ruby (.rb)', language: 'ruby', kind: 'code', mimeType: 'text/plain;charset=utf-8;' },
  { ext: 'swift', label: 'Swift (.swift)', language: 'swift', kind: 'code', mimeType: 'text/plain;charset=utf-8;' },
];

const EXT_ALIAS_MAP: Record<string, string> = {
  htm: 'html',
  markdown: 'md',
  yml: 'yaml',
  bash: 'sh',
  shell: 'sh',
  zsh: 'sh',
  mjs: 'js',
  cjs: 'js',
  mts: 'ts',
  cts: 'ts',
};

const EXT_META_BY_EXT = new Map<string, ExtensionMeta>(
  COMMON_ARTIFACT_EXTENSIONS.map((item) => [item.ext, item])
);

export function normalizeExtension(rawExt: string): string {
  const cleaned = String(rawExt || '')
    .trim()
    .toLowerCase()
    .replace(/^\.+/, '')
    .replace(/[^a-z0-9]/g, '')
    .slice(0, MAX_ARTIFACT_EXTENSION_LEN);
  return cleaned;
}

export function getExtensionMeta(rawExt: string): ExtensionMeta | null {
  const normalized = normalizeExtension(rawExt);
  if (!normalized) return null;
  const canonical = EXT_ALIAS_MAP[normalized] || normalized;
  return EXT_META_BY_EXT.get(canonical) ?? null;
}

export function defaultExtensionForArtifact(kind: ArtifactKind, language?: string): string {
  if (kind === 'pdf') return 'pdf';
  if (kind === 'html') return 'html';
  if (kind === 'svg') return 'svg';
  if (kind === 'csv') return 'csv';
  if (kind === 'markdown') return 'md';

  const lang = String(language || '').toLowerCase().trim();
  const byLang: Record<string, string> = {
    javascript: 'js',
    typescript: 'ts',
    python: 'py',
    html: 'html',
    css: 'css',
    json: 'json',
    sql: 'sql',
    bash: 'sh',
    shell: 'sh',
    markdown: 'md',
    rust: 'rs',
    go: 'go',
    jsx: 'jsx',
    tsx: 'tsx',
    yaml: 'yaml',
    yml: 'yml',
    svg: 'svg',
    csv: 'csv',
    xml: 'xml',
    java: 'java',
    c: 'c',
    cpp: 'cpp',
    csharp: 'cs',
    php: 'php',
    ruby: 'rb',
    swift: 'swift',
  };
  return byLang[lang] || 'txt';
}

export function sanitizeArtifactBaseName(rawName: string): string {
  const stripped = String(rawName || '')
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^\.+|\.+$/g, '')
    .trim();
  const maxBase = Math.max(1, MAX_ARTIFACT_FILENAME_LEN - MAX_ARTIFACT_EXTENSION_LEN - 1);
  return stripped.slice(0, maxBase).trim();
}

export function splitArtifactFileName(
  fileName: string | null | undefined,
  fallbackTitle: string,
  kind: ArtifactKind,
  language?: string
): { baseName: string; ext: string } {
  const candidate = (fileName || fallbackTitle || '').trim();
  const defaultExt = defaultExtensionForArtifact(kind, language);

  if (!candidate) {
    return { baseName: 'artifact', ext: defaultExt };
  }

  // Only split on the last dot if it looks like a real extension (1-16 alphanumeric chars)
  const lastDot = candidate.lastIndexOf('.');
  if (lastDot > 0 && lastDot < candidate.length - 1) {
    const possibleExt = candidate.slice(lastDot + 1);
    if (/^[a-zA-Z0-9]{1,16}$/.test(possibleExt)) {
      const base = sanitizeArtifactBaseName(candidate.slice(0, lastDot));
      return {
        baseName: base || 'artifact',
        ext: normalizeExtension(possibleExt) || defaultExt,
      };
    }
  }

  const base = sanitizeArtifactBaseName(candidate);
  return { baseName: base || 'artifact', ext: defaultExt };
}

export interface ResolvedArtifactFileInfo {
  ok: true;
  baseName: string;
  ext: string;
  fileName: string;
  title: string;
  language: string;
  kind: Exclude<ArtifactKind, 'pdf'>;
  mimeType: string;
}

export type BuildArtifactFileResult =
  | ResolvedArtifactFileInfo
  | { ok: false; error: string };

export function buildArtifactFileInfo(params: {
  baseName: string;
  ext: string;
  fallbackLanguage?: string;
  fallbackKind?: Exclude<ArtifactKind, 'pdf'>;
}): BuildArtifactFileResult {
  const cleanBase = sanitizeArtifactBaseName(params.baseName);
  if (!cleanBase) {
    return { ok: false, error: 'Enter a valid document name.' };
  }

  const cleanExt = normalizeExtension(params.ext);
  if (!cleanExt) {
    return { ok: false, error: 'Enter a valid file extension (letters or numbers, e.g. md, html, py).' };
  }

  const fileName = `${cleanBase}.${cleanExt}`.slice(0, MAX_ARTIFACT_FILENAME_LEN);
  const meta = getExtensionMeta(cleanExt);
  const language = meta?.language || (params.fallbackLanguage?.trim() ? params.fallbackLanguage.trim().toLowerCase().slice(0, 32) : cleanExt);
  const kind: Exclude<ArtifactKind, 'pdf'> = meta?.kind || params.fallbackKind || 'code';
  const mimeType = meta?.mimeType || 'text/plain;charset=utf-8;';

  return {
    ok: true,
    baseName: cleanBase,
    ext: cleanExt,
    fileName,
    title: fileName,
    language,
    kind,
    mimeType,
  };
}
