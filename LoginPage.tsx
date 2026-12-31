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
  Mic,
  ShieldCheck,
  type LucideIcon,
} from 'lucide-react';
import clsx from 'clsx';
import { signInWithGoogle, getSession, onAuthStateChange } from './services/authService';
import PublicHeader from './components/PublicHeader';
import PublicFooter from './components/PublicFooter';
import MarketingWorkspaceShowcase from './components/MarketingWorkspaceShowcase';
import artifactsFrameVisual from './src/assets/images/capability_artifacts_frame_1798444393454.jpg';
import docsMatrixVisual from './src/assets/images/capability_docs_matrix_1798444392554.jpg';
import voiceNeuralVisual from './src/assets/images/capability_voice_neural_1798444392998.jpg';

interface LoginPageProps {
  onLoginSuccess: () => void;
}

interface CapabilityCard {
  num: string;
  span: string;
  icon: LucideIcon;
  title: string;
  body: string;
  specLabel: string;
  imageSrc?: string;
  imageAlt?: string;
}

const CAPABILITIES: CapabilityCard[] = [
  {
    num: '01.',
    span: 'md:col-span-7',
    icon: Code2,
    title: 'Interactive HTML, SVG & Code Artifacts',
    body: 'Generate single-file HTML calculators, data dashboards, SVG diagrams, CSV tables, and multi-file React app.manifest.json apps beside your thread—complete with sandboxed live preview, revision history, and side-by-side diffs.',
    specLabel: 'HTML · SVG · app.manifest.json · Diff history',
    imageSrc: artifactsFrameVisual,
    imageAlt: 'Obsidian glass planes representing WesAI split-pane code and HTML artifacts',
  },
  {
    num: '02.',
    span: 'md:col-span-5',
    icon: MessageSquare,
    title: 'Multi-Mode Reasoning & Search Grounding',
    body: 'Switch cleanly between fast everyday chat, deep step-by-step thinking, cited web search, and image generation with automatic key-pool rotation and optional local AI fallback.',
    specLabel: 'Chat · Think · Fast · Search · Image',
  },
  {
    num: '03.',
    span: 'md:col-span-5',
    icon: FileSpreadsheet,
    title: 'Document, Workbook & Rubric Analysis',
    body: 'Attach PDFs, Word documents, Excel spreadsheets, PowerPoint decks, CSV files, and images directly into threads or score competing options side-by-side using structured rubrics.',
    specLabel: 'PDF · DOCX · XLSX · PPTX · CSV',
    imageSrc: docsMatrixVisual,
    imageAlt: 'Layered smoked glass document sheets representing structured document extraction',
  },
  {
    num: '04.',
    span: 'md:col-span-7',
    icon: Mic,
    title: 'Real-Time Live Voice & Controlled Memory',
    body: 'Hold low-latency bidirectional voice sessions over WebSockets, switch among 14 sandbox-ready built-in skills (or let Auto pick), and manage personal memory facts with one-click JSON export and full deletion.',
    specLabel: 'Live PCM audio · 14 skills · Auto routing',
    imageSrc: voiceNeuralVisual,
    imageAlt: 'Concentric acoustic glass rings representing WesAI real-time voice sessions',
  },
];

const ARCHITECTURE_SPECS = [
  {
    num: 'Spec 01',
    title: 'Automatic Model & Key Resilience',
    detail:
      'Server-side routing automatically handles rate limits with multi-key cooldown rotation, model fallback chains, and optional local endpoint fallback.',
  },
  {
    num: 'Spec 02',
    title: 'Sandboxed Artifacts & Share Links',
    detail:
      'HTML and SVG outputs execute inside isolated sandbox frames with one-click HTML/SVG/CSV downloads and revocable read-only share snapshots.',
  },
  {
    num: 'Spec 03',
    title: 'Account-Isolated Persistence',
    detail:
      'Authenticated conversations, custom skills, templates, and saved memories live inside strict per-user Cloud Firestore rules under /users/{uid}.',
  },
];

