import React from 'react';

interface ThinkingIndicatorProps {
  statusText?: string;
}

const ThinkingIndicator: React.FC<ThinkingIndicatorProps> = ({
  statusText = 'Analyzing Codex...',
}) => (
  <div className="flex items-center gap-2 h-8 px-2 animate-in fade-in duration-300">
    <div className="relative flex items-center justify-center">
        <div className="absolute w-4 h-4 bg-primary/20 dark:bg-accent/20 rounded-full animate-ping" />
        <div className="relative flex gap-1.5">
            <div className="w-1.5 h-1.5 bg-accent-gradient rounded-full animate-[bounce_1.2s_infinite_-0.3s] shadow-[0_0_8px_rgb(var(--accent-rgb)/0.5)]" />
            <div className="w-1.5 h-1.5 bg-accent-gradient rounded-full animate-[bounce_1.2s_infinite_-0.15s] shadow-[0_0_8px_rgb(var(--accent-secondary-rgb)/0.5)]" />
            <div className="w-1.5 h-1.5 bg-accent-gradient rounded-full animate-[bounce_1.2s_infinite] shadow-[0_0_8px_rgb(var(--accent-rgb)/0.5)]" />
        </div>
    </div>
    <span className="text-[10px] font-mono text-zinc-600 dark:text-zinc-400 uppercase tracking-widest ml-1">
      {statusText}
    </span>
  </div>
);

export default ThinkingIndicator;
