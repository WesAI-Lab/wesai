import React, { useState, useEffect, useCallback } from 'react';
import LoadingScreen from './components/LoadingScreen';
import Workspace from './components/Workspace';
import { LoginPage } from './LoginPage';
import { UserProfile } from './types';
import { getSession, getSupabaseClient, signOut } from './services/supabaseService';

const App: React.FC = () => {
  // --- Auth State ---
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  // --- Auth Init ---
  useEffect(() => {
    const initAuth = async () => {
      try {
        const session = await getSession();
        setUser((session?.user as UserProfile) ?? null);
      } catch (e) {
        console.error("Auth check failed", e);
      } finally {
        setAuthLoading(false);
      }
    };
    initAuth();

    const { data: { subscription } } = getSupabaseClient().auth.onAuthStateChange((_event, session) => {
      setUser((session?.user as UserProfile) ?? null);
    });

    return () => subscription.unsubscribe();
  }, []);

  const handleLogout = useCallback(async () => { await signOut(); }, []);

  // --- Render Gatekeeper ---
  if (authLoading) return <LoadingScreen status="Authenticating Protocol..." />;
  
  if (!user) return <LoginPage onLoginSuccess={() => {}} />;

  return <Workspace user={user} onSignOut={handleLogout} />;
};

export default App;