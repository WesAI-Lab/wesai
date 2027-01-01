import { normalizeSafeRelativePath } from './workspaceToolProtocol';

export interface ManifestFileEntry {
  path: string;
  content: string;
}

export interface ParsedAppManifest {
  entry: string;
  files: ManifestFileEntry[];
}

export interface ScaffoldPlanEntry {
  relativePath: string;
  content: string;
  generated: boolean;
}

export interface ScaffoldPlan {
  slug: string;
  title: string;
  entry: string;
  files: ScaffoldPlanEntry[];
}

function slugifyAppName(rawTitle: string): string {
  const cleaned = rawTitle
    .trim()
    .toLowerCase()
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || 'react-mini-app';
}

function detectManifestDependencies(files: ReadonlyArray<{ content: string }>): Record<string, string> {
  const deps: Record<string, string> = {
    react: '^19.0.0',
    'react-dom': '^19.0.0',
  };
  const combined = files.map((f) => f.content).join('\n');
  if (/from\s+['"]lucide-react['"]/.test(combined)) {
    deps['lucide-react'] = '^0.480.0';
  }
  if (/from\s+['"]recharts['"]/.test(combined)) {
    deps.recharts = '^2.15.0';
  }
  if (/from\s+['"]clsx['"]/.test(combined)) {
    deps.clsx = '^2.1.1';
  }
  if (/from\s+['"]date-fns['"]/.test(combined)) {
    deps['date-fns'] = '^4.1.0';
  }
  return deps;
}

/**
 * Parses WesAI's multi-file React JSON manifest format (`{ entry, files: [{ path, content }] }`)
 * strictly validating every relative path to block traversal attacks.
 */
export function parseAppManifestJson(rawText: string): ParsedAppManifest | null {
  const trimmed = (rawText || '').trim();
  if (!trimmed || (!trimmed.startsWith('{') && !trimmed.startsWith('['))) {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return null;
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return null;
  }

  const obj = parsed as Record<string, unknown>;
  const rawFiles = Array.isArray(obj.files) ? obj.files : null;
  if (!rawFiles || rawFiles.length === 0) {
    return null;
  }

  const files: ManifestFileEntry[] = [];
  const seen = new Set<string>();
  for (const item of rawFiles) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const rawPath = typeof rec.path === 'string' ? rec.path : '';
    const safePath = normalizeSafeRelativePath(rawPath);
    if (!safePath || safePath === '.') continue;
    const content = typeof rec.content === 'string' ? rec.content : null;
    if (content === null) continue;
    const key = safePath.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    files.push({ path: safePath, content });
  }

  if (files.length === 0) {
    return null;
  }

  const rawEntry = typeof obj.entry === 'string' ? obj.entry : '';
  const safeEntry = normalizeSafeRelativePath(rawEntry);
  const entry =
    safeEntry && safeEntry !== '.' && files.some((f) => f.path === safeEntry)
      ? safeEntry
      : files.find((f) => /(?:^|\/)(?:main|index)\.[jt]sx?$/i.test(f.path))?.path || files[0].path;

  return { entry, files };
}

export function buildManifestScaffoldPlan(params: {
  rawJson: string;
  title?: string;
  targetFolder?: string;
}): ScaffoldPlan | null {
  const manifest = parseAppManifestJson(params.rawJson);
  if (!manifest) return null;

  const title = (params.title || '').trim() || 'React Mini-App';
  const slug = slugifyAppName(title === 'app.manifest.json' ? 'react-mini-app' : title);
  const rawFolder = (params.targetFolder || '').trim();
  const safeFolder = rawFolder ? normalizeSafeRelativePath(rawFolder) : '';
  if (rawFolder && !safeFolder) {
    return null;
  }
  const prefix = safeFolder && safeFolder !== '.' ? `${safeFolder}/` : '';
  const existingPaths = new Set(manifest.files.map((f) => f.path.toLowerCase()));
  const planned: ScaffoldPlanEntry[] = manifest.files.map((file) => ({
    relativePath: `${prefix}${file.path}`,
    content: file.content,
    generated: false,
  }));

  if (!existingPaths.has('package.json')) {
    const pkgJson = {
      name: slug,
      private: true,
      version: '0.1.0',
      type: 'module',
      scripts: {
        dev: 'vite',
        build: 'vite build',
        preview: 'vite preview',
      },
      dependencies: detectManifestDependencies(manifest.files),
      devDependencies: {
        '@vitejs/plugin-react': '^4.3.4',
        typescript: '^5.7.2',
        vite: '^6.0.0',
      },
    };
    planned.push({
      relativePath: `${prefix}package.json`,
      content: `${JSON.stringify(pkgJson, null, 2)}\n`,
      generated: true,
    });
  }

  if (!existingPaths.has('index.html')) {
    const entryHref = manifest.entry.startsWith('/') ? manifest.entry : `/${manifest.entry}`;
    const safeTitle = title.replace(/[<>&"]/g, '');
    planned.push({
      relativePath: `${prefix}index.html`,
      content: `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${safeTitle}</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="${entryHref}"></script>
  </body>
</html>
`,
      generated: true,
    });
  }

  if (!existingPaths.has('readme.md')) {
    const fileList = manifest.files.map((f) => `- \`${f.path}\``).join('\n');
    planned.push({
      relativePath: `${prefix}README.md`,
      content: `# ${title}

Scaffolded from a WesAI multi-file React manifest.

## Entry File
\`${manifest.entry}\`

## Files Included
${fileList}

## Run Locally
\`\`\`bash
npm install
npm run dev
\`\`\`
`,
      generated: true,
    });
  }

  return {
    slug,
    title,
    entry: `${prefix}${manifest.entry}`,
    files: planned,
  };
}

export function applyExactSearchReplace(
  originalText: string,
  searchText: string,
  replaceText: string
): { ok: true; nextText: string; occurrences: number } | { ok: false; error: string } {
  if (!searchText) {
    return { ok: false, error: 'Search snippet cannot be empty.' };
  }
  const normalizedOrig = originalText.replace(/\r\n/g, '\n');
  const normalizedSearch = searchText.replace(/\r\n/g, '\n');
  const normalizedReplace = replaceText.replace(/\r\n/g, '\n');

  const firstIdx = normalizedOrig.indexOf(normalizedSearch);
  if (firstIdx === -1) {
    return {
      ok: false,
      error: 'Search snippet was not found verbatim in the file. Call read_file to verify exact text and indentation.',
    };
  }
  const secondIdx = normalizedOrig.indexOf(normalizedSearch, firstIdx + normalizedSearch.length);
  if (secondIdx !== -1) {
    return {
      ok: false,
      error: 'Search snippet matched multiple places in the file. Include more surrounding lines so the match is unique.',
    };
  }

  const nextNormalized =
    normalizedOrig.slice(0, firstIdx) +
    normalizedReplace +
    normalizedOrig.slice(firstIdx + normalizedSearch.length);

  // Preserve CRLF if the original file used Windows line endings
  const usedCrlf = originalText.includes('\r\n');
  return {
    ok: true,
    nextText: usedCrlf ? nextNormalized.replace(/\n/g, '\r\n') : nextNormalized,
    occurrences: 1,
  };
}
