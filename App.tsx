import React from 'react';
import Workspace from './components/Workspace';
import { LoginPage } from './LoginPage';
import { useAuth } from './hooks/useAuth';
import LegalPage from './components/LegalPage';
import { LEGAL_COPY } from './data/legalCopy';
import SharedArtifactView from './components/SharedArtifactView';
import { parseShareIdFromPathname } from './utils/sharedArtifactUtils';

const App: React.FC = () => {
  const { user, signOut, switchAccount } = useAuth();
  const pathname = window.location.pathname.replace(/\/$/, '') || '/';
  const shareId = parseShareIdFromPathname(pathname);

  const skipLink = (
    <a href="#main" className="skip-link">
      Skip to main content
    </a>
  );

  if (shareId) {
    return (
      <>
        {skipLink}
        <SharedArtifactView shareId={shareId} />
      </>
    );
  }

  if (pathname === '/privacy' || pathname === '/terms') {
    return (
      <>
        {skipLink}
        <LegalPage document={LEGAL_COPY[pathname.slice(1) as 'privacy' | 'terms']} />
      </>
    );
  }

  // Render public WesAI landing page immediately when signed out (or while Firebase resolves)
  // so crawlers and visitors never hit a blocking login spinner on "/".
  if (!user) {
    return (
      <>
        {skipLink}
        <LoginPage onLoginSuccess={() => {}} />
      </>
    );
  }

  return (
    <>
      {skipLink}
      <Workspace key={user.id} user={user} onSignOut={signOut} onSwitchAccount={switchAccount} />
    </>
  );
};

export default App;
