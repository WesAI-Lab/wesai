import React, { useState, useEffect } from 'react';
import { signInWithGoogle, getSession, getSupabaseClient } from './services/supabaseService';
import WesAILogo from './components/WesAILogo';
import { ArrowRight, CheckCircle2, Loader2, ShieldCheck } from 'lucide-react';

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

    const { data: authListener } = getSupabaseClient().auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_IN' && session) {
        onLoginSuccess();
      }
    });

    return () => {
      authListener.subscription?.unsubscribe();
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
    return (
      <div className="min-h-screen flex items-center justify-center bg-zinc-50 dark:bg-zinc-950">
        <Loader2 className="animate-spin text-zinc-400" />
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full flex flex-col md:flex-row bg-white dark:bg-zinc-950 font-sans text-zinc-900 dark:text-zinc-100 transition-colors duration-300">
      
      {/* Left: Editorial / Brand */}
      <div className="md:w-1/2 lg:w-[45%] bg-zinc-50 dark:bg-zinc-900 flex flex-col justify-between p-8 md:p-12 lg:p-16 border-r border-zinc-100 dark:border-white/5 relative overflow-hidden">
        
        {/* Subtle Background Elements */}
        <div className="absolute inset-0 bg-gradient-to-b from-transparent to-zinc-100/50 dark:to-black/20 pointer-events-none" />
        <div className="absolute -top-24 -right-24 w-96 h-96 bg-blue-500/5 rounded-full blur-3xl pointer-events-none" />
        
        <div className="relative z-10 flex flex-col h-full justify-center md:justify-start">
          <div className="mb-8">
             <WesAILogo variant="full" size="medium" />
          </div>
          
          <div className="mt-8 md:mt-16 space-y-6">
            <h1 className="text-4xl md:text-5xl lg:text-6xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50 leading-[1.1]">
              The Generalist <br />
              <span className="text-zinc-400 dark:text-zinc-600">Codex.</span>
            </h1>
            <p className="text-lg text-zinc-600 dark:text-zinc-400 leading-relaxed max-w-md">
               A bespoke strategic partner designed to act as your intellectual extension. Build scalable systems and execute high-level strategy with deep context.
            </p>
          </div>

          <div className="mt-12 space-y-4 hidden md:block">
             {[
                 "Strategic Force Multiplier",
                 "System Architecture & Operations",
                 "Multimodal Creative Engine"
             ].map((feature, i) => (
                 <div key={i} className="flex items-center gap-3 text-zinc-700 dark:text-zinc-300">
                     <div className="p-1 rounded-full bg-blue-500/10 text-blue-600 dark:text-blue-400">
                        <CheckCircle2 size={14} />
                     </div>
                     <span className="font-medium text-sm tracking-wide">{feature}</span>
                 </div>
             ))}
          </div>
        </div>
        
        <div className="relative z-10 mt-auto hidden md:flex items-center gap-2 text-xs text-zinc-400 dark:text-zinc-600">
             <ShieldCheck size={14} />
             <span>Secure Enterprise Protocol v2.2</span>
        </div>
      </div>

      {/* Right: Auth */}
      <div className="md:w-1/2 lg:w-[55%] flex items-center justify-center p-6 md:p-12 bg-white dark:bg-zinc-950 relative">
        <div className="w-full max-w-sm space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-700">
            <div className="text-center md:text-left space-y-2">
                <h2 className="text-2xl font-semibold text-zinc-900 dark:text-white">
                    Welcome back
                </h2>
                <p className="text-sm text-zinc-500 dark:text-zinc-400">
                    Authenticate to access the WesAI Protocol.
                </p>
            </div>

            {error && (
                <div className="p-3 bg-red-50 dark:bg-red-900/10 border border-red-100 dark:border-red-900/20 rounded-lg text-sm text-red-600 dark:text-red-400 flex items-center gap-2">
                    <div className="w-1.5 h-1.5 rounded-full bg-red-500" />
                    {error}
                </div>
            )}

            <div className="pt-4">
                <button
                    type="button"
                    onClick={handleGoogleSignIn}
                    className="group relative w-full flex items-center justify-center gap-3 py-3.5 px-4 rounded-xl text-zinc-900 dark:text-white bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700 transition-all duration-200 shadow-sm hover:shadow"
                >
                    <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24">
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
                    <span className="font-medium">Continue with Google</span>
                    <ArrowRight size={16} className="absolute right-4 opacity-0 -translate-x-2 group-hover:opacity-100 group-hover:translate-x-0 transition-all text-zinc-400" />
                </button>
            </div>
            
            <div className="text-center pt-4">
                 <p className="text-[10px] text-zinc-400 dark:text-zinc-600 uppercase tracking-widest">
                    Secured by Supabase & Gemini
                 </p>
            </div>
        </div>
      </div>
    </div>
  );
};
