import type { Session } from '../types';
import { normalizeSessionTags, normalizeTag } from './sessionUtils';

export interface ParsedGlobalSearchQuery {
  raw: string;
  tagTokens: string[];
  hasBareHash: boolean;
  keywords: string[];
  keywordText: string;
}

export interface TagSearchEntry {
  tag: string;
  count: number;
  archivedCount: number;
  isRelated?: boolean;
}

export interface RankedSessionMatch {
  session: Session;
  score: number;
  orderedTags: string[];
  matchedTags: string[];
  matchedTitle: boolean;
  matchedBody: boolean;
}

export interface MemoryLike {
  id: string;
  content: string;
  tag: string;
  source: string;
  contextTags?: string[];
}

export function parseGlobalSearchQuery(rawQuery: string): ParsedGlobalSearchQuery {
  const raw = (rawQuery ?? '').trim();
  if (!raw) {
    return { raw: '', tagTokens: [], hasBareHash: false, keywords: [], keywordText: '' };
  }

  const tagTokens: string[] = [];
  const seenTags = new Set<string>();
  const keywords: string[] = [];
  let hasBareHash = false;

  for (const part of raw.split(/\s+/)) {
    if (!part) continue;
    if (part.startsWith('#')) {
      const cleaned = normalizeTag(part);
      if (cleaned) {
        if (!seenTags.has(cleaned)) {
          seenTags.add(cleaned);
          tagTokens.push(cleaned);
        }
      } else {
        hasBareHash = true;
      }
    } else {
      keywords.push(part.toLowerCase());
    }
  }

  return {
    raw,
    tagTokens,
    hasBareHash,
    keywords,
    keywordText: keywords.join(' '),
  };
}

/**
 * Aggregates tag usage counts across BOTH active and archived sessions as well as
 * memory contextTags so linked memories and chats share unified tag discovery.
 */
