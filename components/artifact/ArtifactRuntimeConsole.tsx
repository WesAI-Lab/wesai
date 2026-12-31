import React from 'react';
import clsx from 'clsx';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  RotateCw,
  Sparkles,
  Terminal,
  Trash2,
} from 'lucide-react';
import type { ArtifactConsoleEntry } from '../../utils/artifactContextUtils';
import { MAX_AUTO_REPAIR_ATTEMPTS } from '../../utils/artifactRepairUtils';

interface ArtifactRuntimeConsoleProps {
  consoleLogs: ArtifactConsoleEntry[];
  errorCount: number;
  isConsoleOpen: boolean;
  isShortViewport: boolean;
  repairStatus: 'idle' | 'repairing' | 'repaired' | 'failed';
  repairAttemptCount: number;
  repairNote: string | null;
  autoRepairEnabled: boolean;
  hasSavedAppData: boolean;
  showAutoRepair?: boolean;
  showFixWithWesAI?: boolean;
  onToggleConsole: () => void;
  onToggleAutoRepair: () => void;
  onResetAppData: () => void;
  onFixWithWesAI: () => void;
  onClearConsoleLogs: () => void;
}

const ArtifactRuntimeConsole: React.FC<ArtifactRuntimeConsoleProps> = ({
  consoleLogs,
  errorCount,
  isConsoleOpen,
  isShortViewport,
  repairStatus,
  repairAttemptCount,
  repairNote,
  autoRepairEnabled,
  hasSavedAppData,
  showAutoRepair = true,
  showFixWithWesAI = true,
  onToggleConsole,
  onToggleAutoRepair,
  onResetAppData,
  onFixWithWesAI,
  onClearConsoleLogs,
}) => {
  return (
    <section
      aria-label="Runtime Console"
      className="shrink-0 bg-zinc-50 dark:bg-[#141418] border-t border-zinc-200 dark:border-white/10 text-zinc-800 dark:text-zinc-200 flex flex-col"
    >
      <div className="flex items-center justify-between gap-2 px-3 min-h-[44px] lg:min-h-[38px] bg-zinc-100/80 dark:bg-[#18181d] border-b border-zinc-200/70 dark:border-white/[0.06]">
        <button
          type="button"
          onClick={onToggleConsole}
          aria-expanded={isConsoleOpen}
          aria-controls="artifact-runtime-console-log"
          className="flex-1 min-w-0 flex items-center gap-2 py-2 text-left text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded"
        >
          <Terminal
            size={14}
            aria-hidden="true"
            className={clsx(
              'shrink-0',
              errorCount > 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'
            )}
          />
          <span className="font-semibold text-zinc-900 dark:text-zinc-100 whitespace-nowrap">
            Runtime Console
          </span>
          <span className="text-zinc-400 dark:text-zinc-600 select-none" aria-hidden="true">
            ·
          </span>
          {errorCount > 0 ? (
            <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[11px] font-medium text-red-600 dark:text-red-400 whitespace-nowrap">
              <AlertCircle size={12} aria-hidden="true" />
              {errorCount} {errorCount === 1 ? 'error' : 'errors'}
            </span>
          ) : consoleLogs.length > 0 ? (
            <span className="font-mono tabular-nums text-[11px] text-zinc-600 dark:text-zinc-400 whitespace-nowrap">
              {consoleLogs.length} {consoleLogs.length === 1 ? 'log' : 'logs'}
            </span>
          ) : (
            <span className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">No logs</span>
          )}
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          {showAutoRepair && (
            <>
              {repairStatus === 'repairing' ? (
                <span
                  role="status"
                  className="inline-flex items-center gap-1.5 px-2 min-h-[28px] text-[11px] font-medium text-accent-ink whitespace-nowrap"
                >
                  <RotateCw size={12} className="animate-spin shrink-0" aria-hidden="true" />
                  <span>
                    Repairing {repairAttemptCount}/{MAX_AUTO_REPAIR_ATTEMPTS}
                  </span>
                </span>
              ) : repairStatus === 'repaired' && errorCount === 0 ? (
                <span
                  title={repairNote || 'Auto-repaired successfully'}
                  className="inline-flex items-center gap-1 px-2 min-h-[28px] text-[11px] font-medium text-emerald-600 dark:text-emerald-400 whitespace-nowrap"
                >
                  <Check size={12} aria-hidden="true" />
                  <span className="hidden sm:inline">Auto-repaired</span>
                </span>
              ) : null}

              <button
                type="button"
                onClick={onToggleAutoRepair}
                aria-pressed={autoRepairEnabled}
                title={autoRepairEnabled ? 'Auto-repair is on (max 2 retries)' : 'Auto-repair is off'}
                className={clsx(
                  'hidden sm:inline-flex items-center gap-1 px-2 min-h-[28px] rounded-md text-[11px] font-medium transition-colors whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                  autoRepairEnabled
                    ? 'text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/70 dark:hover:bg-white/10'
                    : 'text-zinc-400 dark:text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300'
                )}
              >
                <span>Auto-repair {autoRepairEnabled ? 'on' : 'off'}</span>
              </button>
            </>
          )}

          {hasSavedAppData && (
            <button
              type="button"
              onClick={onResetAppData}
              className="inline-flex items-center gap-1 px-2 min-h-[32px] lg:min-h-[28px] rounded-md text-[11px] font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              title="Clear saved local app data for this artifact"
            >
              <RotateCcw size={12} aria-hidden="true" />
              <span className="hidden sm:inline">Reset data</span>
            </button>
          )}

          {showFixWithWesAI && errorCount > 0 && repairStatus !== 'repairing' && (
            <button
              type="button"
              onClick={onFixWithWesAI}
              className="inline-flex items-center gap-1.5 px-2.5 min-h-[32px] lg:min-h-[28px] rounded-md bg-accent-solid text-[11px] font-semibold hover:opacity-90 transition-opacity whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              aria-label="Fix runtime error with WesAI in main chat"
            >
              <Sparkles size={12} aria-hidden="true" />
              <span>Fix with WesAI</span>
            </button>
          )}

          {consoleLogs.length > 0 && (
            <button
              type="button"
              onClick={onClearConsoleLogs}
              className="min-h-[32px] min-w-[32px] lg:min-h-[28px] lg:min-w-[28px] flex items-center justify-center rounded-md text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              title="Clear console"
              aria-label="Clear console logs"
            >
              <Trash2 size={13} aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            onClick={onToggleConsole}
            aria-expanded={isConsoleOpen}
            aria-controls="artifact-runtime-console-log"
            aria-label={isConsoleOpen ? 'Collapse runtime console' : 'Expand runtime console'}
            className="min-h-[32px] min-w-[32px] lg:min-h-[28px] lg:min-w-[28px] flex items-center justify-center rounded-md text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            {isConsoleOpen ? (
              <ChevronDown size={14} aria-hidden="true" />
            ) : (
              <ChevronUp size={14} aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {isConsoleOpen && (
        <div
          id="artifact-runtime-console-log"
          role="log"
          aria-live="polite"
          aria-relevant="additions text"
          className={clsx(
            'overflow-y-auto p-3 space-y-1.5 custom-scrollbar font-mono text-[11px] bg-white dark:bg-[#0d0d0f]',
            isShortViewport ? 'max-h-32' : 'max-h-48'
          )}
        >
          {consoleLogs.length === 0 ? (
            <div className="text-zinc-500 dark:text-zinc-400 font-sans py-3 text-center">
              Console output and runtime errors will appear here when running the artifact.
            </div>
          ) : (
            consoleLogs.map((log, i) => (
              <div
                key={i}
                className={clsx(
                  'px-2.5 py-1.5 rounded-md border break-words leading-relaxed flex items-start gap-2.5',
                  log.level === 'error'
                    ? 'bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/30 text-red-800 dark:text-red-300'
                    : log.level === 'warn'
                      ? 'bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-300'
                      : 'bg-zinc-50 dark:bg-white/[0.03] border-zinc-200/80 dark:border-white/[0.07] text-zinc-800 dark:text-zinc-200'
                )}
              >
                <span className="text-[10px] tabular-nums text-zinc-500 dark:text-zinc-400 shrink-0 select-none pt-0.5">
                  {new Date(log.timestamp).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  })}
                </span>
                <span className="flex-1 min-w-0 whitespace-pre-wrap">{log.message}</span>
              </div>
            ))
          )}
        </div>
      )}
    </section>
  );
};

export default ArtifactRuntimeConsole;
