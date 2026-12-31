/**
 * Shared helpers for runnable code blocks (HTML, SVG, React/JSX/TSX, JavaScript, TypeScript)
 * and safe client-side sandboxed execution inside ArtifactPanel.
 */
import {
  buildMultiFileReactSandboxSrcDoc,
  buildReactSandboxSrcDoc,
  isReactRunnableCode,
} from './reactSandboxUtils';
import {
  isArtifactManifest,
  isManifestLanguageOrName,
  parseArtifactManifest,
} from './artifactManifestUtils';
import {
  buildStorageSeedScript,
  type ArtifactStorageSnapshot,
} from './artifactStorageBridge';

export { isReactRunnableCode, isJsxOrTsxLanguage, buildMultiFileReactSandboxSrcDoc } from './reactSandboxUtils';
export { isArtifactManifest, isManifestLanguageOrName, parseArtifactManifest } from './artifactManifestUtils';

const HTML_LANGS = new Set(['html', 'htm', 'xhtml']);
const SVG_LANGS = new Set(['svg']);
const JS_LANGS = new Set(['js', 'javascript', 'mjs', 'cjs', 'jsx']);
const TS_LANGS = new Set(['ts', 'typescript', 'mts', 'cts', 'tsx']);

function normalizeExt(fileName?: string | null): string {
  if (!fileName) return '';
  const trimmed = fileName.trim().toLowerCase();
  const dot = trimmed.lastIndexOf('.');
  return dot >= 0 ? trimmed.slice(dot + 1) : '';
}

function normalizeLang(language?: string | null): string {
  return (language || '').trim().toLowerCase();
}

export function isTypeScriptLanguage(language?: string | null, fileName?: string | null): boolean {
  const lang = normalizeLang(language);
  const ext = normalizeExt(fileName);
  return TS_LANGS.has(lang) || TS_LANGS.has(ext);
}

export function isJavaScriptLanguage(language?: string | null, fileName?: string | null): boolean {
  const lang = normalizeLang(language);
  const ext = normalizeExt(fileName);
  return JS_LANGS.has(lang) || JS_LANGS.has(ext);
}

export function isScriptRunnableLanguage(language?: string | null, fileName?: string | null): boolean {
  return isJavaScriptLanguage(language, fileName) || isTypeScriptLanguage(language, fileName);
}

export function isHtmlRunnableLanguage(language?: string | null, fileName?: string | null): boolean {
  const lang = normalizeLang(language);
  const ext = normalizeExt(fileName);
  return HTML_LANGS.has(lang) || HTML_LANGS.has(ext);
}

export function isSvgRunnableLanguage(language?: string | null, fileName?: string | null): boolean {
  const lang = normalizeLang(language);
  const ext = normalizeExt(fileName);
  return SVG_LANGS.has(lang) || SVG_LANGS.has(ext);
}

export function isRunnableLanguage(language?: string | null, fileName?: string | null): boolean {
  return (
    isHtmlRunnableLanguage(language, fileName) ||
    isSvgRunnableLanguage(language, fileName) ||
    isScriptRunnableLanguage(language, fileName) ||
    isManifestLanguageOrName(language, fileName)
  );
}

/**
 * Returns true when an artifact should default to Live Preview mode when opened
 * (HTML, SVG, CSV, Markdown, PDF, multi-file React manifests, or runnable React code).
 */
export function isPreviewableArtifact(
  code: string,
  language?: string | null,
  fileName?: string | null,
  kind?: string | null
): boolean {
  if (kind && kind !== 'code') return true;
  if (isHtmlRunnableLanguage(language, fileName) || isSvgRunnableLanguage(language, fileName)) {
    return true;
  }
  return isArtifactManifest(code, language, fileName) || isReactRunnableCode(code, language, fileName);
}

/**
 * Escapes closing </script> sequences so embedded JS/TS source cannot break out
 * of the sandbox iframe's inline <script> wrapper.
 */
export function escapeInlineScriptContent(code: string): string {
  return code.replace(/<\/(script)/gi, '<\\/$1');
}

/**
 * Lightweight, deterministic TypeScript type-stripping for common snippet syntax
 * (type aliases, interfaces, variable/parameter/return type annotations, `as` casts,
 * and non-null assertions) without bundling the full TypeScript compiler.
 */
