import { supabase } from './supabaseClient';

export const getSupabaseClient = () => supabase;

export const getSession = async () => {
  const { data: { session } } = await supabase.auth.getSession();
  return session;
};

export const signInWithGoogle = async () => {
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: 'https://dbjqscweltfqippnolqt.supabase.co/auth/v1/callback',
      queryParams: {
        access_type: 'offline',
        prompt: 'consent',
      },
    }
  });

  if (error) {
    throw error;
  }
};

export const signOut = async () => {
  await supabase.auth.signOut();
};
