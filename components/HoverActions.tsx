import React from 'react';
import clsx from 'clsx';
import Tooltip, { TooltipSide } from './Tooltip';

/**
 * Standardized hover, active, and focus tokens shared across the sidebar
 * and workspace action controls.
 */
export const HOVER_TOKENS = {
  focusRing:
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 dark:focus-visible:ring-[#34d399]',
  sidebarNavItem:
    'w-full min-w-0 flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap',
  sidebarNavIdle:
    'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/[0.06]',
  sidebarNavActive:
    'bg-emerald-500/10 text-emerald-700 dark:text-[#34d399]',
  sidebarRow:
    'transition-colors hover:bg-zinc-100 dark:hover:bg-white/[0.06]',
  sidebarRowActive:
    'bg-zinc-200/75 dark:bg-white/[0.09] text-zinc-950 dark:text-[#f3f4f7] font-medium',
  sidebarSubtleHeader:
    'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100/90 dark:hover:bg-white/[0.05] transition-colors',
  iconNeutral:
    'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-200/70 dark:hover:bg-white/[0.09]',
  iconBrand:
    'text-zinc-500 dark:text-zinc-400 hover:text-emerald-700 dark:hover:text-[#34d399] hover:bg-emerald-500/10',
  iconDanger:
    'text-zinc-500 dark:text-zinc-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-500/10',
} as const;

export type HoverIconTone = 'neutral' | 'brand' | 'danger';
export type HoverIconSize = 'xs' | 'sm' | 'md';

interface HoverIconButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  tone?: HoverIconTone;
  size?: HoverIconSize;
  active?: boolean;
  tooltip?: string;
  tooltipSide?: TooltipSide;
  tooltipDelay?: number;
}

const SIZE_CLASSES: Record<HoverIconSize, string> = {
  xs: 'p-1 rounded-md',
  sm: 'p-1.5 rounded-lg',
  md: 'p-2 rounded-lg',
};

const TONE_CLASSES: Record<HoverIconTone, string> = {
  neutral: HOVER_TOKENS.iconNeutral,
  brand: HOVER_TOKENS.iconBrand,
  danger: HOVER_TOKENS.iconDanger,
};

export const HoverIconButton = React.forwardRef<HTMLButtonElement, HoverIconButtonProps>(({
  tone = 'neutral',
  size = 'sm',
  active = false,
  tooltip,
  tooltipSide = 'top',
  tooltipDelay = 300,
  className,
  type = 'button',
  children,
  ...rest
}, ref) => {
  const button = (
    <button
      type={type}
      ref={ref}
      className={clsx(
        'inline-flex items-center justify-center shrink-0 transition-colors',
        HOVER_TOKENS.focusRing,
        SIZE_CLASSES[size],
        active
          ? 'bg-emerald-500/10 text-emerald-700 dark:text-[#34d399]'
          : TONE_CLASSES[tone],
        className
      )}
      {...rest}
    >
      {children}
    </button>
  );

  if (!tooltip) return button;

  return (
    <Tooltip content={tooltip} side={tooltipSide} delay={tooltipDelay}>
      {button}
    </Tooltip>
  );
});

HoverIconButton.displayName = 'HoverIconButton';

interface HoverActionGroupProps {
  children: React.ReactNode;
  reveal?: 'hover' | 'hover-collapse' | 'always';
  className?: string;
  onClick?: (e: React.MouseEvent<HTMLDivElement>) => void;
}

/**
 * Standardized trailing action strip for list items, cards, and messages.
 * - `hover-collapse`: collapses width to 0 when idle (no wasted space on long titles)
 *   and reveals cleanly on parent `.group:hover` or `.group:focus-within` without overflowing.
 * - `hover`: keeps fixed layout slot and fades in on hover/focus-within.
 * - `always`: always visible.
 */
export const HoverActionGroup: React.FC<HoverActionGroupProps> = ({
  children,
  reveal = 'hover',
  className,
  onClick,
}) => {
  return (
    <div
      onClick={onClick}
      className={clsx(
        'flex items-center gap-0.5 shrink-0',
        reveal === 'hover-collapse' &&
          'max-w-0 opacity-0 pointer-events-none overflow-hidden group-hover:max-w-[200px] group-hover:opacity-100 group-hover:pointer-events-auto group-focus-within:max-w-[200px] group-focus-within:opacity-100 group-focus-within:pointer-events-auto transition-all duration-150',
        reveal === 'hover' &&
          'opacity-100 sm:opacity-0 sm:pointer-events-none sm:group-hover:opacity-100 sm:group-hover:pointer-events-auto sm:group-focus-within:opacity-100 sm:group-focus-within:pointer-events-auto transition-opacity duration-150',
        className
      )}
    >
      {children}
    </div>
  );
};
