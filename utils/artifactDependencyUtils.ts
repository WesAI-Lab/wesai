export const REACT_PINNED_VERSION = '19.1.0';

export const PINNED_SANDBOX_PACKAGES: Readonly<Record<string, string>> = {
  'lucide-react': '0.555.0',
  clsx: '2.1.1',
  uuid: '13.0.0',
  recharts: '2.15.3',
  'date-fns': '4.1.0',
  'framer-motion': '12.15.0',
};

export const NODE_BUILTIN_MODULES: ReadonlySet<string> = new Set([
  'fs',
  'path',
  'os',
  'crypto',
  'http',
  'https',
  'net',
  'tls',
  'child_process',
  'stream',
  'zlib',
  'util',
  'events',
  'buffer',
  'worker_threads',
  'readline',
  'url',
  'assert',
  'querystring',
  'timers',
]);

const ASSET_EXT_RE = /\.(?:css|scss|sass|less|png|jpe?g|gif|webp|svg|ico|woff2?|ttf|eot|json|wasm)$/i;
const NPM_PACKAGE_NAME_RE = /^(?:@[a-z0-9._-]+\/)?[a-z0-9._-]+$/i;

function stripCommentsPreserveLines(source: string): string {
  // Replace block and line comments while keeping string/template literals intact
  return source.replace(
    /\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`/g,
    (match) => {
      if (match.startsWith('/*') || match.startsWith('//')) {
        return match.replace(/[^\n]/g, ' ');
      }
      return match;
    }
  );
}

/**
 * Extracts runtime module specifiers from JS/TS/JSX/TSX source, covering:
 * - static imports (`import X from 'pkg'`, `import { a } from 'pkg'`, multiline)
 * - side-effect imports (`import 'pkg'`)
 * - re-exports (`export { x } from 'pkg'`, `export * from 'pkg'`)
 * - dynamic imports (`import('pkg')`)
 * - CommonJS `require('pkg')`
 * Type-only imports/exports (`import type ...`, `export type ...`) are skipped.
 */
export function extractAllModuleSpecifiers(code: string): string[] {
  const clean = stripCommentsPreserveLines(code || '');
  const specs = new Set<string>();

  const staticImportRe =
    /(?:^|\n)[ \t]*import[ \t]+(?:['"]([^'"]+)['"]|(type[ \t]+)?(?:[^;'"]|\n)*?\bfrom[ \t]+['"]([^'"]+)['"])/g;
  let match: RegExpExecArray | null;
  while ((match = staticImportRe.exec(clean)) !== null) {
    if (match[2]) continue; // skip `import type ...`
    const spec = (match[1] || match[3] || '').trim();
    if (spec) specs.add(spec);
  }

  const reExportRe =
    /(?:^|\n)[ \t]*export[ \t]+(type[ \t]+)?(?:\*(?:[ \t]+as[ \t]+[A-Za-z_$][\w$]*)?|\{[^}]*\})[ \t]+from[ \t]+['"]([^'"]+)['"]/g;
  while ((match = reExportRe.exec(clean)) !== null) {
    if (match[1]) continue; // skip `export type ...`
    const spec = (match[2] || '').trim();
    if (spec) specs.add(spec);
  }

  const dynamicImportRe = /\bimport[ \t]*\([ \t]*['"]([^'"]+)['"][ \t]*(?:,|\))/g;
  while ((match = dynamicImportRe.exec(clean)) !== null) {
    const spec = (match[1] || '').trim();
    if (spec) specs.add(spec);
  }

  const requireRe = /\brequire[ \t]*\([ \t]*['"]([^'"]+)['"][ \t]*\)/g;
  while ((match = requireRe.exec(clean)) !== null) {
    const spec = (match[1] || '').trim();
    if (spec) specs.add(spec);
  }

  return Array.from(specs);
}

export function normalizeBarePackageName(specifier: string): string | null {
  const spec = (specifier || '').trim();
  if (!spec) return null;
  if (
    spec.startsWith('./') ||
    spec.startsWith('../') ||
    spec.startsWith('/') ||
    spec.startsWith('node:') ||
    /^(?:https?|data|blob|virtual):/i.test(spec)
  ) {
    return null;
  }

  const scopedMatch = spec.match(/^(@[^/]+\/[^/]+)(?:\/.*)?$/);
  const pkgName = scopedMatch ? scopedMatch[1] : spec.split('/')[0];
  if (!pkgName || NODE_BUILTIN_MODULES.has(pkgName)) {
    return null;
  }
  if (ASSET_EXT_RE.test(spec) && !scopedMatch && pkgName === spec) {
    return null;
  }
  if (!NPM_PACKAGE_NAME_RE.test(pkgName)) {
    return null;
  }
  return pkgName;
}

export interface ExtractedManifestDependencies {
  dependencies: Record<string, string>;
  detectedPackages: string[];
  unpinnedPackages: string[];
}

export function extractManifestPackageDependencies(
  files: ReadonlyArray<{ path?: string; content: string }>
): ExtractedManifestDependencies {
  const dependencies: Record<string, string> = {
    react: `^${REACT_PINNED_VERSION}`,
    'react-dom': `^${REACT_PINNED_VERSION}`,
  };
  const detectedSet = new Set<string>(['react', 'react-dom']);
  const unpinnedSet = new Set<string>();

  for (const file of files) {
    const lowerPath = (file.path || '').toLowerCase();
    if (
      lowerPath &&
      !/\.(?:tsx|ts|jsx|js|mjs|cjs|mts|cts)$/.test(lowerPath)
    ) {
      continue;
    }

    const specs = extractAllModuleSpecifiers(file.content);
    for (const spec of specs) {
      const pkgName = normalizeBarePackageName(spec);
      if (!pkgName) continue;
      if (pkgName === 'react' || pkgName === 'react-dom') continue;

      detectedSet.add(pkgName);
      const pinned = PINNED_SANDBOX_PACKAGES[pkgName];
      if (pinned) {
        dependencies[pkgName] = `^${pinned}`;
      } else if (!(pkgName in dependencies)) {
        dependencies[pkgName] = 'latest';
        unpinnedSet.add(pkgName);
      }
    }
  }

  const sortedDeps: Record<string, string> = {};
  for (const key of Object.keys(dependencies).sort()) {
    sortedDeps[key] = dependencies[key];
  }

  return {
    dependencies: sortedDeps,
    detectedPackages: Array.from(detectedSet).sort(),
    unpinnedPackages: Array.from(unpinnedSet).sort(),
  };
}
