import React from 'react';
import { Sparkles, X, ArrowRight } from 'lucide-react';
import type { Skill } from '../types';

interface SkillSuggestionChipProps {
  skill: Skill;
  onApply: () => void;
  onDismiss: () => void;
}

export const SkillSuggestionChip: React.FC<SkillSuggestionChipProps> = ({
  skill,
  onApply,
  onDismiss,
}) => {
  return (
    <div
      role="status"
      aria-live="polite"
      className="mb-2 flex justify-start px-1 animate-in fade-in slide-in-from-bottom-1 duration-150"
    >
      <div className="inline-flex items-center gap-2 min-w-0 max-w-full px-3 py-1 rounded-xl bg-white/95 dark:bg-[#18181b]/95 border border-primary/30 text-xs shadow-xs">
        <div className="flex items-center gap-1.5 min-w-0">
          <Sparkles size={13} className="text-accent-ink shrink-0" aria-hidden="true" />
          <span className="text-zinc-500 dark:text-zinc-400 shrink-0 hidden sm:inline">
            Suggested skill:
          </span>
          <strong className="font-semibold text-zinc-900 dark:text-white truncate max-w-[180px]">
            {skill.name}
          </strong>
        </div>

        <div className="flex items-center gap-1 shrink-0 ml-1">
          <button
            type="button"
            onClick={onApply}
            className="inline-flex items-center gap-1 px-2.5 min-h-[32px] sm:min-h-[26px] rounded-lg bg-primary/15 hover:bg-primary/25 text-accent-ink font-semibold text-[11px] transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            aria-label={`Activate skill ${skill.name}`}
          >
            <span>Apply</span>
            <ArrowRight size={11} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onDismiss}
            className="flex items-center justify-center min-w-[32px] min-h-[32px] sm:min-w-[26px] sm:min-h-[26px] rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            aria-label="Dismiss skill suggestion"
          >
            <X size={12} aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
};

export default SkillSuggestionChip;

