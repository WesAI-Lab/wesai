import React, { memo } from 'react';
import clsx from 'clsx';
import { CheckCircle2 } from 'lucide-react';
import type { DecisionOutcome } from '../../services/decisionsService';
import { formatScoreDisplay } from '../../utils/decisionEvaluatorUtils';

interface ProbabilityOutcomeProps {
  outcome: DecisionOutcome;
}

const ProbabilityOutcome: React.FC<ProbabilityOutcomeProps> = ({ outcome }) => {
  if (outcome.type === 'noul') {
    return (
      <div className="space-y-2">
        <div className="flex items-baseline justify-between">
          <span
            className={clsx(
              'inline-flex items-center gap-1.5 text-sm font-semibold',
              outcome.noul >= 0.5
                ? 'text-emerald-600 dark:text-[#34d399]'
                : 'text-zinc-600 dark:text-zinc-300'
            )}
          >
            <CheckCircle2 size={15} />
            <span>{outcome.noul >= 0.5 ? 'YES (True)' : 'NO (False)'}</span>
          </span>
          <span className="text-xs font-mono tabular-nums text-zinc-500">
            P(true) = {(outcome.noul * 100).toFixed(1)}%
          </span>
        </div>
        <div className="h-2 rounded-full bg-zinc-100 dark:bg-white/[0.06] overflow-hidden">
          <div
            className={clsx(
              'h-full rounded-full transition-all duration-300',
              outcome.noul >= 0.5 ? 'bg-emerald-500' : 'bg-zinc-400'
            )}
            style={{ width: `${Math.max(2, Math.min(100, outcome.noul * 100))}%` }}
          />
        </div>
      </div>
    );
  }

  if (outcome.type === 'choice') {
    return (
      <div className="space-y-2.5">
        <div className="text-sm font-semibold text-emerald-600 dark:text-[#34d399]">
          {outcome.choice}
        </div>
        {outcome.probabilities && (
          <div className="space-y-1.5">
            {Object.entries(outcome.probabilities)
              .sort(([, a], [, b]) => b - a)
              .map(([label, prob]) => (
                <div key={label} className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-mono text-zinc-700 dark:text-zinc-300 truncate">
                      {label}
                    </span>
                    <span className="font-mono tabular-nums text-zinc-500">
                      {(prob * 100).toFixed(1)}%
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-zinc-100 dark:bg-white/[0.06] overflow-hidden">
                    <div
                      className={clsx(
                        'h-full rounded-full',
                        label === outcome.choice
                          ? 'bg-emerald-500'
                          : 'bg-zinc-300 dark:bg-zinc-600'
                      )}
                      style={{ width: `${Math.max(1, prob * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      <div className="text-sm font-semibold text-emerald-600 dark:text-[#34d399] tabular-nums">
        {formatScoreDisplay(outcome)}
      </div>
      {outcome.probabilities && (
        <div className="space-y-1.5">
          {Object.entries(outcome.probabilities).map(([lvlKey, prob]) => {
            const displayLabel = outcome.legend?.[lvlKey] ?? lvlKey;
            const isClosest =
              typeof outcome.score === 'number'
                ? String(Math.round(outcome.score)) === lvlKey
                : lvlKey === String(outcome.score);
            return (
              <div key={lvlKey} className="space-y-1">
                <div className="flex items-center justify-between text-[11px] gap-2">
                  <span className="text-zinc-700 dark:text-zinc-300 truncate">
                    {displayLabel}
                  </span>
                  <span className="font-mono tabular-nums text-zinc-500 shrink-0">
                    {(prob * 100).toFixed(1)}%
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-zinc-100 dark:bg-white/[0.06] overflow-hidden">
                  <div
                    className={clsx(
                      'h-full rounded-full',
                      isClosest ? 'bg-emerald-500' : 'bg-zinc-300 dark:bg-zinc-600'
                    )}
                    style={{ width: `${Math.max(1, prob * 100)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default memo(ProbabilityOutcome);
