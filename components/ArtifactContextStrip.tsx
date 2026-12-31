import React from 'react';
import clsx from 'clsx';
import { AlertCircle, FileCode2, Paperclip, X } from 'lucide-react';

export interface ArtifactContextStripInfo {
  title: string;
  kindLabel: string;
  errorCount: number;
  logCount: number;
  enabled: boolean;
  isPanelOpen?: boolean;
}

interface ArtifactContextStripProps {
  info: ArtifactContextStripInfo;
  onToggleContext?: () => void;
  onReopenArtifact?: () => void;
}

const ArtifactContextStrip: React.FC<ArtifactContextStripProps> = ({
  info,
  onToggleContext,
  onReopenArtifact,
}) => {
  return (
    <div className="mb-2 flex items-center justify-between gap-2 px-1">
      {info.enabled ? (
        <div
          role="status"
          aria-live="polite"
          className="inline-flex items-center gap-2 min-w-0 max-w-full rounded-xl border border-zinc-200/90 dark:border-white/10 bg-white/90 dark:bg-[#141418]/90 px-2.5 py-1 text-xs text-zinc-700 dark:text-zinc-200 shadow-xs"
        >
          <FileCode2 size={13} className="shrink-0 text-accent-ink" aria-hidden="true" />
          <button
            type="button"
            onClick={onReopenArtifact}
            disabled={!onReopenArtifact}
            title={info.isPanelOpen === false ? `Reopen ${info.title}` : info.title}
            className={clsx(
              'truncate font-medium text-zinc-900 dark:text-zinc-100 min-w-0 max-w-[180px] sm:max-w-[260px] text-left',
              onReopenArtifact &&
                info.isPanelOpen === false &&
                'hover:underline underline-offset-2 cursor-pointer'
            )}
          >
            {info.title}
          </button>
          <span className="text-zinc-300 dark:text-zinc-600 select-none shrink-0" aria-hidden="true">
            ·
          </span>
          <span className="text-[11px] uppercase tracking-wider text-zinc-500 dark:text-zinc-400 shrink-0 hidden sm:inline">
            {info.kindLabel}
          </span>
          {info.errorCount > 0 ? (
            <>
              <span
                className="text-zinc-300 dark:text-zinc-600 select-none shrink-0 hidden sm:inline"
                aria-hidden="true"
              >
                ·
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-mono tabular-nums font-medium text-red-600 dark:text-red-400 shrink-0">
                <AlertCircle size={12} aria-hidden="true" />
                {info.errorCount} {info.errorCount === 1 ? 'error' : 'errors'}
              </span>
            </>
          ) : info.logCount > 0 ? (
            <>
              <span
                className="text-zinc-300 dark:text-zinc-600 select-none shrink-0 hidden sm:inline"
                aria-hidden="true"
              >
                ·
              </span>
              <span className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400 shrink-0">
                {info.logCount} {info.logCount === 1 ? 'log' : 'logs'}
              </span>
            </>
          ) : null}
          {onReopenArtifact && info.isPanelOpen === false && (
            <>
              <span className="text-zinc-300 dark:text-zinc-600 select-none shrink-0" aria-hidden="true">
                ·
              </span>
              <button
                type="button"
                onClick={onReopenArtifact}
                className="text-[11px] font-semibold text-accent-ink hover:underline underline-offset-2 shrink-0 min-h-[28px] px-1 flex items-center cursor-pointer"
              >
                Open
              </button>
            </>
          )}
          {onToggleContext && (
            <button
              type="button"
              onClick={onToggleContext}
              aria-label={`Detach ${info.title} from chat context`}
              title="Detach from this prompt"
              className="ml-0.5 flex items-center justify-center min-w-[28px] min-h-[28px] -mr-1 rounded-lg text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <X size={13} aria-hidden="true" />
            </button>
          )}
        </div>
      ) : (
        <button
          type="button"
          onClick={onToggleContext}
          aria-label={`Attach ${info.title} to chat context`}
          className="inline-flex items-center gap-1.5 min-h-[36px] sm:min-h-[28px] px-2.5 rounded-lg border border-dashed border-zinc-300 dark:border-white/15 bg-transparent hover:bg-zinc-100/80 dark:hover:bg-white/5 text-[11px] font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <Paperclip size={12} aria-hidden="true" />
          <span className="truncate max-w-[220px]">Attach {info.title}</span>
        </button>
      )}
    </div>
  );
};

export default React.memo(ArtifactContextStrip);
