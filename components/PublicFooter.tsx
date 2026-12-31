import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../hooks/useTheme';
import { navigateToLocalPath } from '../utils/redirectUtils';

interface PublicFooterProps {
  compact?: boolean;
  onNavigateLegal?: (docKey: 'privacy' | 'terms') => void;
}

const CONTACT_EMAIL = 'tsumikageno@gmail.com';
const GOOGLE_DEV_URL = 'https://g.dev/kagenotsumi';
const X_URL = 'https://x.com/kagenotsumi';
const DISCORD_URL = 'https://discord.gg/BDKWcSXFx';
const GITHUB_ISSUES_URL = 'https://github.com/WesAI-Lab/wesai/issues';

export const PublicFooter: React.FC<PublicFooterProps> = ({
  compact = false,
  onNavigateLegal,
}) => {
  const { theme, toggleTheme } = useTheme();

  const handleLegalClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    key: 'privacy' | 'terms'
  ) => {
    if (!onNavigateLegal) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigateLegal(key);
  };

  if (compact) {
    return (
      <footer className="shrink-0 border-t border-zinc-200/80 dark:border-white/10 bg-white/90 dark:bg-[#0a0a0c] px-4 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] text-xs text-zinc-600 dark:text-zinc-400 print:hidden">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-5 gap-y-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-semibold text-zinc-950 dark:text-white">Wesley / WesAI</span>
            <span aria-hidden="true">·</span>
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="hover:text-zinc-950 dark:hover:text-white hover:underline underline-offset-4"
            >
              {CONTACT_EMAIL}
            </a>
            <span aria-hidden="true">·</span>
            <span className="text-zinc-500 dark:text-zinc-400">
              Home for support, updates, and feedback
            </span>
          </div>

          <nav aria-label="Public footer links" className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <a
              href={GOOGLE_DEV_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-zinc-950 dark:hover:text-white hover:underline underline-offset-4 whitespace-nowrap"
            >
              Google Dev
            </a>
            <a
              href={X_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-zinc-950 dark:hover:text-white hover:underline underline-offset-4 whitespace-nowrap"
            >
              X (@kagenotsumi)
            </a>
            <a
              href={DISCORD_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-zinc-950 dark:hover:text-white hover:underline underline-offset-4 whitespace-nowrap"
            >
              Discord
            </a>
            <a
              href={GITHUB_ISSUES_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-zinc-950 dark:hover:text-white hover:underline underline-offset-4 whitespace-nowrap"
            >
              GitHub Issues
            </a>
            <a
              href="/vscode-extension"
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                e.preventDefault();
                navigateToLocalPath('/vscode-extension');
              }}
              className="hover:text-zinc-950 dark:hover:text-white hover:underline underline-offset-4 whitespace-nowrap"
            >
              VS Code
            </a>
            <a
              href="/privacy"
              onClick={(e) => handleLegalClick(e, 'privacy')}
              className="hover:text-zinc-950 dark:hover:text-white hover:underline underline-offset-4 whitespace-nowrap"
            >
              Privacy
            </a>
            <a
              href="/terms"
              onClick={(e) => handleLegalClick(e, 'terms')}
              className="hover:text-zinc-950 dark:hover:text-white hover:underline underline-offset-4 whitespace-nowrap"
            >
              Terms
            </a>
          </nav>
        </div>
      </footer>
    );
  }

  return (
    <footer className="border-t border-zinc-200/80 dark:border-white/10 bg-white/80 dark:bg-[#0a0a0c] pb-[env(safe-area-inset-bottom)] print:hidden">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-10">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-8 text-xs text-zinc-600 dark:text-zinc-400">
          <div className="lg:col-span-4 space-y-2.5">
            <p className="text-sm font-semibold text-zinc-950 dark:text-white">WesAI</p>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed max-w-xs">
              A home for support, updates, and feedback.
            </p>
          </div>

          <div className="lg:col-span-3 space-y-2.5">
            <p className="font-semibold text-zinc-950 dark:text-white">Contact</p>
            <ul className="space-y-1.5">
              <li className="text-zinc-700 dark:text-zinc-300">Wesley / WesAI</li>
              <li>
                <a
                  href={`mailto:${CONTACT_EMAIL}`}
                  className="hover:text-zinc-950 dark:hover:text-white hover:underline underline-offset-4 break-all"
                >
                  {CONTACT_EMAIL}
                </a>
              </li>
            </ul>
          </div>

          <div className="lg:col-span-2 space-y-2.5">
            <p className="font-semibold text-zinc-950 dark:text-white">Socials</p>
            <ul className="space-y-1.5">
              <li>
                <a
                  href={GOOGLE_DEV_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-zinc-950 dark:hover:text-white hover:underline underline-offset-4"
                >
                  g.dev/kagenotsumi
                </a>
              </li>
              <li>
                <a
                  href={X_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-zinc-950 dark:hover:text-white hover:underline underline-offset-4"
                >
                  x.com/kagenotsumi
                </a>
              </li>
            </ul>
          </div>

          <div className="lg:col-span-3 space-y-2.5">
            <p className="font-semibold text-zinc-950 dark:text-white">
              Support, Updates &amp; Feedback
            </p>
            <ul className="space-y-1.5">
              <li>
                <a
                  href={DISCORD_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-zinc-950 dark:hover:text-white hover:underline underline-offset-4"
                >
                  Discord Community
                </a>
              </li>
              <li>
                <a
                  href={GITHUB_ISSUES_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-zinc-950 dark:hover:text-white hover:underline underline-offset-4"
                >
                  GitHub Issues
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-8 pt-6 border-t border-zinc-200/80 dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-zinc-600 dark:text-zinc-400">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <span>Wesley / WesAI</span>
            <span aria-hidden="true">·</span>
            <a
              href="/vscode-extension"
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                e.preventDefault();
                navigateToLocalPath('/vscode-extension');
              }}
              className="hover:text-zinc-950 dark:hover:text-white hover:underline underline-offset-4"
            >
              VS Code Extension
            </a>
            <a
              href="/privacy"
              onClick={(e) => handleLegalClick(e, 'privacy')}
              className="hover:text-zinc-950 dark:hover:text-white hover:underline underline-offset-4"
            >
              Privacy Policy
            </a>
            <a
              href="/terms"
              onClick={(e) => handleLegalClick(e, 'terms')}
              className="hover:text-zinc-950 dark:hover:text-white hover:underline underline-offset-4"
            >
              Terms of Service
            </a>
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            className="inline-flex w-fit items-center gap-1.5 rounded-md border border-zinc-200 dark:border-white/10 px-2.5 py-1 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors"
          >
            {theme === 'dark' ? (
              <Sun size={13} aria-hidden="true" />
            ) : (
              <Moon size={13} aria-hidden="true" />
            )}
            <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
          </button>
        </div>
      </div>
    </footer>
  );
};

export default PublicFooter;
