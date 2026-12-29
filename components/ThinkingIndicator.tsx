import React from 'react';
import { Gamepad2 } from 'lucide-react';
import Tooltip from './Tooltip';

interface ThinkingIndicatorProps {
  statusText?: string;
  onOpenGame?: () => void;
}

const ThinkingIndicator: React.FC<ThinkingIndicatorProps> = ({
  statusText = 'Analyzing Codex...',
  onOpenGame,
}) => (
  <div className="flex items-center gap-2 min-h-[32px] px-2 animate-in fade-in duration-300">
    <div className="relative flex items-center justify-center shrink-0">
        <div className="absolute w-4 h-4 bg-primary/20 dark:bg-accent/20 rounded-full animate-ping" />
        <div className="relative flex gap-1.5">
            <div className="w-1.5 h-1.5 bg-accent-gradient rounded-full animate-[bounce_1.2s_infinite_-0.3s] shadow-[0_0_8px_rgb(var(--accent-rgb)/0.5)]" />
            <div className="w-1.5 h-1.5 bg-accent-gradient rounded-full animate-[bounce_1.2s_infinite_-0.15s] shadow-[0_0_8px_rgb(var(--accent-secondary-rgb)/0.5)]" />
            <div className="w-1.5 h-1.5 bg-accent-gradient rounded-full animate-[bounce_1.2s_infinite] shadow-[0_0_8px_rgb(var(--accent-rgb)/0.5)]" />
        </div>
    </div>
    <span className="text-[10px] font-mono text-zinc-600 dark:text-zinc-400 uppercase tracking-widest ml-1 whitespace-nowrap">
      {statusText}
    </span>
    {onOpenGame && (
      <Tooltip content="Play Ninja Jump while waiting" side="top">
        <button
          type="button"
          onClick={onOpenGame}
          aria-label="Play Ninja Jump while waiting"
          className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 sm:h-7 sm:w-7 rounded-lg border border-zinc-200/80 dark:border-white/10 bg-white/70 dark:bg-white/[0.04] text-zinc-500 dark:text-zinc-400 hover:border-primary/40 hover:bg-primary/12 hover:text-accent-ink transition-colors active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary shrink-0"
        >
          <Gamepad2 size={14} aria-hidden="true" />
        </button>
      </Tooltip>
    )}
  </div>
);

export default ThinkingIndicator;

