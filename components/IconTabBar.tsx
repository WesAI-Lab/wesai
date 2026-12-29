import React from 'react';
import clsx from 'clsx';
import { useWorkspaceLayout } from '../contexts/WorkspaceLayoutContext';

export const COMPACT_ICON_TILE_TOKENS = {
  iconSize: 16,
  gridRow5: 'grid grid-cols-5 gap-1',
  scrollRow: 'flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5',
  tileBase:
    'relative flex flex-col items-center justify-center gap-1.5 min-h-[52px] min-w-0 w-full px-1.5 py-2 rounded-xl text-[11px] font-medium whitespace-nowrap transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary',
  tileActive: 'bg-primary/12 text-zinc-950 dark:text-white',
  tileIdle:
    'text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-black/[0.04] dark:hover:bg-white/[0.05]',
  iconActive: 'text-accent-ink',
  iconIdle: 'text-zinc-400 dark:text-zinc-500',
  label: 'truncate max-w-full leading-none tracking-[-0.01em]',
  badgeBase:
    'absolute -top-1.5 -right-2.5 min-w-[15px] h-[15px] px-1 rounded-full text-[9px] font-semibold leading-none inline-flex items-center justify-center tabular-nums',
  badgeActive: 'bg-primary/20 text-accent-ink',
  badgeIdle: 'bg-zinc-200 dark:bg-white/15 text-zinc-700 dark:text-zinc-200',
} as const;

export interface IconTabItem<T extends string> {
  id: T;
  label: string;
  shortLabel?: string;
  icon: React.ElementType;
  count?: number;
  isActive?: boolean;
  controlsId?: string;
  dataTab?: string;
}

interface IconTabBarProps<T extends string> {
  items: ReadonlyArray<IconTabItem<NoInfer<T>>>;
  activeId: T;
  onChange: (id: NoInfer<T>) => void;
  ariaLabel: string;
  tabIdPrefix: string;
  /** Optional explicit role; defaults to 'tablist' with 'tab' buttons. */
  asFilterGroup?: boolean;
  /** Optional desktop breakpoint for switching from stacked icon tiles to inline row. */
  inlineFrom?: 'sm' | 'lg';
  className?: string;
}

function formatBadgeCount(count: number): string {
  return count > 99 ? '99+' : String(count);
}

function getMobileGridClass(length: number): string {
  switch (length) {
    case 1:
      return 'grid grid-cols-1 gap-1';
    case 2:
      return 'grid grid-cols-2 gap-1';
    case 3:
      return 'grid grid-cols-3 gap-1';
    case 4:
      return 'grid grid-cols-4 gap-1';
    case 5:
      return COMPACT_ICON_TILE_TOKENS.gridRow5;
    default:
      return 'grid grid-cols-4 gap-1';
  }
}

export function IconTabBar<T extends string>({
  items,
  activeId,
  onChange,
  ariaLabel,
  tabIdPrefix,
  asFilterGroup = false,
  inlineFrom = 'sm',
  className,
}: IconTabBarProps<T>) {
  const { isCompact, isWide } = useWorkspaceLayout();
  const mobileGridClass = getMobileGridClass(items.length);
  const forceCompact = isCompact || (inlineFrom === 'lg' && !isWide);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (asFilterGroup) return;
    let nextIndex: number | null = null;
    if (e.key === 'ArrowRight') nextIndex = (index + 1) % items.length;
    else if (e.key === 'ArrowLeft') nextIndex = (index - 1 + items.length) % items.length;
    else if (e.key === 'Home') nextIndex = 0;
    else if (e.key === 'End') nextIndex = items.length - 1;
    if (nextIndex === null) return;
    e.preventDefault();
    const nextItem = items[nextIndex];
    onChange(nextItem.id);
    requestAnimationFrame(() => document.getElementById(`${tabIdPrefix}-${nextItem.id}`)?.focus());
  };

  return (
    <div
      role={asFilterGroup ? 'group' : 'tablist'}
      aria-label={ariaLabel}
      className={clsx(
        'min-w-0',
        forceCompact
          ? clsx('w-full', mobileGridClass)
          : 'flex flex-wrap items-center gap-1.5',
        className
      )}
    >
      {items.map((item, index) => {
        const Icon = item.icon;
        const isActive = item.isActive ?? item.id === activeId;
        const hasCount = typeof item.count === 'number';
        const accessibleLabel = hasCount ? `${item.label} (${item.count})` : item.label;

        return (
          <button
            key={item.id}
            id={`${tabIdPrefix}-${item.id}`}
            data-tab={item.dataTab}
            type="button"
            role={asFilterGroup ? undefined : 'tab'}
            aria-selected={asFilterGroup ? undefined : isActive}
            aria-pressed={asFilterGroup ? isActive : undefined}
            aria-controls={asFilterGroup ? undefined : item.controlsId}
            aria-label={accessibleLabel}
            tabIndex={asFilterGroup ? 0 : isActive ? 0 : -1}
            onClick={() => onChange(item.id)}
            onKeyDown={(e) => handleKeyDown(e, index)}
            className={clsx(
              forceCompact
                ? COMPACT_ICON_TILE_TOKENS.tileBase
                : 'relative flex items-center justify-center flex-row gap-1.5 min-h-[34px] min-w-0 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary',
              isActive ? COMPACT_ICON_TILE_TOKENS.tileActive : COMPACT_ICON_TILE_TOKENS.tileIdle
            )}
          >
            <span className="relative inline-flex items-center justify-center shrink-0">
              <Icon
                size={forceCompact ? COMPACT_ICON_TILE_TOKENS.iconSize : 14}
                aria-hidden="true"
                className={clsx(
                  isActive ? COMPACT_ICON_TILE_TOKENS.iconActive : COMPACT_ICON_TILE_TOKENS.iconIdle
                )}
              />
              {hasCount && forceCompact && (
                <span
                  aria-hidden="true"
                  className={clsx(
                    COMPACT_ICON_TILE_TOKENS.badgeBase,
                    isActive
                      ? COMPACT_ICON_TILE_TOKENS.badgeActive
                      : COMPACT_ICON_TILE_TOKENS.badgeIdle
                  )}
                >
                  {formatBadgeCount(item.count!)}
                </span>
              )}
            </span>

            {forceCompact ? (
              <span className={COMPACT_ICON_TILE_TOKENS.label}>
                {item.shortLabel || item.label}
              </span>
            ) : (
              <>
                <span className="leading-none">{item.label}</span>
                {hasCount && (
                  <span
                    aria-hidden="true"
                    className={clsx(
                      'text-[10px] font-semibold tabular-nums leading-none',
                      isActive ? 'text-accent-ink/80' : 'text-zinc-400 dark:text-zinc-500'
                    )}
                  >
                    {item.count}
                  </span>
                )}
              </>
            )}
          </button>
        );
      })}
    </div>
  );
}

export default IconTabBar;
