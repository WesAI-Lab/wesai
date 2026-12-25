import React from 'react';
import LoadingScreen from './components/LoadingScreen';
import Workspace from './components/Workspace';
import { LoginPage } from './LoginPage';
import { useAuth } from './hooks/useAuth';
import LegalPage from './components/LegalPage';
import { LEGAL_COPY } from './data/legalCopy';

const App: React.FC = () => {
  const { user, authLoading, signOut } = useAuth();
  const pathname = window.location.pathname.replace(/\/$/, '') || '/';

  if (pathname === '/privacy' || pathname === '/terms') {
    return <LegalPage document={LEGAL_COPY[pathname.slice(1) as 'privacy' | 'terms']} />;
  }

  // --- Render Gatekeeper ---
  if (authLoading) return <LoadingScreen status="Authenticating Protocol..." />;
  
  if (!user) return <LoginPage onLoginSuccess={() => {}} />;

  return <Workspace user={user} onSignOut={signOut} />;
};

export default App;
