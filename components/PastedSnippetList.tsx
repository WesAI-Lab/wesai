import React, { memo, useState } from 'react';
import { ChevronDown, ChevronUp, ClipboardList, CornerDownLeft, X } from 'lucide-react';
import clsx from 'clsx';
import Tooltip from './Tooltip';
import { formatCharCount, PastedSnippet } from '../utils/pastedTextUtils';

interface PastedSnippetListProps {
  snippets: PastedSnippet[];
  onRemove: (id: string) => void;
  onMoveInline: (id: string) => void;
}

const PastedSnippetList: React.FC<PastedSnippetListProps> = memo(
  ({ snippets, onRemove, onMoveInline }) => {
    const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

    if (snippets.length === 0) return null;

    const toggleExpand = (id: string) => {
      setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
    };

    return (
      <div className="flex flex-col gap-2 mb-2.5">
        {snippets.map((snippet, index) => {
          const isExpanded = Boolean(expandedIds[snippet.id]);
          const lineLabel = snippet.lineCount === 1 ? '1 line' : `${snippet.lineCount} lines`;

          return (
            <div
              key={snippet.id}
              className="rounded-2xl border border-zinc-200/90 dark:border-white/10 bg-zinc-50/95 dark:bg-[#17171a] overflow-hidden transition-colors animate-in fade-in slide-in-from-bottom-1 duration-150"
            >
              <div className="flex items-center justify-between gap-2 px-3 py-1.5 sm:py-2">
                <button
                  type="button"
                  onClick={() => toggleExpand(snippet.id)}
                  aria-expanded={isExpanded}
                  aria-label={
                    isExpanded
                      ? `Collapse pasted text ${index + 1}`
                      : `Expand pasted text ${index + 1}`
                  }
                  className="flex-1 min-w-0 min-h-[40px] lg:min-h-0 flex items-center gap-2.5 text-left rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <div className="w-7 h-7 rounded-lg bg-zinc-200/70 dark:bg-white/[0.08] text-zinc-600 dark:text-zinc-300 flex items-center justify-center shrink-0">
                    <ClipboardList size={14} aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs">
                      <span className="font-semibold text-zinc-800 dark:text-zinc-100">
                        Pasted text
                      </span>
                      <span className="text-zinc-400 dark:text-zinc-500" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                        {lineLabel} · {formatCharCount(snippet.charCount)}
                      </span>
                    </div>
                    {!isExpanded && snippet.preview && (
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                        {snippet.preview}
                      </p>
                    )}
                  </div>
                  <span className="text-zinc-400 dark:text-zinc-500 shrink-0 px-1">
                    {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                  </span>
                </button>

                <div className="flex items-center gap-1 shrink-0">
                  <Tooltip content="Paste inline into message box" side="top">
                    <button
                      type="button"
                      onClick={() => onMoveInline(snippet.id)}
                      className="min-h-[40px] lg:min-h-0 px-2 py-1 rounded-lg text-[11px] font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors flex items-center gap-1 whitespace-nowrap"
                      aria-label="Move pasted text into message input"
                    >
                      <CornerDownLeft size={12} aria-hidden="true" />
                      <span className="hidden sm:inline">Inline</span>
                    </button>
                  </Tooltip>

                  <Tooltip content="Remove pasted text" side="top">
                    <button
                      type="button"
                      onClick={() => onRemove(snippet.id)}
                      className="w-10 h-10 lg:w-7 lg:h-7 flex items-center justify-center rounded-lg text-zinc-400 hover:text-red-500 hover:bg-red-500/10 transition-colors"
                      aria-label="Remove pasted text"
                    >
                      <X size={14} aria-hidden="true" />
                    </button>
                  </Tooltip>
                </div>
              </div>

              {isExpanded && (
                <div
                  className={clsx(
                    'border-t border-zinc-200/80 dark:border-white/10 bg-white/80 dark:bg-[#111114]',
                    'px-3.5 py-2.5 max-h-48 overflow-y-auto custom-scrollbar'
                  )}
                >
                  <pre className="text-xs font-mono leading-relaxed text-zinc-700 dark:text-zinc-300 whitespace-pre-wrap break-words">
                    {snippet.content}
                  </pre>
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  }
);

PastedSnippetList.displayName = 'PastedSnippetList';

export default PastedSnippetList;