export function collectSearchTags(
  sessions: readonly Session[],
  memories: readonly MemoryLike[] = []
): TagSearchEntry[] {
  const map = new Map<string, { count: number; archivedCount: number }>();

  for (const session of sessions) {
    for (const tag of normalizeSessionTags(session.tags)) {
      const existing = map.get(tag) ?? { count: 0, archivedCount: 0 };
      existing.count += 1;
      if (session.archived) {
        existing.archivedCount += 1;
      }
      map.set(tag, existing);
    }
  }

  for (const memory of memories) {
    for (const tag of normalizeSessionTags(memory.contextTags)) {
      const existing = map.get(tag) ?? { count: 0, archivedCount: 0 };
      existing.count += 1;
      map.set(tag, existing);
    }
  }

  return Array.from(map.entries())
    .map(([tag, counts]) => ({
      tag,
      count: counts.count,
      archivedCount: counts.archivedCount,
    }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

function scoreTagQueryMatch(tag: string, terms: string[]): number {
  if (terms.length === 0) return 0;
  let best = 0;
  for (const term of terms) {
    if (!term) continue;
    if (tag === term) {
      best = Math.max(best, 1000);
    } else if (tag.startsWith(term)) {
      best = Math.max(best, 600);
    } else if (tag.includes(term)) {
      best = Math.max(best, 350);
    }
  }
  return best;
}

/**
 * Ranks and filters sessions with exact/partial tag matches prioritized above
 * title matches and message body matches. Ties break by most recent update.
 */
export function rankAndFilterSessions(params: {
  sessions: readonly Session[];
  parsedQuery: ParsedGlobalSearchQuery;
  activeTagFilter?: string | null;
}): RankedSessionMatch[] {
  const { sessions, parsedQuery, activeTagFilter } = params;
  const cleanActiveTag = activeTagFilter ? normalizeTag(activeTagFilter) : '';
  const { tagTokens, keywords, keywordText } = parsedQuery;
  const allTerms = Array.from(new Set([...tagTokens, ...keywords]));

  const results: RankedSessionMatch[] = [];

  for (const session of sessions) {
    const tags = normalizeSessionTags(session.tags);

    if (cleanActiveTag && !tags.includes(cleanActiveTag)) {
      continue;
    }

    // Every explicit #tag token must match at least one tag on the session
    if (tagTokens.length > 0) {
      const allHashMatch = tagTokens.every((tok) => tags.some((t) => t.includes(tok)));
      if (!allHashMatch) continue;
    }

    const titleLower = (session.title || '').toLowerCase();
    let score = 0;
    const matchedTagSet = new Set<string>();
    let matchedTitle = false;
    let matchedBody = false;

    // Score explicit #tag tokens
    for (const tok of tagTokens) {
      for (const t of tags) {
        const ts = scoreTagQueryMatch(t, [tok]);
        if (ts > 0) {
          matchedTagSet.add(t);
          score += ts;
        }
      }
    }

    if (keywords.length > 0) {
      // Every keyword must match somewhere (tag, title, or message content)
      let allKeywordsMatched = true;
      for (const kw of keywords) {
        const tagScoreForKw = tags.reduce((max, t) => {
          const ts = scoreTagQueryMatch(t, [kw]);
          if (ts > 0) matchedTagSet.add(t);
          return Math.max(max, ts);
        }, 0);

        const inTitle = titleLower.includes(kw);
        const inBody = session.messages.some((m) => (m.content || '').toLowerCase().includes(kw));

        if (tagScoreForKw === 0 && !inTitle && !inBody) {
          allKeywordsMatched = false;
          break;
        }

        score += tagScoreForKw;
        if (inTitle) {
          matchedTitle = true;
          score += titleLower === keywordText ? 260 : titleLower.startsWith(kw) ? 160 : 100;
        }
        if (inBody) {
          matchedBody = true;
          score += 20;
        }
      }

      if (!allKeywordsMatched) continue;
    }

    // Boost exact active tag filter slightly when combined with keyword search
    if (cleanActiveTag) {
      matchedTagSet.add(cleanActiveTag);
    }

    // Put active/matching tags first so they are never hidden behind "+N"
    const orderedTags = [...tags].sort((a, b) => {
      const aScore =
        (a === cleanActiveTag ? 3 : 0) +
        (matchedTagSet.has(a) ? 2 : 0) +
        scoreTagQueryMatch(a, allTerms) / 2000;
      const bScore =
        (b === cleanActiveTag ? 3 : 0) +
        (matchedTagSet.has(b) ? 2 : 0) +
        scoreTagQueryMatch(b, allTerms) / 2000;
      if (bScore !== aScore) return bScore - aScore;
      return 0;
    });

    results.push({
      session,
      score,
      orderedTags,
      matchedTags: Array.from(matchedTagSet),
      matchedTitle,
      matchedBody,
    });
  }

  results.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return (b.session.updatedAt || 0) - (a.session.updatedAt || 0);
  });

  return results;
}

/**
 * Returns clickable tag entries for the Global Search modal:
 * - When an active tag filter is selected, returns co-occurring related tags
 *   from the narrowed conversations so users can pivot smoothly.
 * - Otherwise returns matching tags (or top-used tags on empty query).
 */
export function getVisibleTagEntries(params: {
  allTags: readonly TagSearchEntry[];
  matchedSessions: readonly RankedSessionMatch[];
  parsedQuery: ParsedGlobalSearchQuery;
  activeTagFilter?: string | null;
  limit?: number;
}): TagSearchEntry[] {
  const { allTags, matchedSessions, parsedQuery, activeTagFilter, limit = 12 } = params;
  const cleanActiveTag = activeTagFilter ? normalizeTag(activeTagFilter) : '';
  const searchTerms = Array.from(new Set([...parsedQuery.tagTokens, ...parsedQuery.keywords]));

  if (cleanActiveTag) {
    const relatedCounts = new Map<string, { count: number; archivedCount: number }>();
    for (const match of matchedSessions) {
      for (const tag of normalizeSessionTags(match.session.tags)) {
        if (tag === cleanActiveTag) continue;
        const entry = relatedCounts.get(tag) ?? { count: 0, archivedCount: 0 };
        entry.count += 1;
        if (match.session.archived) entry.archivedCount += 1;
        relatedCounts.set(tag, entry);
      }
    }

    return Array.from(relatedCounts.entries())
      .map(([tag, counts]) => ({
        tag,
        count: counts.count,
        archivedCount: counts.archivedCount,
        isRelated: true,
      }))
      .filter((entry) => {
        if (searchTerms.length === 0) return true;
        return searchTerms.some((term) => entry.tag.includes(term));
      })
      .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag))
      .slice(0, limit);
  }

  if (searchTerms.length === 0) {
    return allTags.slice(0, limit);
  }

  return allTags
    .map((entry) => ({
      entry,
      score: scoreTagQueryMatch(entry.tag, searchTerms),
    }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || b.entry.count - a.entry.count || a.entry.tag.localeCompare(b.entry.tag))
    .slice(0, limit)
    .map((item) => item.entry);
}