export function stripBasicTypeScriptTypes(source: string): string {
  let code = source;

  // Mask string literals and comments so type-stripping regexes never corrupt literal text
  const tokens: string[] = [];
  const mask = (raw: string): string => {
    const idx = tokens.length;
    tokens.push(raw);
    return `__WESAI_STR_${idx}__`;
  };

  code = code.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`/g, mask);

  // Remove standalone interface blocks (string/comment-aware brace matching)
  code = stripNamedBlocks(code, /(^|\n)[ \t]*(?:export[ \t]+)?interface[ \t]+[A-Za-z_$][\w$]*(?:[ \t]*<[^>]*>)?(?:[ \t]+extends[ \t]+[^{]+)?[ \t]*\{/g);

  // Remove `import type ...;` lines
  code = code.replace(/(^|\n)[ \t]*import[ \t]+type[ \t]+[^\n;]+;?[ \t]*(?=\n|$)/g, '$1');

  // Remove single-line `type Foo = ...` (with or without semicolon) without eating following lines
  code = code.replace(/(^|\n)[ \t]*(?:export[ \t]+)?type[ \t]+[A-Za-z_$][\w$]*(?:[ \t]*<[^>]*>)?[ \t]*=[^\n{]+;?[ \t]*(?=\n|$)/g, '$1');

  // Remove multi-line object `type Foo = { ... };` blocks safely using brace matching
  code = stripNamedBlocks(code, /(^|\n)[ \t]*(?:export[ \t]+)?type[ \t]+[A-Za-z_$][\w$]*(?:[ \t]*<[^>]*>)?[ \t]*=[ \t]*\{/g, true);

  // Remove `readonly` modifier on properties/arrays
  code = code.replace(/\breadonly[ \t]+(?=[A-Za-z_$[\w$])/g, '');

  // Remove type assertions: `expr as SomeType` (avoid matching import/export aliases)
  code = code.replace(/(?<!\b(?:import|export)\s+[^\n]*)\s+as[ \t]+(?:const|[A-Z][\w$<>[\]|&.,\s]*|string|number|boolean|any|unknown|never|void|null|undefined|object)(?=[,);\n\r\]}])/g, '');

  // Remove variable type annotations: `const x: string = ...`
  code = code.replace(/(\b(?:const|let|var)[ \t]+[A-Za-z_$][\w$]*)[ \t]*:[ \t]*[^=;\n,]+(?=[ \t]*=)/g, '$1');

  // Parameter annotations inside parens: `(a: string, b?: number)` -> `(a, b)`
  code = code.replace(/\(([^()]*)\)/g, (full, inner: string) => {
    if (!inner.includes(':')) return full;
    // Skip object literal args like `fn({ a: 1 })`
    if (inner.includes('{')) return full;
    const parts = splitTopLevelCommas(inner);
    const cleaned = parts.map((part) => {
      const trimmed = part.trim();
      if (!trimmed) return part;
      const paramMatch = part.match(/^(\s*(?:\.\.\.)?[A-Za-z_$][\w$]*)\??\s*:\s*[^=]+?(\s*=.*)?$/);
      if (paramMatch) {
        return `${paramMatch[1]}${paramMatch[2] || ''}`;
      }
      return part;
    });
    return `(${cleaned.join(',')})`;
  });

  // Return type annotations before `{` or `=>`
  code = code.replace(/(\))[ \t]*:[ \t]*[A-Za-z_$][\w$<>[\]|&.,\s]*(?=[ \t]*(?:\{|=>))/g, '$1');

  // Generic type parameters on function declarations: `function foo<T>(...)`
  code = code.replace(/(\bfunction[ \t]+[A-Za-z_$][\w$]*)[ \t]*<[^>\n]+>(?=[ \t]*\()/g, '$1');

  // Non-null assertion operator after identifiers/closing brackets before property/call/punctuation
  code = code.replace(/([A-Za-z0-9_$)\]])!(?=[.[,;)\s])/g, '$1');

  // Restore masked string literals and comments
  code = code.replace(/__WESAI_STR_(\d+)__/g, (_, idx: string) => tokens[Number(idx)] ?? '');

  return code;
}

function splitTopLevelCommas(input: string): string[] {
  const result: string[] = [];
  let depth = 0;
  let current = '';
  let quote: string | null = null;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    const prev = input[i - 1];
    if (quote) {
      current += ch;
      if (ch === quote && prev !== '\\') quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch;
      current += ch;
      continue;
    }
    if (ch === '<' || ch === '[' || ch === '{' || ch === '(') depth++;
    else if (ch === '>' || ch === ']' || ch === '}' || ch === ')') depth = Math.max(0, depth - 1);

    if (ch === ',' && depth === 0) {
      result.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current);
  return result;
}

function stripNamedBlocks(source: string, headerRegex: RegExp, consumeTrailingSemicolon = false): string {
  let out = '';
  let cursor = 0;
  headerRegex.lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = headerRegex.exec(source)) !== null) {
    out += source.slice(cursor, match.index) + (match[1] || '');
    const openBraceIdx = match.index + match[0].length - 1;
    let depth = 1;
    let i = openBraceIdx + 1;
    let quote: string | null = null;

    while (i < source.length && depth > 0) {
      const ch = source[i];
      const next = source[i + 1];
      if (quote) {
        if (ch === '\\') {
          i += 2;
          continue;
        }
        if (ch === quote) quote = null;
        i++;
        continue;
      }
      if (ch === '/' && next === '/') {
        const nl = source.indexOf('\n', i + 2);
        i = nl === -1 ? source.length : nl + 1;
        continue;
      }
      if (ch === '/' && next === '*') {
        const end = source.indexOf('*/', i + 2);
        i = end === -1 ? source.length : end + 2;
        continue;
      }
      if (ch === '"' || ch === "'" || ch === '`') {
        quote = ch;
        i++;
        continue;
      }
      if (ch === '{') depth++;
      else if (ch === '}') depth--;
      i++;
    }

    if (consumeTrailingSemicolon) {
      while (i < source.length && (source[i] === ' ' || source[i] === '\t')) i++;
      if (source[i] === ';') i++;
    }

    cursor = i;
    headerRegex.lastIndex = i;
  }

  out += source.slice(cursor);
  return out;
}

