
import { Session } from '../types';
import { v4 as uuidv4 } from 'uuid';
import { supabase } from './supabaseClient';

// Table name in Supabase
const TABLE_NAME = 'wesai_sessions';
const LS_CACHE_KEY = 'wesai_sessions_cache';

// --- Caching Layer Configuration ---
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 Minutes
let lastFetchTime = 0;

/**
 * [WesAI Optimization]
 * Pre-hydrate memoryCache from LocalStorage immediately to avoid UI flicker on load.
 */
let memoryCache: Session[] | null = (typeof window !== 'undefined') 
    ? (() => {
        try {
            const local = localStorage.getItem(LS_CACHE_KEY);
            return local ? JSON.parse(local) : null;
        } catch (e) {
            return null;
        }
    })() 
    : null;

/**
 * Helper to update the cache ensuring proper sorting (Newest first)
 */
const updateCache = (sessions: Session[]) => {
  const sorted = sessions.sort((a, b) => b.updatedAt - a.updatedAt);
  memoryCache = sorted;
  lastFetchTime = Date.now();
  
  // Persist to LocalStorage for offline/reload support (Top 50 sessions)
  if (typeof window !== 'undefined') {
      try {
          localStorage.setItem(LS_CACHE_KEY, JSON.stringify(sorted.slice(0, 50)));
      } catch (e) {
          console.warn("Failed to save sessions to LocalStorage", e);
      }
  }
};

/**
 * Loads sessions from Supabase with Caching Strategy.
 * 1. Checks memory cache.
 * 2. Checks LocalStorage (Instant Load).
 * 3. Fetches from Supabase (Background Revalidation).
 */
export const loadSessions = async (forceRefresh = false): Promise<Session[]> => {
  try {
    // 1. If we have memory cache and it's fresh, return immediately.
    const isCacheValid = memoryCache && (Date.now() - lastFetchTime < CACHE_TTL_MS);
    if (!forceRefresh && isCacheValid) {
        return memoryCache!;
    }

    // 2. Hydrate from LocalStorage if Memory is empty (Instant Load)
    if (!memoryCache && typeof window !== 'undefined') {
        const local = localStorage.getItem(LS_CACHE_KEY);
        if (local) {
            try {
                const parsed = JSON.parse(local);
                if (Array.isArray(parsed) && parsed.length > 0) {
                    memoryCache = parsed;
                    // Trigger a background refresh without blocking the return
                    backgroundSync(); 
                    return parsed;
                }
            } catch (e) {
                console.warn("Invalid LocalStorage cache", e);
            }
        }
    }

    // 3. Fetch from Network
    const { data, error } = await supabase
      .from(TABLE_NAME)
      .select('body')
      .order('updated_at', { ascending: false });

    if (error) {
      console.error('Error loading sessions from Supabase:', error.message);
      return memoryCache || [];
    }

    const sessions = data ? data.map((row: any) => row.body) : [];
    updateCache(sessions);
    return sessions;

  } catch (e) {
    console.error('Unexpected error loading sessions:', e);
    return memoryCache || [];
  }
};

/**
 * Silent background sync to keep cache warm and valid.
 */
async function backgroundSync() {
    try {
        const { data } = await supabase
          .from(TABLE_NAME)
          .select('body')
          .order('updated_at', { ascending: false });
        
        if (data) {
            const sessions = data.map((row: any) => row.body);
            updateCache(sessions);
        }
    } catch (e) {
        // Fail silently in background
    }
}

/**
 * Saves (Upserts) a session to Supabase.
 * Updates the local cache immediately (Optimistic UI).
 */
export const saveSession = async (session: Session, userId?: string): Promise<void> => {
  try {
    // 1. Optimistic Cache Update (Write-Through)
    if (memoryCache) {
        const index = memoryCache.findIndex(s => s.id === session.id);
        const updatedCache = [...memoryCache];
        if (index >= 0) {
            updatedCache[index] = session;
        } else {
            updatedCache.unshift(session);
        }
        updateCache(updatedCache);
    } else {
        updateCache([session]);
    }

    // 2. Database Sync
    let targetUserId = userId;
    if (!targetUserId) {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;
        targetUserId = user.id;
    }

    const { error } = await supabase
      .from(TABLE_NAME)
      .upsert({
        id: session.id,
        user_id: targetUserId,
        title: session.title,
        mode: session.mode,
        body: session,
        updated_at: new Date().toISOString()
      });

    if (error) console.error('Supabase Save Error:', error.message);
  } catch (e) {
    console.error('Unexpected Save Error:', e);
  }
};

export const deleteSession = async (id: string): Promise<void> => {
  try {
    if (memoryCache) {
        updateCache(memoryCache.filter(s => s.id !== id));
    }
    await supabase.from(TABLE_NAME).delete().eq('id', id);
  } catch (e) {
    console.error('Unexpected Delete Error:', e);
  }
};

export const deleteAllSessions = async (): Promise<void> => {
  try {
    memoryCache = [];
    lastFetchTime = Date.now();
    if (typeof window !== 'undefined') localStorage.removeItem(LS_CACHE_KEY);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    await supabase.from(TABLE_NAME).delete().eq('user_id', user.id);
  } catch (e) {
    console.error('Unexpected Mass Delete Error:', e);
  }
};

export const createNewSession = (mode: 'chat' | 'image' | 'video' | 'thinking' | 'search' | 'fast' = 'chat'): Session => {
  return {
    id: uuidv4(),
    title: 'New Conversation',
    messages: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
    mode
  };
};

export const updateSessionTitle = async (id: string, newTitle: string, currentSession: Session, userId?: string) => {
    const updatedSession = { ...currentSession, title: newTitle };
    await saveSession(updatedSession, userId);
}
