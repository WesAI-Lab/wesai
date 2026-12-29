import React, { memo } from 'react';
import clsx from 'clsx';
import {
  AlertCircle,
  ArrowUpDown,
  ChevronDown,
  ChevronRight,
  Download,
  Loader2,
  Scale,
  Search,
} from 'lucide-react';
import { useWorkspaceLayout } from '../../contexts/WorkspaceLayoutContext';
import type {
  BatchDecisionItemResult,
  DecisionOutcome,
  EvaluateDecisionBatchResponse,
  EvaluateDecisionResponse,
} from '../../services/decisionsService';
import {
  formatCompactOutcomeValue,
  type BatchSummaryStats,
  type EvaluationMode,
} from '../../utils/decisionEvaluatorUtils';
import ProbabilityOutcome from './ProbabilityOutcome';

interface DecisionResultsPanelProps {
  evaluationMode: EvaluationMode;
  errorMsg: string | null;
  isEvaluating: boolean;
  nonEmptyBatchCount: number;
  result: EvaluateDecisionResponse | null;
  batchResult: EvaluateDecisionBatchResponse | null;
  sortedBatchRows: BatchDecisionItemResult[];
  batchSummaryStats: BatchSummaryStats | null;
  ruleKeysInResults: string[];
  effectiveSortKey: string;
  onSortByKeyChange: (key: string) => void;
  sortDescending: boolean;
  onToggleSortDirection: () => void;
  batchFilterQuery: string;
  onBatchFilterQueryChange: (value: string) => void;
  expandedBatchIds: Record<string, boolean>;
  onToggleBatchExpand: (id: string) => void;
  onExportBatchCsv: () => void;
}

