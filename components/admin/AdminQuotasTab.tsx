import React, { memo } from 'react';
import clsx from 'clsx';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  ExternalLink,
  Lock,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  AdminOverviewResponse,
  AdminQuotaProbeSnapshot,
} from '../../services/adminService';
import type { LocalLlamaStatus } from '../../services/localLlamaService';
import {
  buildDailyRollupSeries,
  summarizeLifetimeRollup,
  type AdminDailyMetricRecord,
} from '../../utils/adminRollup';
import {
  shouldShowAlertBanner,
  type QuotaAlertResult,
  type QuotaAlertSeverity,
} from '../../utils/quotaAlerts';
import {
  formatGeminiAvailabilityLabel,
  supportsThinkingForGeminiModel,
  type GeminiAvailableModelStatus,
} from '../../utils/geminiModelRouting';
import { formatNumber, type WorkspaceInsightsSummary } from '../../utils/adminDashboardUtils';
import GroqMonitorCard from './GroqMonitorCard';

interface AdminQuotasTabProps {
  overview: AdminOverviewResponse;
  probeSnapshot: AdminQuotaProbeSnapshot | null;
  quotaAlert: QuotaAlertResult;
  dismissedAlertSeverity: QuotaAlertSeverity;
  onDismissAlert: (severity: QuotaAlertSeverity) => void;
  dailyMetrics: AdminDailyMetricRecord[];
  rollupMetric: 'calls' | 'tokens' | 'quotaErrors';
  onChangeRollupMetric: (metric: 'calls' | 'tokens' | 'quotaErrors') => void;
  lastSyncedAt: number | null;
  workspaceInsights: WorkspaceInsightsSummary;
  geminiModels: GeminiAvailableModelStatus[];
  verifiedAvailableGeminiCount: number | null;
  bestAvailableGeminiModel: GeminiAvailableModelStatus | null;
  selectedGeminiModel: string;
  isSavingGeminiModel: boolean;
  onGeminiModelChange: (modelId: string | null) => void;
  isProbing: boolean;
  onRunLiveProbe: () => void;
  isProbingGroq: boolean;
  onProbeGroq: () => void;
  isLocalOrigin: boolean;
  localStatus: LocalLlamaStatus | null;
  isCheckingLocal: boolean;
  preferLocal: boolean;
  selectedLocalModel: string;
  onCheckLocalAi: () => void;
  onLocalModelChange: (event: React.ChangeEvent<HTMLSelectElement>) => void;
  onToggleLocalPreference: () => void;
}

function renderProbeStatus(status: AdminQuotaProbeSnapshot['results'][number]['status']) {
  switch (status) {
    case 'available':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-[#34d399]">
          <CheckCircle2 size={14} />
          <span>Available</span>
        </span>
      );
    case 'quota_limited':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
          <AlertTriangle size={14} />
          <span>Quota / Limit 0</span>
        </span>
      );
    case 'billing_required':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-300">
          <Lock size={14} />
          <span>Paid Key Required</span>
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-600 dark:text-red-400">
          <AlertTriangle size={14} />
          <span>Unavailable</span>
        </span>
      );
  }
}