/**
 * Pure JavaScript snippet that installs an isolated, in-memory Storage shim on
 * window.localStorage / window.sessionStorage when a sandboxed iframe lacks
 * `allow-same-origin` and accessing them would otherwise throw SecurityError.
 */
export const SAFE_STORAGE_SHIM_BODY = `(function(target) {
  function createMemoryStorage(name) {
    var store = Object.create(null);
    var isBridged = name === 'localStorage' && target.__WESAI_STORAGE_BRIDGED__ === true;
    if (name === 'localStorage' && target.__WESAI_STORAGE_SEED__ && typeof target.__WESAI_STORAGE_SEED__ === 'object') {
      var seed = target.__WESAI_STORAGE_SEED__;
      var seedKeys = Object.keys(seed);
      for (var i = 0; i < seedKeys.length; i++) {
        var sk = seedKeys[i];
        if (typeof seed[sk] === 'string') {
          store[sk] = seed[sk];
        }
      }
    }
    function notify(payload) {
      if (!isBridged) return;
      try {
        if (target.parent && target.parent !== target) {
          target.parent.postMessage(payload, '*');
        }
      } catch (_postErr) {}
    }
    return {
      get length() { return Object.keys(store).length; },
      key: function(index) {
        var keys = Object.keys(store);
        return index >= 0 && index < keys.length ? keys[index] : null;
      },
      getItem: function(k) {
        var key = String(k);
        return Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null;
      },
      setItem: function(k, v) {
        var key = String(k);
        var val = String(v);
        store[key] = val;
        notify({ type: 'WESAI_STORAGE_SET', key: key, value: val });
      },
      removeItem: function(k) {
        var key = String(k);
        delete store[key];
        notify({ type: 'WESAI_STORAGE_REMOVE', key: key });
      },
      clear: function() {
        store = Object.create(null);
        notify({ type: 'WESAI_STORAGE_CLEAR' });
      }
    };
  }
  function ensureStorage(name) {
    try {
      var existing = target[name];
      if (existing && typeof existing.getItem === 'function' && typeof existing.setItem === 'function') {
        return;
      }
    } catch (_err) {
      // Blocked by opaque sandbox origin; install safe in-memory fallback below.
    }
    var mem = createMemoryStorage(name);
    try {
      Object.defineProperty(target, name, {
        configurable: true,
        enumerable: true,
        get: function() { return mem; }
      });
    } catch (_defineErr) {
      try { target[name] = mem; } catch (_assignErr) {}
    }
  }
  ensureStorage('localStorage');
  ensureStorage('sessionStorage');
})(typeof window !== 'undefined' ? window : globalThis);`;

export const SAFE_STORAGE_SHIM_SCRIPT = `<script>\n${SAFE_STORAGE_SHIM_BODY}\n</script>`;

