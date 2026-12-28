import React, { memo } from 'react';
import clsx from 'clsx';
import { Plus, Trash2, X } from 'lucide-react';
import type { DecisionQuestionType } from '../../services/decisionsService';
import type { EditableRule } from '../../utils/decisionEvaluatorUtils';
import { useConfirm } from '../../contexts/ConfirmationContext';

interface DecisionRulesBuilderProps {
  rules: EditableRule[];
  onAddRule: () => void;
  onRemoveRule: (id: string) => void;
  onUpdateRule: (id: string, updater: (prev: EditableRule) => EditableRule) => void;
}

const DecisionRulesBuilder: React.FC<DecisionRulesBuilderProps> = ({
  rules,
  onAddRule,
  onRemoveRule,
  onUpdateRule,
}) => {
  const confirm = useConfirm();
  return (
    <section className="space-y-3 pb-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
          Evaluation Rules ({rules.length})
        </h2>
        {rules.length < 6 && (
          <button
            type="button"
            onClick={onAddRule}
            className="inline-flex items-center gap-1 min-h-[44px] lg:min-h-0 px-2.5 py-1 rounded-lg text-xs font-medium text-accent-ink hover:bg-primary/10 transition-colors whitespace-nowrap"
          >
            <Plus size={13} />
            <span>Add rule</span>
          </button>
        )}
      </div>

      {rules.map((rule, idx) => (
        <div
          key={rule.id}
          className="p-4 rounded-xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-white/10 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <span className="text-[11px] font-mono tabular-nums text-zinc-400 shrink-0">
                #{idx + 1}
              </span>
              <input
                type="text"
                value={rule.key}
                onChange={(e) =>
                  onUpdateRule(rule.id, (r) => ({ ...r, key: e.target.value }))
                }
                placeholder="field_name"
                aria-label={`Rule ${idx + 1} key`}
                className="w-full min-w-0 sm:w-48 px-2.5 py-1 rounded-lg bg-zinc-50 dark:bg-[#18181c] border border-zinc-200 dark:border-white/10 font-mono text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-primary"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <div className="inline-flex rounded-lg bg-zinc-100 dark:bg-black/30 p-0.5">
                {(['noul', 'choice', 'score'] as DecisionQuestionType[]).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => onUpdateRule(rule.id, (r) => ({ ...r, type: t }))}
                    className={clsx(
                      'min-h-[44px] lg:min-h-0 px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap',
                      rule.type === t
                        ? 'bg-white dark:bg-[#27272c] text-zinc-950 dark:text-white shadow-sm'
                        : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                    )}
                  >
                    {t === 'noul' ? 'Yes / No' : t === 'choice' ? 'Categorize' : 'Score'}
                  </button>
                ))}
              </div>

              {rules.length > 1 && (
                <button
                  type="button"
                  onClick={() => onRemoveRule(rule.id)}
                  aria-label="Remove rule"
                  className="min-h-[44px] min-w-[44px] lg:min-h-[30px] lg:min-w-[30px] flex items-center justify-center rounded-lg text-zinc-400 hover:text-red-500 hover:bg-red-500/10 transition-colors"
                >
                  <Trash2 size={13} />
                </button>
              )}
            </div>
          </div>

          <input
            type="text"
            value={rule.instructions}
            onChange={(e) =>
              onUpdateRule(rule.id, (r) => ({ ...r, instructions: e.target.value }))
            }
            placeholder="Question or instruction for the evaluator..."
            aria-label="Evaluation instruction"
            className="w-full px-3 py-1.5 rounded-lg bg-zinc-50 dark:bg-[#18181c] border border-zinc-200 dark:border-white/10 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-primary"
          />

          {rule.type === 'noul' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={rule.trueDesc}
                onChange={(e) =>
                  onUpdateRule(rule.id, (r) => ({ ...r, trueDesc: e.target.value }))
                }
                placeholder="Optional: When True / Yes..."
                aria-label="True outcome description"
                className="px-2.5 py-1.5 rounded-lg bg-zinc-50 dark:bg-[#18181c] border border-zinc-200 dark:border-white/10 text-xs text-zinc-800 dark:text-zinc-200 focus:outline-none focus:border-primary"
              />
              <input
                type="text"
                value={rule.falseDesc}
                onChange={(e) =>
                  onUpdateRule(rule.id, (r) => ({ ...r, falseDesc: e.target.value }))
                }
                placeholder="Optional: When False / No..."
                aria-label="False outcome description"
                className="px-2.5 py-1.5 rounded-lg bg-zinc-50 dark:bg-[#18181c] border border-zinc-200 dark:border-white/10 text-xs text-zinc-800 dark:text-zinc-200 focus:outline-none focus:border-primary"
              />
            </div>
          )}

          {rule.type === 'choice' && (
            <div className="space-y-1.5">
              {rule.choicePairs.map((pair, pIdx) => (
                <div key={pIdx} className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                  <input
                    type="text"
                    value={pair.label}
                    onChange={(e) =>
                      onUpdateRule(rule.id, (r) => {
                        const next = [...r.choicePairs];
                        next[pIdx] = { ...next[pIdx], label: e.target.value };
                        return { ...r, choicePairs: next };
                      })
                    }
                    placeholder="label"
                    aria-label={`Choice ${pIdx + 1} label`}
                    className="w-full sm:w-32 px-2.5 py-1.5 sm:py-1 rounded-lg bg-zinc-50 dark:bg-[#18181c] border border-zinc-200 dark:border-white/10 font-mono text-xs text-zinc-900 dark:text-zinc-100"
                  />
                  <input
                    type="text"
                    value={pair.description}
                    onChange={(e) =>
                      onUpdateRule(rule.id, (r) => {
                        const next = [...r.choicePairs];
                        next[pIdx] = { ...next[pIdx], description: e.target.value };
                        return { ...r, choicePairs: next };
                      })
                    }
                    placeholder="Category definition"
                    aria-label={`Choice ${pIdx + 1} definition`}
                    className="min-w-[140px] flex-1 px-2.5 py-1.5 sm:py-1 rounded-lg bg-zinc-50 dark:bg-[#18181c] border border-zinc-200 dark:border-white/10 text-xs text-zinc-800 dark:text-zinc-200"
                  />
                  {rule.choicePairs.length > 2 && (
                    <button
                      type="button"
                      onClick={() => {
                        const label = pair.label.trim() || `option ${pIdx + 1}`;
                        if (!pair.label.trim() && !pair.description.trim()) {
                          onUpdateRule(rule.id, (r) => ({
                            ...r,
                            choicePairs: r.choicePairs.filter((_, i) => i !== pIdx),
                          }));
                          return;
                        }
                        void confirm({
                          title: 'Remove category?',
                          message: `Remove category "${label}" from this evaluation rule?`,
                          confirmLabel: 'Remove Category',
                          variant: 'danger',
                          onConfirm: () => {
                            onUpdateRule(rule.id, (r) => ({
                              ...r,
                              choicePairs: r.choicePairs.filter((_, i) => i !== pIdx),
                            }));
                          },
                        });
                      }}
                      className="min-h-[44px] min-w-[44px] lg:min-h-[26px] lg:min-w-[26px] flex items-center justify-center text-zinc-400 hover:text-red-500"
                      aria-label="Remove category"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  onUpdateRule(rule.id, (r) => ({
                    ...r,
                    choicePairs: [
                      ...r.choicePairs,
                      { label: `option_${r.choicePairs.length + 1}`, description: '' },
                    ],
                  }))
                }
                className="text-[11px] font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
              >
                + Add category
              </button>
            </div>
          )}

          {rule.type === 'score' && (
            <div className="space-y-1.5">
              <p className="text-[11px] text-zinc-400">
                Ordered rubric levels (lowest to highest):
              </p>
              {rule.scoreLevels.map((lvl, lIdx) => (
                <div key={lIdx} className="flex items-center gap-2">
                  <span className="w-5 text-[11px] font-mono tabular-nums text-zinc-400 text-right shrink-0">
                    {lIdx + 1}.
                  </span>
                  <input
                    type="text"
                    value={lvl}
                    onChange={(e) =>
                      onUpdateRule(rule.id, (r) => {
                        const next = [...r.scoreLevels];
                        next[lIdx] = e.target.value;
                        return { ...r, scoreLevels: next };
                      })
                    }
                    placeholder={`Level ${lIdx + 1}`}
                    aria-label={`Score level ${lIdx + 1}`}
                    className="flex-1 px-2.5 py-1 rounded-lg bg-zinc-50 dark:bg-[#18181c] border border-zinc-200 dark:border-white/10 text-xs text-zinc-800 dark:text-zinc-200"
                  />
                  {rule.scoreLevels.length > 2 && (
                    <button
                      type="button"
                      onClick={() => {
                        const label = lvl.trim() || `Level ${lIdx + 1}`;
                        if (!lvl.trim()) {
                          onUpdateRule(rule.id, (r) => ({
                            ...r,
                            scoreLevels: r.scoreLevels.filter((_, i) => i !== lIdx),
                          }));
                          return;
                        }
                        void confirm({
                          title: 'Remove rubric level?',
                          message: `Remove score level "${label}" from this rubric?`,
                          confirmLabel: 'Remove Level',
                          variant: 'danger',
                          onConfirm: () => {
                            onUpdateRule(rule.id, (r) => ({
                              ...r,
                              scoreLevels: r.scoreLevels.filter((_, i) => i !== lIdx),
                            }));
                          },
                        });
                      }}
                      className="min-h-[44px] min-w-[44px] lg:min-h-[26px] lg:min-w-[26px] flex items-center justify-center text-zinc-400 hover:text-red-500"
                      aria-label="Remove level"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  onUpdateRule(rule.id, (r) => ({
                    ...r,
                    scoreLevels: [...r.scoreLevels, `Level ${r.scoreLevels.length + 1}`],
                  }))
                }
                className="text-[11px] font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
              >
                + Add rubric level
              </button>
            </div>
          )}
        </div>
      ))}
    </section>
  );
};

export default memo(DecisionRulesBuilder);
