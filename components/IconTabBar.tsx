import React from 'react';
import clsx from 'clsx';
import { useWorkspaceLayout } from '../contexts/WorkspaceLayoutContext';

export interface IconTabItem<T extends string> {
  id: T;
  label: string;
  shortLabel?: string;
  icon: React.ElementType;
  count?: number;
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

function getMobileGridClass(length: number): string | null {
  switch (length) {
    case 2:
      return 'grid grid-cols-2';
    case 3:
      return 'grid grid-cols-3';
    case 4:
      return 'grid grid-cols-4';
    case 5:
      return 'grid grid-cols-5';
    default:
      return null;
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
  const isScrollableOnMobile = mobileGridClass === null;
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
          ? clsx(
              'gap-1 w-full',
              isScrollableOnMobile ? 'flex overflow-x-auto no-scrollbar pb-0.5' : mobileGridClass
            )
          : 'flex flex-wrap items-center gap-1.5',
        className
      )}
    >
      {items.map((item, index) => {
        const Icon = item.icon;
        const isActive = item.id === activeId;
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
              'relative flex items-center justify-center rounded-lg font-medium whitespace-nowrap transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary',
              forceCompact
                ? clsx(
                    'flex-col gap-1 min-h-[50px] px-1.5 py-1.5 text-[10px]',
                    isScrollableOnMobile && 'min-w-[58px] shrink-0'
                  )
                : 'flex-row gap-1.5 min-h-[34px] min-w-0 px-3 py-1.5 text-xs shrink-0',
              isActive
                ? clsx('bg-primary/10 text-zinc-950 dark:text-white', forceCompact && 'shadow-sm')
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'
            )}
          >
            <span className="relative inline-flex items-center justify-center shrink-0">
              <Icon
                size={forceCompact ? 16 : 14}
                aria-hidden="true"
                className={clsx(
                  isActive ? 'text-accent-ink' : 'text-zinc-400 dark:text-zinc-500'
                )}
              />
              {hasCount && forceCompact && (
                <span
                  aria-hidden="true"
                  className={clsx(
                    'absolute -top-1.5 -right-2.5 min-w-[15px] h-[15px] px-1 rounded-full text-[9px] font-semibold leading-none inline-flex items-center justify-center tabular-nums',
                    isActive
                      ? 'bg-primary/20 text-accent-ink'
                      : 'bg-zinc-200 dark:bg-white/15 text-zinc-700 dark:text-zinc-200'
                  )}
                >
                  {formatBadgeCount(item.count!)}
                </span>
              )}
            </span>

            {forceCompact ? (
              <span className="truncate max-w-full leading-none">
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
