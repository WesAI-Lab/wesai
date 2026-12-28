import React, { useState, useEffect } from 'react';
import {
  ArrowRight,
  Brain,
  Code2,
  FileSpreadsheet,
  Lock,
  Loader2,
  Mail,
  MessageSquare,
  Moon,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import clsx from 'clsx';
import { signInWithGoogle, getSession, onAuthStateChange } from './services/authService';
import WesAILogo from './components/WesAILogo';
import { useTheme } from './hooks/useTheme';

interface LoginPageProps {
  onLoginSuccess: () => void;
}

type ShowcaseTabId = 'chat' | 'artifacts' | 'docs' | 'memory';

interface ShowcasePreview {
  id: ShowcaseTabId;
  label: string;
  heading: string;
  summary: string;
  highlights: string[];
}

const SHOWCASE_PREVIEWS: ShowcasePreview[] = [
  {
    id: 'chat',
    label: 'Chat & Search',
    heading: 'Reason across ideas with cited answers',
    summary:
      'Ask follow-up questions in Chat, Think, Fast, or cited Search modes inside organized, persistent conversation threads.',
    highlights: [
      'Automatic fallback across Gemini models and optional local models',
      'Live Web Search citations and voice conversations',
      'Pinned threads, tags, search, and clean thread history',
    ],
  },
  {
    id: 'artifacts',
    label: 'HTML & Code',
    heading: 'Preview interactive tools right beside your chat',
    summary:
      'Generate single-file HTML calculators, dashboards, SVG diagrams, CSV tables, and typed code with live side-by-side preview and version history.',
    highlights: [
      'Live sandboxed HTML/SVG/CSS preview with one-click export',
      'Revision history and side-by-side diff comparison',
      'Built-in template gallery for financial, planning, and utility tools',
    ],
  },
  {
    id: 'docs',
    label: 'Documents',
    heading: 'Analyze PDFs, spreadsheets, slides, and images',
    summary:
      'Attach Word (.docx), Excel (.xlsx), PowerPoint (.pptx), PDF, CSV, JSON, or image files directly into your thread for structured review.',
    highlights: [
      'Structured extraction from multi-tab spreadsheets and decks',
      'Side-by-side rubric comparison with Sort, Score & Decide',
      'Downloadable summaries and spreadsheet exports',
    ],
  },
  {
    id: 'memory',
    label: 'Memory & Skills',
    heading: 'Keep your preferred style and workflow context',
    summary:
      'Save custom response instructions, reusable prompt skills, and factual notes that you can inspect, export as JSON, or delete anytime.',
    highlights: [
      'Per-account memory storage you control directly',
      'One-click JSON export and full deletion controls',
      'Reusable skills tailored for engineering, research, and writing',
    ],
  },
];

const CAPABILITIES = [
  {
    num: '01.',
    span: 'md:col-span-7',
    icon: MessageSquare,
    title: 'Multi-Mode AI Reasoning & Web Grounding',
    body: 'Move cleanly between everyday chat, deep step-by-step thinking, cited web search, image generation, and real-time voice conversations without leaving one workspace.',
  },
  {
    num: '02.',
    span: 'md:col-span-5',
    icon: Code2,
    title: 'Interactive HTML & Code Artifacts',
    body: 'Turn prompts into runnable single-file web utilities, CSV tables, Markdown briefs, and syntax-highlighted code with live preview and diff history.',
  },
  {
    num: '03.',
    span: 'md:col-span-5',
    icon: FileSpreadsheet,
    title: 'Multimodal Document & Batch Evaluation',
    body: 'Upload PDFs, Word docs, Excel workbooks, PowerPoint decks, and screenshots, or benchmark multiple options side-by-side against custom scoring criteria.',
  },
  {
    num: '04.',
    span: 'md:col-span-7',
    icon: Brain,
    title: 'Private Memory, Custom Skills & Portability',
    body: 'Store writing guidelines and recurring project notes under your personal profile, equip domain skills, and export your entire archive as standard JSON whenever you want.',
  },
];

export const LoginPage: React.FC<LoginPageProps> = ({ onLoginSuccess }) => {
  const { theme, toggleTheme } = useTheme();
  const [error, setError] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [activeTab, setActiveTab] = useState<ShowcaseTabId>('chat');

  useEffect(() => {
    let active = true;
    const checkSession = async () => {
      try {
        const session = await getSession();
        if (active && session) {
          onLoginSuccess();
        }
      } catch (err) {
        console.error('Error checking session:', err);
      }
    };

    checkSession();

    const unsubscribe = onAuthStateChange((event, session) => {
      if (event === 'SIGNED_IN' && session) {
        onLoginSuccess();
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [onLoginSuccess]);

  const handleGoogleSignIn = async () => {
    if (isSigningIn) return;
    try {
      setError(null);
      setIsSigningIn(true);
      await signInWithGoogle();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to complete Google sign-in right now. Please try again.'
      );
    } finally {
      setIsSigningIn(false);
    }
  };

  const activeShowcase =
    SHOWCASE_PREVIEWS.find((item) => item.id === activeTab) ?? SHOWCASE_PREVIEWS[0];

  return (
    <div className="min-h-screen flex flex-col bg-[#f3f4f7] dark:bg-[#020202] text-zinc-900 dark:text-[#f3f4f7] font-sans transition-colors duration-200">
      {/* Three-Zone Single-Row Top Bar */}
      <header className="sticky top-0 z-30 border-b border-zinc-200/80 dark:border-white/10 bg-white/90 dark:bg-[#0a0a0c]/90 backdrop-blur-md pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          <a
            href="/"
            aria-label="WesAI Home"
            className="shrink-0 whitespace-nowrap rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <WesAILogo variant="full" size="small" />
          </a>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-zinc-600 dark:text-zinc-400"
          >
            <a
              href="#capabilities"
              className="whitespace-nowrap shrink-0 hover:text-zinc-950 dark:hover:text-white hover:underline underline-offset-4 transition-colors"
            >
              Capabilities
            </a>
            <a
              href="#data-privacy"
              className="whitespace-nowrap shrink-0 hover:text-zinc-950 dark:hover:text-white hover:underline underline-offset-4 transition-colors"
            >
              Google Sign-In
            </a>
            <a
              href="/privacy"
              className="whitespace-nowrap shrink-0 hover:text-zinc-950 dark:hover:text-white hover:underline underline-offset-4 transition-colors"
            >
              Privacy Policy
            </a>
            <a
              href="/terms"
              className="whitespace-nowrap shrink-0 hover:text-zinc-950 dark:hover:text-white hover:underline underline-offset-4 transition-colors"
            >
              Terms of Service
            </a>
          </nav>

          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={isSigningIn}
            className="inline-flex items-center gap-2 rounded-lg bg-accent-gradient px-4 py-2 text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 hover:opacity-90 disabled:opacity-60 transition-opacity focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#0a0a0c]"
          >
            {isSigningIn ? (
              <Loader2 size={15} className="animate-spin" aria-hidden="true" />
            ) : (
              <ArrowRight size={15} aria-hidden="true" />
            )}
            <span>{isSigningIn ? 'Signing in…' : 'Sign in'}</span>
          </button>
        </div>
      </header>

      <main id="main" tabIndex={-1} className="flex-1 outline-none">
        {/* Hero Proposition + Interactive Workspace Preview */}
        <section className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 pt-10 pb-14 sm:pt-16 sm:pb-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch gap-8 lg:gap-10">
            <div className="lg:col-span-7 flex flex-col justify-center">
              <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm text-zinc-500 dark:text-zinc-400">
                <span className="font-semibold text-accent-ink">WesAI</span>
                <span aria-hidden="true">·</span>
                <span>AI Research, Document &amp; Artifact Workspace</span>
              </div>

              <h1 className="mt-4 font-display text-[clamp(2.25rem,4vw,3.5rem)] font-bold tracking-tight text-zinc-950 dark:text-[#f3f4f7] leading-[1.1] [text-wrap:balance]">
                WesAI is your unified workspace for research, code, and interactive tools.
              </h1>

              <p className="mt-5 max-w-[65ch] text-base sm:text-lg text-zinc-600 dark:text-zinc-300 leading-relaxed">
                Ask complex questions, analyze PDFs, spreadsheets, and slide decks, generate
                runnable HTML tools and code, collaborate via Live voice streaming, and keep your
                own private memory inside one account-isolated workspace.
              </p>

              {error && (
                <div
                  role="alert"
                  className="mt-5 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs sm:text-sm text-red-700 dark:text-red-300"
                >
                  {error}
                </div>
              )}

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  disabled={isSigningIn}
                  className="inline-flex min-h-[44px] items-center justify-center gap-3 rounded-xl bg-accent-gradient px-5 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0 hover:opacity-90 disabled:opacity-60 transition-opacity shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#020202]"
                >
                  {isSigningIn ? (
                    <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                  ) : (
                    <svg aria-hidden="true" focusable="false" className="h-4 w-4 shrink-0" viewBox="0 0 24 24">
                      <path
                        d="M22.46 12.21c0-.75-.06-1.5-.18-2.2H12v4.18h5.92a5.05 5.05 0 0 1-2.19 3.32v2.7h3.48c2.04-1.88 3.22-4.7 3.22-8.08z"
                        fill="#4285F4"
                      />
                      <path
                        d="M12 23c3.24 0 5.92-1.07 7.89-2.91l-3.48-2.7c-.96.64-2.18 1.02-4.41 1.02-3.41 0-6.3-2.3-7.37-5.42H.93v2.79C2.93 20.67 7.15 23 12 23z"
                        fill="#34A853"
                      />
                      <path
                        d="M4.63 13.91a7.33 7.33 0 0 1 0-4.82V6.3H.93A11.97 11.97 0 0 0 0 12c0 2.45.6 4.77 1.63 6.7z"
                        fill="#FBBC04"
                      />
                      <path
                        d="M12 4.58c1.77 0 3.34.61 4.59 1.79l3.07-3.07C17.92 1.48 15.17 0 12 0 7.15 0 2.93 2.33.93 6.3l3.7 2.91c1.07-3.12 3.96-5.42 7.37-5.42z"
                        fill="#EA4335"
                      />
                    </svg>
                  )}
                  <span>{isSigningIn ? 'Signing in with Google…' : 'Continue with Google'}</span>
                </button>

                <a
                  href="#capabilities"
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-zinc-300 dark:border-white/15 bg-white dark:bg-[#111114] px-4 py-2.5 text-sm font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-white/[0.06] whitespace-nowrap shrink-0 transition-colors"
                >
                  Explore capabilities
                </a>
              </div>

              <div className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                <span>Private per-account Cloud Firestore storage</span>
                <span aria-hidden="true">·</span>
                <a href="/privacy" className="text-accent-ink hover:underline underline-offset-4">
                  Privacy Policy
                </a>
                <span aria-hidden="true">·</span>
                <a href="/terms" className="text-accent-ink hover:underline underline-offset-4">
                  Terms of Service
                </a>
              </div>
            </div>

            {/* Interactive Workspace Architecture Preview */}
            <div className="lg:col-span-5 flex flex-col">
              <div className="flex-1 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] p-5 sm:p-6 flex flex-col justify-between gap-5">
                <div>
                  <div className="flex items-center justify-between gap-3 pb-4 border-b border-zinc-200/80 dark:border-white/[0.08]">
                    <span className="text-xs font-semibold text-zinc-900 dark:text-white">
                      Inside the WesAI Workspace
                    </span>
                    <span className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                      4 Core Workflows
                    </span>
                  </div>

                  {/* Interactive Tab Switcher */}
                  <div
                    role="tablist"
                    aria-label="WesAI workflow previews"
                    className="mt-4 flex items-center gap-1 overflow-x-auto rounded-lg bg-zinc-100 dark:bg-white/[0.05] p-1 no-scrollbar"
                  >
                    {SHOWCASE_PREVIEWS.map((tab) => {
                      const isActive = tab.id === activeTab;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={isActive}
                          onClick={() => setActiveTab(tab.id)}
                          className={clsx(
                            'px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors',
                            isActive
                              ? 'bg-white dark:bg-[#1c1c21] text-zinc-950 dark:text-white shadow-sm'
                              : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-200'
                          )}
                        >
                          {tab.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="mt-5 space-y-3">
                    <h2 className="text-base sm:text-lg font-semibold text-zinc-950 dark:text-white">
                      {activeShowcase.heading}
                    </h2>
                    <p className="text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed">
                      {activeShowcase.summary}
                    </p>
                    <ul className="pt-2 space-y-2 text-xs sm:text-sm text-zinc-700 dark:text-zinc-300">
                      {activeShowcase.highlights.map((point) => (
                        <li key={point} className="flex items-start gap-2.5">
                          <span
                            aria-hidden="true"
                            className="mt-1.5 h-1.5 w-1.5 rounded-full bg-accent-solid shrink-0"
                          />
                          <span>{point}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="pt-4 border-t border-zinc-200/80 dark:border-white/[0.08] flex items-center justify-between gap-3 text-xs text-zinc-500 dark:text-zinc-400">
                  <span>Sign in with Google to save threads &amp; artifacts</span>
                  <a href="/privacy" className="font-medium text-accent-ink hover:underline whitespace-nowrap">
                    Data policy &rarr;
                  </a>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Core Capabilities Bento Grid */}
        <section
          id="capabilities"
          className="border-t border-zinc-200/80 dark:border-white/10 bg-white/60 dark:bg-[#08080a] py-14 sm:py-20"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold text-accent-ink">Core Capabilities</p>
              <h2 className="mt-2 font-display text-2xl sm:text-3xl font-bold tracking-tight text-zinc-950 dark:text-white [text-wrap:balance]">
                What WesAI helps you accomplish every day
              </h2>
              <p className="mt-3 text-sm sm:text-base text-zinc-600 dark:text-zinc-300 leading-relaxed">
                Built to replace scattered prompts, document viewers, and one-off tools with one
                coherent, keyboard-friendly workspace.
              </p>
            </div>

            <div className="mt-8 grid grid-cols-1 md:grid-cols-12 gap-4 sm:gap-5">
              {CAPABILITIES.map((cap) => {
                const Icon = cap.icon;
                return (
                  <article
                    key={cap.num}
                    className={clsx(
                      cap.span,
                      'rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] p-5 sm:p-6 flex flex-col justify-between gap-4'
                    )}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs font-mono tabular-nums font-semibold text-accent-ink">
                        {cap.num}
                      </span>
                      <Icon size={18} className="text-zinc-500 dark:text-zinc-400" aria-hidden="true" />
                    </div>
                    <div>
                      <h3 className="text-base sm:text-lg font-semibold text-zinc-950 dark:text-white">
                        {cap.title}
                      </h3>
                      <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed">
                        {cap.body}
                      </p>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* Google Sign-In & Data Transparency */}
        <section
          id="data-privacy"
          className="border-t border-zinc-200/80 dark:border-white/10 py-14 sm:py-20"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              <div className="lg:col-span-5">
                <p className="text-xs font-semibold text-accent-ink">Privacy &amp; Google Sign-In</p>
                <h2 className="mt-2 font-display text-2xl sm:text-3xl font-bold tracking-tight text-zinc-950 dark:text-white [text-wrap:balance]">
                  Why WesAI asks for Google Sign-In and how your data is protected
                </h2>
                <p className="mt-3 text-sm sm:text-base text-zinc-600 dark:text-zinc-300 leading-relaxed">
                  Review our exact scope usage and tenant isolation guarantees before you sign in.
                </p>
                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <a
                    href="/privacy"
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-zinc-900 dark:bg-white px-4 py-2 text-xs sm:text-sm font-semibold text-white dark:text-[#020202] hover:opacity-90 transition-opacity whitespace-nowrap"
                  >
                    <ShieldCheck size={15} aria-hidden="true" />
                    <span>Read Privacy Policy</span>
                  </a>
                  <a
                    href="/terms"
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-zinc-300 dark:border-white/15 bg-white dark:bg-[#111114] px-4 py-2 text-xs sm:text-sm font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap"
                  >
                    <span>Terms of Service</span>
                  </a>
                </div>
              </div>

              <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] p-5 space-y-2">
                  <Lock size={17} className="text-accent-ink" aria-hidden="true" />
                  <h3 className="text-sm font-semibold text-zinc-950 dark:text-white">
                    Basic Identity Only
                  </h3>
                  <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed">
                    Google Sign-In provides only your Firebase UID, verified email, display name,
                    and optional profile photo to create and isolate your workspace.
                  </p>
                </div>

                <div className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] p-5 space-y-2">
                  <ShieldCheck size={17} className="text-accent-ink" aria-hidden="true" />
                  <h3 className="text-sm font-semibold text-zinc-950 dark:text-white">
                    Strict Account Isolation
                  </h3>
                  <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed">
                    Every thread, uploaded file, artifact, and memory note is stored under your
                    private <code className="font-mono text-xs">/users/&#123;uid&#125;</code> Cloud
                    Firestore path.
                  </p>
                </div>

                <div className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] p-5 space-y-2">
                  <Mail size={17} className="text-accent-ink" aria-hidden="true" />
                  <h3 className="text-sm font-semibold text-zinc-950 dark:text-white">
                    No Ad Tracking or Data Sales
                  </h3>
                  <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed">
                    WesAI uses zero advertising trackers and never sells or shares personal
                    information or prompts with third-party data brokers.
                  </p>
                </div>

                <div className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] p-5 space-y-2">
                  <ArrowRight size={17} className="text-accent-ink" aria-hidden="true" />
                  <h3 className="text-sm font-semibold text-zinc-950 dark:text-white">
                    Full Export &amp; Deletion
                  </h3>
                  <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed">
                    Download your chats and memories as JSON or clear history anytime in Settings,
                    or email{' '}
                    <a
                      href="mailto:nocapjustcarry@gmail.com"
                      className="text-accent-ink hover:underline"
                    >
                      nocapjustcarry@gmail.com
                    </a>
                    .
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-zinc-200/80 dark:border-white/10 bg-white/80 dark:bg-[#0a0a0c] pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto flex max-w-6xl flex-col sm:flex-row sm:items-center justify-between gap-4 px-4 sm:px-6 lg:px-8 py-6 text-xs text-zinc-600 dark:text-zinc-400">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-semibold text-zinc-950 dark:text-white">WesAI</span>
            <span aria-hidden="true">·</span>
            <span>Private AI Workspace operated by Wesley Quintero</span>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <a href="/privacy" className="hover:text-zinc-950 dark:hover:text-white hover:underline underline-offset-4">
              Privacy Policy
            </a>
            <a href="/terms" className="hover:text-zinc-950 dark:hover:text-white hover:underline underline-offset-4">
              Terms of Service
            </a>
            <a
              href="mailto:nocapjustcarry@gmail.com"
              className="hover:text-zinc-950 dark:hover:text-white hover:underline underline-offset-4"
            >
              nocapjustcarry@gmail.com
            </a>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
              className="inline-flex items-center gap-1.5 rounded-md border border-zinc-200 dark:border-white/10 px-2.5 py-1 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors"
            >
              {theme === 'dark' ? <Sun size={13} aria-hidden="true" /> : <Moon size={13} aria-hidden="true" />}
              <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
