import { Session, Role } from '../types';

export const GROUP_ORDER = ['Today', 'Yesterday', 'Previous 7 Days', 'Previous 30 Days', 'Older'];
export const PINNED_GROUP_NAME = 'Pinned';
export const UNTAGGED_GROUP_NAME = 'Untagged';
export const MAX_SESSION_TAGS = 5;
export const MAX_TAG_LENGTH = 24;

export type SessionSortMode = 'date' | 'mode' | 'alpha' | 'tag';

export interface SessionGroup {
    name: string;
    items: Session[];
    isPinned?: boolean;
}

const MODE_LABELS: Record<Session['mode'], string> = {
    chat: 'General Chat',
    thinking: 'Deep Reasoning',
    search: 'Web Search',
    image: 'Image Studio',
    video: 'Video Lens',
    fast: 'Fast Mode',
    live: 'Live Voice',
};

const MODE_ORDER: Session['mode'][] = ['chat', 'thinking', 'search', 'image', 'video', 'fast', 'live'];

const ALPHA_BUCKETS = ['A – F', 'G – M', 'N – S', 'T – Z', '0 – 9 & Other'] as const;

export function normalizeTag(raw: string): string {
    return raw
        .trim()
        .replace(/^#+/, '')
        .toLowerCase()
        .replace(/\s+/g, '-')
        .replace(/[^a-z0-9\-_]/g, '')
        .slice(0, MAX_TAG_LENGTH);
}

export function normalizeSessionTags(tags?: string[]): string[] {
    if (!Array.isArray(tags) || tags.length === 0) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const raw of tags) {
        if (typeof raw !== 'string') continue;
        const clean = normalizeTag(raw);
        if (clean && !seen.has(clean)) {
            seen.add(clean);
            out.push(clean);
            if (out.length >= MAX_SESSION_TAGS) break;
        }
    }
    return out;
}

export function collectAllTags(sessions: Session[]): string[] {
    const counts = new Map<string, number>();
    for (const s of sessions) {
        if (s.archived) continue;
        for (const tag of normalizeSessionTags(s.tags)) {
            counts.set(tag, (counts.get(tag) ?? 0) + 1);
        }
    }
    return Array.from(counts.entries())
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .map(([tag]) => tag);
}

function filterSessions(
    sessions: Session[],
    searchQuery: string,
    activeTag?: string | null
): Session[] {
    const trimmedQuery = searchQuery.trim().toLowerCase();
    const cleanTag = activeTag ? normalizeTag(activeTag) : '';

    return sessions.filter(s => {
        if (cleanTag) {
            const sessionTags = normalizeSessionTags(s.tags);
            if (!sessionTags.includes(cleanTag)) return false;
        }
        if (!trimmedQuery) return true;
        if (s.title.toLowerCase().includes(trimmedQuery)) return true;
        if (normalizeSessionTags(s.tags).some(t => t.includes(trimmedQuery))) return true;
        return s.messages.some(m => m.content && m.content.toLowerCase().includes(trimmedQuery));
    });
}

/**
 * Splits active sessions and archived sessions cleanly.
 */
export function partitionArchivedSessions(
    sessions: Session[],
    searchQuery = '',
    activeTag?: string | null
): { active: Session[]; archived: Session[] } {
    const filtered = filterSessions(sessions, searchQuery, activeTag);
    const active: Session[] = [];
    const archived: Session[] = [];
    for (const s of filtered) {
        if (s.archived) archived.push(s);
        else active.push(s);
    }
    archived.sort((a, b) => b.updatedAt - a.updatedAt);
    return { active, archived };
}

/**
 * Groups sessions into time buckets (Today, Yesterday, etc.)
 * Filtering by search query is also handled here to centralize list logic.
 */
export const groupSessionsByDate = (
    sessions: Session[],
    searchQuery: string,
    activeTag?: string | null
): Record<string, Session[]> => {
    const groups: Record<string, Session[]> = {
        'Today': [],
        'Yesterday': [],
        'Previous 7 Days': [],
        'Previous 30 Days': [],
        'Older': []
    };

    const filtered = filterSessions(sessions, searchQuery, activeTag)
        .sort((a, b) => b.updatedAt - a.updatedAt);

    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const yesterday = new Date(today); yesterday.setDate(yesterday.getDate() - 1);
    const lastWeek = new Date(today); lastWeek.setDate(lastWeek.getDate() - 7);
    const lastMonth = new Date(today); lastMonth.setDate(lastMonth.getDate() - 30);

    filtered.forEach(session => {
        const date = new Date(session.updatedAt);
        if (date >= today) groups['Today'].push(session);
        else if (date >= yesterday) groups['Yesterday'].push(session);
        else if (date >= lastWeek) groups['Previous 7 Days'].push(session);
        else if (date >= lastMonth) groups['Previous 30 Days'].push(session);
        else groups['Older'].push(session);
    });

    return groups;
};