/**
 * Filters saved memories with #tag normalization and tag-over-content ranking.
 */
export function filterAndRankMemories<T extends MemoryLike>(params: {
  memories: readonly T[];
  parsedQuery: ParsedGlobalSearchQuery;
  activeTagFilter?: string | null;
}): T[] {
  const { memories, parsedQuery, activeTagFilter } = params;
  const cleanActiveTag = activeTagFilter ? normalizeTag(activeTagFilter) : '';
  const { tagTokens, keywords } = parsedQuery;

  const scored: Array<{ item: T; score: number }> = [];

  for (const memory of memories) {
    const memTag = normalizeTag(memory.tag || '');
    const contextTags = normalizeSessionTags(memory.contextTags);
    const allMemTags = Array.from(new Set([memTag, ...contextTags].filter(Boolean)));
    const contentLower = (memory.content || '').toLowerCase();

    if (cleanActiveTag && !allMemTags.some((t) => t.includes(cleanActiveTag))) {
      continue;
    }

    if (
      tagTokens.length > 0 &&
      !tagTokens.every((tok) => allMemTags.some((t) => t.includes(tok)))
    ) {
      continue;
    }

    let score = 0;
    if (cleanActiveTag) {
      score += allMemTags.reduce((max, t) => Math.max(max, scoreTagQueryMatch(t, [cleanActiveTag])), 0);
    }
    for (const tok of tagTokens) {
      score += allMemTags.reduce((max, t) => Math.max(max, scoreTagQueryMatch(t, [tok])), 0);
    }

    let ok = true;
    for (const kw of keywords) {
      const ts = allMemTags.reduce((max, t) => Math.max(max, scoreTagQueryMatch(t, [kw])), 0);
      const inContent = contentLower.includes(kw);
      if (ts === 0 && !inContent) {
        ok = false;
        break;
      }
      score += ts + (inContent ? 20 : 0);
    }

    if (!ok) continue;
    scored.push({ item: memory, score });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.map((s) => s.item);
}

export function getGlobalSearchSnippet(session: Session, parsedQuery: ParsedGlobalSearchQuery): string {
  const needle = parsedQuery.keywords[0] || '';
  if (needle) {
    const matchedMsg = session.messages.find((m) => (m.content || '').toLowerCase().includes(needle));
    if (matchedMsg) {
      const idx = matchedMsg.content.toLowerCase().indexOf(needle);
      const start = Math.max(0, idx - 24);
      const prefix = start > 0 ? '…' : '';
      return prefix + matchedMsg.content.slice(start, start + 96);
    }
  }
  return session.messages[session.messages.length - 1]?.content.slice(0, 96) || 'Empty session';
}

export interface ArtifactSearchEntry {
  id: string;
  title: string;
  kind: string;
  language?: string;
  fileName?: string | null;
  sessionTitle?: string;
  content?: string;
  timestamp?: number;
}

export interface TemplateSearchEntry {
  id: string;
  title: string;
  summary: string;
  category: string;
  kind: string;
  fileName: string;
  source?: string;
}

export interface ProjectSearchEntry {
  id: string;
  name: string;
  description?: string;
  presetTags?: string[];
  updatedAt?: number;
}

export interface CommandActionEntry {
  id: string;
  label: string;
  description: string;
  keywords: string[];
}

export function parseCommandPaletteQuery(rawQuery: string): {
  isCommandMode: boolean;
  commandText: string;
  searchQuery: string;
} {
  const trimmed = (rawQuery ?? '').trim();
  if (trimmed.startsWith('>')) {
    const commandText = trimmed.slice(1).trim().toLowerCase();
    return { isCommandMode: true, commandText, searchQuery: '' };
  }
  return { isCommandMode: false, commandText: trimmed.toLowerCase(), searchQuery: trimmed };
}

export function filterQuickActions<T extends CommandActionEntry>(
  actions: readonly T[],
  rawCommandText: string
): T[] {
  const needle = (rawCommandText ?? '').trim().toLowerCase();
  if (!needle) return [...actions];
  const terms = needle.split(/\s+/).filter(Boolean);

  return actions
    .map((action) => {
      const labelLower = action.label.toLowerCase();
      const descLower = action.description.toLowerCase();
      const keywordsLower = action.keywords.map((k) => k.toLowerCase());

      let score = 0;
      for (const term of terms) {
        let matched = false;
        if (labelLower === term) {
          score += 500;
          matched = true;
        } else if (labelLower.startsWith(term)) {
          score += 300;
          matched = true;
        } else if (labelLower.includes(term)) {
          score += 180;
          matched = true;
        } else if (keywordsLower.some((k) => k.includes(term))) {
          score += 120;
          matched = true;
        } else if (descLower.includes(term)) {
          score += 60;
          matched = true;
        }
        if (!matched) return { action, score: 0 };
      }
      return { action, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.action.label.localeCompare(b.action.label))
    .map((entry) => entry.action);
}

export function rankAndFilterArtifacts<T extends ArtifactSearchEntry>(
  items: readonly T[],
  parsedQuery: ParsedGlobalSearchQuery
): T[] {
  const { keywords } = parsedQuery;
  if (keywords.length === 0) {
    return [...items].sort((a, b) => (b.timestamp ?? 0) - (a.timestamp ?? 0));
  }

  const scored: Array<{ item: T; score: number }> = [];
  for (const item of items) {
    const titleLower = (item.title || '').toLowerCase();
    const fileLower = (item.fileName || '').toLowerCase();
    const kindLower = (item.kind || '').toLowerCase();
    const langLower = (item.language || '').toLowerCase();
    const sessionLower = (item.sessionTitle || '').toLowerCase();
    const bodyLower = kindLower === 'image' ? '' : (item.content || '').toLowerCase();

    let score = 0;
    let ok = true;
    for (const kw of keywords) {
      let termScore = 0;
      if (titleLower.startsWith(kw)) termScore += 220;
      else if (titleLower.includes(kw)) termScore += 140;
      if (fileLower.includes(kw)) termScore += 110;
      if (kindLower === kw || langLower === kw) termScore += 90;
      else if (kindLower.includes(kw) || langLower.includes(kw)) termScore += 50;
      if (sessionLower.includes(kw)) termScore += 45;
      if (bodyLower && bodyLower.includes(kw)) termScore += 20;

      if (termScore === 0) {
        ok = false;
        break;
      }
      score += termScore;
    }

    if (!ok) continue;
    scored.push({ item, score });
  }

  scored.sort(
    (a, b) => b.score - a.score || (b.item.timestamp ?? 0) - (a.item.timestamp ?? 0)
  );
  return scored.map((s) => s.item);
}

export function rankAndFilterTemplates<T extends TemplateSearchEntry>(
  items: readonly T[],
  parsedQuery: ParsedGlobalSearchQuery
): T[] {
  const { keywords } = parsedQuery;
  if (keywords.length === 0) {
    return [...items];
  }

  const scored: Array<{ item: T; score: number }> = [];
  for (const item of items) {
    const titleLower = (item.title || '').toLowerCase();
    const summaryLower = (item.summary || '').toLowerCase();
    const categoryLower = (item.category || '').toLowerCase();
    const kindLower = (item.kind || '').toLowerCase();
    const fileLower = (item.fileName || '').toLowerCase();

    let score = 0;
    let ok = true;
    for (const kw of keywords) {
      let termScore = 0;
      if (titleLower.startsWith(kw)) termScore += 220;
      else if (titleLower.includes(kw)) termScore += 140;
      if (categoryLower.includes(kw) || kindLower.includes(kw)) termScore += 80;
      if (fileLower.includes(kw)) termScore += 70;
      if (summaryLower.includes(kw)) termScore += 45;

      if (termScore === 0) {
        ok = false;
        break;
      }
      score += termScore;
    }

    if (!ok) continue;
    scored.push({ item, score });
  }

  scored.sort((a, b) => b.score - a.score || a.item.title.localeCompare(b.item.title));
  return scored.map((s) => s.item);
}

export function rankAndFilterProjects<T extends ProjectSearchEntry>(
  items: readonly T[],
  parsedQuery: ParsedGlobalSearchQuery
): T[] {
  const { keywords, tagTokens } = parsedQuery;
  if (keywords.length === 0 && tagTokens.length === 0) {
    return [...items].sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
  }

  const scored: Array<{ item: T; score: number }> = [];
  for (const item of items) {
    const nameLower = (item.name || '').toLowerCase();
    const descLower = (item.description || '').toLowerCase();
    const tags = normalizeSessionTags(item.presetTags);

    if (
      tagTokens.length > 0 &&
      !tagTokens.every((tok) => tags.some((t) => t.includes(tok)))
    ) {
      continue;
    }

    let score = 0;
    for (const tok of tagTokens) {
      score += tags.reduce((max, t) => Math.max(max, scoreTagQueryMatch(t, [tok])), 0);
    }

    let ok = true;
    for (const kw of keywords) {
      let termScore = 0;
      if (nameLower.startsWith(kw)) termScore += 240;
      else if (nameLower.includes(kw)) termScore += 150;
      if (descLower.includes(kw)) termScore += 55;
      const tagScore = tags.reduce((max, t) => Math.max(max, scoreTagQueryMatch(t, [kw])), 0);
      termScore += tagScore;

      if (termScore === 0) {
        ok = false;
        break;
      }
      score += termScore;
    }

    if (!ok) continue;
    scored.push({ item, score });
  }

  scored.sort(
    (a, b) => b.score - a.score || (b.item.updatedAt ?? 0) - (a.item.updatedAt ?? 0)
  );
  return scored.map((s) => s.item);
}

export interface SkillSearchEntry {
  id: string;
  name: string;
  description?: string;
  category: string;
  instructions?: string;
  recommendedMode?: string;
}

export function rankAndFilterSkills<T extends SkillSearchEntry>(
  skills: readonly T[],
  parsedQuery: ParsedGlobalSearchQuery
): T[] {
  const { keywords } = parsedQuery;
  if (keywords.length === 0) {
    return [...skills];
  }

  const scored: Array<{ item: T; score: number }> = [];
  for (const skill of skills) {
    const nameLower = (skill.name || '').toLowerCase();
    const descLower = (skill.description || '').toLowerCase();
    const catLower = (skill.category || '').toLowerCase();
    const instrLower = (skill.instructions || '').toLowerCase();

    let score = 0;
    let ok = true;
    for (const kw of keywords) {
      let termScore = 0;
      if (nameLower.startsWith(kw)) termScore += 240;
      else if (nameLower.includes(kw)) termScore += 150;
      if (catLower.includes(kw)) termScore += 90;
      if (descLower.includes(kw)) termScore += 60;
      if (instrLower.includes(kw)) termScore += 25;

      if (termScore === 0) {
        ok = false;
        break;
      }
      score += termScore;
    }

    if (!ok) continue;
    scored.push({ item: skill, score });
  }

  scored.sort((a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name));
  return scored.map((s) => s.item);
}


