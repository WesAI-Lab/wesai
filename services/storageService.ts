import { Session } from '../types';
import { v4 as uuidv4 } from 'uuid';
import { supabase } from './supabaseClient';

// Table name in Supabase
const TABLE_NAME = 'wesai_sessions';

/**
 * Loads sessions from Supabase.
 * RLS Policies will ensure the user only receives their own sessions.
 * Uses 'updated_at' to sort most recent first.
 */
export const loadSessions = async (): Promise<Session[]> => {
  try {
    const { data, error } = await supabase
      .from(TABLE_NAME)
      .select('body')
      .order('updated_at', { ascending: false });

    if (error) {
      console.error('Error loading sessions from Supabase:', error.message);
      return [];
    }

    return data ? data.map((row: any) => row.body) : [];
  } catch (e) {
    console.error('Unexpected error loading sessions:', e);
    return [];
  }
};

/**
 * Saves (Upserts) a session to Supabase.
 * Stores the entire session object in the 'body' JSONB column.
 * 
 * OPTIMIZATION: Accepts optional userId to bypass redundant auth.getUser() calls
 * during high-frequency streaming updates.
 */
export const saveSession = async (session: Session, userId?: string): Promise<void> => {
  try {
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

    // 2. Upsert the session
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
    }
  } catch (e) {
    console.error('Unexpected error saving session:', e);
  }
};

/**
 * Deletes a session from Supabase.
 * RLS Policy ensures users can only delete their own records.
 */
export const deleteSession = async (id: string): Promise<void> => {
  try {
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
 */
export const deleteAllSessions = async (): Promise<void> => {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    // We rely on RLS policies (using auth.uid() = user_id) to ensure
    // we only delete the current user's rows.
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