export const CONSOLE_INTERCEPTOR_SCRIPT = `
<script>
  ${SAFE_STORAGE_SHIM_BODY}
  (function() {
    const origLog = console.log;
    const origInfo = console.info;
    const origWarn = console.warn;
    const origError = console.error;

    function formatArg(arg) {
      if (arg instanceof Error) return arg.stack || arg.message || String(arg);
      if (typeof arg === 'object' && arg !== null) {
        try { return JSON.stringify(arg, null, 2); } catch { return String(arg); }
      }
      return String(arg);
    }

    function send(level, args) {
      const message = args.map(formatArg).join(' ');
      window.parent.postMessage({ type: 'WESAI_CONSOLE', level, message, timestamp: Date.now() }, '*');
      if (typeof window.__wesaiRenderLog === 'function') {
        window.__wesaiRenderLog(level, message);
      }
    }

    console.log = function(...args) { origLog.apply(console, args); send('log', args); };
    console.info = function(...args) { origInfo.apply(console, args); send('log', args); };
    console.warn = function(...args) { origWarn.apply(console, args); send('warn', args); };
    console.error = function(...args) { origError.apply(console, args); send('error', args); };

    window.onerror = function(msg, url, line, col, error) {
      const detail = error && error.message ? error.message : String(msg);
      send('error', [detail + (line ? ' (line ' + line + ')' : '')]);
    };

    window.addEventListener('unhandledrejection', function(event) {
      const reason = event.reason;
      const formatted = reason && reason.message ? reason.message : formatArg(reason);
      send('error', ['Unhandled Promise Rejection: ' + formatted]);
    });
  })();
</script>
`;

/**
 * Removes <script> blocks and inline event-handler attributes for static
 * card thumbnails where scripts are intentionally disabled.
 */
export function stripScriptTagsForStaticPreview(source: string): string {
  let out = source.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '');
  // Guard against unclosed trailing <script> tags
  out = out.replace(/<script\b[\s\S]*$/gi, '');
  // Strip inline on* event handler attributes (best-effort defense in depth alongside sandbox="")
  out = out.replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  return out;
}

