import React, { useState, useRef, useMemo, useCallback } from 'react';
import clsx from 'clsx';
import {
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  ClipboardCheck,
  FileText,
  Layers,
  LifeBuoy,
  Loader2,
  MessageSquare,
  Sparkles,
} from 'lucide-react';
import type { Attachment } from '../types';
import { processFileAttachments } from '../utils/fileUtils';
import {
  evaluateDecision,
  evaluateDecisionBatch,
  type EvaluateDecisionResponse,
  type EvaluateDecisionBatchResponse,
  type BatchDecisionItemInput,
} from '../services/decisionsService';
import {
  DECISION_PRESETS,
  buildBatchCsv,
  buildBatchItemsFromPreset,
  buildQuestionsMapFromRules,
  computeBatchSummaryStats,
  createBlankRule,
  filterAndSortBatchResults,
  formatBatchSummaryMarkdown,
  formatOutcomeSummaryMarkdown,
  parseBulkLines,
  type DecisionPreset,
  type EditableRule,
  type EvaluationMode,
} from '../utils/decisionEvaluatorUtils';
import WorkspaceViewShell from './WorkspaceViewShell';
import Tooltip from './Tooltip';
import IconTabBar from './IconTabBar';
import DecisionInputPanel from './decisions/DecisionInputPanel';
import DecisionRulesBuilder from './decisions/DecisionRulesBuilder';
import DecisionResultsPanel from './decisions/DecisionResultsPanel';
import { useConfirm } from '../contexts/ConfirmationContext';
import { useWorkspaceLayout } from '../contexts/WorkspaceLayoutContext';

interface DecisionEvaluatorViewProps {
  onSendSummaryToChat?: (summaryMarkdown: string) => void;
  isSidebarCollapsed?: boolean;
}

