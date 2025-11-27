import React from 'react';
import WesAILogo from './WesAILogo';

interface LoadingScreenProps {
  status?: string;
}

const LoadingScreen: React.FC<LoadingScreenProps> = ({ status = "Initializing Protocol..." }) => {
  return (
    <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-white dark:bg-[#171717] transition-colors duration-300">
      
      {/* Centered Logo with Pulse */}
      <div className="relative">
        <div className="absolute inset-0 bg-blue-500/20 dark:bg-purple-500/20 rounded-full blur-3xl animate-pulse" />
        <div className="relative animate-in fade-in zoom-in-95 duration-700">
            <WesAILogo variant="icon" size="large" />
        </div>
      </div>

      {/* Loading Status Text */}
      <div className="mt-8 flex flex-col items-center gap-3">
        <div className="flex items-center gap-1">
             <div className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-[bounce_1s_infinite_0ms]" />
             <div className="w-1.5 h-1.5 rounded-full bg-purple-500 animate-[bounce_1s_infinite_200ms]" />
             <div className="w-1.5 h-1.5 rounded-full bg-pink-500 animate-[bounce_1s_infinite_400ms]" />
        </div>
        
        <p className="text-sm font-medium text-zinc-400 dark:text-zinc-500 uppercase tracking-[0.2em] animate-pulse font-mono">
            {status}
        </p>
      </div>

      {/* Footer Branding */}
      <div className="absolute bottom-8 text-center">
        <p className="text-[10px] text-zinc-300 dark:text-zinc-700 font-semibold uppercase tracking-widest opacity-60">
            WesAI Generalist Codex
        </p>
      </div>
    </div>
  );
};

export default LoadingScreen;