export const groupSessions = (
    sessions: Session[],
    searchQuery: string,
    sortMode: SessionSortMode = 'date',
    activeTag?: string | null
): SessionGroup[] => {
    const activeSessions = filterSessions(
        sessions.filter(s => !s.archived),
        searchQuery,
        activeTag
    );

    const pinned = activeSessions
        .filter(s => Boolean(s.pinned))
        .sort((a, b) => b.updatedAt - a.updatedAt);
    const regular = activeSessions.filter(s => !s.pinned);

    const result: SessionGroup[] = [];
    if (pinned.length > 0) {
        result.push({ name: PINNED_GROUP_NAME, items: pinned, isPinned: true });
    }

    if (sortMode === 'date') {
        const byDate = groupSessionsByDate(regular, '', null);
        const dateGroups = GROUP_ORDER
            .map(name => ({ name, items: byDate[name] || [] }))
            .filter(g => g.items.length > 0);
        return [...result, ...dateGroups];
    }

    if (sortMode === 'mode') {
        const sorted = [...regular].sort((a, b) => b.updatedAt - a.updatedAt);
        const byMode = new Map<Session['mode'], Session[]>();
        for (const m of MODE_ORDER) byMode.set(m, []);
        for (const s of sorted) {
            const list = byMode.get(s.mode) ?? byMode.get('chat')!;
            list.push(s);
        }
        const modeGroups = MODE_ORDER
            .map(m => ({ name: MODE_LABELS[m], items: byMode.get(m) || [] }))
            .filter(g => g.items.length > 0);
        return [...result, ...modeGroups];
    }

    if (sortMode === 'tag') {
        const sorted = [...regular].sort((a, b) => b.updatedAt - a.updatedAt);
        const cleanActiveTag = activeTag ? normalizeTag(activeTag) : '';
        const byTag = new Map<string, Session[]>();
        const untagged: Session[] = [];
        for (const s of sorted) {
            const sessionTags = normalizeSessionTags(s.tags);
            if (sessionTags.length === 0) {
                untagged.push(s);
                continue;
            }
            const groupTag = cleanActiveTag && sessionTags.includes(cleanActiveTag)
                ? cleanActiveTag
                : sessionTags[0];
            const list = byTag.get(groupTag);
            if (list) list.push(s);
            else byTag.set(groupTag, [s]);
        }
        const tagGroups: SessionGroup[] = Array.from(byTag.entries())
            .sort((a, b) => a[0].localeCompare(b[0]))
            .map(([tag, items]) => ({ name: `#${tag}`, items }));
        if (untagged.length > 0) {
            tagGroups.push({ name: UNTAGGED_GROUP_NAME, items: untagged });
        }
        return [...result, ...tagGroups];
    }

    // Alphabetical (A-Z) buckets
    const sorted = [...regular].sort((a, b) => (a.title || '').localeCompare(b.title || ''));
    const buckets: Record<(typeof ALPHA_BUCKETS)[number], Session[]> = {
        'A – F': [],
        'G – M': [],
        'N – S': [],
        'T – Z': [],
        '0 – 9 & Other': [],
    };
    for (const s of sorted) {
        const firstChar = (s.title || '').trim().charAt(0).toUpperCase();
        if (firstChar >= 'A' && firstChar <= 'F') buckets['A – F'].push(s);
        else if (firstChar >= 'G' && firstChar <= 'M') buckets['G – M'].push(s);
        else if (firstChar >= 'N' && firstChar <= 'S') buckets['N – S'].push(s);
        else if (firstChar >= 'T' && firstChar <= 'Z') buckets['T – Z'].push(s);
        else buckets['0 – 9 & Other'].push(s);
    }
    const alphaGroups = ALPHA_BUCKETS
        .map(name => ({ name, items: buckets[name] }))
        .filter(g => g.items.length > 0);
    return [...result, ...alphaGroups];
};

function tagsFingerprint(tags?: string[]): string {
    return normalizeSessionTags(tags).join('|');
}

/**
 * Efficiently checks if the session list metadata has changed.
 * Ignores message content updates (streaming) and only returns true
 * if Titles, IDs, Modes, Timestamps, Pin, Archive, or Tags change.
 */
export const haveSessionsChanged = (prev: Session[], next: Session[]): boolean => {
    if (prev.length !== next.length) return true;

    for (let i = 0; i < prev.length; i++) {
        if (
            prev[i].id !== next[i].id ||
            prev[i].updatedAt !== next[i].updatedAt ||
            prev[i].title !== next[i].title ||
            prev[i].mode !== next[i].mode ||
            Boolean(prev[i].pinned) !== Boolean(next[i].pinned) ||
            Boolean(prev[i].archived) !== Boolean(next[i].archived) ||
            (prev[i].projectId || '') !== (next[i].projectId || '') ||
            tagsFingerprint(prev[i].tags) !== tagsFingerprint(next[i].tags) ||
            isSessionEmpty(prev[i]) !== isSessionEmpty(next[i])
        ) {
            return true;
        }
    }

    return false;
};

/**
 * Returns true when a session has no user prompts yet (only the optional initial greeting).
 */
export const isSessionEmpty = (session?: Session | null): boolean => {
    if (!session) return false;
    return session.messages.length <= 1 && !session.messages.some((m) => m.role === Role.USER);
};

/**
 * Separates non-archived empty new chats so they stay pinned at the top of the
 * sidebar regardless of sort mode or active tag filter.
 */
export const splitEmptyNewSessions = (
    sessions: Session[]
): { emptySessions: Session[]; otherSessions: Session[] } => {
    const emptySessions: Session[] = [];
    const otherSessions: Session[] = [];
    for (const s of sessions) {
        if (!s.archived && isSessionEmpty(s)) {
            emptySessions.push(s);
        } else {
            otherSessions.push(s);
        }
    }
    emptySessions.sort((a, b) => b.updatedAt - a.updatedAt);
    return { emptySessions, otherSessions };
};