import React, { memo } from 'react';
import clsx from 'clsx';
import { ArrowUpRight } from 'lucide-react';
import type { AdminOverviewResponse } from '../../services/adminService';
import { formatNumber, type WorkspaceInsightsSummary } from '../../utils/adminDashboardUtils';

interface AdminInsightsTabProps {
  overview: AdminOverviewResponse;
  workspaceInsights: WorkspaceInsightsSummary;
  onJumpToSession: (sessionId: string) => void;
}

const AdminInsightsTab: React.FC<AdminInsightsTabProps> = ({
  overview,
  workspaceInsights,
  onJumpToSession,
}) => {
  return (
    <div role="tabpanel" id="admin-panel-insights" aria-labelledby="admin-tab-insights" tabIndex={0} className="space-y-6">
      {/* Workspace Insights KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-5" role="list" aria-label="Workspace insights key metrics">
        <div role="listitem" className="p-4 sm:p-5 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114]">
          <div className="text-xs text-zinc-500 dark:text-zinc-400">Conversations</div>
          <div className="text-2xl font-semibold tabular-nums font-mono mt-2 text-zinc-950 dark:text-white">
            {formatNumber(workspaceInsights.sessionCount)}
          </div>
          <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-1.5 tabular-nums">
            {formatNumber(workspaceInsights.totalMessages)} total messages
          </div>
        </div>

        <div role="listitem" className="p-5 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114]">
          <div className="text-xs text-zinc-500 dark:text-zinc-400">
            Interactive Artifacts
          </div>
          <div className="text-2xl font-semibold tabular-nums font-mono mt-2 text-zinc-950 dark:text-white">
            {formatNumber(workspaceInsights.artifactBreakdown.total)}
          </div>
          <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-1.5 tabular-nums">
            {workspaceInsights.artifactBreakdown.htmlTools} HTML tools ·{' '}
            {workspaceInsights.artifactBreakdown.codeFiles} code files
          </div>
        </div>

        <div role="listitem" className="p-5 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114]">
          <div className="text-xs text-zinc-500 dark:text-zinc-400">
            Personal Intelligence Memories
          </div>
          <div className="text-2xl font-semibold tabular-nums font-mono mt-2 text-zinc-950 dark:text-white">
            {formatNumber(workspaceInsights.memoryBreakdown.total)}
          </div>
          <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-1.5 tabular-nums">
            {workspaceInsights.memoryBreakdown.chat} from chat ·{' '}
            {workspaceInsights.memoryBreakdown.manual} manual
          </div>
        </div>

        <div role="listitem" className="p-5 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114]">
          <div className="text-xs text-zinc-500 dark:text-zinc-400">
            Prompt / Reply Volume
          </div>
          <div className="text-2xl font-semibold tabular-nums font-mono mt-2 text-zinc-950 dark:text-white">
            {formatNumber(workspaceInsights.estimatedKChars)}k chars
          </div>
          <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-1.5 tabular-nums">
            {workspaceInsights.userMessages} prompts · {workspaceInsights.modelMessages} replies
          </div>
        </div>
      </div>

      {/* 14-Day Activity Chart + Mode Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <section className="lg:col-span-8 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
                  14-Day Message Activity
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Daily prompts and responses across your saved sessions
                </p>
              </div>
            </div>

            <div className="h-44 flex items-end gap-1 sm:gap-2 pt-4">
              {workspaceInsights.dailyActivity.map((day, idx) => {
                const heightPct =
                  day.count === 0
                    ? 4
                    : Math.max(10, Math.round((day.count / workspaceInsights.maxDaily) * 100));
                return (
                  <div
                    key={day.label}
                    className="flex-1 flex flex-col items-center justify-end gap-1.5 h-full min-w-0"
                    title={`${day.label}: ${day.count} messages`}
                  >
                    <span className="text-[10px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                      {day.count > 0 ? day.count : ''}
                    </span>
                    <div className="w-full flex-1 flex items-end">
                      <div
                        className={clsx(
                          'w-full rounded-t-md transition-all',
                          day.count > 0
                            ? 'bg-emerald-500 dark:bg-[#34d399]'
                            : 'bg-zinc-200 dark:bg-white/[0.06]'
                        )}
                        style={{ height: `${heightPct}%` }}
                      />
                    </div>
                    <span
                      className={clsx(
                        'text-[10px] text-zinc-400 truncate max-w-full',
                        idx % 2 === 1 && idx !== workspaceInsights.dailyActivity.length - 1
                          ? 'hidden sm:inline'
                          : ''
                      )}
                    >
                      {day.label.split(' ')[1]}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        <section className="lg:col-span-4 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-semibold text-zinc-950 dark:text-white mb-1">
              Mode Mix
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mb-4">
              Share of chats by protocol mode
            </p>

            {workspaceInsights.modeDistribution.length === 0 ? (
              <p className="text-xs text-zinc-500 dark:text-zinc-400">No threads yet.</p>
            ) : (
              <div className="space-y-3">
                {workspaceInsights.modeDistribution.map((item) => (
                  <div key={item.mode} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="capitalize font-medium text-zinc-800 dark:text-zinc-200">
                        {item.mode}
                      </span>
                      <span className="font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                        {item.count} ({item.pct}%)
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-zinc-100 dark:bg-white/[0.06] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-accent"
                        style={{ width: `${Math.max(4, item.pct)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Top Active Threads & Recent Server API Calls */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <section className="lg:col-span-6 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] flex flex-col overflow-hidden">
          <div className="px-5 py-4 border-b border-zinc-200 dark:border-white/10">
            <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
              Most Active Threads
            </h2>
          </div>
          <div className="flex-1">
            {workspaceInsights.topThreads.length === 0 ? (
              <div className="px-5 py-8 text-center text-xs text-zinc-500">
                No conversations recorded yet.
              </div>
            ) : (
              <div className="divide-y divide-zinc-200/70 dark:divide-white/[0.06]">
                {workspaceInsights.topThreads.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onJumpToSession(t.id)}
                    className="w-full px-5 py-3 flex items-center justify-between gap-3 text-left hover:bg-zinc-50 dark:hover:bg-white/[0.03] transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-zinc-900 dark:text-zinc-100 truncate">
                        {t.title}
                      </div>
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                        {t.mode} · {new Date(t.updatedAt).toLocaleDateString()}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 text-xs font-mono tabular-nums text-zinc-600 dark:text-zinc-300">
                      <span>{t.messageCount} msgs</span>
                      <ArrowUpRight size={13} className="text-zinc-400" />
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>

        <section className="lg:col-span-6 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] flex flex-col overflow-hidden">
          <div className="px-5 py-4 border-b border-zinc-200 dark:border-white/10">
            <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
              Recent API Events (Metadata Only)
            </h2>
          </div>
          <div className="flex-1 flex flex-col">
            {overview.usage.recentEvents.length === 0 ? (
              <div className="px-5 py-8 text-center text-xs text-zinc-500 flex-1 flex items-center justify-center">
                No API calls logged during this server uptime.
              </div>
            ) : (
              <div className="divide-y divide-zinc-200/70 dark:divide-white/[0.06] max-h-72 overflow-y-auto custom-scrollbar flex-1" tabIndex={0} role="region" aria-label="Recent API event list">
                {overview.usage.recentEvents.slice(0, 15).map((evt) => (
                  <div
                    key={evt.id}
                    className="px-4 sm:px-5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-zinc-900 dark:text-zinc-100 truncate">
                        {evt.endpoint} · {evt.model}
                      </div>
                      {evt.errorSummary && (
                        <div className="text-[11px] text-amber-600 dark:text-amber-400 truncate mt-0.5">
                          {evt.errorSummary}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-3 shrink-0 font-mono tabular-nums text-[11px] text-zinc-500 dark:text-zinc-400">
                      {evt.totalTokens ? <span>{evt.totalTokens}t</span> : null}
                      <span>{evt.latencyMs}ms</span>
                      <span
                        className={clsx(
                          'font-medium',
                          evt.ok
                            ? 'text-emerald-600 dark:text-[#34d399]'
                            : 'text-amber-600 dark:text-amber-400'
                        )}
                      >
                        {evt.statusCode || (evt.ok ? 200 : 500)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};

export default memo(AdminInsightsTab);
