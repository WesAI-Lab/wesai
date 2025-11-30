import React from 'react';
import LoadingScreen from './components/LoadingScreen';
import Workspace from './components/Workspace';
import { LoginPage } from './LoginPage';
import { useAuth } from './hooks/useAuth';

const App: React.FC = () => {
  const { user, authLoading, signOut } = useAuth();

  // --- Render Gatekeeper ---
  if (authLoading) return <LoadingScreen status="Authenticating Protocol..." />;
  
  if (!user) return <LoginPage onLoginSuccess={() => {}} />;

  return <Workspace user={user} onSignOut={signOut} />;
};

export default App;