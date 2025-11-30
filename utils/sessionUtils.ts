import { Session } from '../types';

export const GROUP_ORDER = ['Today', 'Yesterday', 'Previous 7 Days', 'Previous 30 Days', 'Older'];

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
    
    const filtered = sessions
        .filter(s => !searchQuery.trim() || s.title.toLowerCase().includes(searchQuery.toLowerCase()))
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

/**
 * Efficiently checks if the session list metadata has changed.
 * This is crucial for performance: it ignores message content updates (streaming)
 * and only returns true if Titles, IDs, Modes, or Timestamps change.
 */
export const haveSessionsChanged = (prev: Session[], next: Session[]): boolean => {
    if (prev.length !== next.length) return true;

    // Check first 10 for speed (heuristic optimization)
    // Most changes happen at the top of the list (recent conversations)
    const limit = Math.min(prev.length, 10);
    
    for (let i = 0; i < limit; i++) {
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