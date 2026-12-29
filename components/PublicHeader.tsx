import React, { useState } from 'react';
import clsx from 'clsx';
import { ArrowRight, Loader2, Menu, X } from 'lucide-react';
import WesAILogo from './WesAILogo';
import { signInWithGoogle } from '../services/authService';
import { navigateToLocalPath } from '../utils/redirectUtils';

export type PublicRouteKey = 'home' | 'privacy' | 'terms' | 'share' | 'vscode';

interface PublicHeaderProps {
  activeRoute: PublicRouteKey;
  onSignIn?: () => void | Promise<void>;
  isSigningIn?: boolean;
  onNavigateLegal?: (docKey: 'privacy' | 'terms') => void;
}

export const PublicHeader: React.FC<PublicHeaderProps> = ({
  activeRoute,
  onSignIn,
  isSigningIn: externalSigningIn,
  onNavigateLegal,
}) => {
  const [internalSigningIn, setInternalSigningIn] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const isSigningIn = externalSigningIn ?? internalSigningIn;
  const isHome = activeRoute === 'home';

  const workflowsHref = isHome ? '#workflows' : '/#workflows';
  const capabilitiesHref = isHome ? '#capabilities' : '/#capabilities';

  const handleSignInClick = async () => {
    if (isSigningIn) return;
    if (onSignIn) {
      await onSignIn();
      return;
    }
    try {
      setInternalSigningIn(true);
      await signInWithGoogle();
      if (!isHome) {
        navigateToLocalPath('/');
      }
    } catch (err) {
      console.error('Google sign-in error:', err);
    } finally {
      setInternalSigningIn(false);
    }
  };

  const handleLegalClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    key: 'privacy' | 'terms'
  ) => {
    setMobileMenuOpen(false);
    if (!onNavigateLegal) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigateLegal(key);
  };

  const navLinkClass = (isActive: boolean) =>
    clsx(
      'whitespace-nowrap shrink-0 transition-colors underline-offset-4',
      isActive
        ? 'text-zinc-950 dark:text-white font-semibold underline'
        : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:underline'
    );

  return (
    <header className="sticky top-0 z-30 border-b border-zinc-200/80 dark:border-white/10 bg-white/90 dark:bg-[#0a0a0c]/90 backdrop-blur-md pt-[env(safe-area-inset-top)] print:hidden">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 sm:gap-8 px-4 sm:px-6 lg:px-8">
        <a
          href="/"
          aria-label="WesAI Home"
          onClick={(e) => {
            if (isHome) return;
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
            e.preventDefault();
            setMobileMenuOpen(false);
            navigateToLocalPath('/');
          }}
          className="shrink-0 whitespace-nowrap rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <WesAILogo variant="full" size="small" />
        </a>

        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-6 text-sm font-medium"
        >
          <a href={workflowsHref} className={navLinkClass(isHome)}>
            Workflows
          </a>
          <a href={capabilitiesHref} className={navLinkClass(false)}>
            Capabilities
          </a>
          <a
            href="/vscode-extention"
            aria-current={activeRoute === 'vscode' ? 'page' : undefined}
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              setMobileMenuOpen(false);
              navigateToLocalPath('/vscode-extention');
            }}
            className={navLinkClass(activeRoute === 'vscode')}
          >
            VS Code
          </a>
          <a
            href="/privacy"
            aria-current={activeRoute === 'privacy' ? 'page' : undefined}
            onClick={(e) => handleLegalClick(e, 'privacy')}
            className={navLinkClass(activeRoute === 'privacy')}
          >
            Privacy Policy
          </a>
          <a
            href="/terms"
            aria-current={activeRoute === 'terms' ? 'page' : undefined}
            onClick={(e) => handleLegalClick(e, 'terms')}
            className={navLinkClass(activeRoute === 'terms')}
          >
            Terms of Service
          </a>
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleSignInClick}
            disabled={isSigningIn}
            className="min-h-[44px] md:min-h-0 inline-flex items-center gap-2 rounded-lg bg-zinc-950 dark:bg-white px-4 py-2 text-xs sm:text-sm font-semibold text-white dark:text-[#020202] whitespace-nowrap shrink-0 hover:opacity-90 disabled:opacity-60 transition-opacity focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#0a0a0c]"
          >
            {isSigningIn ? (
              <Loader2 size={15} className="animate-spin" aria-hidden="true" />
            ) : (
              <ArrowRight size={15} aria-hidden="true" />
            )}
            <span>{isSigningIn ? 'Signing in…' : 'Sign in'}</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-expanded={mobileMenuOpen}
            aria-controls="public-mobile-nav"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="md:hidden inline-flex h-11 w-11 items-center justify-center rounded-lg border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors"
          >
            {mobileMenuOpen ? (
              <X size={18} aria-hidden="true" />
            ) : (
              <Menu size={18} aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <nav
          id="public-mobile-nav"
          aria-label="Mobile navigation"
          className="md:hidden border-t border-zinc-200/80 dark:border-white/10 bg-white dark:bg-[#0a0a0c] px-4 py-3 flex flex-col gap-1 text-sm font-medium"
        >
          <a
            href={workflowsHref}
            onClick={() => setMobileMenuOpen(false)}
            className="min-h-[44px] flex items-center rounded-lg px-3 py-2 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.06]"
          >
            Workflows
          </a>
          <a
            href={capabilitiesHref}
            onClick={() => setMobileMenuOpen(false)}
            className="min-h-[44px] flex items-center rounded-lg px-3 py-2 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.06]"
          >
            Capabilities
          </a>
          <a
            href="/vscode-extention"
            aria-current={activeRoute === 'vscode' ? 'page' : undefined}
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              setMobileMenuOpen(false);
              navigateToLocalPath('/vscode-extention');
            }}
            className={clsx(
              'min-h-[44px] flex items-center rounded-lg px-3 py-2 hover:bg-zinc-100 dark:hover:bg-white/[0.06]',
              activeRoute === 'vscode'
                ? 'font-semibold text-zinc-950 dark:text-white bg-zinc-100 dark:bg-white/[0.06]'
                : 'text-zinc-700 dark:text-zinc-300'
            )}
          >
            VS Code
          </a>
          <a
            href="/privacy"
            aria-current={activeRoute === 'privacy' ? 'page' : undefined}
            onClick={(e) => handleLegalClick(e, 'privacy')}
            className={clsx(
              'min-h-[44px] flex items-center rounded-lg px-3 py-2 hover:bg-zinc-100 dark:hover:bg-white/[0.06]',
              activeRoute === 'privacy'
                ? 'font-semibold text-zinc-950 dark:text-white bg-zinc-100 dark:bg-white/[0.06]'
                : 'text-zinc-700 dark:text-zinc-300'
            )}
          >
            Privacy Policy
          </a>
          <a
            href="/terms"
            aria-current={activeRoute === 'terms' ? 'page' : undefined}
            onClick={(e) => handleLegalClick(e, 'terms')}
            className={clsx(
              'min-h-[44px] flex items-center rounded-lg px-3 py-2 hover:bg-zinc-100 dark:hover:bg-white/[0.06]',
              activeRoute === 'terms'
                ? 'font-semibold text-zinc-950 dark:text-white bg-zinc-100 dark:bg-white/[0.06]'
                : 'text-zinc-700 dark:text-zinc-300'
            )}
          >
            Terms of Service
          </a>
        </nav>
      )}
    </header>
  );
};

export default PublicHeader;