const DecisionResultsPanel: React.FC<DecisionResultsPanelProps> = ({
  evaluationMode,
  errorMsg,
  isEvaluating,
  nonEmptyBatchCount,
  result,
  batchResult,
  sortedBatchRows,
  batchSummaryStats,
  ruleKeysInResults,
  effectiveSortKey,
  onSortByKeyChange,
  sortDescending,
  onToggleSortDirection,
  batchFilterQuery,
  onBatchFilterQueryChange,
  expandedBatchIds,
  onToggleBatchExpand,
  onExportBatchCsv,
}) => {
  const { isWide } = useWorkspaceLayout();
  return (
    <div className={clsx('min-w-0 pb-4', isWide && 'lg:col-span-6 lg:overflow-y-auto lg:pl-2 custom-scrollbar')}>
      <div className="flex items-center justify-between mb-3 gap-2">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
          {evaluationMode === 'batch' ? 'Sorted Leaderboard' : 'Calibrated Results'}
        </h2>
        <div className="flex items-center gap-2">
          {evaluationMode === 'batch' && batchResult && sortedBatchRows.length > 0 && (
            <button
              type="button"
              onClick={onExportBatchCsv}
              className="inline-flex items-center gap-1 min-h-[44px] lg:min-h-0 px-2.5 py-1 rounded-lg text-xs font-medium text-zinc-600 dark:text-zinc-300 bg-white dark:bg-[#111114] border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/[0.06] whitespace-nowrap"
            >
              <Download size={12} />
              <span>Export CSV</span>
            </button>
          )}
          {evaluationMode === 'single' && result && (
            <span className="text-[11px] font-mono tabular-nums text-zinc-400">
              {result.latencyMs}ms
            </span>
          )}
          {evaluationMode === 'batch' && batchResult && (
            <span className="text-[11px] font-mono tabular-nums text-zinc-400">
              {batchResult.totalLatencyMs}ms
            </span>
          )}
        </div>
      </div>

      {errorMsg && (
        <div
          id="decision-evaluator-error"
          role="alert"
          aria-live="assertive"
          className="mb-4 p-3.5 rounded-xl bg-red-500/10 border border-red-500/25 flex items-start gap-2.5 text-xs text-red-700 dark:text-red-300"
        >
          <AlertCircle size={15} className="shrink-0 mt-0.5" aria-hidden="true" />
          <div className="leading-relaxed">{errorMsg}</div>
        </div>
      )}

      {isEvaluating ? (
        <div className="h-72 flex flex-col items-center justify-center text-center gap-2.5 text-zinc-500 rounded-xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-white/10">
          <Loader2 size={22} className="animate-spin text-primary" />
          <p className="text-xs">
            {evaluationMode === 'batch'
              ? `Evaluating and ranking ${nonEmptyBatchCount} items…`
              : 'Running calibrated evaluation…'}
          </p>
        </div>
      ) : evaluationMode === 'single' ? (
        !result ? (
          <div className="h-72 flex flex-col items-center justify-center text-center px-4 bg-white dark:bg-[#111114] border border-dashed border-zinc-200 dark:border-white/10 rounded-xl">
            <Scale size={24} className="text-zinc-400 mb-2" />
            <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
              Ready to evaluate
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 max-w-xs leading-relaxed">
              Pick <strong>Sentiment</strong>, <strong>Competitor Benchmark</strong>, or customize your rules, then click <strong>Run Evaluation</strong>.
            </p>
          </div>
        ) : (
          <div className="space-y-3.5">
            {Object.entries(result.decisions).map(([key, outcome]: [string, DecisionOutcome]) => {
              const confidencePct = (outcome.confidence * 100).toFixed(1);
              return (
                <div
                  key={key}
                  className="p-4 rounded-xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-white/10 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-zinc-800 dark:text-zinc-100 truncate">
                      {key}
                    </span>
                    <span className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400 shrink-0">
                      {confidencePct}% conf
                    </span>
                  </div>
                  <ProbabilityOutcome outcome={outcome} />
                </div>
              );
            })}
          </div>
        )
      ) : !batchResult ? (
        <div className="h-72 flex flex-col items-center justify-center text-center px-4 bg-white dark:bg-[#111114] border border-dashed border-zinc-200 dark:border-white/10 rounded-xl">
          <Scale size={24} className="text-zinc-400 mb-2" />
          <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
            Compare &amp; sort multiple items
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 max-w-xs leading-relaxed">
            Evaluate 2–15 customer reviews or rival competitors side-by-side and sort them by score, sentiment, or risk. Click <strong>Rank &amp; Sort Items</strong> to begin.
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {batchSummaryStats && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="p-3.5 rounded-xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-white/10">
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Evaluated</div>
                <div className="text-sm font-semibold font-mono tabular-nums text-zinc-900 dark:text-zinc-100 mt-0.5">
                  {batchSummaryStats.okCount} / {batchSummaryStats.totalCount}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-white/10">
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                  Avg ({effectiveSortKey})
                </div>
                <div className="text-sm font-semibold font-mono tabular-nums text-zinc-900 dark:text-zinc-100 mt-0.5 truncate">
                  {batchSummaryStats.avgLabel}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-white/10">
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  {sortDescending ? 'Highest Ranked' : 'Lowest Ranked'}
                </div>
                <div className="text-sm font-semibold text-emerald-600 dark:text-[#34d399] mt-0.5 truncate">
                  {batchSummaryStats.topLabel}
                </div>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[140px]">
              <Search
                size={12}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none"
              />
              <input
                type="text"
                value={batchFilterQuery}
                onChange={(e) => onBatchFilterQueryChange(e.target.value)}
                placeholder="Filter ranked items..."
                aria-label="Filter ranked items"
                className="w-full pl-7 pr-2.5 py-1.5 rounded-lg bg-white dark:bg-[#111114] border border-zinc-200 dark:border-white/10 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-primary"
              />
            </div>

            {ruleKeysInResults.length > 0 && (
              <select
                value={effectiveSortKey}
                onChange={(e) => onSortByKeyChange(e.target.value)}
                aria-label="Sort by evaluation rule"
                className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#111114] border border-zinc-200 dark:border-white/10 font-mono text-xs text-zinc-800 dark:text-zinc-200 focus:outline-none focus:border-primary"
              >
                {ruleKeysInResults.map((k) => (
                  <option key={k} value={k}>
                    Sort: {k}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={onToggleSortDirection}
              className="inline-flex items-center gap-1 min-h-[44px] lg:min-h-0 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#111114] border border-zinc-200 dark:border-white/10 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.06] whitespace-nowrap"
            >
              <ArrowUpDown size={12} />
              <span>{sortDescending ? 'High → Low' : 'Low → High'}</span>
            </button>
          </div>

          <span role="status" aria-live="polite" aria-atomic="true" className="sr-only">
            {batchFilterQuery.trim()
              ? `Showing ${sortedBatchRows.length} ranked ${sortedBatchRows.length === 1 ? 'item' : 'items'}`
              : ''}
          </span>
          <div className="space-y-2">
            {sortedBatchRows.map((row, idx) => {
              const isExpanded = Boolean(expandedBatchIds[row.id]);
              const primaryOutcome = row.decisions?.[effectiveSortKey];
              const secondaryKeys = ruleKeysInResults.filter((k) => k !== effectiveSortKey);

              return (
                <div
                  key={row.id}
                  className="rounded-xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-white/10 overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => onToggleBatchExpand(row.id)}
                    className="w-full px-3.5 py-3 text-left flex items-start justify-between gap-3 hover:bg-zinc-50 dark:hover:bg-white/[0.03] transition-colors"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span className="mt-0.5 text-zinc-400 shrink-0">
                        {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs tabular-nums text-zinc-400 shrink-0">
                            #{idx + 1}
                          </span>
                          <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                            {row.label}
                          </span>
                        </div>

                        {row.ok && row.decisions ? (
                          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                            {secondaryKeys.map((sk, sIdx) => {
                              const out = row.decisions?.[sk];
                              if (!out) return null;
                              return (
                                <React.Fragment key={sk}>
                                  {sIdx > 0 && <span aria-hidden="true">·</span>}
                                  <span className="tabular-nums">
                                    <span className="font-mono text-zinc-400">{sk}:</span>{' '}
                                    <span className="text-zinc-700 dark:text-zinc-300">
                                      {formatCompactOutcomeValue(out)}
                                    </span>
                                  </span>
                                </React.Fragment>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="mt-1 text-xs text-red-600 dark:text-red-400">
                            {row.error || 'Evaluation failed'}
                          </div>
                        )}
                      </div>
                    </div>

                    {row.ok && primaryOutcome && (
                      <div className="text-right shrink-0">
                        <div className="text-xs font-semibold font-mono tabular-nums text-emerald-600 dark:text-[#34d399]">
                          {formatCompactOutcomeValue(primaryOutcome)}
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-zinc-400 mt-0.5">
                          {(primaryOutcome.confidence * 100).toFixed(0)}% conf
                        </div>
                      </div>
                    )}
                  </button>

                  {isExpanded && row.ok && row.decisions && (
                    <div className="px-4 py-3 border-t border-zinc-200/80 dark:border-white/10 bg-zinc-50/60 dark:bg-[#16161a] space-y-3">
                      {Object.entries(row.decisions).map(([k, out]) => (
                        <div key={k} className="space-y-1.5">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-mono font-semibold text-zinc-700 dark:text-zinc-200">
                              {k}
                            </span>
                            <span className="font-mono tabular-nums text-zinc-400">
                              {(out.confidence * 100).toFixed(1)}% conf
                            </span>
                          </div>
                          <ProbabilityOutcome outcome={out} />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

export default memo(DecisionResultsPanel);