const AdminQuotasTab: React.FC<AdminQuotasTabProps> = ({
  overview,
  probeSnapshot,
  quotaAlert,
  dismissedAlertSeverity,
  onDismissAlert,
  dailyMetrics,
  rollupMetric,
  onChangeRollupMetric,
  lastSyncedAt,
  workspaceInsights,
  geminiModels,
  verifiedAvailableGeminiCount,
  bestAvailableGeminiModel,
  selectedGeminiModel,
  isSavingGeminiModel,
  onGeminiModelChange,
  isProbing,
  onRunLiveProbe,
  isProbingGroq,
  onProbeGroq,
  isLocalOrigin,
  localStatus,
  isCheckingLocal,
  preferLocal,
  selectedLocalModel,
  onCheckLocalAi,
  onLocalModelChange,
  onToggleLocalPreference,
}) => {
  const series = buildDailyRollupSeries(dailyMetrics, 14);
  const lifetime = summarizeLifetimeRollup(dailyMetrics);
  const metricValues = series.map((p) =>
    rollupMetric === 'tokens'
      ? p.tokens
      : rollupMetric === 'quotaErrors'
        ? p.quotaErrors
        : p.calls
  );
  const maxVal = Math.max(1, ...metricValues);
  const hasAnyData = metricValues.some((v) => v > 0);
  const barClass =
    rollupMetric === 'tokens'
      ? 'bg-cyan-500 dark:bg-[#22d3ee]'
      : rollupMetric === 'quotaErrors'
        ? 'bg-amber-500 dark:bg-amber-400'
        : 'bg-emerald-500 dark:bg-[#34d399]';
  const metricLabel =
    rollupMetric === 'tokens'
      ? 'tokens'
      : rollupMetric === 'quotaErrors'
        ? '429 errors'
        : 'calls';

  return (
    <div role="tabpanel" id="admin-panel-quotas" aria-labelledby="admin-tab-quotas" tabIndex={0} className="space-y-6">
      {shouldShowAlertBanner(quotaAlert, dismissedAlertSeverity) && (
        <div
          role="alert"
          aria-live="polite"
          className={clsx(
            'rounded-xl border px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4',
            quotaAlert.severity === 'critical'
              ? 'border-red-500/35 bg-red-500/10 text-red-900 dark:text-red-100'
              : 'border-amber-500/35 bg-amber-500/10 text-amber-950 dark:text-amber-100'
          )}
        >
          <div className="flex items-start gap-3 min-w-0">
            <AlertTriangle
              size={18}
              aria-hidden="true"
              className={clsx(
                'shrink-0 mt-0.5',
                quotaAlert.severity === 'critical'
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-amber-600 dark:text-amber-400'
              )}
            />
            <div className="min-w-0">
              <p className="text-sm font-semibold leading-snug">
                {quotaAlert.severity === 'critical'
                  ? 'Critical 429 rate-limit spike detected'
                  : 'Elevated 429 rate-limit errors'}
              </p>
              <p className="text-xs opacity-90 mt-1 tabular-nums">
                <span className="font-mono font-medium">
                  {formatNumber(quotaAlert.quotaErrors429)} / {formatNumber(quotaAlert.calls)}
                </span>{' '}
                calls ({quotaAlert.ratePercent}%)
                {quotaAlert.topAffectedModel ? (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span>
                      Top model: <span className="font-mono">{quotaAlert.topAffectedModel}</span>
                    </span>
                  </>
                ) : null}
                <span aria-hidden="true"> · </span>
                <span>
                  Source: {quotaAlert.source === 'uptime' ? 'Current session' : 'Today UTC rollup'}
                </span>
              </p>
              <p className="text-xs opacity-80 mt-1">{quotaAlert.recommendation}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0 sm:self-center">
            <button
              type="button"
              onClick={onRunLiveProbe}
              disabled={isProbing}
              className={clsx(
                'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-opacity hover:opacity-90 disabled:opacity-50 whitespace-nowrap focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2',
                quotaAlert.severity === 'critical'
                  ? 'bg-red-600 text-white focus-visible:outline-red-500'
                  : 'bg-amber-600 text-white focus-visible:outline-amber-500'
              )}
            >
              <Activity size={13} className={clsx(isProbing && 'animate-spin')} aria-hidden="true" />
              <span>{isProbing ? 'Probing…' : 'Probe Live Quotas'}</span>
            </button>
            <button
              type="button"
              onClick={() => onDismissAlert(quotaAlert.severity)}
              aria-label="Dismiss quota alert for this session"
              className="p-2 rounded-lg opacity-75 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/10 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current"
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Top KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-5" role="list" aria-label="System usage key metrics">
        <div role="listitem" className="p-4 sm:p-5 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114]">
          <div className="text-xs text-zinc-500 dark:text-zinc-400">
            Gemini API Calls (Uptime)
          </div>
          <div className="text-2xl font-semibold tabular-nums font-mono mt-2 text-zinc-950 dark:text-white">
            {formatNumber(overview.usage.totals.calls)}
          </div>
          <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-1.5 tabular-nums">
            {formatNumber(overview.usage.totals.successes)} succeeded
          </div>
        </div>

        <div role="listitem" className="p-5 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114]">
          <div className="text-xs text-zinc-500 dark:text-zinc-400">
            Tokens Processed (Uptime)
          </div>
          <div className="text-2xl font-semibold tabular-nums font-mono mt-2 text-zinc-950 dark:text-white">
            {formatNumber(overview.usage.totals.totalTokens)}
          </div>
          <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-1.5 tabular-nums">
            {formatNumber(overview.usage.totals.inputTokens)} in ·{' '}
            {formatNumber(overview.usage.totals.outputTokens)} out
          </div>
        </div>

        <div role="listitem" className="p-5 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114]">
          <div className="text-xs text-zinc-500 dark:text-zinc-400">
            Quota / 429 Errors
          </div>
          <div
            className={clsx(
              'text-2xl font-semibold tabular-nums font-mono mt-2',
              overview.usage.totals.quotaErrors429 > 0
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-zinc-950 dark:text-white'
            )}
          >
            {formatNumber(overview.usage.totals.quotaErrors429)}
          </div>
          <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-1.5 tabular-nums">
            {formatNumber(overview.usage.totals.otherErrors)} other API errors
          </div>
        </div>

        <div role="listitem" className="p-5 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114]">
          <div className="text-xs text-zinc-500 dark:text-zinc-400">
            Browser Firestore Ops
          </div>
          <div className="text-2xl font-semibold tabular-nums font-mono mt-2 text-zinc-950 dark:text-white">
            {formatNumber(
              workspaceInsights.firestoreMetrics.reads +
                workspaceInsights.firestoreMetrics.writes
            )}
          </div>
          <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-1.5 tabular-nums">
            {workspaceInsights.firestoreMetrics.reads} reads ·{' '}
            {workspaceInsights.firestoreMetrics.writes} writes
          </div>
        </div>
      </div>

      {/* Persisted 14-Day Usage Rollup Chart */}
      <section
        className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] overflow-hidden"
        aria-labelledby="persisted-rollup-heading"
      >
        <div className="px-4 sm:px-6 py-4 sm:py-4.5 border-b border-zinc-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2
              id="persisted-rollup-heading"
              className="text-sm font-semibold text-zinc-950 dark:text-white flex items-center gap-2"
            >
              <BarChart3 size={15} className="text-accent-ink shrink-0" aria-hidden="true" />
              <span>Persisted 14-Day Usage Rollup</span>
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 tabular-nums">
              Synced to Firestore across server restarts
              {lastSyncedAt ? ` · Last synced ${new Date(lastSyncedAt).toLocaleTimeString()}` : ''}
            </p>
          </div>
          <div
            className="inline-flex items-center rounded-lg border border-zinc-200 dark:border-white/10 p-0.5 bg-zinc-50 dark:bg-white/[0.03]"
            role="group"
            aria-label="Rollup chart metric"
          >
            {(
              [
                { id: 'calls', label: 'Calls' },
                { id: 'tokens', label: 'Tokens' },
                { id: 'quotaErrors', label: '429 Errors' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeRollupMetric(opt.id)}
                aria-pressed={rollupMetric === opt.id}
                className={clsx(
                  'px-2.5 py-1.5 sm:py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap',
                  rollupMetric === opt.id
                    ? 'bg-white dark:bg-[#1c1c21] text-zinc-950 dark:text-white shadow-sm'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="px-4 sm:px-6 py-4 sm:py-5 space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4" role="list" aria-label="Persisted 14-day usage totals">
            <div role="listitem" className="rounded-lg bg-zinc-50 dark:bg-white/[0.03] border border-zinc-200/70 dark:border-white/[0.06] px-3.5 py-2.5">
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Persisted Calls</div>
              <div className="text-base font-semibold font-mono tabular-nums text-zinc-950 dark:text-white mt-0.5">
                {formatNumber(lifetime.calls)}
              </div>
            </div>
            <div role="listitem" className="rounded-lg bg-zinc-50 dark:bg-white/[0.03] border border-zinc-200/70 dark:border-white/[0.06] px-3.5 py-2.5">
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Persisted Tokens</div>
              <div className="text-base font-semibold font-mono tabular-nums text-zinc-950 dark:text-white mt-0.5">
                {formatNumber(lifetime.totalTokens)}
              </div>
            </div>
            <div role="listitem" className="rounded-lg bg-zinc-50 dark:bg-white/[0.03] border border-zinc-200/70 dark:border-white/[0.06] px-3.5 py-2.5">
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Persisted 429s</div>
              <div
                className={clsx(
                  'text-base font-semibold font-mono tabular-nums mt-0.5',
                  lifetime.quotaErrors429 > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-zinc-950 dark:text-white'
                )}
              >
                {formatNumber(lifetime.quotaErrors429)}
              </div>
            </div>
            <div role="listitem" className="rounded-lg bg-zinc-50 dark:bg-white/[0.03] border border-zinc-200/70 dark:border-white/[0.06] px-3.5 py-2.5">
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Days Tracked</div>
              <div className="text-base font-semibold font-mono tabular-nums text-zinc-950 dark:text-white mt-0.5">
                {lifetime.daysTracked}
              </div>
            </div>
          </div>

          <div>
            <div
              className="h-32 flex items-end gap-1.5 sm:gap-2 pt-2 border-b border-zinc-200 dark:border-white/10 pb-2"
              role="img"
              aria-label={`14-day persisted ${metricLabel} bar chart`}
            >
              {series.map((point, idx) => {
                const val = metricValues[idx];
                const heightPct = val > 0 ? Math.max(8, Math.round((val / maxVal) * 100)) : 3;
                return (
                  <div
                    key={point.dateKey}
                    className="flex-1 h-full flex flex-col justify-end items-center group relative"
                    title={`${point.label} (UTC): ${formatNumber(val)} ${metricLabel}`}
                  >
                    <div
                      className={clsx(
                        'w-full max-w-[28px] rounded-t transition-all duration-200',
                        val > 0
                          ? `${barClass} opacity-85 group-hover:opacity-100`
                          : 'bg-zinc-200/70 dark:bg-white/[0.07]'
                      )}
                      style={{ height: `${heightPct}%` }}
                    />
                  </div>
                );
              })}
            </div>
            <div className="flex items-center justify-between gap-1 pt-2 text-[10px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
              {series.map((point, idx) => (
                <span
                  key={point.dateKey}
                  className={clsx(
                    'flex-1 text-center truncate',
                    idx % 2 === 1 && idx !== series.length - 1 ? 'hidden sm:inline' : ''
                  )}
                >
                  {point.shortDay}
                </span>
              ))}
            </div>
            {!hasAnyData && (
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-3 text-center">
                No persisted {metricLabel} recorded in the last 14 days yet. Send a chat or run a live quota probe to start accumulating daily history.
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Gemini AI Status & Model Selection */}
      <section
        className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] overflow-hidden"
        aria-labelledby="gemini-ai-heading"
      >
        <div className="px-4 sm:px-6 py-4 sm:py-4.5 border-b border-zinc-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="gemini-ai-heading" className="text-sm font-semibold text-zinc-950 dark:text-white flex items-center gap-2">
              <Sparkles size={15} className="text-accent-ink" aria-hidden="true" />
              <span>Gemini AI</span>
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Choose Auto mode-based routing or pin an available Gemini model.
            </p>
          </div>
          <button
            type="button"
            onClick={onRunLiveProbe}
            disabled={isProbing}
            className="inline-flex items-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.06] disabled:opacity-50 transition-colors"
          >
            <RefreshCw size={13} className={clsx(isProbing && 'animate-spin')} aria-hidden="true" />
            <span>{isProbing ? 'Checking…' : 'Check available models'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 sm:gap-6 px-4 sm:px-6 py-4 sm:py-5">
          <div className="lg:col-span-2 space-y-4 min-w-0">
            <div className="flex items-center gap-2 text-sm font-medium text-zinc-900 dark:text-zinc-100">
              {overview.environment.geminiConfigured ? (
                <CheckCircle2 size={16} className="text-emerald-600 dark:text-[#34d399]" aria-hidden="true" />
              ) : (
                <AlertTriangle size={16} className="text-amber-600 dark:text-amber-400" aria-hidden="true" />
              )}
              <span>{overview.environment.geminiConfigured ? 'Configured' : 'API key missing'}</span>
              <span className="text-xs font-normal text-zinc-500 dark:text-zinc-400">
                {selectedGeminiModel ? '· Pinned override' : '· Auto routing'}
              </span>
            </div>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-xs">
              <div>
                <dt className="text-zinc-500 dark:text-zinc-400">Routing mode</dt>
                <dd className="text-zinc-800 dark:text-zinc-200 mt-0.5">
                  {selectedGeminiModel ? 'Pinned model + fallback' : 'Auto (Mode-based + fallback)'}
                  {localStatus?.available
                    ? preferLocal
                      ? ' · Local AI first'
                      : ' · Local AI fallback ready'
                    : ''}
                </dd>
              </div>
              <div>
                <dt className="text-zinc-500 dark:text-zinc-400">Active primary</dt>
                <dd className="font-mono text-zinc-800 dark:text-zinc-200 truncate mt-0.5">
                  {selectedGeminiModel || 'gemini-helium / flash-lite'}
                </dd>
              </div>
              <div>
                <dt className="text-zinc-500 dark:text-zinc-400">Available models</dt>
                <dd className="font-mono tabular-nums text-zinc-800 dark:text-zinc-200 mt-0.5">
                  {verifiedAvailableGeminiCount !== null
                    ? `${verifiedAvailableGeminiCount} / ${geminiModels.length} verified available`
                    : `${geminiModels.length} supported (unprobed)`}
                </dd>
              </div>
              <div>
                <dt className="text-zinc-500 dark:text-zinc-400">API key pool</dt>
                <dd className="font-mono tabular-nums text-zinc-800 dark:text-zinc-200 mt-0.5">
                  {overview.keyPool.configuredCount}{' '}
                  {overview.keyPool.configuredCount === 1 ? 'key' : 'keys'}
                  {overview.keyPool.rotationEnabled ? ' · Rotating' : ' · Single key'}
                </dd>
              </div>
              <div>
                <dt className="text-zinc-500 dark:text-zinc-400">Last checked</dt>
                <dd className="text-zinc-800 dark:text-zinc-200 mt-0.5">
                  {probeSnapshot ? new Date(probeSnapshot.probedAt).toLocaleTimeString() : '—'}
                </dd>
              </div>
            </dl>
            {overview.keyPool.slots.length > 0 && (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-zinc-700 dark:text-zinc-300">
                    Configured API Key Rotation ({overview.keyPool.readyCount}/{overview.keyPool.configuredCount} ready)
                  </span>
                  <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Set <code className="font-mono">GEMINI_API_KEY</code>, <code className="font-mono">GEMINI_API_KEY_2</code>, <code className="font-mono">GEMINI_API_KEY_3</code> in Render ENV
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {overview.keyPool.slots.map((slot) => (
                    <div
                      key={slot.slotId}
                      className="inline-flex items-center gap-2 rounded-md border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-white/[0.03] px-2.5 py-1.5 text-[11px] font-mono tabular-nums"
                    >
                      <span
                        aria-hidden="true"
                        className={clsx(
                          'w-1.5 h-1.5 rounded-full',
                          slot.status === 'ready'
                            ? 'bg-emerald-500'
                            : slot.status === 'cooldown'
                              ? 'bg-amber-500'
                              : 'bg-red-500'
                        )}
                      />
                      <span className="text-zinc-800 dark:text-zinc-200">
                        {slot.label} ({slot.envVar})
                      </span>
                      <span className="text-zinc-500 dark:text-zinc-400">
                        {slot.status === 'ready'
                          ? 'Ready'
                          : slot.status === 'cooldown'
                            ? `Cooldown ${slot.cooldownRemainingSec}s`
                            : 'Auth/Billing'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {overview.keyPool.activeModelCooldowns.length > 0 && (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
                Quota cooldown active:{' '}
                {overview.keyPool.activeModelCooldowns
                  .map((c) => `${c.model} (${c.cooldownRemainingSec}s)`)
                  .join(', ')}{' '}
                — Auto routing switches back automatically after reset.
              </div>
            )}
            <div className="space-y-2">
              <label htmlFor="gemini-ai-model" className="block text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                Gemini model
              </label>
              <select
                id="gemini-ai-model"
                value={selectedGeminiModel}
                onChange={(e) => onGeminiModelChange(e.target.value || null)}
                disabled={!overview.environment.geminiConfigured || isSavingGeminiModel}
                aria-describedby="gemini-ai-model-help"
                className="w-full rounded-lg border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] px-3 py-2 text-xs font-mono text-zinc-800 dark:text-zinc-200 focus:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
              >
                <option value="">Auto (Mode-based routing &amp; fallback)</option>
                {geminiModels.map((model) => {
                  const statusLabel =
                    model.availability === 'untested'
                      ? ''
                      : ` — ${formatGeminiAvailabilityLabel(model)}`;
                  const isBlocked =
                    model.availability === 'unavailable' ||
                    model.availability === 'billing_required';
                  return (
                    <option key={model.id} value={model.id} disabled={isBlocked}>
                      {model.id}
                      {statusLabel}
                    </option>
                  );
                })}
              </select>
              <p id="gemini-ai-model-help" className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                Used for Gemini Chat, Fast, Thinking, Search, Title, and Memory calls.
                {selectedGeminiModel && !supportsThinkingForGeminiModel(selectedGeminiModel)
                  ? ' Deep thinking budget is omitted while this lightweight model is pinned.'
                  : ''}
              </p>
            </div>
          </div>

          <div className="rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-white/[0.03] p-4 flex flex-col justify-between gap-4">
            <div>
              <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                {selectedGeminiModel ? 'Pinned Model Active' : 'Auto Routing & Recovery'}
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1.5 leading-relaxed">
                {selectedGeminiModel
                  ? `Tries ${selectedGeminiModel} first across ready API keys, falling back automatically if rate-limited.`
                  : `Routes by mode across ${overview.keyPool.configuredCount} key${overview.keyPool.configuredCount === 1 ? '' : 's'}, skips 429 cooldowns (${overview.keyPool.defaultCooldownSec}s), and auto-recovers once quota resets.`}
              </p>
            </div>
            {selectedGeminiModel ? (
              <button
                type="button"
                onClick={() => onGeminiModelChange(null)}
                disabled={isSavingGeminiModel}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium bg-primary/10 text-accent-ink hover:opacity-90 disabled:opacity-50 transition-opacity focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <span>Use Auto Routing</span>
              </button>
            ) : bestAvailableGeminiModel && probeSnapshot ? (
              <button
                type="button"
                onClick={() => onGeminiModelChange(bestAvailableGeminiModel.id)}
                disabled={isSavingGeminiModel}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] disabled:opacity-50 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <span>Pin {bestAvailableGeminiModel.id}</span>
              </button>
            ) : (
              <div className="w-full rounded-lg px-3.5 py-2 text-xs font-medium bg-primary/10 text-accent-ink text-center">
                Auto mode active
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Groq Text Backup Monitoring */}
      {overview.groq && (
        <GroqMonitorCard
          groq={overview.groq}
          isProbing={isProbingGroq}
          onProbe={onProbeGroq}
        />
      )}

      {/* Local AI Status & Routing Preference */}
      <section
        className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] overflow-hidden"
        aria-labelledby="local-ai-heading"
      >
        <div className="px-4 sm:px-6 py-4 sm:py-4.5 border-b border-zinc-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="local-ai-heading" className="text-sm font-semibold text-zinc-950 dark:text-white flex items-center gap-2">
              <Cpu size={15} className="text-accent-ink" aria-hidden="true" />
              <span>Local AI</span>
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              llama.cpp status and local routing preference for this browser.
            </p>
          </div>
          <button
            type="button"
            onClick={onCheckLocalAi}
            disabled={isCheckingLocal || !isLocalOrigin}
            className="min-h-[44px] lg:min-h-0 inline-flex items-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.06] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            <RefreshCw size={13} className={clsx(isCheckingLocal && 'animate-spin')} aria-hidden="true" />
            <span>{isLocalOrigin ? 'Check local server' : 'Localhost only'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 sm:gap-6 px-4 sm:px-6 py-4 sm:py-5">
          <div className="lg:col-span-2 space-y-4 min-w-0">
            <div className="flex items-center gap-2 text-sm font-medium text-zinc-900 dark:text-zinc-100">
              {localStatus?.available ? (
                <CheckCircle2 size={16} className="text-emerald-600 dark:text-[#34d399]" aria-hidden="true" />
              ) : (
                <AlertTriangle size={16} className="text-amber-600 dark:text-amber-400" aria-hidden="true" />
              )}
              <span>{isCheckingLocal ? 'Checking…' : localStatus?.available ? 'Connected' : 'Unavailable'}</span>
              {localStatus && (
                <span className="text-xs font-normal text-zinc-500 dark:text-zinc-400 tabular-nums">
                  {localStatus.latencyMs}ms
                </span>
              )}
            </div>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-xs">
              <div>
                <dt className="text-zinc-500 dark:text-zinc-400">Endpoint</dt>
                <dd className="font-mono text-zinc-800 dark:text-zinc-200 truncate mt-0.5">{localStatus?.endpoint || 'http://localhost:9931'}</dd>
              </div>
              <div>
                <dt className="text-zinc-500 dark:text-zinc-400">Active model</dt>
                <dd className="font-mono text-zinc-800 dark:text-zinc-200 truncate mt-0.5">{localStatus?.activeModel || '—'}</dd>
              </div>
              <div>
                <dt className="text-zinc-500 dark:text-zinc-400">Available models</dt>
                <dd className="font-mono tabular-nums text-zinc-800 dark:text-zinc-200 mt-0.5">{localStatus?.models.length ?? 0}</dd>
              </div>
              <div>
                <dt className="text-zinc-500 dark:text-zinc-400">Last checked</dt>
                <dd className="text-zinc-800 dark:text-zinc-200 mt-0.5">{localStatus ? new Date(localStatus.checkedAt).toLocaleTimeString() : '—'}</dd>
              </div>
            </dl>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {localStatus?.detail || 'Checking the local llama.cpp router…'}
            </p>
            <div className="space-y-2">
              <label htmlFor="local-ai-model" className="block text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                Local model
              </label>
              <select
                id="local-ai-model"
                value={selectedLocalModel}
                onChange={onLocalModelChange}
                disabled={!localStatus?.available || isCheckingLocal || localStatus.models.length === 0}
                aria-describedby="local-ai-model-help"
                className="w-full rounded-lg border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] px-3 py-2 text-xs font-mono text-zinc-800 dark:text-zinc-200 focus:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
              >
                <option value="">Automatic (preferred available model)</option>
                {localStatus?.models.length ? (
                  localStatus.models.map((model) => (
                    <option key={model} value={model}>{model}</option>
                  ))
                ) : (
                  <option value="">No local models discovered</option>
                )}
              </select>
              <p id="local-ai-model-help" className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                Used when local AI is preferred or automatically as fallback for Chat, Fast, Think, Search, titles, and memory if Gemini fails.
              </p>
            </div>
          </div>

          <div className="rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-white/[0.03] p-4 flex flex-col justify-between gap-4">
            <div>
              <p id="local-ai-preference-label" className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">Prefer local AI</p>
              <p id="local-ai-preference-help" className="text-xs text-zinc-500 dark:text-zinc-400 mt-1.5 leading-relaxed">
                {!isLocalOrigin
                  ? 'Disabled on hosted domains. Browsers cannot reach localhost:9931 from remote origins, so production requests always route through Gemini.'
                  : preferLocal
                    ? 'Try llama.cpp first for Chat, Fast, Think, titles, and memory. Gemini remains the fallback.'
                    : 'Gemini runs first. Connected llama.cpp models are still used automatically as fallback when Gemini is unavailable.'}
              </p>
              {isLocalOrigin && localStatus && !localStatus.available && (
                <p className="mt-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-800 dark:text-amber-300 leading-relaxed">
                  Local server probe failed on {localStatus.endpoint}. Start your local llama.cpp server or keep fallback mode active.
                </p>
              )}
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={isLocalOrigin && preferLocal}
              aria-disabled={!isLocalOrigin}
              disabled={!isLocalOrigin}
              aria-labelledby="local-ai-preference-label"
              aria-describedby="local-ai-preference-help"
              onClick={onToggleLocalPreference}
              className={clsx(
                'min-h-[44px] lg:min-h-0 w-full inline-flex items-center justify-between gap-3 rounded-lg px-3.5 py-2.5 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-55 disabled:cursor-not-allowed',
                isLocalOrigin && preferLocal
                  ? 'bg-primary/10 text-accent-ink'
                  : 'bg-zinc-200/70 text-zinc-600 dark:bg-white/10 dark:text-zinc-300'
              )}
            >
              <span>{!isLocalOrigin ? 'Localhost only' : preferLocal ? 'Enabled' : 'Fallback only'}</span>
              <span aria-hidden="true" className={clsx('w-8 h-4 rounded-full p-0.5 transition-colors', isLocalOrigin && preferLocal ? 'bg-primary' : 'bg-zinc-400 dark:bg-zinc-600')}>
                <span className={clsx('block w-3 h-3 rounded-full bg-white shadow-sm transition-transform', isLocalOrigin && preferLocal && 'translate-x-4')} />
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* Live Quota Probe Section */}
      <section className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] overflow-hidden">
        <div className="px-4 sm:px-6 py-4 sm:py-4.5 border-b border-zinc-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
              Live Gemini Model &amp; Feature Quota Check
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Runs minimal 1-token checks on demand to see which endpoints have active quota on your server key.
            </p>
          </div>
          {probeSnapshot && (
            <span className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums flex items-center gap-1.5">
              <Clock size={12} />
              <span>
                Last checked {new Date(probeSnapshot.probedAt).toLocaleTimeString()}
              </span>
            </span>
          )}
        </div>

        {!probeSnapshot ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm text-zinc-700 dark:text-zinc-300">
              No live quota probe has been run during this server session.
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1.5">
              Click <strong>Probe Live Quotas</strong> in the top bar whenever you want to verify free-tier availability without burning background quota.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto" role="region" aria-label="Live Gemini quota check results" tabIndex={0}>
            <table className="w-full text-left border-collapse text-xs">
              <caption className="sr-only">Live Gemini model and feature quota check results</caption>
              <thead>
                <tr className="border-b border-zinc-200 dark:border-white/10 text-zinc-500 dark:text-zinc-400">
                  <th scope="col" className="py-3 px-6 font-medium">Capability</th>
                  <th scope="col" className="py-3 px-4 font-medium">Model</th>
                  <th scope="col" className="py-3 px-4 font-medium">Status</th>
                  <th scope="col" className="py-3 px-4 font-medium text-right">Latency</th>
                  <th scope="col" className="py-3 px-6 font-medium">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200/70 dark:divide-white/[0.06]">
                {probeSnapshot.results.map((row) => (
                  <tr
                    key={row.id}
                    className="hover:bg-zinc-50 dark:hover:bg-white/[0.03] transition-colors"
                  >
                    <td className="py-3 px-6 font-medium text-zinc-900 dark:text-zinc-100 whitespace-nowrap">
                      {row.label}
                    </td>
                    <td className="py-3 px-4 font-mono text-zinc-600 dark:text-zinc-300 whitespace-nowrap">
                      {row.model}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {renderProbeStatus(row.status)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-zinc-600 dark:text-zinc-300 whitespace-nowrap">
                      {row.latencyMs}ms
                    </td>
                    <td className="py-3 px-6 text-zinc-500 dark:text-zinc-400">
                      {row.detail}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Active Model Usage & Routing */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <section className="lg:col-span-7 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] overflow-hidden flex flex-col justify-between">
          <div>
            <div className="px-4 sm:px-6 py-4 sm:py-4.5 border-b border-zinc-200 dark:border-white/10">
              <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
                Runtime Token &amp; Call Ledger by Model
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                Accumulated since server start ({new Date(overview.usage.startedAt).toLocaleString()}).
              </p>
            </div>

            {overview.usage.byModel.length === 0 ? (
              <div className="px-6 py-10 text-center text-xs text-zinc-500 dark:text-zinc-400">
                Send a chat message or run an evaluation to see live token and latency stats per model.
              </div>
            ) : (
              <div className="overflow-x-auto" role="region" aria-label="Runtime token and call ledger by model" tabIndex={0}>
                <table className="w-full text-left border-collapse text-xs">
                  <caption className="sr-only">Runtime token and call ledger grouped by model</caption>
                  <thead>
                    <tr className="border-b border-zinc-200 dark:border-white/10 text-zinc-500 dark:text-zinc-400">
                      <th scope="col" className="py-3 px-6 font-medium">Model</th>
                      <th scope="col" className="py-3 px-3 font-medium text-right">Calls</th>
                      <th scope="col" className="py-3 px-3 font-medium text-right">Tokens</th>
                      <th scope="col" className="py-3 px-3 font-medium text-right">429s</th>
                      <th scope="col" className="py-3 px-6 font-medium text-right">Avg Latency</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200/70 dark:divide-white/[0.06]">
                    {overview.usage.byModel.map((m) => (
                      <tr key={m.model} className="hover:bg-zinc-50 dark:hover:bg-white/[0.03]">
                        <td className="py-3 px-6 font-mono text-zinc-900 dark:text-zinc-100">
                          {m.model}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums">
                          {formatNumber(m.calls)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums">
                          {formatNumber(m.totalTokens)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums">
                          {formatNumber(m.quotaErrors429)}
                        </td>
                        <td className="py-3 px-6 text-right font-mono tabular-nums">
                          {m.avgLatencyMs}ms
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>

        {/* Firestore Enterprise Daily Limits */}
        <section className="lg:col-span-5 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] p-4 sm:p-6 flex flex-col justify-between space-y-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-zinc-950 dark:text-white flex items-center gap-2">
                <Database size={15} className="text-accent-ink" />
                <span>Firestore Free-Tier Quotas</span>
              </h2>
              {overview.firebase.consoleUsageUrl && (
                <a
                  href={overview.firebase.consoleUsageUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-accent-ink hover:underline"
                >
                  <span>Console</span>
                  <span className="sr-only"> (opens in a new tab)</span>
                  <ExternalLink size={12} aria-hidden="true" />
                </a>
              )}
            </div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
              Database <code className="font-mono text-[11px]">{overview.firebase.firestoreDatabaseId}</code> · Resets {overview.firebase.enterpriseFreeDailyLimits.resetSchedule}
            </p>

            <div className="mt-5 space-y-4">
              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="text-zinc-600 dark:text-zinc-300">Session Reads vs Daily Cap</span>
                  <span className="font-mono tabular-nums text-zinc-800 dark:text-zinc-200">
                    {formatNumber(workspaceInsights.firestoreMetrics.reads)} /{' '}
                    {formatNumber(overview.firebase.enterpriseFreeDailyLimits.readUnitsPerDay)}
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-zinc-100 dark:bg-white/[0.06] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-primary"
                    style={{
                      width: `${Math.min(
                        100,
                        Math.max(
                          1,
                          (workspaceInsights.firestoreMetrics.reads /
                            overview.firebase.enterpriseFreeDailyLimits.readUnitsPerDay) *
                            100
                        )
                      )}%`,
                    }}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="text-zinc-600 dark:text-zinc-300">Session Writes vs Daily Cap</span>
                  <span className="font-mono tabular-nums text-zinc-800 dark:text-zinc-200">
                    {formatNumber(workspaceInsights.firestoreMetrics.writes)} /{' '}
                    {formatNumber(overview.firebase.enterpriseFreeDailyLimits.writeUnitsPerDay)}
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-zinc-100 dark:bg-white/[0.06] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-cyan-500"
                    style={{
                      width: `${Math.min(
                        100,
                        Math.max(
                          1,
                          (workspaceInsights.firestoreMetrics.writes /
                            overview.firebase.enterpriseFreeDailyLimits.writeUnitsPerDay) *
                            100
                        )
                      )}%`,
                    }}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-zinc-200/70 dark:border-white/[0.06] text-xs text-zinc-500 dark:text-zinc-400">
            Real-time update cap: <span className="font-mono tabular-nums text-zinc-800 dark:text-zinc-200">50,000 / day</span>
          </div>
        </section>
      </div>

      {/* Active Routing Table */}
      <section className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] overflow-hidden">
        <div className="px-4 sm:px-6 py-4 sm:py-4.5 border-b border-zinc-200 dark:border-white/10">
          <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
            Configured Model Routing Policy
          </h2>
        </div>
        <div className="overflow-x-auto" role="region" aria-label="Configured model routing policy" tabIndex={0}>
          <table className="w-full text-left border-collapse text-xs">
            <caption className="sr-only">Configured model routing policy</caption>
            <thead>
              <tr className="border-b border-zinc-200 dark:border-white/10 text-zinc-500 dark:text-zinc-400">
                <th scope="col" className="py-3 px-6 font-medium">Feature</th>
                <th scope="col" className="py-3 px-4 font-medium">Assigned Model(s)</th>
                <th scope="col" className="py-3 px-4 font-medium">Tier</th>
                <th scope="col" className="py-3 px-6 font-medium">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200/70 dark:divide-white/[0.06]">
              {overview.routingTable.map((r) => (
                <tr key={r.feature} className="hover:bg-zinc-50 dark:hover:bg-white/[0.03]">
                  <td className="py-3 px-6 font-medium text-zinc-900 dark:text-zinc-100 whitespace-nowrap">
                    {r.feature}
                  </td>
                  <td className="py-3 px-4 font-mono text-zinc-700 dark:text-zinc-300">
                    {r.model}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap text-zinc-600 dark:text-zinc-300">
                    {r.tier === 'free'
                      ? 'Free Tier'
                      : r.tier === 'restricted'
                        ? 'Restricted / Key-Dependent'
                        : 'Paid API Required'}
                  </td>
                  <td className="py-3 px-6 text-zinc-500 dark:text-zinc-400">
                    {r.notes}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

export default memo(AdminQuotasTab);
