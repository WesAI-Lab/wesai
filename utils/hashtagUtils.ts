import { normalizeTag } from './sessionUtils';
import type { TagSearchEntry } from './globalSearchUtils';

export interface ActiveHashtagToken {
  start: number;
  end: number;
  query: string;
}

const VALID_PREFIX_CHARS = /[\s([{"'`]/;
const TOKEN_CHAR = /[a-zA-Z0-9\-_]/;

/**
 * Finds the active #tag token under the textarea caret so typing '#'
 * triggers inline autocomplete without misfiring on URL anchors or "C#".
 */
export function findActiveHashtagToken(text: string, caretPos: number): ActiveHashtagToken | null {
  if (!text) return null;
  const clampedCaret = Math.max(0, Math.min(caretPos, text.length));

  // Scan backwards from the caret until whitespace or '#'
  let hashIdx = -1;
  for (let i = clampedCaret - 1; i >= 0; i--) {
    const ch = text[i];
    if (ch === '#') {
      hashIdx = i;
      break;
    }
    if (!TOKEN_CHAR.test(ch)) {
      return null;
    }
  }

  if (hashIdx === -1) return null;

  // Must be at start of text or preceded by whitespace / opening delimiter
  if (hashIdx > 0 && !VALID_PREFIX_CHARS.test(text[hashIdx - 1])) {
    return null;
  }

  // Extend end to cover any remaining token chars immediately after the caret
  let end = clampedCaret;
  while (end < text.length && TOKEN_CHAR.test(text[end])) {
    end++;
  }

  const rawQuery = text.slice(hashIdx + 1, clampedCaret);
  const query = normalizeTag(rawQuery);

  return {
    start: hashIdx,
    end,
    query,
  };
}

/**
 * Filters and ranks available chat tags for composer autocomplete:
 * exact match > prefix match > substring match > usage count desc > alpha.
 */
export function filterHashtagSuggestions(
  tags: readonly TagSearchEntry[],
  query: string,
  limit = 8
): TagSearchEntry[] {
  if (!tags.length) return [];
  const cleanQuery = normalizeTag(query || '');

  if (!cleanQuery) {
    return tags.slice(0, limit);
  }

  return tags
    .map((entry) => {
      const tag = entry.tag.toLowerCase();
      let score = 0;
      if (tag === cleanQuery) score = 1000;
      else if (tag.startsWith(cleanQuery)) score = 600;
      else if (tag.includes(cleanQuery)) score = 300;
      return { entry, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || b.entry.count - a.entry.count || a.entry.tag.localeCompare(b.entry.tag))
    .slice(0, limit)
    .map((item) => item.entry);
}

/**
 * Replaces the active #token with the selected normalized tag and places the
 * caret right after the trailing space so typing can continue smoothly.
 */
export function applyHashtagSuggestion(
  text: string,
  token: ActiveHashtagToken,
  selectedTag: string
): { nextText: string; nextCaret: number } {
  const clean = normalizeTag(selectedTag);
  const before = text.slice(0, token.start);
  const after = text.slice(token.end);
  const needsSpace = after.length === 0 || !/^\s/.test(after);
  const insert = `#${clean}${needsSpace ? ' ' : ''}`;
  return {
    nextText: `${before}${insert}${after}`,
    nextCaret: before.length + insert.length,
  };
}
