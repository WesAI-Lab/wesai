import React, { memo } from 'react';
import clsx from 'clsx';
import { ListPlus, Paperclip, Plus, Trash2, X } from 'lucide-react';
import type { Attachment } from '../../types';
import type { BatchDecisionItemInput } from '../../services/decisionsService';
import type { EvaluationMode } from '../../utils/decisionEvaluatorUtils';
import { getFileTypeStyling } from '../../utils/uiConstants';

interface DecisionInputPanelProps {
  evaluationMode: EvaluationMode;
  inputText: string;
  onInputTextChange: (value: string) => void;
  attachments: Attachment[];
  onRemoveAttachment: (index: number) => void;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  onFileUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  errorMsg: string | null;
  batchItems: BatchDecisionItemInput[];
  showBulkPaste: boolean;
  onToggleBulkPaste: () => void;
  bulkPasteText: string;
  onBulkPasteTextChange: (value: string) => void;
  onImportBulkLines: () => void;
  onAddBatchItem: () => void;
  onUpdateBatchItem: (id: string, patch: Partial<Pick<BatchDecisionItemInput, 'label' | 'input'>>) => void;
  onRemoveBatchItem: (id: string) => void;
}

const DecisionInputPanel: React.FC<DecisionInputPanelProps> = ({
  evaluationMode,
  inputText,
  onInputTextChange,
  attachments,
  onRemoveAttachment,
  fileInputRef,
  onFileUpload,
  errorMsg,
  batchItems,
  showBulkPaste,
  onToggleBulkPaste,
  bulkPasteText,
  onBulkPasteTextChange,
  onImportBulkLines,
  onAddBatchItem,
  onUpdateBatchItem,
  onRemoveBatchItem,
}) => {
  if (evaluationMode === 'single') {
    return (
      <section className="p-4 sm:p-5 rounded-xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-white/10">
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <label
            htmlFor="decision-input-text"
            className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400"
          >
            Content or Document to Evaluate
          </label>
          <div>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/*,application/pdf,.docx,.xlsx,.pptx,.csv,.json,.md,.txt"
              aria-label="Attach files for evaluation"
              onChange={onFileUpload}
              aria-describedby={errorMsg ? 'decision-evaluator-error' : undefined}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              aria-describedby={errorMsg ? 'decision-evaluator-error' : undefined}
              className="inline-flex items-center gap-1.5 min-h-[44px] lg:min-h-0 px-2.5 py-1 rounded-lg text-xs font-medium text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap"
            >
              <Paperclip size={12} />
              <span>Attach file</span>
            </button>
          </div>
        </div>

        <textarea
          id="decision-input-text"
          value={inputText}
          onChange={(e) => onInputTextChange(e.target.value)}
          rows={4}
          placeholder="Paste customer feedback, a competitor profile, support ticket, contract clause, or attach a PDF/Word/Excel/image file..."
          aria-label="Evaluation input"
          className="w-full rounded-xl bg-zinc-50 dark:bg-[#18181c] border border-zinc-200 dark:border-white/10 px-3.5 py-2.5 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-600 dark:placeholder:text-zinc-400 focus:outline-none focus:border-primary resize-y"
        />

        {attachments.length > 0 && (
          <div className="flex flex-wrap gap-2 mt-2.5">
            {attachments.map((att, idx) => {
              const styling = getFileTypeStyling(att.mimeType, att.fileName);
              const Icon = styling.icon;
              return (
                <div
                  key={`${att.fileName || att.mimeType}-${idx}`}
                  className={clsx(
                    'inline-flex items-center gap-2 px-2.5 py-1 rounded-lg border text-xs',
                    styling.bg,
                    styling.border
                  )}
                >
                  <Icon size={13} className={styling.color} />
                  <span className="max-w-[180px] truncate text-zinc-800 dark:text-zinc-200">
                    {att.fileName || att.mimeType}
                  </span>
                  <button
                    type="button"
                    onClick={() => onRemoveAttachment(idx)}
                    aria-label="Remove attachment"
                    className="text-zinc-400 hover:text-zinc-900 dark:hover:text-white"
                  >
                    <X size={12} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    );
  }

  return (
    <section className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
          Comparison Items ({batchItems.length} / 15)
        </h2>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleBulkPaste}
            className="inline-flex items-center gap-1 min-h-[44px] lg:min-h-0 px-2.5 py-1 rounded-lg text-xs font-medium text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap"
          >
            <ListPlus size={12} />
            <span>Paste lines</span>
          </button>
          {batchItems.length < 15 && (
            <button
              type="button"
              onClick={onAddBatchItem}
              className="inline-flex items-center gap-1 min-h-[44px] lg:min-h-0 px-2.5 py-1 rounded-lg text-xs font-medium text-accent-ink hover:bg-primary/10 transition-colors whitespace-nowrap"
            >
              <Plus size={13} />
              <span>Add item</span>
            </button>
          )}
        </div>
      </div>

      {showBulkPaste && (
        <div className="p-3.5 rounded-xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-white/10 space-y-2">
          <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
            Paste up to 15 reviews or competitors (one per line, optional{' '}
            <code className="font-mono">Name: details</code> prefix):
          </p>
          <textarea
            value={bulkPasteText}
            onChange={(e) => onBulkPasteTextChange(e.target.value)}
            rows={4}
            placeholder={
              'Acme Cloud: $49/seat enterprise tool with strong SSO\nSwiftApp: $12/seat freemium, fast setup but weak analytics'
            }
            aria-label="Paste multiple items"
            className="w-full rounded-lg bg-zinc-50 dark:bg-[#18181c] border border-zinc-200 dark:border-white/10 px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-primary"
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onToggleBulkPaste}
              className="px-2.5 py-1 rounded-lg text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-white"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={onImportBulkLines}
              className="px-3 py-1 rounded-lg text-xs font-medium bg-accent-solid"
            >
              Replace items
            </button>
          </div>
        </div>
      )}

      <div className="space-y-2.5 min-w-0">
        {batchItems.map((item, idx) => (
          <div
            key={item.id}
            role="group"
            aria-label={`Batch item ${idx + 1}${item.label ? `: ${item.label}` : ''}`}
            className="p-3 rounded-xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-white/10 space-y-2 min-w-0"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-[11px] font-mono tabular-nums text-zinc-400 w-5 shrink-0">
                {idx + 1}.
              </span>
              <input
                type="text"
                value={item.label}
                onChange={(e) => onUpdateBatchItem(item.id, { label: e.target.value })}
                placeholder={`Item ${idx + 1} label (e.g. Competitor A or Customer #1)`}
                aria-label={`Batch item ${idx + 1} label`}
                className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-zinc-50 dark:bg-[#18181c] border border-zinc-200 dark:border-white/10 text-xs font-medium text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-primary"
              />
              {batchItems.length > 2 && (
                <button
                  type="button"
                  onClick={() => onRemoveBatchItem(item.id)}
                  aria-label="Remove item"
                  className="min-h-[44px] min-w-[44px] lg:min-h-[28px] lg:min-w-[28px] flex items-center justify-center rounded-lg text-zinc-400 hover:text-red-500 hover:bg-red-500/10 transition-colors shrink-0"
                >
                  <Trash2 size={13} />
                </button>
              )}
            </div>
            <textarea
              value={item.input}
              onChange={(e) => onUpdateBatchItem(item.id, { input: e.target.value })}
              rows={3}
              placeholder="Paste review, customer feedback, or competitor notes..."
              aria-label={`Batch item ${idx + 1} text`}
              className="w-full px-2.5 py-2 rounded-lg bg-zinc-50 dark:bg-[#18181c] border border-zinc-200 dark:border-white/10 text-xs leading-relaxed text-zinc-800 dark:text-zinc-200 focus:outline-none focus:border-primary resize-y"
            />
          </div>
        ))}
      </div>
    </section>
  );
};

export default memo(DecisionInputPanel);
