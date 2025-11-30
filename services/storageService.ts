import { Session } from '../types';
import { v4 as uuidv4 } from 'uuid';
import { supabase } from './supabaseClient';

// Table name in Supabase
const TABLE_NAME = 'wesai_sessions';

// --- Caching Layer Configuration ---
// We use an in-memory cache to prevent redundant network requests during the session.
// This acts as a "Write-Through" cache: we update it whenever we write to the DB.
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 Minutes
let memoryCache: Session[] | null = null;
let lastFetchTime = 0;

/**
 * Helper to update the cache ensuring proper sorting (Newest first)
 */
const updateCache = (sessions: Session[]) => {
  memoryCache = sessions.sort((a, b) => b.updatedAt - a.updatedAt);
  lastFetchTime = Date.now();
};

/**
 * Loads sessions from Supabase with Caching Strategy.
 * 1. Checks memory cache for freshness.
 * 2. If stale or empty, fetches from Supabase.
 * RLS Policies will ensure the user only receives their own sessions.
 */
export const loadSessions = async (forceRefresh = false): Promise<Session[]> => {
  try {
    // 1. Return Cache if valid
    const isCacheValid = memoryCache && (Date.now() - lastFetchTime < CACHE_TTL_MS);
    if (!forceRefresh && isCacheValid) {
        return memoryCache!;
    }

    // 2. Fetch from Network
    const { data, error } = await supabase
      .from(TABLE_NAME)
      .select('body')
      .order('updated_at', { ascending: false });

    if (error) {
      console.error('Error loading sessions from Supabase:', error.message);
      return memoryCache || []; // Fallback to cache if network fails
    }

    const sessions = data ? data.map((row: any) => row.body) : [];
    
    // 3. Hydrate Cache
    updateCache(sessions);
    
    return sessions;
  } catch (e) {
    console.error('Unexpected error loading sessions:', e);
    return memoryCache || [];
  }
};

/**
 * Saves (Upserts) a session to Supabase.
 * Updates the local cache immediately (Optimistic UI) before confirming with DB.
 * 
 * OPTIMIZATION: Accepts optional userId to bypass redundant auth.getUser() calls
 * during high-frequency streaming updates.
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
    }

    // 2. Database Sync
    let targetUserId = userId;

    // Fallback: If no userId injected, fetch from Auth (Slower, legacy support)
    if (!targetUserId) {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) {
            console.warn("Save aborted: User not authenticated.");
            return;
        }
        targetUserId = user.id;
    }

    const { error } = await supabase
      .from(TABLE_NAME)
      .upsert({
        id: session.id,
        user_id: targetUserId, // Explicitly bind ownership
        title: session.title, // Sync title for DB visibility
        mode: session.mode,   // Sync mode for DB visibility
        body: session,
        updated_at: new Date().toISOString()
      });

    if (error) {
      console.error('Error saving session to Supabase:', error.message);
      // Note: We deliberately do not rollback cache here to prevent UI flicker.
      // The next loadSessions() will correct any discrepancies.
    }
  } catch (e) {
    console.error('Unexpected error saving session:', e);
  }
};

/**
 * Deletes a session from Supabase.
 * Updates local cache immediately.
 */
export const deleteSession = async (id: string): Promise<void> => {
  try {
    // 1. Cache Update
    if (memoryCache) {
        updateCache(memoryCache.filter(s => s.id !== id));
    }

    // 2. Database Sync
    const { error } = await supabase
      .from(TABLE_NAME)
      .delete()
      .eq('id', id);

    if (error) {
      console.error('Error deleting session from Supabase:', error.message);
    }
  } catch (e) {
    console.error('Unexpected error deleting session:', e);
  }
};

/**
 * Deletes ALL sessions for the current user.
 * Clears local cache immediately.
 */
export const deleteAllSessions = async (): Promise<void> => {
  try {
    // 1. Cache Clear
    memoryCache = [];
    lastFetchTime = Date.now();

    // 2. Database Sync
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    const { error } = await supabase
        .from(TABLE_NAME)
        .delete()
        .eq('user_id', user.id);

    if (error) {
      console.error('Error deleting all sessions:', error.message);
    }
  } catch (e) {
    console.error('Unexpected error deleting all sessions:', e);
  }
};

/**
 * Factory for new session objects.
 */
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

/**
 * Updates session title in Supabase.
 */
export const updateSessionTitle = async (id: string, newTitle: string, currentSession: Session, userId?: string) => {
    const updatedSession = { ...currentSession, title: newTitle };
    await saveSession(updatedSession, userId);
}