function buildScriptRunnerSrcDoc(code: string, isTs: boolean, titleLabel: string): string {
  const preparedCode = isTs ? stripBasicTypeScriptTypes(code) : code;
  const safeCode = escapeInlineScriptContent(preparedCode);
  const safeTitle = titleLabel.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const noteText = isTs
    ? 'TypeScript annotations are stripped for browser execution. Complex compile-only syntax may require a build step.'
    : 'Executed in an isolated browser sandbox frame.';

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${safeTitle}</title>
    <style>
      :root {
        color-scheme: dark light;
        --bg: #0d0d0f;
        --surface: #141418;
        --border: rgba(255, 255, 255, 0.08);
        --text: #e4e4e7;
        --muted: #71717a;
        --log-bg: rgba(255, 255, 255, 0.03);
        --warn-bg: rgba(217, 119, 6, 0.12);
        --warn-border: rgba(245, 158, 11, 0.28);
        --warn-text: #fcd34d;
        --err-bg: rgba(220, 38, 38, 0.12);
        --err-border: rgba(248, 113, 113, 0.32);
        --err-text: #fca5a5;
        --ok-text: #34d399;
      }
      @media (prefers-color-scheme: light) {
        :root {
          --bg: #fafafa;
          --surface: #ffffff;
          --border: #e4e4e7;
          --text: #18181b;
          --muted: #71717a;
          --log-bg: #f4f4f5;
          --warn-bg: #fef3c7;
          --warn-border: #fcd34d;
          --warn-text: #92400e;
          --err-bg: #fee2e2;
          --err-border: #fca5a5;
          --err-text: #991b1b;
          --ok-text: #047857;
        }
      }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        padding: 20px;
        min-height: 100vh;
        background: var(--bg);
        color: var(--text);
        font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        font-size: 13px;
        line-height: 1.5;
      }
      .header {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 12px;
        padding-bottom: 12px;
        margin-bottom: 14px;
        border-bottom: 1px solid var(--border);
      }
      .title {
        font-size: 13px;
        font-weight: 600;
        margin: 0;
      }
      .status {
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 11px;
        font-variant-numeric: tabular-nums;
        color: var(--ok-text);
      }
      .status.has-error {
        color: var(--err-text);
      }
      .note {
        color: var(--muted);
        font-size: 12px;
        margin: 0 0 14px;
      }
      #output {
        display: flex;
        flex-direction: column;
        gap: 6px;
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 12px;
      }
      .row {
        display: flex;
        gap: 10px;
        align-items: flex-start;
        padding: 8px 10px;
        border-radius: 6px;
        border: 1px solid var(--border);
        background: var(--log-bg);
        white-space: pre-wrap;
        word-break: break-word;
      }
      .row.warn {
        background: var(--warn-bg);
        border-color: var(--warn-border);
        color: var(--warn-text);
      }
      .row.error {
        background: var(--err-bg);
        border-color: var(--err-border);
        color: var(--err-text);
      }
      .time {
        color: var(--muted);
        font-size: 11px;
        font-variant-numeric: tabular-nums;
        flex-shrink: 0;
        user-select: none;
      }
      .empty {
        color: var(--muted);
        font-family: ui-sans-serif, system-ui, sans-serif;
        font-size: 12px;
        padding: 16px 0;
      }
      #dom-root:not(:empty) {
        margin-top: 16px;
        padding-top: 14px;
        border-top: 1px solid var(--border);
      }
    </style>
    <script>
      (function() {
        var count = 0;
        var errors = 0;
        window.__wesaiRenderLog = function(level, message) {
          var out = document.getElementById('output');
          var empty = document.getElementById('empty-state');
          var status = document.getElementById('run-status');
          if (!out) return;
          if (empty) empty.remove();
          count++;
          if (level === 'error') errors++;
          var row = document.createElement('div');
          row.className = 'row ' + level;
          var time = document.createElement('span');
          time.className = 'time';
          time.textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
          var msg = document.createElement('span');
          msg.textContent = message;
          row.appendChild(time);
          row.appendChild(msg);
          out.appendChild(row);
          if (status) {
            status.textContent = errors > 0
              ? errors + (errors === 1 ? ' error' : ' errors') + ' · ' + count + (count === 1 ? ' entry' : ' entries')
              : count + (count === 1 ? ' entry' : ' entries');
            if (errors > 0) status.classList.add('has-error');
          }
        };
      })();
    </script>
    ${CONSOLE_INTERCEPTOR_SCRIPT}
  </head>
  <body>
    <div class="header">
      <h1 class="title">${safeTitle}</h1>
      <span id="run-status" class="status">Completed</span>
    </div>
    <p class="note">${noteText}</p>
    <div id="output" role="log" aria-live="polite">
      <div id="empty-state" class="empty">Script finished with no console output. Use <code>console.log(...)</code> to inspect values.</div>
    </div>
    <div id="dom-root"></div>
    <script>
      try {
        ${safeCode}
      } catch (err) {
        console.error(err && err.message ? err.message : String(err));
      }
    </script>
  </body>
