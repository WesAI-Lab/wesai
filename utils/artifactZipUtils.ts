import { parseArtifactManifest } from './artifactManifestUtils';
import { buildZipBytes, type ZipEntryInput } from './zipBuilder';

export interface MultiFileAppZipPackage {
  slug: string;
  zipFileName: string;
  fileCount: number;
  entries: ZipEntryInput[];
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

export function isMultiFileManifestArtifact(
  content: string,
  language?: string | null,
  fileName?: string | null
): boolean {
  return parseArtifactManifest(content, language, fileName) !== null;
}

export function buildMultiFileAppZipPackage(params: {
  title?: string | null;
  content: string;
  language?: string | null;
  fileName?: string | null;
}): MultiFileAppZipPackage | null {
  const manifest = parseArtifactManifest(params.content, params.language, params.fileName);
  if (!manifest) return null;

  const baseTitle = (params.title || '').trim() || 'React Mini-App';
  const slug = slugifyAppName(
    baseTitle === 'app.manifest.json' ? 'react-mini-app' : baseTitle
  );
  const existingPaths = new Set(manifest.files.map((f) => f.path.toLowerCase()));
  const entries: ZipEntryInput[] = [];

  for (const file of manifest.files) {
    entries.push({
      path: `${slug}/${file.path}`,
      content: file.content,
    });
  }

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
    entries.push({
      path: `${slug}/package.json`,
      content: `${JSON.stringify(pkgJson, null, 2)}\n`,
    });
  }

  if (!existingPaths.has('index.html')) {
    const entryHref = manifest.entry.startsWith('/') ? manifest.entry : `/${manifest.entry}`;
    entries.push({
      path: `${slug}/index.html`,
      content: `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${baseTitle.replace(/[<>&"]/g, '')}</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="${entryHref}"></script>
  </body>
</html>
`,
    });
  }

  if (!existingPaths.has('readme.md')) {
    const fileList = manifest.files.map((f) => `- \`${f.path}\``).join('\n');
    entries.push({
      path: `${slug}/README.md`,
      content: `# ${baseTitle}

Exported multi-file React mini-app bundle.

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
    });
  }

  return {
    slug,
    zipFileName: `${slug}.zip`,
    fileCount: manifest.files.length,
    entries,
  };
}

export function downloadMultiFileAppZip(params: {
  title?: string | null;
  content: string;
  language?: string | null;
  fileName?: string | null;
}): { zipFileName: string; fileCount: number } | null {
  const pkg = buildMultiFileAppZipPackage(params);
  if (!pkg || typeof window === 'undefined') return null;

  const bytes = buildZipBytes(pkg.entries);
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/zip' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = pkg.zipFileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  return {
    zipFileName: pkg.zipFileName,
    fileCount: pkg.fileCount,
  };
}
