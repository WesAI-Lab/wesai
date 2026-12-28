import React, { useMemo, useState } from 'react';
import clsx from 'clsx';
import { Columns2, Rows2, Plus, Minus, Check } from 'lucide-react';
import { computeLineDiff, type DiffResult, type DiffLine } from '../utils/diffUtils';

export interface DiffVersionOption {
  id: string;
  label: string;
  content: string;
}

interface ArtifactDiffViewProps {
  originalContent: string;
  modifiedContent: string;
  originalLabel?: string;
  modifiedLabel?: string;
  onRestoreOriginal?: () => void;
  language?: string;
  versionOptions?: DiffVersionOption[];
  selectedVersionId?: string | null;
  onSelectVersionId?: (id: string) => void;
}

export const ArtifactDiffView: React.FC<ArtifactDiffViewProps> = ({
  originalContent,
  modifiedContent,
  originalLabel = 'Original',
  modifiedLabel = 'Modified',
  onRestoreOriginal,
  language = 'html',
  versionOptions = [],
  selectedVersionId = null,
  onSelectVersionId,
}) => {
  const [diffMode, setDiffMode] = useState<'split' | 'unified'>('unified');

  const diffResult = useMemo<DiffResult>(() => {
    return computeLineDiff(originalContent, modifiedContent);
  }, [originalContent, modifiedContent]);

  const { additions, deletions, changes } = diffResult.summary;

  return (
    <div className="flex flex-col h-full bg-[#121215] text-zinc-100 font-mono text-xs select-text overflow-hidden">
      {/* Diff Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-b border-white/10 bg-[#18181c] shrink-0 font-sans">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <span className="font-semibold text-xs text-zinc-300 shrink-0">Diff</span>
          {versionOptions.length > 1 && onSelectVersionId && (
            <label className="inline-flex items-center gap-1.5 text-[11px] text-zinc-400 min-w-0">
              <span className="hidden sm:inline shrink-0">vs</span>
              <select
                value={selectedVersionId ?? versionOptions[0].id}
                onChange={(e) => onSelectVersionId(e.target.value)}
                aria-label="Compare against version"
                className="max-w-[180px] min-h-[30px] px-2 py-0.5 rounded-md bg-black/40 border border-white/15 text-[11px] font-medium text-zinc-100 focus:outline-none focus:border-primary focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
              >
                {versionOptions.map((opt) => (
                  <option key={opt.id} value={opt.id} className="bg-[#18181c] text-zinc-100">
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="flex items-center gap-2 text-[11px] tabular-nums shrink-0">
            <span className="inline-flex items-center gap-0.5 text-emerald-400 font-medium bg-emerald-500/10 px-1.5 py-0.5 rounded">
              <Plus size={11} />
              {additions}
            </span>
            <span className="inline-flex items-center gap-0.5 text-red-400 font-medium bg-red-500/10 px-1.5 py-0.5 rounded">
              <Minus size={11} />
              {deletions}
            </span>
            <span className="text-zinc-500 text-[10px] hidden sm:inline">
              ({changes} {changes === 1 ? 'line changed' : 'lines changed'})
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Unified / Split Toggle */}
          <div className="flex items-center bg-black/40 border border-white/10 rounded-lg p-0.5">
            <button
              type="button"
              onClick={() => setDiffMode('unified')}
              className={clsx(
                'flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium transition-colors',
                diffMode === 'unified'
                  ? 'bg-white/10 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              )}
              aria-label="Unified diff view"
            >
              <Rows2 size={12} />
              <span className="hidden sm:inline">Unified</span>
            </button>
            <button
              type="button"
              onClick={() => setDiffMode('split')}
              className={clsx(
                'flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium transition-colors',
                diffMode === 'split'
                  ? 'bg-white/10 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              )}
              aria-label="Split diff view"
            >
              <Columns2 size={12} />
              <span className="hidden sm:inline">Side by Side</span>
            </button>
          </div>

          {onRestoreOriginal && changes > 0 && (
            <button
              type="button"
              onClick={onRestoreOriginal}
              title={`Revert to ${originalLabel}`}
              className="px-2.5 py-1 rounded-lg text-xs font-medium text-zinc-300 hover:text-white border border-white/10 hover:bg-white/5 transition-colors whitespace-nowrap max-w-[170px] truncate"
            >
              Revert to {originalLabel}
            </button>
          )}
        </div>
      </div>

      {/* Diff Content View */}
      <div className="flex-1 overflow-auto custom-scrollbar">
        {!diffResult.hasChanges ? (
          <div className="flex flex-col items-center justify-center h-full p-8 text-center text-zinc-500 font-sans">
            <div className="p-3 rounded-full bg-emerald-500/10 text-emerald-400 mb-2">
              <Check size={20} />
            </div>
            <p className="text-xs font-medium text-zinc-300">No differences detected</p>
            <p className="text-[11px] text-zinc-500 mt-0.5">
              Draft content is identical to the base version.
            </p>
          </div>
        ) : diffMode === 'unified' ? (
          <div className="min-w-full divide-y divide-white/[0.03]">
            {diffResult.lines.map((line, idx) => {
              const isAdd = line.type === 'added';
              const isRem = line.type === 'removed';
              return (
                <div
                  key={idx}
                  className={clsx(
                    'flex items-baseline leading-relaxed hover:bg-white/[0.03] transition-colors',
                    isAdd && 'bg-emerald-500/10 text-emerald-200',
                    isRem && 'bg-red-500/10 text-red-200 line-through opacity-80'
                  )}
                >
                  {/* Old Line # */}
                  <span className="w-10 px-2 py-0.5 text-right text-zinc-600 select-none text-[11px] shrink-0 border-r border-white/5">
                    {line.oldLineNumber ?? ''}
                  </span>
                  {/* New Line # */}
                  <span className="w-10 px-2 py-0.5 text-right text-zinc-600 select-none text-[11px] shrink-0 border-r border-white/5">
                    {line.newLineNumber ?? ''}
                  </span>
                  {/* Sign */}
                  <span className="w-6 py-0.5 text-center select-none font-bold shrink-0 opacity-70">
                    {isAdd ? '+' : isRem ? '-' : ' '}
                  </span>
                  {/* Line text */}
                  <span className="flex-1 px-2 py-0.5 whitespace-pre overflow-x-auto">
                    {line.value || ' '}
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          /* Split View */
          <div className="grid grid-cols-2 min-w-full divide-x divide-white/10 h-full">
            {/* Left: Original */}
            <div className="overflow-auto custom-scrollbar">
              <div className="sticky top-0 bg-[#16161a] border-b border-white/10 px-3 py-1 text-[11px] font-sans font-semibold text-zinc-400 z-10">
                {originalLabel}
              </div>
              <div className="divide-y divide-white/[0.03]">
                {diffResult.lines
                  .filter((l) => l.type !== 'added')
                  .map((line, idx) => {
                    const isRem = line.type === 'removed';
                    return (
                      <div
                        key={idx}
                        className={clsx(
                          'flex items-baseline leading-relaxed',
                          isRem && 'bg-red-500/10 text-red-200'
                        )}
                      >
                        <span className="w-10 px-2 py-0.5 text-right text-zinc-600 select-none text-[11px] shrink-0 border-r border-white/5">
                          {line.oldLineNumber ?? ''}
                        </span>
                        <span className="flex-1 px-2 py-0.5 whitespace-pre overflow-x-auto">
                          {line.value || ' '}
                        </span>
                      </div>
                    );
                  })}
              </div>
            </div>

            {/* Right: Modified */}
            <div className="overflow-auto custom-scrollbar">
              <div className="sticky top-0 bg-[#16161a] border-b border-white/10 px-3 py-1 text-[11px] font-sans font-semibold text-zinc-400 z-10">
                {modifiedLabel}
              </div>
              <div className="divide-y divide-white/[0.03]">
                {diffResult.lines
                  .filter((l) => l.type !== 'removed')
                  .map((line, idx) => {
                    const isAdd = line.type === 'added';
                    return (
                      <div
                        key={idx}
                        className={clsx(
                          'flex items-baseline leading-relaxed',
                          isAdd && 'bg-emerald-500/10 text-emerald-200'
                        )}
                      >
                        <span className="w-10 px-2 py-0.5 text-right text-zinc-600 select-none text-[11px] shrink-0 border-r border-white/5">
                          {line.newLineNumber ?? ''}
                        </span>
                        <span className="flex-1 px-2 py-0.5 whitespace-pre overflow-x-auto">
                          {line.value || ' '}
                        </span>
                      </div>
                    );
                  })}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default ArtifactDiffView;