export const LoginPage: React.FC<LoginPageProps> = ({ onLoginSuccess }) => {
  const [error, setError] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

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
        err instanceof Error
          ? err.message
          : 'Unable to complete Google sign-in right now. Please try again.'
      );
    } finally {
      setIsSigningIn(false);
    }
  };

  return (
    <div className="min-h-[100dvh] overflow-x-hidden flex flex-col bg-[#f4f5f8] dark:bg-[#020202] text-zinc-900 dark:text-[#f3f4f7] font-sans transition-colors duration-200">
      <PublicHeader
        activeRoute="home"
        onSignIn={handleGoogleSignIn}
        isSigningIn={isSigningIn}
      />

      <main id="main" tabIndex={-1} className="flex-1 outline-none">
        {/* Precision Light-Canvas Hero + Obsidian Interactive Workspace Simulator */}
        <section
          id="workflows"
          className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 pt-10 pb-14 sm:pt-14 sm:pb-20"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch gap-8 lg:gap-10">
            <div className="lg:col-span-5 flex flex-col justify-center">
              <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm text-zinc-600 dark:text-zinc-400">
                <span className="font-semibold text-accent-ink">WesAI</span>
                <span aria-hidden="true">·</span>
                <span>AI Research, Document &amp; Artifact Workspace</span>
              </div>

              <h1 className="mt-4 font-display text-[clamp(2.2rem,3.8vw,3.35rem)] font-bold tracking-tight text-zinc-950 dark:text-[#f3f4f7] leading-[1.08] [text-wrap:balance]">
                Precision AI workspace for research, code, and structured data.
              </h1>

              <p className="mt-5 max-w-[58ch] text-base text-zinc-600 dark:text-zinc-300 leading-relaxed">
                Work across reasoning chat, cited web search, 14 sandbox-ready skills, runnable
                HTML and React artifacts, spreadsheets, and Live voice streaming—isolated per Google
                account with zero data selling.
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
                    <svg
                      aria-hidden="true"
                      focusable="false"
                      className="h-4 w-4 shrink-0"
                      viewBox="0 0 24 24"
                    >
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
                <span>Private per-account Cloud Firestore workspace</span>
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

            <div className="lg:col-span-7 flex flex-col">
              <MarketingWorkspaceShowcase />
            </div>
          </div>
        </section>

        {/* Asymmetric Bento Capabilities with Bespoke Obsidian Visuals */}
        <section
          id="capabilities"
          className="border-t border-zinc-200/80 dark:border-white/10 bg-white dark:bg-[#08080a] py-14 sm:py-20"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold text-accent-ink">Core Capabilities</p>
              <h2 className="mt-2 font-display text-2xl sm:text-3xl font-bold tracking-tight text-zinc-950 dark:text-white [text-wrap:balance]">
                Engineered for daily technical and research work
              </h2>
              <p className="mt-3 text-sm sm:text-base text-zinc-600 dark:text-zinc-300 leading-relaxed">
                Replace disconnected prompt windows, document viewers, and one-off code sandboxes
                with a unified, keyboard-driven workspace.
              </p>
            </div>

            <div className="mt-9 grid grid-cols-1 md:grid-cols-12 gap-5">
              {CAPABILITIES.map((cap) => {
                const Icon = cap.icon;
                const imgBroken = Boolean(failedImages[cap.num]);

                return (
                  <article
                    key={cap.num}
                    className={clsx(
                      cap.span,
                      'rounded-2xl border border-zinc-200 dark:border-white/10 bg-[#f8f9fb] dark:bg-[#101115] overflow-hidden flex flex-col justify-between'
                    )}
                  >
                    {cap.imageSrc && (
                      <div className="relative aspect-[16/9] sm:aspect-[2/1] w-full overflow-hidden border-b border-zinc-200 dark:border-white/10 bg-[#0b0c10]">
                        {!imgBroken ? (
                          <img
                            src={cap.imageSrc}
                            alt={cap.imageAlt || cap.title}
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setFailedImages((prev) => ({ ...prev, [cap.num]: true }))
                            }
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="h-full w-full flex items-center justify-center bg-[radial-gradient(circle_at_30%_30%,rgba(52,211,153,0.16),transparent_60%)] text-zinc-400">
                            <Icon size={28} aria-hidden="true" />
                          </div>
                        )}
                      </div>
                    )}

                    <div className="p-5 sm:p-6 flex-1 flex flex-col justify-between gap-5">
                      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                        <span className="text-xs font-mono tabular-nums font-semibold text-accent-ink">
                          {cap.num}
                        </span>
                        <span className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                          {cap.specLabel}
                        </span>
                      </div>

                      <div>
                        <div className="flex items-center gap-2.5">
                          <Icon
                            size={17}
                            className="text-zinc-700 dark:text-zinc-300 shrink-0"
                            aria-hidden="true"
                          />
                          <h3 className="text-base sm:text-lg font-semibold text-zinc-950 dark:text-white">
                            {cap.title}
                          </h3>
                        </div>
                        <p className="mt-2.5 text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed">
                          {cap.body}
                        </p>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* Architecture & Reliability Specifications */}
        <section className="border-t border-zinc-200/80 dark:border-white/10 bg-[#0a0b0e] text-zinc-100 py-14 sm:py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-8 border-b border-white/10">
              <div>
                <p className="text-xs font-semibold text-[#34d399]">System Architecture</p>
                <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-white [text-wrap:balance]">
                  Built for predictable execution and privacy
                </h2>
              </div>
              <p className="text-xs font-mono text-zinc-400">
                Express · React · Firebase Auth &amp; Firestore
              </p>
            </div>

            <div className="mt-8 grid grid-cols-1 md:grid-cols-3 gap-6">
              {ARCHITECTURE_SPECS.map((spec) => (
                <div
                  key={spec.num}
                  className="rounded-xl border border-white/10 bg-[#12141a] p-5 space-y-2.5"
                >
                  <p className="text-[11px] font-mono text-[#34d399]">{spec.num}</p>
                  <h3 className="text-sm sm:text-base font-semibold text-white">{spec.title}</h3>
                  <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">{spec.detail}</p>
                </div>
              ))}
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
                  Review our exact scope usage and tenant isolation guarantees before signing in.
                </p>
                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <a
                    href="/privacy"
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-zinc-950 dark:bg-white px-4 py-2 text-xs sm:text-sm font-semibold text-white dark:text-[#020202] hover:opacity-90 transition-opacity whitespace-nowrap"
                  >
                    <ShieldCheck size={15} aria-hidden="true" />
                    <span>Read Privacy Policy</span>
                  </a>
                  <a
                    href="/terms"
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-zinc-300 dark:border-white/15 bg-white dark:bg-[#111114] px-4 py-2 text-xs sm:text-sm font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap"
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
                  <Brain size={17} className="text-accent-ink" aria-hidden="true" />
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
                      href="mailto:tsumikageno@gmail.com"
                      className="text-accent-ink hover:underline"
                    >
                      tsumikageno@gmail.com
                    </a>
                    .
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
};
