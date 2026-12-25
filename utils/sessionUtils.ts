import { Session, Role } from '../types';

export const GROUP_ORDER = ['Today', 'Yesterday', 'Previous 7 Days', 'Previous 30 Days', 'Older'];

export type SessionSortMode = 'date' | 'mode' | 'alpha';

export interface SessionGroup {
    name: string;
    items: Session[];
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

function filterSessions(sessions: Session[], searchQuery: string): Session[] {
    const trimmedQuery = searchQuery.trim().toLowerCase();
    return sessions.filter(s => {
        if (!trimmedQuery) return true;
        if (s.title.toLowerCase().includes(trimmedQuery)) return true;
        return s.messages.some(m => m.content && m.content.toLowerCase().includes(trimmedQuery));
    });
}

/**
 * Groups sessions into time buckets (Today, Yesterday, etc.)
 * Filtering by search query is also handled here to centralize list logic.
 */
export const groupSessionsByDate = (sessions: Session[], searchQuery: string): Record<string, Session[]> => {
    const groups: Record<string, Session[]> = {
        'Today': [],
        'Yesterday': [],
        'Previous 7 Days': [],
        'Previous 30 Days': [],
        'Older': []
    };
    
    const filtered = filterSessions(sessions, searchQuery)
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
    sortMode: SessionSortMode = 'date'
): SessionGroup[] => {
    if (sortMode === 'date') {
        const byDate = groupSessionsByDate(sessions, searchQuery);
        return GROUP_ORDER
            .map(name => ({ name, items: byDate[name] || [] }))
            .filter(g => g.items.length > 0);
    }

    if (sortMode === 'mode') {
        const filtered = filterSessions(sessions, searchQuery)
            .sort((a, b) => b.updatedAt - a.updatedAt);
        const byMode = new Map<Session['mode'], Session[]>();
        for (const m of MODE_ORDER) byMode.set(m, []);
        for (const s of filtered) {
            const list = byMode.get(s.mode) ?? byMode.get('chat')!;
            list.push(s);
        }
        return MODE_ORDER
            .map(m => ({ name: MODE_LABELS[m], items: byMode.get(m) || [] }))
            .filter(g => g.items.length > 0);
    }

    // Alphabetical (A-Z) buckets
    const filtered = filterSessions(sessions, searchQuery)
        .sort((a, b) => (a.title || '').localeCompare(b.title || ''));
    const buckets: Record<(typeof ALPHA_BUCKETS)[number], Session[]> = {
        'A – F': [],
        'G – M': [],
        'N – S': [],
        'T – Z': [],
        '0 – 9 & Other': [],
    };
    for (const s of filtered) {
        const firstChar = (s.title || '').trim().charAt(0).toUpperCase();
        if (firstChar >= 'A' && firstChar <= 'F') buckets['A – F'].push(s);
        else if (firstChar >= 'G' && firstChar <= 'M') buckets['G – M'].push(s);
        else if (firstChar >= 'N' && firstChar <= 'S') buckets['N – S'].push(s);
        else if (firstChar >= 'T' && firstChar <= 'Z') buckets['T – Z'].push(s);
        else buckets['0 – 9 & Other'].push(s);
    }
    return ALPHA_BUCKETS
        .map(name => ({ name, items: buckets[name] }))
        .filter(g => g.items.length > 0);
};

/**
 * Efficiently checks if the session list metadata has changed.
 * Ignores message content updates (streaming) and only returns true
 * if Titles, IDs, Modes, or Timestamps change.
 */
export const haveSessionsChanged = (prev: Session[], next: Session[]): boolean => {
    if (prev.length !== next.length) return true;

    for (let i = 0; i < prev.length; i++) {
        if (
            prev[i].id !== next[i].id ||
            prev[i].updatedAt !== next[i].updatedAt ||
            prev[i].title !== next[i].title ||
            prev[i].mode !== next[i].mode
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