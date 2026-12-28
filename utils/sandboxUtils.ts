/**
 * Shared helpers for runnable code blocks (HTML, SVG, JavaScript, TypeScript)
 * and safe client-side sandboxed execution inside ArtifactPanel.
 */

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
    isScriptRunnableLanguage(language, fileName)
  );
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
