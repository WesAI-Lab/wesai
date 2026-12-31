import React from 'react';
import clsx from 'clsx';

export type SearchRowTone =
  | 'neutral'
  | 'primary'
  | 'sky'
  | 'emerald'
  | 'violet'
  | 'amber'
  | 'cyan';

const ICON_TONE_CLASSES: Record<SearchRowTone, string> = {
  neutral:
    'bg-zinc-100 dark:bg-white/[0.06] border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-200',
  primary: 'bg-primary/10 border-primary/20 text-accent-ink',
  sky: 'bg-sky-500/10 border-sky-500/20 text-sky-600 dark:text-sky-400',
  emerald: 'bg-emerald-500/10 border-emerald-500/20 text-emerald-600 dark:text-emerald-400',
  violet: 'bg-violet-500/10 border-violet-500/20 text-violet-600 dark:text-violet-400',
  amber: 'bg-amber-500/10 border-amber-500/20 text-amber-600 dark:text-amber-400',
  cyan: 'bg-cyan-500/10 border-cyan-500/20 text-cyan-600 dark:text-cyan-400',
};

const TRAIL_TONE_CLASSES: Record<SearchRowTone, string> = {
  neutral: 'text-accent-ink',
  primary: 'text-accent-ink',
  sky: 'text-sky-600 dark:text-sky-400',
  emerald: 'text-emerald-600 dark:text-emerald-400',
  violet: 'text-violet-600 dark:text-violet-400',
  amber: 'text-amber-600 dark:text-amber-400',
  cyan: 'text-cyan-600 dark:text-cyan-400',
};

const TRAIL_HOVER_CLASSES: Record<SearchRowTone, string> = {
  neutral: 'group-hover:text-accent-ink',
  primary: 'group-hover:text-accent-ink',
  sky: 'group-hover:text-sky-600 dark:group-hover:text-sky-400',
  emerald: 'group-hover:text-emerald-600 dark:group-hover:text-emerald-400',
  violet: 'group-hover:text-violet-600 dark:group-hover:text-violet-400',
  amber: 'group-hover:text-amber-600 dark:group-hover:text-amber-400',
  cyan: 'group-hover:text-cyan-600 dark:group-hover:text-cyan-400',
};

interface SearchResultRowProps {
  id: string;
  flatIdx: number;
  isHighlighted: boolean;
  tone: SearchRowTone;
  icon: React.ElementType;
  trailingIcon: React.ElementType;
  trailingIconSize?: number;
  relaxed?: boolean;
  onHighlight: (flatIdx: number) => void;
  onSelect: () => void;
  setItemRef: (flatIdx: number, el: HTMLElement | null) => void;
  leadingAccessory?: React.ReactNode;
  children: React.ReactNode;
}

const SearchResultRow: React.FC<SearchResultRowProps> = React.memo(
  ({
    id,
    flatIdx,
    isHighlighted,
    tone,
    icon: Icon,
    trailingIcon: TrailingIcon,
    trailingIconSize = 14,
    relaxed = false,
    onHighlight,
    onSelect,
    setItemRef,
    leadingAccessory,
    children,
  }) => (
    <div
      id={id}
      ref={(el) => setItemRef(flatIdx, el)}
      role="option"
      tabIndex={-1}
      aria-selected={isHighlighted}
      onMouseEnter={() => onHighlight(flatIdx)}
      onClick={onSelect}
      className={clsx(
        'w-full text-left px-3 rounded-xl transition-colors flex items-center justify-between gap-3 group cursor-pointer',
        relaxed ? 'py-2.5' : 'py-2',
        isHighlighted
          ? 'bg-zinc-100 dark:bg-white/[0.08]'
          : 'hover:bg-zinc-100/80 dark:hover:bg-white/[0.05]'
      )}
    >
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        <div
          className={clsx(
            'w-7 h-7 rounded-lg border flex items-center justify-center shrink-0',
            ICON_TONE_CLASSES[tone]
          )}
        >
          <Icon size={14} aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">{children}</div>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        {leadingAccessory}
        <TrailingIcon
          size={trailingIconSize}
          aria-hidden="true"
          className={clsx(
            'shrink-0 transition-colors',
            isHighlighted
              ? TRAIL_TONE_CLASSES[tone]
              : clsx('text-zinc-400', TRAIL_HOVER_CLASSES[tone])
          )}
        />
      </div>
    </div>
  )
);

SearchResultRow.displayName = 'SearchResultRow';

export default SearchResultRow;
