import { useState, useEffect, useCallback } from 'react';
import { UserProfile } from '../types';
import { getSession, getSupabaseClient, signOut as supabaseSignOut } from '../services/supabaseService';

export const useAuth = () => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  useEffect(() => {
    let mounted = true;

    const initAuth = async () => {
      try {
        const session = await getSession();
        if (mounted) {
          setUser((session?.user as UserProfile) ?? null);
        }
      } catch (e) {
        console.error("Auth check failed", e);
      } finally {
        if (mounted) {
          setAuthLoading(false);
        }
      }
    };

    initAuth();

    const { data: { subscription } } = getSupabaseClient().auth.onAuthStateChange((_event, session) => {
      if (mounted) {
        setUser((session?.user as UserProfile) ?? null);
        setAuthLoading(false); // Ensure loading is false if auth state changes
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const handleSignOut = useCallback(async () => {
    await supabaseSignOut();
    setUser(null);
  }, []);

  return {
    user,
    authLoading,
    signOut: handleSignOut
  };
};