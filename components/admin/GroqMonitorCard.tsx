import React, { memo } from 'react';
import clsx from 'clsx';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  RefreshCw,
} from 'lucide-react';
import type { AdminGroqStatusSnapshot } from '../../services/adminService';
import { formatNumber } from '../../utils/adminDashboardUtils';
import Tooltip from '../Tooltip';

interface GroqMonitorCardProps {
  groq: AdminGroqStatusSnapshot;
  isProbing: boolean;
  onProbe: () => void;
}

const GroqMonitorCard: React.FC<GroqMonitorCardProps> = ({
  groq,
  isProbing,
  onProbe,
}) => {
  const needsAttention =
    groq.lastProbe?.status === 'error' || (Boolean(groq.lastError) && groq.successes === 0);
  const statusLabel = isProbing
    ? 'Testing…'
    : !groq.configured
      ? 'Not configured'
      : groq.inCooldown
        ? `Cooling down (${groq.cooldownRemainingSec}s)`
        : needsAttention
          ? 'Attention needed'
          : groq.lastProbe?.status === 'available'
            ? 'Verified & ready'
            : 'Ready';

  const statusTone = isProbing
    ? 'text-zinc-500 dark:text-zinc-400'
    : !groq.configured || groq.inCooldown
      ? 'text-amber-600 dark:text-amber-400'
      : needsAttention
        ? 'text-red-600 dark:text-red-400'
        : 'text-emerald-600 dark:text-[#34d399]';

  const totalErrors = groq.quotaErrors429 + groq.otherErrors;

  return (
    <section
      className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] overflow-hidden"
      aria-labelledby="groq-backup-heading"
    >
      <div className="px-4 sm:px-6 py-4 border-b border-zinc-200 dark:border-white/10 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2
            id="groq-backup-heading"
            className="text-sm font-semibold text-zinc-950 dark:text-white flex items-center gap-2"
          >
            <Activity size={15} className="text-accent-ink shrink-0" aria-hidden="true" />
            <span>Groq Text Backup</span>
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Optional text-only failover when Gemini exhausts retries. Live counters since server restart.
          </p>
        </div>

        <Tooltip content={isProbing ? 'Testing Groq connection' : 'Test Groq connection'} side="bottom">
          <button
            type="button"
            onClick={onProbe}
            disabled={isProbing}
            aria-label={isProbing ? 'Testing Groq connection' : 'Test Groq'}
            className="min-w-[44px] min-h-[44px] sm:min-w-0 lg:min-h-0 inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-2 sm:py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.06] disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <RefreshCw size={14} className={clsx(isProbing && 'animate-spin')} aria-hidden="true" />
            <span className="hidden sm:inline">{isProbing ? 'Testing…' : 'Test Groq'}</span>
          </button>
        </Tooltip>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 sm:gap-6 px-4 sm:px-6 py-4 sm:py-5">
        <div className="lg:col-span-2 space-y-4 min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium text-zinc-900 dark:text-zinc-100">
            {isProbing ? (
              <RefreshCw size={16} className={clsx(statusTone, 'animate-spin')} aria-hidden="true" />
            ) : groq.inCooldown ? (
              <Clock size={16} className={statusTone} aria-hidden="true" />
            ) : !groq.configured || needsAttention ? (
              <AlertTriangle size={16} className={statusTone} aria-hidden="true" />
            ) : (
              <CheckCircle2 size={16} className={statusTone} aria-hidden="true" />
            )}
            <span>{statusLabel}</span>
            {groq.lastProbe && (
              <>
                <span aria-hidden="true" className="text-zinc-400 dark:text-zinc-500">·</span>
                <span className="text-xs font-normal text-zinc-500 dark:text-zinc-400 font-mono tabular-nums">
                  {groq.lastProbe.latencyMs}ms probe
                </span>
              </>
            )}
          </div>

          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-xs">
            <div className="min-w-0">
              <dt className="text-zinc-500 dark:text-zinc-400">Active model</dt>
              <dd className="font-mono text-zinc-800 dark:text-zinc-200 truncate mt-0.5">
                {groq.model}
              </dd>
            </div>
            <div>
              <dt className="text-zinc-500 dark:text-zinc-400">Cooldown</dt>
              <dd className="font-mono tabular-nums text-zinc-800 dark:text-zinc-200 mt-0.5">
                {groq.inCooldown ? `${groq.cooldownRemainingSec}s remaining` : 'None'}
              </dd>
            </div>
            <div>
              <dt className="text-zinc-500 dark:text-zinc-400">Last used</dt>
              <dd className="text-zinc-800 dark:text-zinc-200 tabular-nums mt-0.5">
                {groq.lastUsedAt ? new Date(groq.lastUsedAt).toLocaleTimeString() : '—'}
              </dd>
            </div>
            <div>
              <dt className="text-zinc-500 dark:text-zinc-400">Last health check</dt>
              <dd className="text-zinc-800 dark:text-zinc-200 tabular-nums mt-0.5">
                {groq.lastProbe ? new Date(groq.lastProbe.probedAt).toLocaleTimeString() : '—'}
              </dd>
            </div>
          </dl>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 sm:gap-4 pt-4 border-t border-zinc-200/80 dark:border-white/10">
            <div>
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Calls</div>
              <div className="text-sm font-semibold font-mono tabular-nums text-zinc-900 dark:text-zinc-100 mt-0.5">
                {formatNumber(groq.calls)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400">OK / Error</div>
              <div className="text-sm font-semibold font-mono tabular-nums text-zinc-900 dark:text-zinc-100 mt-0.5">
                {formatNumber(groq.successes)} / {formatNumber(totalErrors)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400">429 Limits</div>
              <div
                className={clsx(
                  'text-sm font-semibold font-mono tabular-nums mt-0.5',
                  groq.quotaErrors429 > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-zinc-900 dark:text-zinc-100'
                )}
              >
                {formatNumber(groq.quotaErrors429)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Avg Latency</div>
              <div className="text-sm font-semibold font-mono tabular-nums text-zinc-900 dark:text-zinc-100 mt-0.5">
                {groq.calls > 0 ? `${formatNumber(groq.avgLatencyMs)}ms` : '—'}
              </div>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Tokens</div>
              <div className="text-sm font-semibold font-mono tabular-nums text-zinc-900 dark:text-zinc-100 mt-0.5">
                {formatNumber(groq.totalTokens)}
              </div>
              {groq.totalTokens > 0 && (
                <div className="text-[10px] font-mono tabular-nums text-zinc-400 dark:text-zinc-500 mt-0.5">
                  {formatNumber(groq.inputTokens)} in · {formatNumber(groq.outputTokens)} out
                </div>
              )}
            </div>
          </div>

          {groq.lastError ? (
            <p className="text-xs text-red-600 dark:text-red-400 break-words">
              Last error: {groq.lastError}
            </p>
          ) : groq.calls === 0 ? (
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {groq.configured
                ? 'No fallback calls since the last restart. Metrics update automatically after a failover or manual Test Groq check.'
                : 'Add GROQ_API_KEY (and optional GROQ_MODEL) to server environment variables to enable this backup tier.'}
            </p>
          ) : null}
        </div>

        <div className="rounded-lg border border-zinc-200/80 dark:border-white/10 bg-zinc-50 dark:bg-white/[0.03] p-4 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              Free-Tier Role & Caps
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
              Serves text chat only after Gemini fails with quota or transient errors. History and context are trimmed automatically, and 429s trigger a 60s cooldown.
            </p>
            <p className="text-[11px] font-mono tabular-nums text-zinc-600 dark:text-zinc-300 pt-1">
              10 RPM · 100 RPD · 8k TPM · 200k TPD
            </p>
            <p className="text-[11px] text-zinc-400 dark:text-zinc-500">
              Typical soft limits for {groq.model}. No tool calls or web grounding.
            </p>
          </div>

          <div className="border-t border-zinc-200/80 dark:border-white/10 pt-3 text-xs">
            <div className="text-zinc-500 dark:text-zinc-400">Last probe result</div>
            <div className="text-zinc-800 dark:text-zinc-200 mt-0.5 break-words">
              {groq.lastProbe ? groq.lastProbe.detail : 'Not tested yet in this server run.'}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default memo(GroqMonitorCard);
