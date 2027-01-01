import { transform } from 'sucrase';
import {
  isScriptManifestFile,
  isTypeScriptManifestFile,
  resolveRelativeModulePath,
  type ArtifactManifest,
} from './artifactManifestUtils';

import {
  NODE_BUILTIN_MODULES,
  PINNED_SANDBOX_PACKAGES as PINNED_PACKAGE_VERSIONS,
  REACT_PINNED_VERSION,
  extractAllModuleSpecifiers,
} from './artifactDependencyUtils';

const JSX_LANGS = new Set(['jsx', 'tsx']);
const JS_TS_LANGS = new Set(['js', 'javascript', 'mjs', 'cjs', 'ts', 'typescript', 'mts', 'cts', 'jsx', 'tsx']);

export const REACT_SANDBOX_CSP_CONTENT = [
  "default-src 'none'",
  "script-src 'unsafe-inline' https://esm.sh https://cdn.tailwindcss.com",
  "style-src 'unsafe-inline' https://esm.sh https://cdn.tailwindcss.com",
  "img-src data: blob:",
  "font-src data: blob: https://esm.sh",
  "connect-src 'none'",
  "media-src data: blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

const REACT_ERROR_CARD_CSP_CONTENT = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  "connect-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

export function buildReactSandboxCspMeta(errorCardOnly = false): string {
  const policy = errorCardOnly ? REACT_ERROR_CARD_CSP_CONTENT : REACT_SANDBOX_CSP_CONTENT;
  return `<meta http-equiv="Content-Security-Policy" content="${policy}" />`;
}

export function getPinnedSandboxPackageVersions(): Readonly<Record<string, string>> {
  return PINNED_PACKAGE_VERSIONS;
}

function normalizeExt(fileName?: string | null): string {
  if (!fileName) return '';
  const trimmed = fileName.trim().toLowerCase();
  const dot = trimmed.lastIndexOf('.');
  return dot >= 0 ? trimmed.slice(dot + 1) : '';
}

function normalizeLang(language?: string | null): string {
  return (language || '').trim().toLowerCase();
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeInlineScriptContent(code: string): string {
  return code.replace(/<\/(script)/gi, '<\\/$1');
}

export function isJsxOrTsxLanguage(language?: string | null, fileName?: string | null): boolean {
  const lang = normalizeLang(language);
  const ext = normalizeExt(fileName);
  return JSX_LANGS.has(lang) || JSX_LANGS.has(ext);
}

/**
 * Detects whether a code artifact should run in the single-file React/JSX/TSX sandbox
 * instead of the plain JS/TS console runner.
 */
export function isReactRunnableCode(
  code: string,
  language?: string | null,
  fileName?: string | null
): boolean {
  const lang = normalizeLang(language);
  const ext = normalizeExt(fileName);

  if (JSX_LANGS.has(lang) || JSX_LANGS.has(ext)) {
    return true;
  }

  if (!JS_TS_LANGS.has(lang) && !JS_TS_LANGS.has(ext)) {
    return false;
  }

  const importsReact =
    /\bfrom\s+['"]react(?:\/[^'"]*)?['"]/.test(code) ||
    /\bfrom\s+['"]react-dom(?:\/[^'"]*)?['"]/.test(code);
  const hasJsxTag =
    /return\s*\(\s*</.test(code) ||
    /=>\s*\(\s*</.test(code) ||
    /<\/[A-Za-z][A-Za-z0-9.]*>/.test(code) ||
    /<>|<\/>/.test(code);

  return importsReact && hasJsxTag;
}

export interface UnsupportedImportsResult {
  relativeImports: string[];
  nodeBuiltins: string[];
  cssImports: string[];
}

function stripStringsAndCommentsMask(source: string): { masked: string; tokens: string[] } {
  const tokens: string[] = [];
  const masked = source.replace(
    /\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`/g,
    (raw) => {
      const idx = tokens.length;
      tokens.push(raw);
      return `__WESAI_TOK_${idx}__`;
    }
  );
  return { masked, tokens };
}

function restoreStringsAndComments(masked: string, tokens: string[]): string {
  return masked.replace(/__WESAI_TOK_(\d+)__/g, (_, idx) => tokens[Number(idx)] ?? '');
}

/**
 * Extracts static module specifiers imported by the user's code while ignoring
 * comments and string literals inside component bodies.
 */
export function extractImportSpecifiers(code: string): string[] {
  return extractAllModuleSpecifiers(code);
}

export function findUnsupportedImports(code: string): UnsupportedImportsResult {
  const specs = extractImportSpecifiers(code);
  const relativeImports: string[] = [];
  const nodeBuiltins: string[] = [];
  const cssImports: string[] = [];

  for (const spec of specs) {
    if (spec.endsWith('.css') || spec.endsWith('.scss') || spec.endsWith('.sass') || spec.endsWith('.less')) {
      cssImports.push(spec);
    } else if (spec.startsWith('./') || spec.startsWith('../') || spec.startsWith('/')) {
      relativeImports.push(spec);
    } else {
      const cleaned = spec.replace(/^node:/, '');
      const base = cleaned.split('/')[0];
      if (spec.startsWith('node:') || NODE_BUILTIN_MODULES.has(base)) {
        nodeBuiltins.push(spec);
      }
    }
  }

  return { relativeImports, nodeBuiltins, cssImports };
}

function toEsmShUrl(specifier: string): string {
  if (specifier === 'react') return `https://esm.sh/react@${REACT_PINNED_VERSION}`;
  if (specifier === 'react-dom') return `https://esm.sh/react-dom@${REACT_PINNED_VERSION}`;
  if (specifier === 'react-dom/client') return `https://esm.sh/react-dom@${REACT_PINNED_VERSION}/client`;
  if (specifier.startsWith('react/')) return `https://esm.sh/react@${REACT_PINNED_VERSION}/${specifier.slice(6)}`;
  if (specifier.startsWith('react-dom/')) return `https://esm.sh/react-dom@${REACT_PINNED_VERSION}/${specifier.slice(10)}`;

  const scopedMatch = specifier.match(/^(@[^/]+\/[^/]+)(\/.*)?$/);
  const pkgMatch = scopedMatch || specifier.match(/^([^/@]+)(\/.*)?$/);
  if (!pkgMatch) {
    return `https://esm.sh/${specifier}?external=react,react-dom`;
  }

  const pkgName = pkgMatch[1];
  const subpath = pkgMatch[2] || '';
  const pinned = PINNED_PACKAGE_VERSIONS[pkgName];
  const versionedPkg = pinned ? `${pkgName}@${pinned}` : pkgName;
  return `https://esm.sh/${versionedPkg}${subpath}?external=react,react-dom`;
}

export function buildReactImportMap(specifiers: string[]): Record<string, string> {
  const imports: Record<string, string> = {
    react: `https://esm.sh/react@${REACT_PINNED_VERSION}`,
    'react/': `https://esm.sh/react@${REACT_PINNED_VERSION}/`,
    'react/jsx-runtime': `https://esm.sh/react@${REACT_PINNED_VERSION}/jsx-runtime`,
    'react/jsx-dev-runtime': `https://esm.sh/react@${REACT_PINNED_VERSION}/jsx-dev-runtime`,
    'react-dom': `https://esm.sh/react-dom@${REACT_PINNED_VERSION}?deps=react@${REACT_PINNED_VERSION}`,
    'react-dom/': `https://esm.sh/react-dom@${REACT_PINNED_VERSION}/`,
    'react-dom/client': `https://esm.sh/react-dom@${REACT_PINNED_VERSION}/client?deps=react@${REACT_PINNED_VERSION}`,
  };

  for (const spec of specifiers) {
    if (
      !spec ||
      spec.startsWith('./') ||
      spec.startsWith('../') ||
      spec.startsWith('/') ||
      /^https?:\/\//.test(spec) ||
      spec.startsWith('node:') ||
      NODE_BUILTIN_MODULES.has(spec.split('/')[0]) ||
      spec.endsWith('.css') ||
      spec in imports
    ) {
      continue;
    }
    imports[spec] = toEsmShUrl(spec);
  }

  return imports;
}

export interface PreparedReactModule {
  code: string;
  mountTarget: string | null;
  selfMounts: boolean;
}

/**
 * Rewrites ESM exports in single-file transformed JS so it executes safely
 * inside a single <script type="module"> block and identifies the root component to mount.
 */
export function prepareReactModuleCode(transformedCode: string): PreparedReactModule {
  const hasReactIdentifierImport =
    /(?:^|\n)\s*import\s+(?:React\b|\*\s+as\s+React\b)/.test(transformedCode);
  const selfMounts =
    /\bcreateRoot\s*\([\s\S]{0,120}\)\.render\s*\(/.test(transformedCode) ||
    /\bReactDOM\.render\s*\(/.test(transformedCode);

  const { masked, tokens } = stripStringsAndCommentsMask(transformedCode);
  let working = masked;
  let mountTarget: string | null = null;

  // 1. Rewrite `export default async function Foo` / `export default function Foo` / `export default class Foo`
  working = working.replace(
    /(^|\n)([ \t]*)export[ \t]+default[ \t]+(async[ \t]+)?function[ \t]+([A-Za-z_$][\w$]*)/,
    (_, lead: string, indent: string, asyncKw: string | undefined, name: string) => {
      mountTarget = name;
      return `${lead}${indent}${asyncKw || ''}function ${name}`;
    }
  );

  if (!mountTarget) {
    working = working.replace(
      /(^|\n)([ \t]*)export[ \t]+default[ \t]+class[ \t]+([A-Za-z_$][\w$]*)/,
      (_, lead: string, indent: string, name: string) => {
        mountTarget = name;
        return `${lead}${indent}class ${name}`;
      }
    );
  }

  if (!mountTarget) {
    working = working.replace(
      /(^|\n)([ \t]*)export[ \t]+default[ \t]+/,
      (_, lead: string, indent: string) => {
        mountTarget = '__WesAIDefaultExport';
        return `${lead}${indent}const __WesAIDefaultExport = `;
      }
    );
  }

  // 2. Drop `export ` prefix on remaining declarations so they remain valid inside one script block
  working = working.replace(
    /(^|\n)([ \t]*)export[ \t]+(?=(?:const|let|var|function|async[ \t]+function|class)\b)/g,
    '$1$2'
  );

  // 3. Drop bare re-export lists `export { A, B };`
  working = working.replace(/(^|\n)[ \t]*export[ \t]*\{[^}]*\}[ \t]*;?[ \t]*(?=\n|$)/g, '$1');

  // 4. Fallback mount target: first PascalCase declared component
  if (!mountTarget && !selfMounts) {
    const fnMatch = working.match(/(?:^|\n)[ \t]*(?:function|class)[ \t]+([A-Z][\w$]*)/);
    const constMatch = working.match(/(?:^|\n)[ \t]*const[ \t]+([A-Z][\w$]*)[ \t]*=/);
    mountTarget = fnMatch?.[1] || constMatch?.[1] || null;
  }

  const restored = restoreStringsAndComments(working, tokens);
  const reactPrelude = hasReactIdentifierImport ? '' : "import * as React from 'react';\n";

  return {
    code: `${reactPrelude}${restored}`,
    mountTarget,
    selfMounts,
  };
}

export function transpileReactCode(
  code: string,
  isTypeScript: boolean
): { ok: true; code: string } | { ok: false; error: string } {
  try {
    const result = transform(code, {
      transforms: isTypeScript ? ['typescript', 'jsx'] : ['jsx'],
      jsxRuntime: 'classic',
      production: true,
    });
    return { ok: true, code: result.code };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

function buildErrorCardHtml(
  title: string,
  headline: string,
  detail: string,
  items: string[],
  consoleInterceptorScript: string,
  theme?: 'light' | 'dark'
): string {
  const isDark = theme === 'dark';
  const bg = isDark ? '#0b0b0f' : '#f4f4f7';
  const card = isDark ? '#141419' : '#ffffff';
  const border = isDark ? 'rgba(255,255,255,0.1)' : '#e4e4e7';
  const text = isDark ? '#f4f4f5' : '#18181b';
  const muted = isDark ? '#a1a1aa' : '#52525b';
  const errColor = isDark ? '#fda4af' : '#be123c';
  const errBg = isDark ? 'rgba(244,63,94,0.12)' : 'rgba(225,29,72,0.08)';
  const safeMsgForConsole = JSON.stringify(`${headline}: ${detail}${items.length ? ` (${items.join(', ')})` : ''}`);

  const listHtml =
    items.length > 0
      ? `<ul style="margin:10px 0 0;padding-left:18px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;color:${errColor};">${items
          .map((item) => `<li>${escapeHtml(item)}</li>`)
          .join('')}</ul>`
      : '';

  return `<!DOCTYPE html>
<html lang="en"${isDark ? ' class="dark"' : ''}>
  <head>
    <meta charset="utf-8" />
    ${buildReactSandboxCspMeta(true)}
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(title)}</title>
    ${consoleInterceptorScript}
  </head>
  <body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px;box-sizing:border-box;background:${bg};color:${text};font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
    <div style="width:100%;max-width:520px;background:${card};border:1px solid ${border};border-radius:14px;padding:18px 20px;box-shadow:0 8px 30px rgba(0,0,0,0.12);">
      <div style="display:inline-block;padding:3px 8px;border-radius:6px;background:${errBg};color:${errColor};font-size:11px;font-weight:600;margin-bottom:10px;">
        React Sandbox Notice
      </div>
      <h1 style="margin:0 0 6px;font-size:15px;font-weight:600;">${escapeHtml(headline)}</h1>
      <p style="margin:0;font-size:12.5px;line-height:1.5;color:${muted};white-space:pre-wrap;word-break:break-word;">${escapeHtml(detail)}</p>
      ${listHtml}
      <p style="margin:12px 0 0;font-size:11.5px;color:${muted};">
        WesAI previews single-file React/TSX components with Tailwind CSS and CDN npm imports (esm.sh). For multi-file apps, Node packages, or local CSS imports, run the project in VS Code.
      </p>
    </div>
    <script>
      try { console.error(${safeMsgForConsole}); } catch (_) {}
    </script>
  </body>
</html>`;
}

export function buildReactSandboxSrcDoc(
  code: string,
  isTypeScript: boolean,
  title: string,
  consoleInterceptorScript: string,
  theme?: 'light' | 'dark'
): string {
  const unsupported = findUnsupportedImports(code);
  const blocked = [
    ...unsupported.relativeImports.map((s) => `Local import: ${s}`),
    ...unsupported.cssImports.map((s) => `CSS import: ${s}`),
    ...unsupported.nodeBuiltins.map((s) => `Node module: ${s}`),
  ];

  if (blocked.length > 0) {
    return buildErrorCardHtml(
      title,
      'This React component uses imports not supported in the single-file sandbox',
      'Inline local modules/styles into one file (or use Tailwind classes instead of CSS imports) so it can preview directly here.',
      blocked,
      consoleInterceptorScript,
      theme
    );
  }

  const transpiled = transpileReactCode(code, isTypeScript);
  if (!transpiled.ok) {
    return buildErrorCardHtml(
      title,
      'Could not compile React/JSX snippet',
      transpiled.error,
      [],
      consoleInterceptorScript,
      theme
    );
  }

  const importSpecs = extractImportSpecifiers(code);
  const importMap = buildReactImportMap(importSpecs);
  const safeImportMapJson = JSON.stringify({ imports: importMap }).replace(/</g, '\\u003c');

  const prepared = prepareReactModuleCode(transpiled.code);
  const hasRootClientImport = /\bfrom\s+['"]react-dom\/client['"]/.test(prepared.code);
  const mountPrelude =
    prepared.selfMounts || hasRootClientImport
      ? ''
      : `import { createRoot as __wesaiCreateRoot } from 'react-dom/client';\n`;
  const createRootIdent = hasRootClientImport ? null : '__wesaiCreateRoot';

  const mountScript = prepared.selfMounts
    ? ''
    : prepared.mountTarget
      ? `
class __WesAIErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidCatch(error) {
    try { console.error(error && error.message ? error.message : String(error)); } catch (_) {}
  }
  render() {
    if (this.state.error) {
      return React.createElement(
        'div',
        { style: { padding: '20px', margin: '16px', borderRadius: '12px', border: '1px solid rgba(244,63,94,0.35)', background: 'rgba(244,63,94,0.08)', color: '#f43f5e', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: '12px', whiteSpace: 'pre-wrap' } },
        'Render Error: ' + (this.state.error && this.state.error.message ? this.state.error.message : String(this.state.error))
      );
    }
    return this.props.children;
  }
}
const __wesaiMountEl = document.getElementById('root');
if (__wesaiMountEl && typeof ${prepared.mountTarget} !== 'undefined') {
  const __wesaiRoot = ${createRootIdent ? `${createRootIdent}(__wesaiMountEl)` : `createRoot(__wesaiMountEl)`};
  __wesaiRoot.render(React.createElement(__WesAIErrorBoundary, null, React.createElement(${prepared.mountTarget})));
}
`
      : `
try {
  console.warn('No default-exported React component found to mount. Add "export default function App() { ... }".');
} catch (_) {}
`;

  const safeModuleBody = escapeInlineScriptContent(`${mountPrelude}${prepared.code}\n${mountScript}`);
  const isDark = theme === 'dark';
  const htmlClass = isDark ? ' class="dark"' : '';
  const bodyColors = isDark
    ? 'background:#09090d;color:#f4f4f5;'
    : 'background:#f8f9fc;color:#18181b;';

  return `<!DOCTYPE html>
<html lang="en"${htmlClass}>
  <head>
    <meta charset="utf-8" />
    ${buildReactSandboxCspMeta(false)}
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(title)}</title>
    <script type="importmap">${safeImportMapJson}</script>
    ${consoleInterceptorScript}
    <script>
      window.tailwind = { config: { darkMode: 'class' } };
    </script>
    <script src="https://cdn.tailwindcss.com"></script>
    <style>
      html, body, #root { margin: 0; min-height: 100%; }
      body { ${bodyColors} font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }
      #__wesai_fatal { display: none; margin: 16px; padding: 14px 16px; border-radius: 10px; border: 1px solid rgba(244,63,94,0.35); background: rgba(244,63,94,0.08); color: #f43f5e; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; white-space: pre-wrap; word-break: break-word; }
    </style>
    <script>
      window.addEventListener('error', function(e) {
        var box = document.getElementById('__wesai_fatal');
        if (box && e && e.message) {
          box.style.display = 'block';
          box.textContent = 'Runtime Error: ' + e.message;
        }
      });
      window.addEventListener('unhandledrejection', function(e) {
        var box = document.getElementById('__wesai_fatal');
        var msg = e && e.reason ? (e.reason.message || String(e.reason)) : 'Unhandled promise rejection';
        if (box) {
          box.style.display = 'block';
          box.textContent = 'Runtime Error: ' + msg;
        }
      });
    </script>
  </head>
  <body>
    <div id="__wesai_fatal" role="alert"></div>
    <div id="root"></div>
    <script type="module">
${safeModuleBody}
    </script>
  </body>
</html>`;
}

function stripTailwindDirectives(css: string): string {
  return css.replace(/^\s*@tailwind\s+[^;]+;\s*$/gim, '');
}

function escapeStyleClose(css: string): string {
  return css.replace(/<\/(style)/gi, '<\\/$1');
}

/**
 * Bundles a plain-text multi-file ArtifactManifest into a single self-contained
 * sandbox iframe srcDoc using Sucrase CJS module factories + an esm.sh import map
 * for external npm packages.
 */
const MANIFEST_CACHE_MAX = 24;
const MANIFEST_SRCDOC_TOKEN = '__WESAI_HEAD_INTERCEPTOR__';
const manifestSrcDocCache = new Map<string, string>();

function hashManifestCacheKey(manifest: ArtifactManifest, title: string, theme?: 'light' | 'dark'): string {
  const parts = [title, theme || 'auto', manifest.entry];
  for (const file of manifest.files) {
    parts.push(`${file.path}:${file.content.length}:${file.content}`);
  }
  const raw = parts.join('\u0000');
  let h1 = 2166136261;
  let h2 = 5381;
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 16777619);
    h2 = Math.imul(h2, 33) ^ code;
  }
  return `m_${(h1 >>> 0).toString(36)}_${(h2 >>> 0).toString(36)}_${raw.length}`;
}

export function clearManifestSrcDocCache(): void {
  manifestSrcDocCache.clear();
}

export function getManifestSrcDocCacheSize(): number {
  return manifestSrcDocCache.size;
}

export function buildMultiFileReactSandboxSrcDoc(
  manifest: ArtifactManifest,
  title: string,
  consoleInterceptorScript: string,
  theme?: 'light' | 'dark'
): string {
  const cacheKey = hashManifestCacheKey(manifest, title, theme);
  const cachedTemplate = manifestSrcDocCache.get(cacheKey);
  if (cachedTemplate) {
    // Refresh LRU order
    manifestSrcDocCache.delete(cacheKey);
    manifestSrcDocCache.set(cacheKey, cachedTemplate);
    return cachedTemplate.replace(MANIFEST_SRCDOC_TOKEN, () => consoleInterceptorScript);
  }

  const template = compileMultiFileReactSandboxTemplate(manifest, title, theme);
  if (manifestSrcDocCache.size >= MANIFEST_CACHE_MAX) {
    const oldestKey = manifestSrcDocCache.keys().next().value;
    if (oldestKey !== undefined) manifestSrcDocCache.delete(oldestKey);
  }
  manifestSrcDocCache.set(cacheKey, template);
  return template.replace(MANIFEST_SRCDOC_TOKEN, () => consoleInterceptorScript);
}

function compileMultiFileReactSandboxTemplate(
  manifest: ArtifactManifest,
  title: string,
  theme?: 'light' | 'dark'
): string {
  const consoleInterceptorScript = MANIFEST_SRCDOC_TOKEN;
  const availablePaths = new Set(manifest.files.map((f) => f.path));
  const externalPackages = new Set<string>(['react', 'react-dom/client']);
  const blocked: string[] = [];
  const styleTags: string[] = [];
  const moduleFactories: string[] = [];
  const resolutionMap: Record<string, Record<string, string>> = {};
  const compileErrors: string[] = [];

  for (const file of manifest.files) {
    const lowerPath = file.path.toLowerCase();

    if (lowerPath.endsWith('.css')) {
      const cleanedCss = escapeStyleClose(stripTailwindDirectives(file.content));
      styleTags.push(`    <style data-wesai-file="${escapeHtml(file.path)}">\n${cleanedCss}\n    </style>`);
      continue;
    }

    if (lowerPath.endsWith('.json')) {
      try {
        const parsed = JSON.parse(file.content);
        const safeJson = escapeInlineScriptContent(JSON.stringify(parsed));
        moduleFactories.push(
          `${JSON.stringify(file.path)}: function(require, module, exports) { module.exports = ${safeJson}; }`
        );
      } catch (err) {
        compileErrors.push(`${file.path}: Invalid JSON (${err instanceof Error ? err.message : String(err)})`);
      }
      continue;
    }

    if (!isScriptManifestFile(file.path)) {
      continue;
    }

    const specs = extractImportSpecifiers(file.content);
    const localResolutions: Record<string, string> = {};

    for (const spec of specs) {
      if (spec.startsWith('./') || spec.startsWith('../') || spec.startsWith('/')) {
        const resolved = resolveRelativeModulePath(file.path, spec, availablePaths);
        if (!resolved) {
          blocked.push(`${file.path}: Missing file for import "${spec}"`);
        } else {
          localResolutions[spec] = resolved;
        }
        continue;
      }

      if (spec.startsWith('node:') || NODE_BUILTIN_MODULES.has(spec.split('/')[0])) {
        blocked.push(`${file.path}: Unsupported Node module "${spec}"`);
        continue;
      }

      if (!/^https?:\/\//.test(spec) && !spec.endsWith('.css')) {
        externalPackages.add(spec);
      }
    }

    resolutionMap[file.path] = localResolutions;

    const isTs = isTypeScriptManifestFile(file.path);
    try {
      const result = transform(file.content, {
        transforms: isTs ? ['typescript', 'jsx', 'imports'] : ['jsx', 'imports'],
        jsxRuntime: 'classic',
        production: true,
      });
      const safeCode = escapeInlineScriptContent(result.code);
      moduleFactories.push(
        `${JSON.stringify(file.path)}: function(require, module, exports) {\n${safeCode}\n}`
      );
    } catch (err) {
      compileErrors.push(`${file.path}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  if (blocked.length > 0) {
    return buildErrorCardHtml(
      title,
      'This multi-file React manifest has unresolved or unsupported imports',
      'Add any missing local files to the manifest or replace Node-only modules with browser-compatible packages.',
      blocked,
      consoleInterceptorScript,
      theme
    );
  }

  if (compileErrors.length > 0) {
    return buildErrorCardHtml(
      title,
      'Could not compile one or more files in the manifest',
      compileErrors.join('\n'),
      [],
      consoleInterceptorScript,
      theme
    );
  }

  const externalList = Array.from(externalPackages);
  const importMap = buildReactImportMap(externalList);
  const safeImportMapJson = JSON.stringify({ imports: importMap }).replace(/</g, '\\u003c');

  const externalImportLines: string[] = [];
  const externalMapEntries: string[] = [];
  externalList.forEach((spec, idx) => {
    const ident = `__wesai_ext_${idx}`;
    externalImportLines.push(`import * as ${ident} from ${JSON.stringify(spec)};`);
    externalMapEntries.push(`${JSON.stringify(spec)}: __wrapEsm(${ident})`);
  });

  const safeResolutionJson = escapeInlineScriptContent(JSON.stringify(resolutionMap));
  const safeEntry = JSON.stringify(manifest.entry);
  const isDark = theme === 'dark';
  const htmlClass = isDark ? ' class="dark"' : '';
  const bodyColors = isDark
    ? 'background:#09090d;color:#f4f4f5;'
    : 'background:#f8f9fc;color:#18181b;';

  const moduleBody = escapeInlineScriptContent(`${externalImportLines.join('\n')}
function __wrapEsm(ns) {
  if (!ns || typeof ns !== 'object') return ns;
  return Object.assign({ __esModule: true }, ns);
}
const __externalModules = {
  ${externalMapEntries.join(',\n  ')}
};
const __resolutions = ${safeResolutionJson};
const __moduleFactories = {
  ${moduleFactories.join(',\n  ')}
};
const __moduleCache = Object.create(null);

function __createRequire(fromPath) {
  return function __require(spec) {
    if (Object.prototype.hasOwnProperty.call(__externalModules, spec)) {
      return __externalModules[spec];
    }
    const resolved = fromPath && __resolutions[fromPath] ? __resolutions[fromPath][spec] : spec;
    if (!resolved) {
      throw new Error('Cannot resolve module "' + spec + '" from ' + (fromPath || 'entry'));
    }
    if (resolved.toLowerCase().endsWith('.css')) {
      return {};
    }
    if (Object.prototype.hasOwnProperty.call(__moduleCache, resolved)) {
      return __moduleCache[resolved].exports;
    }
    const factory = __moduleFactories[resolved];
    if (!factory) {
      throw new Error('Module "' + resolved + '" is not registered in the artifact manifest');
    }
    const mod = { exports: {} };
    __moduleCache[resolved] = mod;
    factory(__createRequire(resolved), mod, mod.exports);
    return mod.exports;
  };
}

const React = __externalModules['react'].default || __externalModules['react'];
const ReactDOMClient = __externalModules['react-dom/client'];

class __WesAIErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidCatch(error) {
    try { console.error(error && error.message ? error.message : String(error)); } catch (_) {}
  }
  render() {
    if (this.state.error) {
      return React.createElement(
        'div',
        { style: { padding: '20px', margin: '16px', borderRadius: '12px', border: '1px solid rgba(244,63,94,0.35)', background: 'rgba(244,63,94,0.08)', color: '#f43f5e', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: '12px', whiteSpace: 'pre-wrap' } },
        'Render Error: ' + (this.state.error && this.state.error.message ? this.state.error.message : String(this.state.error))
      );
    }
    return this.props.children;
  }
}

const __entryExports = __createRequire(null)(${safeEntry});
let __RootComponent = __entryExports && (__entryExports.default || __entryExports.App);
if (!__RootComponent && __entryExports && typeof __entryExports === 'object') {
  for (const key of Object.keys(__entryExports)) {
    if (/^[A-Z]/.test(key) && typeof __entryExports[key] === 'function') {
      __RootComponent = __entryExports[key];
      break;
    }
  }
}
const __mountEl = document.getElementById('root');
if (__mountEl && __RootComponent) {
  const __createRoot = ReactDOMClient.createRoot || (ReactDOMClient.default && ReactDOMClient.default.createRoot);
  if (__createRoot) {
    __createRoot(__mountEl).render(
      React.createElement(__WesAIErrorBoundary, null, React.createElement(__RootComponent))
    );
  }
} else if (__mountEl && !__RootComponent) {
  console.warn('No default-exported React component found in entry "' + ${safeEntry} + '".');
}
`);

  return `<!DOCTYPE html>
<html lang="en"${htmlClass}>
  <head>
    <meta charset="utf-8" />
    ${buildReactSandboxCspMeta(false)}
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(title)}</title>
    <script type="importmap">${safeImportMapJson}</script>
    ${consoleInterceptorScript}
    <script>
      window.tailwind = { config: { darkMode: 'class' } };
    </script>
    <script src="https://cdn.tailwindcss.com"></script>
    <style>
      html, body, #root { margin: 0; min-height: 100%; }
      body { ${bodyColors} font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }
      #__wesai_fatal { display: none; margin: 16px; padding: 14px 16px; border-radius: 10px; border: 1px solid rgba(244,63,94,0.35); background: rgba(244,63,94,0.08); color: #f43f5e; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; white-space: pre-wrap; word-break: break-word; }
    </style>
${styleTags.join('\n')}
    <script>
      window.addEventListener('error', function(e) {
        var box = document.getElementById('__wesai_fatal');
        if (box && e && e.message) {
          box.style.display = 'block';
          box.textContent = 'Runtime Error: ' + e.message;
        }
      });
      window.addEventListener('unhandledrejection', function(e) {
        var box = document.getElementById('__wesai_fatal');
        var msg = e && e.reason ? (e.reason.message || String(e.reason)) : 'Unhandled promise rejection';
        if (box) {
          box.style.display = 'block';
          box.textContent = 'Runtime Error: ' + msg;
        }
      });
    </script>
  </head>
  <body>
    <div id="__wesai_fatal" role="alert"></div>
    <div id="root"></div>
    <script type="module">
${moduleBody}
    </script>
  </body>
</html>`;
}