const DecisionEvaluatorView: React.FC<DecisionEvaluatorViewProps> = ({
  onSendSummaryToChat,
  isSidebarCollapsed = false,
}) => {
  const confirm = useConfirm();
  const { isCompact, isWide } = useWorkspaceLayout();
  const [evaluationMode, setEvaluationMode] = useState<EvaluationMode>(
    DECISION_PRESETS[0].recommendedMode ?? 'batch'
  );
  const [selectedPresetId, setSelectedPresetId] = useState<string>(DECISION_PRESETS[0].id);

  // Single-item inputs
  const [inputText, setInputText] = useState<string>(DECISION_PRESETS[0].sampleInput);
  const [attachments, setAttachments] = useState<Attachment[]>([]);

  // Batch inputs (sentiment reviews, competitor profiles, etc.)
  const [batchItems, setBatchItems] = useState<BatchDecisionItemInput[]>(() =>
    buildBatchItemsFromPreset(DECISION_PRESETS[0])
  );
  const [showBulkPaste, setShowBulkPaste] = useState(false);
  const [bulkPasteText, setBulkPasteText] = useState('');

  // Shared evaluation rules
  const [rules, setRules] = useState<EditableRule[]>(DECISION_PRESETS[0].rules);

  // Results & UI state
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<EvaluateDecisionResponse | null>(null);
  const [batchResult, setBatchResult] = useState<EvaluateDecisionBatchResponse | null>(null);

  // Batch sorting & filtering
  const [sortByKey, setSortByKey] = useState<string>(
    DECISION_PRESETS[0].rules.find((r) => r.type === 'score')?.key ?? DECISION_PRESETS[0].rules[0].key
  );
  const [sortDescending, setSortDescending] = useState(true);
  const [batchFilterQuery, setBatchFilterQuery] = useState('');
  const [expandedBatchIds, setExpandedBatchIds] = useState<Record<string, boolean>>({});

  const fileInputRef = useRef<HTMLInputElement>(null);

  const applyPreset = useCallback((preset: DecisionPreset) => {
    setSelectedPresetId(preset.id);
    setInputText(preset.sampleInput);
    setBatchItems(buildBatchItemsFromPreset(preset));
    setRules(
      preset.rules.map((r) => ({
        ...r,
        choicePairs: [...r.choicePairs],
        scoreLevels: [...r.scoreLevels],
      }))
    );
    const defaultSortRule =
      preset.rules.find((r) => r.type === 'score') ?? preset.rules[0];
    setSortByKey(defaultSortRule.key);
    setSortDescending(true);
    if (preset.recommendedMode) {
      setEvaluationMode(preset.recommendedMode);
    }
    setResult(null);
    setBatchResult(null);
    setErrorMsg(null);
    setShowBulkPaste(false);
    setExpandedBatchIds({});
  }, []);

  const handleFileUpload = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    if (files.length === 0) return;
    setErrorMsg(null);
    const { attachments: parsed, error } = await processFileAttachments(files, 15 * 1024 * 1024);
    if (error) {
      setErrorMsg(error);
    } else {
      setAttachments((prev) => [...prev, ...parsed].slice(0, 5));
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  }, []);

  const handleRemoveAttachment = useCallback((index: number) => {
    setAttachments((prev) => prev.filter((_, i) => i !== index));
  }, []);

  const updateRule = useCallback((id: string, updater: (prev: EditableRule) => EditableRule) => {
    setSelectedPresetId('custom');
    setRules((prev) => prev.map((r) => (r.id === id ? updater(r) : r)));
  }, []);

  const handleAddRule = useCallback(() => {
    setSelectedPresetId('custom');
    setRules((prev) => (prev.length >= 6 ? prev : [...prev, createBlankRule(prev.length + 1)]));
  }, []);

  const handleRemoveRule = useCallback((id: string) => {
    if (rules.length <= 1) return;
    const targetRule = rules.find((r) => r.id === id);
    const label = targetRule?.key?.trim() || 'this rule';
    void confirm({
      title: 'Remove evaluation rule?',
      message: `Remove "${label}" and its rubric criteria from the current evaluator?`,
      confirmLabel: 'Remove Rule',
      variant: 'danger',
      onConfirm: () => {
        setSelectedPresetId('custom');
        setRules((prev) => (prev.length <= 1 ? prev : prev.filter((r) => r.id !== id)));
      },
    });
  }, [rules, confirm]);

  const handleAddBatchItem = useCallback(() => {
    setBatchItems((prev) =>
      prev.length >= 15
        ? prev
        : [
            ...prev,
            {
              id: `batch-${Date.now()}-${prev.length + 1}`,
              label: `Item ${prev.length + 1}`,
              input: '',
            },
          ]
    );
  }, []);

  const handleUpdateBatchItem = useCallback(
    (id: string, patch: Partial<Pick<BatchDecisionItemInput, 'label' | 'input'>>) => {
      setBatchItems((prev) => prev.map((row) => (row.id === id ? { ...row, ...patch } : row)));
    },
    []
  );

  const handleRemoveBatchItem = useCallback((id: string) => {
    const target = batchItems.find((row) => row.id === id);
    if (!target) return;
    const hasContent = target.input.trim().length > 0;
    const label = target.label.trim() || 'this item';

    if (!hasContent) {
      setBatchItems((prev) => prev.filter((row) => row.id !== id));
      return;
    }

    void confirm({
      title: 'Remove comparison item?',
      message: `Remove "${label}" and its pasted content from the comparison list?`,
      confirmLabel: 'Remove Item',
      variant: 'danger',
      onConfirm: () => {
        setBatchItems((prev) => prev.filter((row) => row.id !== id));
      },
    });
  }, [batchItems, confirm]);

  const handleToggleBulkPaste = useCallback(() => {
    setShowBulkPaste((v) => !v);
  }, []);

  const handleImportBulkLines = useCallback(() => {
    const parsed = parseBulkLines(bulkPasteText);
    if (parsed.ok === false) {
      setErrorMsg(parsed.error);
      return;
    }
    setBatchItems(parsed.items);
    setBulkPasteText('');
    setShowBulkPaste(false);
    setErrorMsg(null);
  }, [bulkPasteText]);

  const handleToggleSortDirection = useCallback(() => {
    setSortDescending((v) => !v);
  }, []);

  const handleToggleBatchExpand = useCallback((id: string) => {
    setExpandedBatchIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }, []);

  const handleRunEvaluation = async () => {
    setErrorMsg(null);
    const built = buildQuestionsMapFromRules(rules);
    if (built.ok === false) {
      setErrorMsg(built.error);
      return;
    }
    const questionsMap = built.questionsMap;

    const cleanKeys = Object.keys(questionsMap);
    const activeSortKey = cleanKeys.includes(sortByKey) ? sortByKey : cleanKeys[0];
    setSortByKey(activeSortKey);

    if (evaluationMode === 'single') {
      if (!inputText.trim() && attachments.length === 0) {
        setErrorMsg('Enter text or attach a document/image to evaluate.');
        return;
      }
      setIsEvaluating(true);
      try {
        const response = await evaluateDecision({
          input: inputText,
          attachments,
          questions: questionsMap,
        });
        setResult(response);
      } catch (err: any) {
        setErrorMsg(err?.message || 'Decision evaluation failed.');
        setResult(null);
      } finally {
        setIsEvaluating(false);
      }
      return;
    }

    const validItems = batchItems
      .map((item, idx) => ({
        id: item.id || `item_${idx + 1}`,
        label: item.label.trim() || `Item ${idx + 1}`,
        input: item.input.trim(),
      }))
      .filter((item) => item.input.length > 0);

    if (validItems.length < 2) {
      setErrorMsg('Provide at least 2 non-empty items to compare and sort in Batch mode.');
      return;
    }

    setIsEvaluating(true);
    setExpandedBatchIds({});
    try {
      const response = await evaluateDecisionBatch({
        items: validItems,
        questions: questionsMap,
      });
      setBatchResult(response);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Batch evaluation failed.');
      setBatchResult(null);
    } finally {
      setIsEvaluating(false);
    }
  };

  const ruleKeysInResults = useMemo(() => {
    if (!batchResult) return [];
    const firstOk = batchResult.results.find((r) => r.ok && r.decisions);
    return firstOk?.decisions ? Object.keys(firstOk.decisions) : [];
  }, [batchResult]);

  const effectiveSortKey = useMemo(() => {
    if (ruleKeysInResults.includes(sortByKey)) return sortByKey;
    return ruleKeysInResults[0] ?? '';
  }, [ruleKeysInResults, sortByKey]);

  const sortedBatchRows = useMemo(() => {
    if (!batchResult) return [];
    return filterAndSortBatchResults(
      batchResult.results,
      batchFilterQuery,
      effectiveSortKey,
      sortDescending
    );
  }, [batchResult, batchFilterQuery, effectiveSortKey, sortDescending]);

  const batchSummaryStats = useMemo(() => {
    if (!batchResult) return null;
    return computeBatchSummaryStats(batchResult.results.length, sortedBatchRows, effectiveSortKey);
  }, [batchResult, sortedBatchRows, effectiveSortKey]);

  const nonEmptyBatchCount = useMemo(
    () => batchItems.filter((i) => i.input.trim()).length,
    [batchItems]
  );

  const handleExportBatchCsv = useCallback(() => {
    if (!batchResult || sortedBatchRows.length === 0) return;
    const csv = buildBatchCsv(sortedBatchRows, ruleKeysInResults);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `wesai-sort-score-${selectedPresetId}-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }, [batchResult, sortedBatchRows, ruleKeysInResults, selectedPresetId]);

  const hasInsertableResult =
    (evaluationMode === 'single' && Boolean(result)) ||
    (evaluationMode === 'batch' && Boolean(batchResult && sortedBatchRows.length > 0));

  return (
    <WorkspaceViewShell
      title="Sort, Score & Decide"
      subtitle="Calibrated sentiment polarity, competitor benchmarking, and rubric scoring via gemini-decision-2."
      isSidebarCollapsed={isSidebarCollapsed}
      fullBleedBody
      mobileActions={[
        {
          id: 'decision-run',
          label: isEvaluating
            ? 'Evaluating…'
            : evaluationMode === 'batch'
              ? 'Rank & Sort Items'
              : 'Run Evaluation',
          icon: Sparkles,
          disabled: isEvaluating,
          onSelect: handleRunEvaluation,
        },
        ...(hasInsertableResult && onSendSummaryToChat
          ? [
              {
                id: 'decision-insert',
                label: 'Insert summary into chat',
                icon: ArrowUpRight,
                onSelect: () => {
                  if (evaluationMode === 'single' && result) {
                    onSendSummaryToChat(
                      formatOutcomeSummaryMarkdown(inputText, attachments, result)
                    );
                  } else if (evaluationMode === 'batch' && batchResult) {
                    onSendSummaryToChat(
                      formatBatchSummaryMarkdown(
                        sortedBatchRows,
                        ruleKeysInResults,
                        effectiveSortKey,
                        batchResult.totalLatencyMs,
                        batchResult.model
                      )
                    );
                  }
                },
              },
            ]
          : []),
        {
          id: 'decision-mode-single',
          label: 'Single item mode',
          checked: evaluationMode === 'single',
          dividerBefore: true,
          sectionLabel: 'Evaluation Mode',
          onSelect: () => {
            setEvaluationMode('single');
            setErrorMsg(null);
          },
        },
        {
          id: 'decision-mode-batch',
          label: 'Batch compare mode',
          checked: evaluationMode === 'batch',
          onSelect: () => {
            setEvaluationMode('batch');
            setErrorMsg(null);
          },
        },
      ]}
      headerActions={
        <>
          {hasInsertableResult && onSendSummaryToChat && (
            <Tooltip content="Insert summary into chat" side="bottom">
              <button
                type="button"
                onClick={() => {
                  if (evaluationMode === 'single' && result) {
                    onSendSummaryToChat(
                      formatOutcomeSummaryMarkdown(inputText, attachments, result)
                    );
                  } else if (evaluationMode === 'batch' && batchResult) {
                    onSendSummaryToChat(
                      formatBatchSummaryMarkdown(
                        sortedBatchRows,
                        ruleKeysInResults,
                        effectiveSortKey,
                        batchResult.totalLatencyMs,
                        batchResult.model
                      )
                    );
                  }
                }}
                aria-label="Insert into chat"
                className={clsx(
                  'inline-flex items-center justify-center gap-1.5 min-w-[44px] min-h-[44px] px-2.5 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-white/10 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0',
                  !isCompact && 'sm:min-w-0 lg:min-h-0 sm:px-3'
                )}
              >
                {!isCompact && <span className="hidden sm:inline">Insert into chat</span>}
                <ArrowUpRight size={14} aria-hidden="true" />
              </button>
            </Tooltip>
          )}

          <Tooltip
            content={
              isEvaluating
                ? 'Evaluating…'
                : evaluationMode === 'batch'
                  ? 'Rank & Sort Items'
                  : 'Run Evaluation'
            }
            side="bottom"
          >
            <button
              type="button"
              onClick={handleRunEvaluation}
              disabled={isEvaluating}
              aria-label={
                isEvaluating
                  ? 'Evaluating'
                  : evaluationMode === 'batch'
                    ? 'Rank and sort items'
                    : 'Run evaluation'
              }
              className={clsx(
                'inline-flex items-center justify-center gap-1.5 min-w-[44px] min-h-[44px] px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-accent-solid hover:opacity-90 disabled:opacity-50 transition-opacity whitespace-nowrap shrink-0',
                !isCompact && 'sm:min-w-0 lg:min-h-0 sm:px-3.5'
              )}
            >
              {isEvaluating ? (
                <Loader2 size={14} className="animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles size={14} aria-hidden="true" />
              )}
              {!isCompact && (
                <span className="hidden sm:inline">
                  {isEvaluating
                    ? 'Evaluating…'
                    : evaluationMode === 'batch'
                      ? 'Rank & Sort Items'
                      : 'Run Evaluation'}
                </span>
              )}
            </button>
          </Tooltip>
        </>
      }
      headerSubBar={
        <div
          className={clsx(
            'flex flex-col gap-2.5 min-w-0',
            isWide && 'flex-row items-center justify-between gap-3'
          )}
        >
          <IconTabBar
            tabIdPrefix="decision-mode"
            ariaLabel="Evaluation mode"
            activeId={evaluationMode}
            onChange={(mode) => {
              setEvaluationMode(mode);
              setErrorMsg(null);
            }}
            className={isWide ? 'w-auto shrink-0' : 'w-full'}
            items={[
              { id: 'single', label: 'Single', shortLabel: 'Single', icon: FileText },
              { id: 'batch', label: 'Batch', shortLabel: 'Batch', icon: Layers },
            ]}
          />
          <IconTabBar
            tabIdPrefix="decision-preset"
            ariaLabel="Evaluation presets"
            asFilterGroup
            activeId={selectedPresetId}
            onChange={(presetId) => {
              const target = DECISION_PRESETS.find((preset) => preset.id === presetId);
              if (target) applyPreset(target);
            }}
            items={DECISION_PRESETS.map((preset) => {
              const presetMeta: Record<string, { shortLabel: string; icon: React.ElementType }> = {
                'sentiment-analysis': { shortLabel: 'Sentiment', icon: MessageSquare },
                'competitor-benchmark': { shortLabel: 'Benchmark', icon: BarChart3 },
                'support-triage': { shortLabel: 'Triage', icon: LifeBuoy },
                'defect-check': { shortLabel: 'Defect', icon: AlertTriangle },
                'rubric-score': { shortLabel: 'Rubric', icon: ClipboardCheck },
              };
              const meta = presetMeta[preset.id];
              return {
                id: preset.id,
                label: preset.label,
                shortLabel: meta?.shortLabel ?? preset.label,
                icon: meta?.icon ?? Sparkles,
              };
            })}
          />
        </div>
      }
    >
      <div
        className={clsx(
          'flex-1 min-h-0 grid gap-5',
          isWide
            ? 'grid-cols-1 lg:grid-cols-12 px-4 sm:px-6 lg:px-8 py-5 sm:py-6 overflow-y-auto lg:overflow-hidden'
            : 'grid-cols-1 px-3.5 py-4 overflow-y-auto custom-scrollbar'
        )}
      >
        <div className={clsx('min-w-0 space-y-5', isWide && 'lg:col-span-6 lg:overflow-y-auto lg:pr-2 custom-scrollbar')}>
          <DecisionInputPanel
            evaluationMode={evaluationMode}
            inputText={inputText}
            onInputTextChange={setInputText}
            attachments={attachments}
            onRemoveAttachment={handleRemoveAttachment}
            fileInputRef={fileInputRef}
            onFileUpload={handleFileUpload}
            errorMsg={errorMsg}
            batchItems={batchItems}
            showBulkPaste={showBulkPaste}
            onToggleBulkPaste={handleToggleBulkPaste}
            bulkPasteText={bulkPasteText}
            onBulkPasteTextChange={setBulkPasteText}
            onImportBulkLines={handleImportBulkLines}
            onAddBatchItem={handleAddBatchItem}
            onUpdateBatchItem={handleUpdateBatchItem}
            onRemoveBatchItem={handleRemoveBatchItem}
          />

          <DecisionRulesBuilder
            rules={rules}
            onAddRule={handleAddRule}
            onRemoveRule={handleRemoveRule}
            onUpdateRule={updateRule}
          />
        </div>

        <DecisionResultsPanel
          evaluationMode={evaluationMode}
          errorMsg={errorMsg}
          isEvaluating={isEvaluating}
          nonEmptyBatchCount={nonEmptyBatchCount}
          result={result}
          batchResult={batchResult}
          sortedBatchRows={sortedBatchRows}
          batchSummaryStats={batchSummaryStats}
          ruleKeysInResults={ruleKeysInResults}
          effectiveSortKey={effectiveSortKey}
          onSortByKeyChange={setSortByKey}
          sortDescending={sortDescending}
          onToggleSortDirection={handleToggleSortDirection}
          batchFilterQuery={batchFilterQuery}
          onBatchFilterQueryChange={setBatchFilterQuery}
          expandedBatchIds={expandedBatchIds}
          onToggleBatchExpand={handleToggleBatchExpand}
          onExportBatchCsv={handleExportBatchCsv}
        />
      </div>
    </WorkspaceViewShell>
  );
};

export default DecisionEvaluatorView;