</html>`;
}

function applyHtmlRootTheme(html: string, theme?: 'light' | 'dark'): string {
  if (theme !== 'dark') return html;
  return html.replace(/<html(\b[^>]*)>/i, (full, attrs: string) => {
    if (/\bclass\s*=\s*"([^"]*)"/i.test(attrs)) {
      return full.replace(/\bclass\s*=\s*"([^"]*)"/i, (m, cls: string) =>
        /\bdark\b/.test(cls) ? m : `class="${cls} dark"`
      );
    }
    if (/\bclass\s*=\s*'([^']*)'/i.test(attrs)) {
      return full.replace(/\bclass\s*=\s*'([^']*)'/i, (m, cls: string) =>
        /\bdark\b/.test(cls) ? m : `class='${cls} dark'`
      );
    }
    return `<html${attrs} class="dark">`;
  });
}

const STATIC_THUMBNAIL_STYLE = `<style>html, body { overflow: hidden !important; pointer-events: none !important; user-select: none !important; }</style>`;

export interface BuildArtifactSrcDocOptions {
  scriptsEnabled?: boolean;
  theme?: 'light' | 'dark';
  /** Optional parent-persisted storage seed injected synchronously before app code executes. */
  storageSeed?: ArtifactStorageSnapshot;
  /** When true, enables postMessage write-back from the iframe's localStorage shim to the parent. */
  storageBridgeEnabled?: boolean;
}

/**
 * Shared sandbox srcDoc generator used by both the full interactive ArtifactPreview
 * (scriptsEnabled: true) and lightweight card thumbnails (scriptsEnabled: false).
 */
export function buildArtifactSrcDoc(
  code: string,
  language: string,
  fileName?: string | null,
  options: BuildArtifactSrcDocOptions = {}
): string {
  const scriptsEnabled = options.scriptsEnabled !== false;
  const theme = options.theme;
  const storageSeedScript =
    scriptsEnabled && (options.storageBridgeEnabled || options.storageSeed)
      ? buildStorageSeedScript(options.storageSeed || {})
      : '';
  const headInterceptor = storageSeedScript
    ? `${storageSeedScript}\n${CONSOLE_INTERCEPTOR_SCRIPT}`
    : CONSOLE_INTERCEPTOR_SCRIPT;

  // 1a. Multi-file React Manifest Sandbox Runner
  if (scriptsEnabled) {
    const manifest = parseArtifactManifest(code, language, fileName);
    if (manifest) {
      const label = fileName || 'React Multi-File Preview';
      return buildMultiFileReactSandboxSrcDoc(manifest, label, headInterceptor, theme);
    }
  }

  // 1b. Single-file React / JSX / TSX Sandbox Runner
  if (scriptsEnabled && isReactRunnableCode(code, language, fileName)) {
    const isTs = isTypeScriptLanguage(language, fileName);
    const label = fileName || (isTs ? 'React TSX Preview' : 'React JSX Preview');
    return buildReactSandboxSrcDoc(code, isTs, label, headInterceptor, theme);
  }

  // 1c. JS / TS Sandbox Runner (only executes when scripts are enabled)
  if (scriptsEnabled && isScriptRunnableLanguage(language, fileName)) {
    const isTs = isTypeScriptLanguage(language, fileName);
    const label = fileName || (isTs ? 'TypeScript Sandbox Output' : 'JavaScript Sandbox Output');
    const base = buildScriptRunnerSrcDoc(code, isTs, label);
    return storageSeedScript ? base.replace(CONSOLE_INTERCEPTOR_SCRIPT, headInterceptor) : base;
  }

  // 2. SVG Handling: Center it and ensure it scales nicely
  if (isSvgRunnableLanguage(language, fileName) || (language === 'xml' && code.trim().startsWith('<svg'))) {
    const svgContent = scriptsEnabled ? code : stripScriptTagsForStaticPreview(code);
    const htmlClass = theme === 'dark' ? ' class="dark"' : '';
    return `<!DOCTYPE html>
<html lang="en"${htmlClass}>
  <head>
    <meta charset="utf-8" />
    <title>SVG Artifact Preview</title>
    <style>
      body {
        margin: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        height: 100vh;
        width: 100vw;
        background-color: transparent;
        overflow: hidden;
      }
      svg {
        max-width: 90%;
        max-height: 90%;
        width: auto;
        height: auto;
      }
    </style>
    ${scriptsEnabled ? headInterceptor : STATIC_THUMBNAIL_STYLE}
  </head>
  <body>${svgContent}</body>
</html>`;
  }

  // 3. HTML Handling: Smart Wrapping
  const preparedHtml = scriptsEnabled ? code : stripScriptTagsForStaticPreview(code);
  const trimmedCode = preparedHtml.trim();
  const isFullDocument =
    trimmedCode.toLowerCase().startsWith('<!doctype') ||
    trimmedCode.toLowerCase().startsWith('<html');

  if (isFullDocument) {
    const headInjection = scriptsEnabled ? headInterceptor : STATIC_THUMBNAIL_STYLE;
    const withHead = trimmedCode.toLowerCase().includes('</head>')
      ? trimmedCode.replace(/<\/head>/i, `${headInjection}</head>`)
      : `${headInjection}\n${trimmedCode}`;
    return applyHtmlRootTheme(withHead, theme);
  }

  const isDark = theme === 'dark';
  const htmlClass = isDark ? ' class="dark"' : '';
  const bodyColors = theme
    ? isDark
      ? 'color: #f4f4f5; background-color: #111114;'
      : 'color: #18181b; background-color: #fafafa;'
    : `color: #121212;
      }
      @media (prefers-color-scheme: dark) {
        body { color: #f4f4f5; background-color: #121212; }
      }
      body {`;

  return `<!DOCTYPE html>
<html lang="en"${htmlClass}>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>HTML Artifact Preview</title>
    <style>
      body {
        margin: 0;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
        padding: 20px;
        ${bodyColors}
      }
    </style>
    ${scriptsEnabled ? headInterceptor : STATIC_THUMBNAIL_STYLE}
  </head>
  <body>
    ${preparedHtml}
  </body>
</html>`;
}

