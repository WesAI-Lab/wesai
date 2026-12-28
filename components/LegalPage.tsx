import React, { useState, useEffect, useMemo } from 'react';
import {
  ArrowLeft,
  ShieldCheck,
  Printer,
  Copy,
  Check,
  Search,
  ExternalLink,
  Mail,
  FileText,
} from 'lucide-react';
import PublicHeader from './PublicHeader';
import PublicFooter from './PublicFooter';
import { LEGAL_COPY, type LegalDocument } from '../data/legalCopy';
import { navigateToLocalPath } from '../utils/redirectUtils';

interface LegalPageProps {
  document?: LegalDocument;
  docKey?: 'privacy' | 'terms';
}

const LegalPage: React.FC<LegalPageProps> = ({ document: initialDoc, docKey }) => {
  const resolvedInitialKey: 'privacy' | 'terms' = docKey || initialDoc?.id || 'privacy';
  const [activeDocKey, setActiveDocKey] = useState<'privacy' | 'terms'>(resolvedInitialKey);
  const [copiedLink, setCopiedLink] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    setActiveDocKey(resolvedInitialKey);
  }, [resolvedInitialKey]);

  // Keep state in sync with URL popstate (back/forward button)
  useEffect(() => {
    const handlePopState = () => {
      const path = window.location.pathname.replace(/\/$/, '') || '/';
      if (path === '/terms') setActiveDocKey('terms');
      else if (path === '/privacy') setActiveDocKey('privacy');
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const currentDoc = LEGAL_COPY[activeDocKey];

  useEffect(() => {
    window.document.title = `${currentDoc.title} — WesAI`;
    return () => {
      window.document.title = 'WesAI — AI Research, Document & Artifact Workspace';
    };
  }, [currentDoc.title]);

  const handleSwitchTab = (key: 'privacy' | 'terms') => {
    if (key === activeDocKey) return;
    setActiveDocKey(key);
    window.history.pushState(null, '', `/${key}`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setSearchQuery('');
  };

  const handleCopyLink = () => {
    navigator.clipboard.writeText(window.location.href);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handlePrint = () => {
    window.print();
  };

  // Filter sections by search query if user searches
  const filteredSections = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return currentDoc.sections;
    return currentDoc.sections.filter((section) => {
      const inHeading = section.heading.toLowerCase().includes(query);
      const inParagraphs = section.paragraphs?.some((p) => p.toLowerCase().includes(query));
      const inBullets = section.bullets?.some((b) => b.toLowerCase().includes(query));
      return inHeading || inParagraphs || inBullets;
    });
  }, [currentDoc.sections, searchQuery]);

  const scrollToSection = (id?: string) => {
    if (!id) return;
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="min-h-[100dvh] overflow-x-hidden flex flex-col bg-[#f4f5f8] font-sans text-zinc-900 transition-colors duration-200 dark:bg-[#020202] dark:text-zinc-100 print:bg-white print:text-black">
      <PublicHeader activeRoute={activeDocKey} onNavigateLegal={handleSwitchTab} />

      {/* Main Container */}
      <main id="main" tabIndex={-1} className="flex-1 mx-auto w-full max-w-4xl px-4 py-6 sm:px-8 sm:py-12 outline-none print:p-0" aria-labelledby="legal-title">
        {/* Navigation Breadcrumb & Document Tools */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 print:hidden">
          <a
            href="/"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              navigateToLocalPath('/');
            }}
            className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-2 text-xs font-medium text-zinc-600 transition-colors hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white"
          >
            <ArrowLeft size={14} aria-hidden="true" />
            <span>Back to Home</span>
          </a>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center rounded-lg border border-zinc-200 bg-white p-0.5 dark:border-white/10 dark:bg-white/5">
              <a
                href="/privacy"
                aria-current={activeDocKey === 'privacy' ? 'page' : undefined}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  e.preventDefault();
                  handleSwitchTab('privacy');
                }}
                className={`min-h-[44px] sm:min-h-0 inline-flex items-center rounded-md px-2.5 py-1 text-xs font-medium transition-all whitespace-nowrap ${
                  activeDocKey === 'privacy'
                    ? 'bg-zinc-950 text-white dark:bg-white dark:text-[#020202]'
                    : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white'
                }`}
              >
                Privacy Policy
              </a>
              <a
                href="/terms"
                aria-current={activeDocKey === 'terms' ? 'page' : undefined}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  e.preventDefault();
                  handleSwitchTab('terms');
                }}
                className={`min-h-[44px] sm:min-h-0 inline-flex items-center rounded-md px-2.5 py-1 text-xs font-medium transition-all whitespace-nowrap ${
                  activeDocKey === 'terms'
                    ? 'bg-zinc-950 text-white dark:bg-white dark:text-[#020202]'
                    : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white'
                }`}
              >
                Terms of Service
              </a>
            </div>

            <button
              type="button"
              onClick={handlePrint}
              className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-950 dark:border-white/10 dark:bg-white/5 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-white"
              title="Print or Save as PDF"
            >
              <Printer size={13} aria-hidden="true" />
              <span>Print</span>
            </button>

            <button
              type="button"
              onClick={handleCopyLink}
              className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-950 dark:border-white/10 dark:bg-white/5 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-white"
              title="Copy URL"
            >
              {copiedLink ? <Check size={13} className="text-emerald-500" /> : <Copy size={13} />}
              <span>{copiedLink ? 'Copied' : 'Share'}</span>
            </button>
          </div>
        </div>

        {/* Document Card */}
        <article className="rounded-xl border border-zinc-200/90 bg-white p-6 shadow-sm dark:border-white/10 dark:bg-[#111114] sm:p-10 print:border-none print:shadow-none print:p-0">
          {/* Header Section */}
          <div className="mb-8 border-b border-zinc-200/80 pb-6 dark:border-white/10">
            <div className="mb-3.5 flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-accent-ink">
                <ShieldCheck size={14} aria-hidden="true" />
                Verified & Official Document
              </span>
              <span className="text-xs text-zinc-500 dark:text-zinc-400">
                Effective: {currentDoc.lastUpdated}
              </span>
            </div>

            <h1 id="legal-title" className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-white sm:text-3xl">
              {currentDoc.title}
            </h1>

            <p className="mt-3 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300 sm:text-[15px]">
              {currentDoc.description}
            </p>

            {/* Quick Section Jump Navigator */}
            <div className="mt-6 flex flex-wrap items-center gap-1.5 print:hidden">
              <span className="mr-1 text-xs font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-500">
                Jump to:
              </span>
              {currentDoc.sections.map((sec, idx) => (
                <button
                  key={sec.id || idx}
                  type="button"
                  onClick={() => scrollToSection(sec.id)}
                  className="min-h-[40px] sm:min-h-0 rounded-md bg-zinc-100 px-2.5 py-1 text-xs text-zinc-600 transition-colors hover:bg-zinc-200 hover:text-zinc-900 dark:bg-white/5 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-white"
                >
                  {sec.heading.replace(/^\d+\.\s*/, '')}
                </button>
              ))}
            </div>

            {/* Document In-Page Search */}
            <div className="mt-5 relative max-w-sm print:hidden">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search topics in this document..."
                aria-label="Search topics in this document"
                className="w-full rounded-lg border border-zinc-200 bg-zinc-50 py-1.5 pl-9 pr-3 text-xs text-zinc-900 placeholder-zinc-400 transition-colors focus:border-primary focus:bg-white focus:outline-none dark:border-white/10 dark:bg-white/5 dark:text-white dark:focus:bg-[#121215]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
                >
                  Clear
                </button>
              )}
              <span role="status" aria-live="polite" aria-atomic="true" className="sr-only">
                {searchQuery.trim()
                  ? `${filteredSections.length} ${filteredSections.length === 1 ? 'section matches' : 'sections match'} ${searchQuery.trim()}`
                  : ''}
              </span>
            </div>
          </div>

          {/* Content Sections */}
          <div className="space-y-8">
            {filteredSections.length === 0 ? (
              <div className="py-8 text-center text-xs text-zinc-500">
                No sections match &quot;{searchQuery}&quot;. Try another search term.
              </div>
            ) : (
              filteredSections.map((section, idx) => (
                <section
                  key={section.id || idx}
                  id={section.id}
                  className="scroll-mt-24"
                  aria-labelledby={`heading-${section.id || idx}`}
                >
                  <h2
                    id={`heading-${section.id || idx}`}
                    className="flex items-center gap-2 text-base font-semibold tracking-tight text-zinc-900 dark:text-white sm:text-lg"
                  >
                    <span>{section.heading}</span>
                  </h2>

                  {section.paragraphs?.map((paragraph, pIdx) => (
                    <p
                      key={pIdx}
                      className="mt-2.5 text-xs sm:text-sm leading-relaxed text-zinc-700 dark:text-zinc-300"
                    >
                      {paragraph}
                    </p>
                  ))}

                  {section.bullets && (
                    <ul className="mt-3 list-disc space-y-2 pl-5 text-xs sm:text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
                      {section.bullets.map((bullet, bIdx) => (
                        <li key={bIdx}>{bullet}</li>
                      ))}
                    </ul>
                  )}
                </section>
              ))
            )}
          </div>

          {/* Footer Contact Action Card */}
          <div className="mt-12 rounded-xl border border-zinc-200/80 bg-zinc-50/80 p-5 dark:border-white/10 dark:bg-white/[0.02] print:border-t print:pt-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <h3 className="text-xs sm:text-sm font-semibold text-zinc-900 dark:text-white">
                  Have legal, privacy, or compliance inquiries?
                </h3>
                <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
                  Direct all data deletion requests, audit questions, and service inquiries to our administrator.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <a
                  href="mailto:tsumikageno@gmail.com?subject=Legal%20Inquiry%20-%20WesAI"
                  className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-zinc-800 dark:bg-white dark:text-[#020202] dark:hover:bg-zinc-200"
                >
                  <Mail size={13} aria-hidden="true" />
                  <span>Contact Admin</span>
                </a>
                <a
                  href="/"
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                    e.preventDefault();
                    navigateToLocalPath('/');
                  }}
                  className="min-h-[44px] sm:min-h-0 inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/10"
                >
                  <ExternalLink size={13} aria-hidden="true" />
                  <span>Workspace</span>
                </a>
              </div>
            </div>
          </div>
        </article>

        {/* Bottom Document Switcher Footer */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-500 dark:text-zinc-400 print:hidden">
          <div className="flex items-center gap-2">
            <FileText size={14} className="shrink-0" />
            <span>
              Currently viewing: <strong className="text-zinc-700 dark:text-zinc-300">{currentDoc.title}</strong>
            </span>
          </div>

          <a
            href={activeDocKey === 'privacy' ? '/terms' : '/privacy'}
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              handleSwitchTab(activeDocKey === 'privacy' ? 'terms' : 'privacy');
            }}
            className="min-h-[44px] sm:min-h-0 inline-flex items-center text-accent-ink hover:underline"
          >
            Switch to {activeDocKey === 'privacy' ? 'Terms of Service' : 'Privacy Policy'} &rarr;
          </a>
        </div>
      </main>

      <PublicFooter onNavigateLegal={handleSwitchTab} />
    </div>
  );
};

export default LegalPage;
