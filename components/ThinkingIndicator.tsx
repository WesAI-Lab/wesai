
import React from 'react';

const ThinkingIndicator = () => (
  <div className="flex items-center gap-2 h-8 px-2 animate-in fade-in duration-300">
    <div className="relative flex items-center justify-center">
        <div className="absolute w-4 h-4 bg-blue-500/20 dark:bg-purple-500/20 rounded-full animate-ping" />
        <div className="relative flex gap-1.5">
            <div className="w-1.5 h-1.5 bg-gradient-to-tr from-blue-500 to-blue-400 rounded-full animate-[bounce_1.2s_infinite_-0.3s] shadow-[0_0_8px_rgba(59,130,246,0.5)]" />
            <div className="w-1.5 h-1.5 bg-gradient-to-tr from-purple-500 to-purple-400 rounded-full animate-[bounce_1.2s_infinite_-0.15s] shadow-[0_0_8px_rgba(168,85,247,0.5)]" />
            <div className="w-1.5 h-1.5 bg-gradient-to-tr from-pink-500 to-pink-400 rounded-full animate-[bounce_1.2s_infinite] shadow-[0_0_8px_rgba(236,72,153,0.5)]" />
        </div>
    </div>
    <span className="text-[10px] font-mono text-zinc-400 dark:text-zinc-500 uppercase tracking-widest ml-1">Analyzing Codex...</span>
  </div>
);

export default ThinkingIndicator;
