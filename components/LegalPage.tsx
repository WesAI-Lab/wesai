import React, { useEffect } from 'react';
import { ArrowLeft, Moon, ShieldCheck, Sun } from 'lucide-react';
import WesAILogo from './WesAILogo';
import type { LegalDocument } from '../data/legalCopy';
import { useTheme } from '../hooks/useTheme';

interface LegalPageProps {
  document: LegalDocument;
}

const LegalPage: React.FC<LegalPageProps> = ({ document }) => {
  const { theme, toggleTheme } = useTheme();

  useEffect(() => {
    window.document.title = `${document.title} | WesAI`;
    return () => {
      window.document.title = 'WesAI - GEN-X';
    };
  }, [document.title]);

  return (
    <div className="min-h-screen bg-background font-sans text-zinc-900 dark:text-zinc-100">
      <header className="border-b border-zinc-200/80 bg-surface/90 backdrop-blur-sm dark:border-white/10">
        <div className="mx-auto flex w-full max-w-4xl items-center justify-between gap-4 px-5 py-4 sm:px-8">
          <a href="/" aria-label="Back to WesAI home" className="shrink-0">
            <WesAILogo variant="full" size="small" />
          </a>
          <nav aria-label="Legal pages" className="flex items-center gap-3 text-sm">
            <a href="/privacy" className="text-zinc-600 underline-offset-4 hover:text-zinc-950 hover:underline dark:text-zinc-400 dark:hover:text-white">
              Privacy
            </a>
            <a href="/terms" className="text-zinc-600 underline-offset-4 hover:text-zinc-950 hover:underline dark:text-zinc-400 dark:hover:text-white">
              Terms
            </a>
            <button
              type="button"
              onClick={toggleTheme}
              className="rounded-lg p-2 text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-950 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#34d399] dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-white"
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
              title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            >
              {theme === 'dark' ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}
            </button>
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl px-5 py-10 sm:px-8 sm:py-16" aria-labelledby="legal-title">
        <a
          href="/"
          className="mb-8 inline-flex items-center gap-2 text-sm font-medium text-zinc-600 underline-offset-4 hover:text-zinc-950 hover:underline dark:text-zinc-400 dark:hover:text-white"
        >
          <ArrowLeft size={15} aria-hidden="true" />
          Back to WesAI
        </a>

        <article className="rounded-xl border border-zinc-200/80 bg-surface p-6 shadow-sm dark:border-white/10 sm:p-10">
          <div className="mb-10 border-b border-zinc-200/80 pb-8 dark:border-white/10">
            <div className="mb-4 inline-flex items-center gap-2 rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              <ShieldCheck size={14} aria-hidden="true" />
              Draft for legal review
            </div>
            <h1 id="legal-title" className="text-3xl font-bold tracking-tight sm:text-4xl">
              {document.title}
            </h1>
            <p className="mt-4 text-base leading-7 text-zinc-600 dark:text-zinc-300">
              {document.description}
            </p>
            <p className="mt-4 text-xs font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-500">
              Last updated: {document.lastUpdated}
            </p>
          </div>

          <div className="space-y-9">
            {document.sections.map((section) => (
              <section key={section.heading} aria-labelledby={`legal-${section.heading.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}>
                <h2 id={`legal-${section.heading.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`} className="text-xl font-semibold tracking-tight">
                  {section.heading}
                </h2>
                {section.paragraphs?.map((paragraph) => (
                  <p key={paragraph} className="mt-3 text-[15px] leading-7 text-zinc-700 dark:text-zinc-300">
                    {paragraph}
                  </p>
                ))}
                {section.bullets && (
                  <ul className="mt-3 list-disc space-y-2 pl-5 text-[15px] leading-7 text-zinc-700 dark:text-zinc-300">
                    {section.bullets.map((bullet) => <li key={bullet}>{bullet}</li>)}
                  </ul>
                )}
              </section>
            ))}
          </div>
        </article>
      </main>
    </div>
  );
};

export default LegalPage;
