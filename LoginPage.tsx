import React, { useState, useEffect } from 'react';
import { signInWithGoogle, getSession, onAuthStateChange } from './services/authService';
import WesAILogo from './components/WesAILogo';
import LoadingScreen from './components/LoadingScreen';
import { ArrowRight, CheckCircle2, Loader2, ShieldCheck, Zap, Brain, LayoutTemplate } from 'lucide-react';

interface LoginPageProps {
  onLoginSuccess: () => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({ onLoginSuccess }) => {
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const checkSession = async () => {
      try {
        const session = await getSession();
        if (session) {
          onLoginSuccess();
        } else {
          setIsLoading(false);
        }
      } catch (err) {
        console.error('Error checking session:', err);
        setError('Failed to check login status.');
        setIsLoading(false);
      }
    };

    checkSession();

    const unsubscribe = onAuthStateChange((event, session) => {
      if (event === 'SIGNED_IN' && session) {
        onLoginSuccess();
      }
    });

    return () => {
      unsubscribe();
    };
  }, [onLoginSuccess]);

  const handleGoogleSignIn = async () => {
    try {
      setError(null);
      await signInWithGoogle();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'An unknown error occurred during Google sign-in.',
      );
    }
  };

  if (isLoading) {
    return <LoadingScreen status="Verifying Credentials..." />;
  }

  return (
    <main id="main" tabIndex={-1} className="min-h-screen w-full flex flex-col md:flex-row bg-[#f3f4f7] dark:bg-[#020202] font-sans text-zinc-900 dark:text-zinc-100 transition-colors duration-200">
      
      {/* Left: Editorial / Brand */}
      <div className="md:w-1/2 lg:w-[48%] bg-white/80 dark:bg-[#0a0a0c] flex flex-col justify-between p-8 md:p-12 lg:p-16 border-r border-zinc-200/80 dark:border-white/5 relative overflow-hidden">
        
        <div className="relative z-10 flex flex-col h-full justify-center md:justify-start">
          <div className="mb-8">
             <WesAILogo variant="full" size="medium" />
          </div>
          
          <div className="mt-6 md:mt-12 space-y-4">
            <div className="inline-flex items-center gap-2 rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-700 dark:text-[#34d399] w-fit">
              Strategic AI Partner
            </div>
            <h1 className="text-3xl md:text-4xl lg:text-5xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50 leading-[1.15]">
              The Generalist Codex.
            </h1>
            <p className="text-base sm:text-lg text-zinc-600 dark:text-zinc-400 leading-relaxed max-w-md">
              Your AI-powered personal assistant, strategic partner, and creative force multiplier.
            </p>
          </div>

          <div className="mt-10 space-y-5 hidden md:block">
             <div className="flex items-start gap-3.5">
                <div className="p-2 rounded-lg bg-zinc-100 dark:bg-white/5 text-zinc-900 dark:text-[#34d399] shrink-0">
                    <Brain size={18} />
                </div>
                <div>
                    <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Cross-domain reasoning</h3>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 leading-relaxed">Connect context, questions, and ideas without switching tools.</p>
                </div>
             </div>
             <div className="flex items-start gap-3.5">
                <div className="p-2 rounded-lg bg-zinc-100 dark:bg-white/5 text-zinc-900 dark:text-[#34d399] shrink-0">
                    <LayoutTemplate size={18} />
                </div>
                <div>
                    <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Adaptive workspace</h3>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 leading-relaxed">Research, write, build, and create from one focused workspace.</p>
                </div>
             </div>
          </div>
        </div>
        
        <div className="relative z-10 mt-auto hidden md:flex items-center gap-2 text-xs text-zinc-400 dark:text-zinc-500">
             <ShieldCheck size={14} className="text-[#34d399]" aria-hidden="true" />
             <span>Private, Account-Protected Workspace</span>
        </div>
      </div>

      {/* Right: Auth */}
      <div className="md:w-1/2 lg:w-[52%] flex items-center justify-center p-6 md:p-12 bg-[#f3f4f7] dark:bg-[#020202] relative">
        <div className="w-full max-w-sm rounded-xl border border-zinc-200/90 dark:border-white/10 bg-white dark:bg-[#111114] p-8 shadow-sm space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
            <div className="text-center md:text-left space-y-1.5">
                <h2 className="text-xl font-semibold tracking-tight text-zinc-900 dark:text-white">
                    Authenticate
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    Sign in to access your personal workspace and codex threads.
                </p>
            </div>

            {error && (
                <div className="p-3 bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-900/30 rounded-lg text-xs text-red-600 dark:text-red-400 flex items-center gap-2">
                    <div className="w-1.5 h-1.5 rounded-full bg-red-500 shrink-0" />
                    <span>{error}</span>
                </div>
            )}

            <div>
                <button
                    type="button"
                    onClick={handleGoogleSignIn}
                    className="group relative w-full flex items-center justify-center gap-3 py-2.5 px-4 rounded-lg text-zinc-900 dark:text-white bg-zinc-50 dark:bg-white/5 hover:bg-zinc-100 dark:hover:bg-white/10 border border-zinc-200 dark:border-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#34d399] transition-all duration-150"
                >
                    <svg aria-hidden="true" focusable="false" className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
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
                    <span className="font-medium text-xs sm:text-sm">Continue with Google</span>
                </button>
            </div>
            
            <div className="text-center pt-2">
                 <p className="text-[10px] text-zinc-400 dark:text-zinc-500 uppercase tracking-widest font-medium">
                    Authorized Access Only
                 </p>
                 <nav aria-label="Legal information" className="mt-3 flex justify-center gap-3 text-xs text-zinc-500 dark:text-zinc-400">
                    <a href="/privacy" className="underline-offset-4 hover:text-zinc-950 hover:underline dark:hover:text-white">Privacy Policy</a>
                    <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">·</span>
                    <a href="/terms" className="underline-offset-4 hover:text-zinc-950 hover:underline dark:hover:text-white">Terms of Service</a>
                 </nav>
            </div>
        </div>
      </div>
    </main>
  );
};
