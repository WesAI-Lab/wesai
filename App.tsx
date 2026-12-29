import React, { Suspense, useEffect, useState } from 'react';
import { LoginPage } from './LoginPage';
import { useAuth } from './hooks/useAuth';
import LoadingScreen from './components/LoadingScreen';
import PublicHeader from './components/PublicHeader';
import PublicFooter from './components/PublicFooter';
import { parseShareIdFromPathname } from './utils/sharedArtifactUtils';
import { navigateToLocalPath, normalizeClientPathname } from './utils/redirectUtils';
import { ArrowLeft, Compass } from 'lucide-react';

const Workspace = React.lazy(() => import('./components/Workspace'));
const LegalPage = React.lazy(() => import('./components/LegalPage'));
const SharedArtifactView = React.lazy(() => import('./components/SharedArtifactView'));
const VSCodeExtensionPage = React.lazy(() => import('./components/VSCodeExtensionPage'));

function readNormalizedPathname(): string {
  if (typeof window === 'undefined') return '/';
  const { pathname, shouldReplaceUrl } = normalizeClientPathname(window.location.pathname);
  if (shouldReplaceUrl) {
    const nextUrl = `${pathname}${window.location.search}${window.location.hash}`;
    window.history.replaceState(null, '', nextUrl);
  }
  return pathname;
}

const NotFoundView: React.FC<{ isSignedIn: boolean }> = ({ isSignedIn }) => {
  useEffect(() => {
    document.title = 'Page Not Found — WesAI';
    return () => {
      document.title = 'WesAI — AI Research, Document & Artifact Workspace';
    };
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-[#f4f5f8] dark:bg-[#020202] text-zinc-900 dark:text-[#f3f4f7] font-sans">
      <PublicHeader activeRoute="home" />
      <main
        id="main"
        tabIndex={-1}
        className="flex-1 flex flex-col items-center justify-center px-5 py-16 outline-none"
      >
        <div className="w-full max-w-md rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] p-8 text-center shadow-sm">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 text-zinc-600 dark:border-white/10 dark:bg-white/5 dark:text-zinc-300">
            <Compass size={22} aria-hidden="true" />
          </div>
          <p className="font-mono text-xs font-semibold uppercase tracking-widest text-zinc-500 dark:text-zinc-400">
            404
          </p>
          <h1 className="mt-2 text-xl font-semibold tracking-tight text-zinc-950 dark:text-white">
            Page not found
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
            The route you opened does not exist. Head back to WesAI to continue your work.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <a
              href="/"
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                e.preventDefault();
                navigateToLocalPath('/');
              }}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-zinc-950 px-5 py-2 text-sm font-semibold text-white transition-opacity hover:opacity-90 dark:bg-white dark:text-[#020202]"
            >
              <ArrowLeft size={15} aria-hidden="true" />
              <span>{isSignedIn ? 'Back to Workspace' : 'Back to Home'}</span>
            </a>
          </div>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
};

const App: React.FC = () => {
  const { user, signOut, switchAccount } = useAuth();
  const [pathname, setPathname] = useState<string>(() => readNormalizedPathname());

  useEffect(() => {
    const syncRoute = () => {
      setPathname(readNormalizedPathname());
    };
    window.addEventListener('popstate', syncRoute);
    return () => window.removeEventListener('popstate', syncRoute);
  }, []);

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
        <Suspense fallback={<LoadingScreen status="Opening shared artifact..." />}>
          <SharedArtifactView shareId={shareId} />
        </Suspense>
      </>
    );
  }

  if (pathname === '/privacy' || pathname === '/terms') {
    const docKey = pathname.slice(1) as 'privacy' | 'terms';
    return (
      <>
        {skipLink}
        <Suspense fallback={<LoadingScreen status="Loading document..." />}>
          <LegalPage docKey={docKey} />
        </Suspense>
      </>
    );
  }

  if (pathname === '/vscode-extention' || pathname === '/vscode-extension') {
    return (
      <>
        {skipLink}
        <Suspense fallback={<LoadingScreen status="Loading VS Code extension..." />}>
          <VSCodeExtensionPage isSignedIn={Boolean(user)} />
        </Suspense>
      </>
    );
  }

  if (pathname !== '/') {
    return (
      <>
        {skipLink}
        <NotFoundView isSignedIn={Boolean(user)} />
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
      <Suspense fallback={<LoadingScreen status="Opening workspace..." />}>
        <Workspace key={user.id} user={user} onSignOut={signOut} onSwitchAccount={switchAccount} />
      </Suspense>
    </>
  );
};

export default App;
