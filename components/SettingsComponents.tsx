import React from 'react';
import clsx from 'clsx';
import { Check } from 'lucide-react';

export const SettingsRow: React.FC<{
  title: string;
  description?: string;
  action?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}> = ({ title, description, action, children, className }) => (
  <div className={clsx('py-4 border-b border-zinc-200/80 dark:border-white/10 last:border-b-0', className)}>
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0 flex-1">
        <div className="text-sm font-medium text-zinc-900 dark:text-[#f3f4f7]">{title}</div>
        {description && (
          <p className="text-[13px] text-zinc-500 dark:text-zinc-400 mt-0.5 leading-relaxed">
            {description}
          </p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
    {children && <div className="mt-3">{children}</div>}
  </div>
);

export const ThemeOptionCard: React.FC<{
  mode: 'light' | 'dark';
  selected: boolean;
  onSelect: () => void;
}> = ({ mode, selected, onSelect }) => {
  const isLight = mode === 'light';

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={clsx(
        'group text-left rounded-xl p-2.5 border transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#34d399]',
        selected
          ? 'border-zinc-900 dark:border-[#34d399] bg-zinc-50 dark:bg-white/[0.04]'
          : 'border-zinc-200 dark:border-white/10 hover:border-zinc-300 dark:hover:border-white/20'
      )}
    >
      {/* Mini UI Preview */}
      <div
        className={clsx(
          'h-20 rounded-lg border overflow-hidden flex',
          isLight ? 'bg-[#f3f4f7] border-zinc-200' : 'bg-[#09090b] border-white/10'
        )}
        aria-hidden="true"
      >
        <div
          className={clsx(
            'w-1/4 border-r p-1.5 flex flex-col gap-1',
            isLight ? 'bg-white border-zinc-200/80' : 'bg-[#121214] border-white/5'
          )}
        >
          <div className={clsx('h-1.5 w-full rounded-full', isLight ? 'bg-zinc-200' : 'bg-white/15')} />
          <div className={clsx('h-1.5 w-3/4 rounded-full', isLight ? 'bg-zinc-200' : 'bg-white/10')} />
          <div className={clsx('h-1.5 w-4/5 rounded-full', isLight ? 'bg-zinc-200' : 'bg-white/10')} />
        </div>
        <div className="flex-1 p-2 flex flex-col justify-between">
          <div className="space-y-1.5">
            <div className={clsx('h-1.5 w-2/3 rounded-full', isLight ? 'bg-zinc-300' : 'bg-white/20')} />
            <div className={clsx('h-1.5 w-5/6 rounded-full', isLight ? 'bg-zinc-200' : 'bg-white/10')} />
          </div>
          <div
            className={clsx(
              'h-4 w-full rounded-md border flex items-center justify-end px-1',
              isLight ? 'bg-white border-zinc-200' : 'bg-[#18181b] border-white/10'
            )}
          >
            <div className={clsx('w-2 h-2 rounded-full', isLight ? 'bg-zinc-900' : 'bg-[#34d399]')} />
          </div>
        </div>
      </div>

      <div className="mt-2.5 flex items-center justify-between px-0.5">
        <span className="text-[13px] font-medium text-zinc-900 dark:text-[#f3f4f7]">
          {isLight ? 'Light' : 'Dark'}
        </span>
        {selected && (
          <span className="w-4 h-4 rounded-full bg-zinc-900 dark:bg-[#34d399] text-white dark:text-[#020202] flex items-center justify-center">
            <Check size={10} strokeWidth={3} />
          </span>
        )}
      </div>
    </button>
  );
};

export const ShortcutRow: React.FC<{ label: string; keys: string[] }> = ({ label, keys }) => (
  <div className="flex items-center justify-between py-2.5 border-b border-zinc-200/70 dark:border-white/[0.06] last:border-b-0">
    <span className="text-sm text-zinc-700 dark:text-zinc-300">{label}</span>
    <div className="flex items-center gap-1 shrink-0">
      {keys.map((key, idx) => (
        <kbd
          key={`${label}-${key}-${idx}`}
          className="px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-white/[0.07] text-zinc-700 dark:text-zinc-200 font-mono text-[11px] leading-5 border border-zinc-200 dark:border-white/10 tabular-nums"
        >
          {key}
        </kbd>
      ))}
    </div>
  </div>
);