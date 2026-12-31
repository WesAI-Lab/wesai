export interface ArtifactManifestFile {
  path: string;
  content: string;
  language: string;
}

export interface ArtifactManifest {
  entry: string;
  files: ArtifactManifestFile[];
}

const SCRIPT_EXTS = new Set(['tsx', 'ts', 'jsx', 'js', 'mjs', 'cjs']);
const RESOLVE_EXTS = ['.tsx', '.ts', '.jsx', '.js', '.mjs', '.json'];

export function normalizeManifestPath(rawPath: string): string | null {
  if (typeof rawPath !== 'string') return null;
  let cleaned = rawPath.trim().replace(/\\/g, '/');
  cleaned = cleaned.replace(/^\.\/+/, '').replace(/^\/+/, '');
  if (!cleaned) return null;

  const segments: string[] = [];
  for (const part of cleaned.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') return null;
    segments.push(part);
  }
  return segments.length > 0 ? segments.join('/') : null;
}

export function inferLanguageFromPath(filePath: string): string {
  const lower = filePath.toLowerCase();
  const dot = lower.lastIndexOf('.');
  const ext = dot >= 0 ? lower.slice(dot + 1) : '';
  switch (ext) {
    case 'tsx':
      return 'tsx';
    case 'ts':
    case 'mts':
    case 'cts':
      return 'ts';
    case 'jsx':
      return 'jsx';
    case 'js':
    case 'mjs':
    case 'cjs':
      return 'js';
    case 'css':
      return 'css';
    case 'json':
      return 'json';
    case 'html':
    case 'htm':
      return 'html';
    case 'svg':
      return 'svg';
    case 'md':
    case 'markdown':
      return 'markdown';
    default:
      return 'text';
  }
}

export function isManifestLanguageOrName(language?: string | null, fileName?: string | null): boolean {
  const lang = (language || '').trim().toLowerCase();
  const name = (fileName || '').trim().toLowerCase();
  if (lang === 'manifest' || lang === 'wesai-manifest') return true;
  if (name.endsWith('.manifest.json') || name === 'manifest.json' || name === 'app.manifest.json') {
    return true;
  }
  return false;
}

export function isScriptManifestFile(filePath: string): boolean {
  const lower = filePath.toLowerCase();
  const dot = lower.lastIndexOf('.');
  const ext = dot >= 0 ? lower.slice(dot + 1) : '';
  return SCRIPT_EXTS.has(ext);
}

export function isTypeScriptManifestFile(filePath: string): boolean {
  const lower = filePath.toLowerCase();
  return lower.endsWith('.ts') || lower.endsWith('.tsx') || lower.endsWith('.mts') || lower.endsWith('.cts');
}

function pickDefaultEntry(files: ArtifactManifestFile[], requestedEntry?: unknown): string {
  const paths = new Set(files.map((f) => f.path));

  if (typeof requestedEntry === 'string') {
    const normalized = normalizeManifestPath(requestedEntry);
    if (normalized && paths.has(normalized)) return normalized;
  }

  const preferred = [
    'App.tsx',
    'src/App.tsx',
    'App.jsx',
    'src/App.jsx',
    'main.tsx',
    'src/main.tsx',
    'index.tsx',
    'src/index.tsx',
    'main.jsx',
    'src/main.jsx',
    'index.jsx',
    'src/index.jsx',
  ];

  for (const candidate of preferred) {
    if (paths.has(candidate)) return candidate;
  }

  const firstJsx = files.find((f) => /\.(tsx|jsx)$/i.test(f.path));
  if (firstJsx) return firstJsx.path;

  const firstScript = files.find((f) => isScriptManifestFile(f.path));
  return firstScript ? firstScript.path : files[0].path;
}

/**
 * Parses a plain-text multi-file artifact manifest JSON into a normalized file list.
 * Supports either:
 *   { "entry"?: "App.tsx", "files": [{ "path": "App.tsx", "content": "..." }] }
 * or a bare array:
 *   [{ "path": "App.tsx", "content": "..." }]
 */
