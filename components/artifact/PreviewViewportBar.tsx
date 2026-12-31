import React from 'react';
import clsx from 'clsx';
import { Monitor, RotateCw, Smartphone, Tablet } from 'lucide-react';
import {
  PREVIEW_VIEWPORT_ORDER,
  PREVIEW_VIEWPORT_PRESETS,
  type PreviewViewportMode,
} from '../../utils/previewViewportUtils';

interface PreviewViewportBarProps {
  viewportMode: PreviewViewportMode;
  onChangeViewportMode: (mode: PreviewViewportMode) => void;
  onReload?: () => void;
  className?: string;
}

const VIEWPORT_ICONS: Record<PreviewViewportMode, React.FC<{ size?: number; className?: string }>> = {
  desktop: Monitor,
  tablet: Tablet,
  mobile: Smartphone,
};

const PreviewViewportBar: React.FC<PreviewViewportBarProps> = ({
  viewportMode,
  onChangeViewportMode,
  onReload,
  className,
}) => {
  const activePreset = PREVIEW_VIEWPORT_PRESETS[viewportMode];

  return (
    <div
      className={clsx(
        'shrink-0 flex items-center justify-between gap-2 px-3 py-1.5 border-b border-zinc-200 dark:border-white/10 bg-zinc-50/90 dark:bg-[#111115]',
        className
      )}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <div
          role="group"
          aria-label="Preview viewport size"
          className="inline-flex items-center p-0.5 rounded-lg bg-zinc-200/75 dark:bg-white/[0.06] border border-zinc-200 dark:border-white/10 shrink-0"
        >
          {PREVIEW_VIEWPORT_ORDER.map((mode) => {
            const preset = PREVIEW_VIEWPORT_PRESETS[mode];
            const Icon = VIEWPORT_ICONS[mode];
            const isSelected = viewportMode === mode;
            return (
              <button
                key={mode}
                type="button"
                onClick={() => onChangeViewportMode(mode)}
                aria-pressed={isSelected}
                aria-label={`${preset.label} viewport (${preset.widthLabel})`}
                title={`${preset.label} (${preset.widthLabel})`}
                className={clsx(
                  'min-h-[32px] lg:min-h-[26px] inline-flex items-center gap-1.5 px-2 sm:px-2.5 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                  isSelected
                    ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-xs'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                )}
              >
                <Icon size={13} aria-hidden="true" />
                <span className="hidden sm:inline">{preset.label}</span>
              </button>
            );
          })}
        </div>

        <span className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400 whitespace-nowrap truncate">
          {activePreset.widthLabel}
        </span>
      </div>

      {onReload && (
        <button
          type="button"
          onClick={onReload}
          aria-label="Reload preview"
          title="Reload preview and clear console logs"
          className="min-h-[32px] lg:min-h-[26px] inline-flex items-center gap-1.5 px-2.5 rounded-md border border-zinc-200 dark:border-white/10 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/60 dark:hover:bg-white/10 transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <RotateCw size={12} aria-hidden="true" />
          <span>Reload</span>
        </button>
      )}
    </div>
  );
};

export default PreviewViewportBar;
