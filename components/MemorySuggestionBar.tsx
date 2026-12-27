import React, { memo } from 'react';
import { Brain, Check, X } from 'lucide-react';

interface MemorySuggestionBarProps {
  suggestions: string[];
  onSave: (index: number) => void;
  onSaveAll: () => void;
  onDismissItem: (index: number) => void;
  onDismissAll: () => void;
}

const MemorySuggestionBar: React.FC<MemorySuggestionBarProps> = ({
  suggestions,
  onSave,
  onSaveAll,
  onDismissItem,
  onDismissAll,
}) => {
  if (suggestions.length === 0) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="w-full px-4 mb-2 animate-in fade-in slide-in-from-bottom-2 duration-200"
    >
      <div className="max-w-3xl mx-auto rounded-2xl bg-white/95 dark:bg-[#111113]/95 backdrop-blur-md border border-zinc-200/90 dark:border-white/10 shadow-sm px-3.5 py-2.5">
        <div className="flex items-center justify-between gap-3 pb-2 border-b border-zinc-200/70 dark:border-white/[0.06]">
          <div className="flex items-center gap-2 min-w-0">
            <Brain size={14} className="text-emerald-600 dark:text-[#34d399] shrink-0" />
            <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200 truncate">
              Save to Personal Intelligence?
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {suggestions.length > 1 && (
              <button
                type="button"
                onClick={onSaveAll}
                className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-zinc-900 dark:bg-[#34d399] text-white dark:text-[#020202] hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
              >
                Save all
              </button>
            )}
            <button
              type="button"
              onClick={onDismissAll}
              className="px-2 py-1 rounded-lg text-[11px] font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0"
            >
              Dismiss
            </button>
          </div>
        </div>

        <ul className="divide-y divide-zinc-200/60 dark:divide-white/[0.05]">
          {suggestions.map((fact, idx) => (
            <li
              key={`${idx}-${fact}`}
              className="flex items-center justify-between gap-3 py-2 first:pt-2 last:pb-0.5"
            >
              <span className="text-[13px] text-zinc-700 dark:text-zinc-300 leading-snug min-w-0">
                {fact}
              </span>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => onSave(idx)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium text-emerald-700 dark:text-[#34d399] bg-emerald-500/10 hover:bg-emerald-500/20 transition-colors whitespace-nowrap shrink-0"
                >
                  <Check size={12} />
                  <span>Save</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDismissItem(idx)}
                  aria-label="Dismiss suggestion"
                  className="p-1 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors shrink-0"
                >
                  <X size={13} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
};

export default memo(MemorySuggestionBar);