export function parseArtifactManifest(
  code: string,
  language?: string | null,
  fileName?: string | null
): ArtifactManifest | null {
  const trimmed = (code || '').trim();
  if (!trimmed || (trimmed[0] !== '{' && trimmed[0] !== '[')) return null;

  const lang = (language || '').trim().toLowerCase();
  const isCandidate =
    isManifestLanguageOrName(language, fileName) ||
    lang === 'json' ||
    !lang;
  if (!isCandidate) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return null;
  }

  let rawFiles: unknown;
  let requestedEntry: unknown;

  if (Array.isArray(parsed)) {
    rawFiles = parsed;
  } else if (parsed && typeof parsed === 'object' && Array.isArray((parsed as { files?: unknown }).files)) {
    rawFiles = (parsed as { files: unknown[] }).files;
    requestedEntry = (parsed as { entry?: unknown }).entry;
  } else {
    return null;
  }

  const byPath = new Map<string, ArtifactManifestFile>();
  for (const item of rawFiles as unknown[]) {
    if (!item || typeof item !== 'object') return null;
    const record = item as { path?: unknown; content?: unknown; language?: unknown };
    if (typeof record.path !== 'string' || typeof record.content !== 'string') {
      return null;
    }
    const normalizedPath = normalizeManifestPath(record.path);
    if (!normalizedPath) return null;
    const inferredLang =
      typeof record.language === 'string' && record.language.trim()
        ? record.language.trim().toLowerCase()
        : inferLanguageFromPath(normalizedPath);
    byPath.set(normalizedPath, {
      path: normalizedPath,
      content: record.content,
      language: inferredLang,
    });
  }

  const files = Array.from(byPath.values());
  if (files.length === 0) return null;

  // Avoid misclassifying generic JSON arrays of { path, content } docs unless at least one web/code file is present
  const hasAppFile =
    isManifestLanguageOrName(language, fileName) ||
    files.some((f) => isScriptManifestFile(f.path) || f.path.toLowerCase().endsWith('.css'));
  if (!hasAppFile) return null;

  return {
    entry: pickDefaultEntry(files, requestedEntry),
    files,
  };
}

export function isArtifactManifest(
  code: string,
  language?: string | null,
  fileName?: string | null
): boolean {
  return parseArtifactManifest(code, language, fileName) !== null;
}

/**
 * Resolves a relative specifier from one manifest file to another normalized path
 * inside the virtual file map (supporting extensionless imports and /index.* files).
 */
export function resolveRelativeModulePath(
  fromPath: string,
  specifier: string,
  availablePaths: Set<string>
): string | null {
  const fromDir = fromPath.includes('/') ? fromPath.slice(0, fromPath.lastIndexOf('/')) : '';
  const combined = specifier.startsWith('/')
    ? specifier.slice(1)
    : fromDir
      ? `${fromDir}/${specifier}`
      : specifier;

  const segments: string[] = [];
  for (const part of combined.replace(/\\/g, '/').split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (segments.length === 0) return null;
      segments.pop();
    } else {
      segments.push(part);
    }
  }

  const base = segments.join('/');
  if (!base) return null;

  if (availablePaths.has(base)) return base;

  for (const ext of RESOLVE_EXTS) {
    if (availablePaths.has(`${base}${ext}`)) return `${base}${ext}`;
  }
  for (const ext of RESOLVE_EXTS) {
    if (availablePaths.has(`${base}/index${ext}`)) return `${base}/index${ext}`;
  }

  return null;
}

export function updateManifestFileContent(
  manifest: ArtifactManifest,
  filePath: string,
  nextContent: string
): ArtifactManifest {
  const normalized = normalizeManifestPath(filePath);
  if (!normalized) return manifest;
  return {
    entry: manifest.entry,
    files: manifest.files.map((file) =>
      file.path === normalized ? { ...file, content: nextContent } : file
    ),
  };
}

