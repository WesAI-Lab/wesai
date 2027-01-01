export const DEFAULT_EXCLUDED_CONTEXT_PATTERNS: readonly string[] = [
  '.env',
  '.env.*',
  '*.pem',
  '*.key',
  'credentials*',
  'secrets*',
  'id_rsa*',
  '*.p12',
  '*.pfx',
  '*service-account*.json',
];

export interface ContextFilterMatch {
  excluded: boolean;
  matchedPattern?: string;
}

export function normalizeExcludedPatterns(raw: unknown): string[] {
  if (raw === undefined || raw === null) {
    return [...DEFAULT_EXCLUDED_CONTEXT_PATTERNS];
  }
  if (Array.isArray(raw)) {
    const cleaned = raw
      .map((item) => (typeof item === 'string' ? item.trim() : ''))
      .filter(Boolean);
    return Array.from(new Set(cleaned));
  }
  if (typeof raw === 'string') {
    return parsePatternsInput(raw);
  }
  return [...DEFAULT_EXCLUDED_CONTEXT_PATTERNS];
}

export function parsePatternsInput(input: string): string[] {
  const cleaned = input
    .split(/[\r\n,]+/)
    .map((part) => part.trim())
    .filter(Boolean);
  return Array.from(new Set(cleaned));
}

function escapeRegexChar(ch: string): string {
  return /[\\^$.|+()[\]{}]/.test(ch) ? `\\${ch}` : ch;
}

function globToRegExp(pattern: string): RegExp {
  const clean = pattern
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\.\/+/, '')
    .replace(/^\/+/, '');

  let regexStr = '^';
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (ch === '*') {
      if (clean[i + 1] === '*') {
        // Consume any trailing slash after ** so **/foo matches root-level foo too
        if (clean[i + 2] === '/') {
          regexStr += '(?:.*/)?';
          i += 2;
        } else {
          regexStr += '.*';
          i += 1;
        }
      } else {
        regexStr += '[^/]*';
      }
    } else if (ch === '?') {
      regexStr += '[^/]';
    } else {
      regexStr += escapeRegexChar(ch);
    }
  }
  regexStr += '$';
  return new RegExp(regexStr, 'i');
}

export function matchExcludedContextFile(
  fileName: string,
  patterns: readonly string[] = DEFAULT_EXCLUDED_CONTEXT_PATTERNS
): ContextFilterMatch {
  const normalizedPath = fileName.trim().replace(/\\/g, '/').replace(/^\.\/+/, '');
  if (!normalizedPath) {
    return { excluded: false };
  }

  const segments = normalizedPath.split('/').filter(Boolean);

  for (const rawPattern of patterns) {
    const pattern = rawPattern.trim();
    if (!pattern) continue;

    const cleanPattern = pattern.replace(/\\/g, '/').replace(/^\.\/+/, '').replace(/^\/+/, '');
    const regex = globToRegExp(cleanPattern);

    if (regex.test(normalizedPath)) {
      return { excluded: true, matchedPattern: pattern };
    }

    // For segment/filename patterns (e.g. .env, .env.*, *.pem, credentials*),
    // match any directory or file segment along the path.
    if (!cleanPattern.includes('/')) {
      for (const segment of segments) {
        if (regex.test(segment)) {
          return { excluded: true, matchedPattern: pattern };
        }
      }
    }
  }

  return { excluded: false };
}
