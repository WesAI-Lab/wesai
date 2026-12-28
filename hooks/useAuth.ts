import { useState, useEffect, useCallback } from 'react';
import { UserProfile } from '../types';
import {
  getSession,
  onAuthStateChange,
  signOut as firebaseSignOut,
  switchGoogleAccount,
} from '../services/authService';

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

    const unsubscribe = onAuthStateChange((_event, session) => {
      if (mounted) {
        setUser((session?.user as UserProfile) ?? null);
        setAuthLoading(false); // Ensure loading is false if auth state changes
      }
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  const handleSignOut = useCallback(async () => {
    await firebaseSignOut();
    setUser(null);
  }, []);

  const handleSwitchAccount = useCallback(async () => {
    const session = await switchGoogleAccount();
    setUser(session.user);
    return session.user;
  }, []);

  return {
    user,
    authLoading,
    signOut: handleSignOut,
    switchAccount: handleSwitchAccount,
  };
};