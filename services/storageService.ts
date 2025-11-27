import { Session } from '../types';
import { v4 as uuidv4 } from 'uuid';
import { supabase } from './supabaseClient';

// Table name in Supabase
const TABLE_NAME = 'wesai_sessions';

/**
 * Loads sessions from Supabase.
 * Uses 'updated_at' to sort most recent first.
 */
export const loadSessions = async (): Promise<Session[]> => {
  try {
    const { data, error } = await supabase
      .from(TABLE_NAME)
      .select('body')
      .order('updated_at', { ascending: false });

    if (error) {
      console.error('Error loading sessions from Supabase:', error);
      // Fallback to empty array if table doesn't exist or network fails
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
 */
export const saveSession = async (session: Session): Promise<void> => {
  try {
    const { error } = await supabase
      .from(TABLE_NAME)
      .upsert({
        id: session.id,
        body: session,
        updated_at: new Date().toISOString()
      });

    if (error) {
      console.error('Error saving session to Supabase:', error);
    }
  } catch (e) {
    console.error('Unexpected error saving session:', e);
  }
};

/**
 * Deletes a session from Supabase.
 */
export const deleteSession = async (id: string): Promise<void> => {
  try {
    const { error } = await supabase
      .from(TABLE_NAME)
      .delete()
      .eq('id', id);

    if (error) {
      console.error('Error deleting session from Supabase:', error);
    }
  } catch (e) {
    console.error('Unexpected error deleting session:', e);
  }
};

/**
 * Factory for new session objects.
 */
export const createNewSession = (mode: 'chat' | 'image' | 'video' = 'chat'): Session => {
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
export const updateSessionTitle = async (id: string, newTitle: string, currentSession: Session) => {
    // We need the full session object to update the JSON blob correctly.
    // In this app architecture, we usually have the current session in state.
    // This function assumes we want to update the title on the passed session object and save it.
    const updatedSession = { ...currentSession, title: newTitle };
    await saveSession(updatedSession);
}