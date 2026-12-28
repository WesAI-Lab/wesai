import React from 'react';
import { Sparkles, Check, X, ArrowRight } from 'lucide-react';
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
      className="absolute -top-11 left-0 right-0 mx-auto w-fit max-w-[calc(100%-2rem)] z-20 flex items-center gap-2 px-3 py-1.5 rounded-full bg-white dark:bg-[#18181b] border border-emerald-500/30 text-xs shadow-lg shadow-black/5 animate-in fade-in slide-in-from-bottom-2 duration-200"
    >
      <div className="flex items-center gap-1.5 min-w-0">
        <Sparkles size={13} className="text-emerald-700 dark:text-[#34d399] shrink-0" />
        <span className="text-zinc-500 dark:text-zinc-400">Suggested skill:</span>
        <strong className="font-semibold text-zinc-900 dark:text-white truncate">
          {skill.name}
        </strong>
      </div>

      <div className="flex items-center gap-1 shrink-0 ml-1">
        <button
          type="button"
          onClick={onApply}
          className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-800 dark:text-[#34d399] font-medium text-[11px] transition-colors"
          aria-label={`Activate skill ${skill.name}`}
        >
          <span>Apply</span>
          <ArrowRight size={11} />
        </button>
        <button
          type="button"
          onClick={onDismiss}
          className="p-1 rounded-full text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors"
          aria-label="Dismiss skill suggestion"
        >
          <X size={12} />
        </button>
      </div>
    </div>
  );
};

export default SkillSuggestionChip;