export function setManifestEntry(
  manifest: ArtifactManifest,
  entryPath: string
): ArtifactManifest {
  const normalized = normalizeManifestPath(entryPath);
  if (!normalized || !manifest.files.some((f) => f.path === normalized)) {
    return manifest;
  }
  return {
    entry: normalized,
    files: manifest.files,
  };
}

export function createManifestStarterContent(filePath: string): string {
  const normalized = normalizeManifestPath(filePath) || filePath;
  const lower = normalized.toLowerCase();
  if (lower.endsWith('.css')) {
    return '/* Custom styles */\n';
  }
  if (lower.endsWith('.json')) {
    return '{}\n';
  }
  if (lower.endsWith('.tsx') || lower.endsWith('.jsx')) {
    const fileBase = normalized.split('/').pop()?.replace(/\.[^.]+$/, '') || 'Component';
    const pascal =
      fileBase
        .replace(/[^a-zA-Z0-9]+/g, ' ')
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join('') || 'Component';
    const safeName = /^[A-Za-z_$]/.test(pascal) ? pascal : `Component${pascal}`;
    return `import React from 'react';\n\nexport function ${safeName}() {\n  return null;\n}\n\nexport default ${safeName};\n`;
  }
  if (
    lower.endsWith('.ts') ||
    lower.endsWith('.mts') ||
    lower.endsWith('.cts') ||
    lower.endsWith('.js') ||
    lower.endsWith('.mjs') ||
    lower.endsWith('.cjs')
  ) {
    return 'export {};\n';
  }
  return '';
}

export function addManifestFile(
  manifest: ArtifactManifest,
  rawPath: string,
  initialContent = ''
): { manifest: ArtifactManifest; addedPath: string } | null {
  const normalized = normalizeManifestPath(rawPath);
  if (!normalized) return null;
  if (manifest.files.some((f) => f.path === normalized)) return null;
  const language = inferLanguageFromPath(normalized);
  return {
    addedPath: normalized,
    manifest: {
      entry: manifest.entry,
      files: [
        ...manifest.files,
        { path: normalized, content: initialContent, language },
      ],
    },
  };
}

export function renameManifestFile(
  manifest: ArtifactManifest,
  oldPath: string,
  nextRawPath: string
): { manifest: ArtifactManifest; renamedPath: string } | null {
  const normalizedOld = normalizeManifestPath(oldPath);
  const normalizedNext = normalizeManifestPath(nextRawPath);
  if (!normalizedOld || !normalizedNext) return null;
  if (!manifest.files.some((f) => f.path === normalizedOld)) return null;
  if (normalizedOld !== normalizedNext && manifest.files.some((f) => f.path === normalizedNext)) {
    return null;
  }
  const nextLanguage = inferLanguageFromPath(normalizedNext);
  return {
    renamedPath: normalizedNext,
    manifest: {
      entry: manifest.entry === normalizedOld ? normalizedNext : manifest.entry,
      files: manifest.files.map((file) =>
        file.path === normalizedOld
          ? { ...file, path: normalizedNext, language: nextLanguage }
          : file
      ),
    },
  };
}

export function removeManifestFile(
  manifest: ArtifactManifest,
  filePath: string
): ArtifactManifest | null {
  if (manifest.files.length <= 1) return null;
  const normalized = normalizeManifestPath(filePath);
  if (!normalized) return null;
  const nextFiles = manifest.files.filter((f) => f.path !== normalized);
  if (nextFiles.length === manifest.files.length || nextFiles.length === 0) return null;
  const nextEntry =
    manifest.entry === normalized
      ? pickDefaultEntry(nextFiles)
      : manifest.entry;
  return {
    entry: nextEntry,
    files: nextFiles,
  };
}

export function serializeArtifactManifest(manifest: ArtifactManifest): string {
  return JSON.stringify(
    {
      entry: manifest.entry,
      files: manifest.files.map((file) => ({
        path: file.path,
        content: file.content,
      })),
    },
    null,
    2
  );
}

