import React, { useEffect, useState } from 'react';
import WesAILogo from './WesAILogo';

interface LoadingScreenProps {
  status?: string;
}

const LoadingScreen: React.FC<LoadingScreenProps> = ({ status = "Initializing Protocol..." }) => {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    // Reset progress when status changes to trigger new animation
    setProgress(0);
    
    // Simulate a "work" progress bar
    // This creates a visual indicator that something is happening
    const duration = 1200; // 1.2s animation
    const intervalTime = 20;
    const steps = duration / intervalTime;
    let currentStep = 0;

    const timer = setInterval(() => {
      currentStep++;
      // Easing out curve for natural feel
      const newProgress = Math.min(100, (1 - Math.pow(1 - currentStep / steps, 3)) * 100);
      setProgress(newProgress);
      
      if (currentStep >= steps) {
        clearInterval(timer);
      }
    }, intervalTime);

    return () => clearInterval(timer);
  }, [status]);

  return (
    <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#f3f4f7] dark:bg-[#020202] transition-colors duration-300">
      
      {/* Centered Logo with Pulse */}
      <div className="relative mb-12">
        <div className="absolute inset-0 bg-[#34d399]/20 dark:bg-[#22d3ee]/20 rounded-full blur-3xl animate-pulse" />
        <div className="relative animate-in fade-in zoom-in-95 duration-700">
            <WesAILogo variant="icon" size="large" />
        </div>
      </div>

      {/* Status & Progress Section */}
      <div className="w-full max-w-xs flex flex-col gap-3 px-8 animate-in fade-in slide-in-from-bottom-4 duration-700 delay-100">
        
        {/* Status Text & Percentage */}
        <div className="flex justify-between items-end">
            <span
                role="status"
                aria-live="polite"
                aria-atomic="true"
                className="text-[10px] font-mono text-zinc-500 dark:text-zinc-400 uppercase tracking-widest animate-pulse"
            >
                {status}
            </span>
            <span className="text-[10px] font-mono tabular-nums text-zinc-400 dark:text-zinc-500" aria-hidden="true">
                {Math.round(progress)}%
            </span>
        </div>

        {/* Progress Bar */}
        <div className="h-0.5 w-full bg-zinc-200 dark:bg-white/10 rounded-full overflow-hidden">
            <div 
                className="h-full bg-gradient-to-r from-[#34d399] to-[#22d3ee] transition-all duration-75 ease-linear shadow-[0_0_10px_rgba(34,211,238,0.45)]"
                style={{ width: `${progress}%` }}
            />
        </div>
      </div>

      {/* Footer Branding */}
      <div className="absolute bottom-7 text-center animate-in fade-in duration-1000 delay-200">
        <div className="flex items-center gap-1.5 justify-center text-[10px] text-zinc-400 dark:text-zinc-500 font-semibold tracking-widest">
            WesAI · The Generalist Codex
        </div>
        <div
          className="mt-2 flex items-center justify-center gap-2.5 text-[9px] font-medium text-zinc-400 dark:text-zinc-600"
          aria-label="Inspired by Meta AI, ChatGPT, and Gemini"
        >
          <span className="inline-flex items-center gap-1" title="Meta AI">
            <span className="text-[11px] leading-none text-[#1877f2]" aria-hidden="true">∞</span>
            Meta AI
          </span>
          <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">·</span>
          <span className="inline-flex items-center gap-1" title="ChatGPT">
            <span className="text-[10px] leading-none text-emerald-500" aria-hidden="true">✳</span>
            ChatGPT
          </span>
          <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">·</span>
          <span className="inline-flex items-center gap-1" title="Gemini">
            <span className="text-[11px] leading-none text-indigo-400" aria-hidden="true">✦</span>
            Gemini
          </span>
        </div>
      </div>
    </div>
  );
};

export default LoadingScreen;
