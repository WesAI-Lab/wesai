import React from 'react';
import clsx from 'clsx';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Brain,
  ClipboardList,
  ChevronRight,
  Sparkles,
  Download,
  Copy,
  Check,
  Pencil,
  Upload,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import type { MemorySubView } from './useMemoryViewState';

// Hoisted at module level so ReactMarkdown never remounts component subtrees across renders.
const SUMMARY_MARKDOWN_COMPONENTS: Components = {
  h1: ({ children }) => (
    <h4 className="text-sm font-semibold text-zinc-950 dark:text-white pt-2 first:pt-0">
      {children}
    </h4>
  ),
  h2: ({ children }) => (
    <h4 className="text-sm font-semibold text-zinc-950 dark:text-white pt-2 first:pt-0">
      {children}
    </h4>
  ),
  h3: ({ children }) => (
    <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 pt-2.5 first:pt-0">
      {children}
    </h4>
  ),
  p: ({ children }) => (
    <p className="text-sm text-zinc-700 dark:text-zinc-200 leading-relaxed">{children}</p>
  ),
  ul: ({ children }) => (
    <ul className="list-disc pl-5 space-y-1.5 text-sm text-zinc-700 dark:text-zinc-300 marker:text-primary">
      {children}
    </ul>
  ),
  ol: ({ children }) => (
    <ol className="list-decimal pl-5 space-y-1.5 text-sm text-zinc-700 dark:text-zinc-300 marker:text-primary">
      {children}
    </ol>
  ),
  li: ({ children }) => <li className="leading-relaxed">{children}</li>,
  strong: ({ children }) => (
    <strong className="font-semibold text-zinc-950 dark:text-white">{children}</strong>
  ),
};

interface MemoryHubPanelProps {
  memoryCount: number;
  enabled: boolean;
  autoExtract: boolean;
  summary: string;
  customInstruction: string;
  isLoading: boolean;
  isSummarizing: boolean;
  isEditingSummary: boolean;
  summaryDraft: string;
  isSavingSummary: boolean;
  summaryCopied: boolean;
  onNavigate: (view: MemorySubView) => void;
  onToggleEnabled: () => void;
  onToggleAutoExtract: () => void;
  onCopyMemoryNotes: () => void;
  onExportMemoryJson: () => void;
  onCopySummary: () => void;
  onStartEditSummary: () => void;
  onCancelEditSummary: () => void;
  onSaveSummaryEdit: () => void;
  onSummaryDraftChange: (value: string) => void;
  onGenerateSummary: () => void;
}

const MemoryHubPanel: React.FC<MemoryHubPanelProps> = React.memo(
  ({
    memoryCount,
    enabled,
    autoExtract,
    summary,
    customInstruction,
    isLoading,
    isSummarizing,
    isEditingSummary,
    summaryDraft,
    isSavingSummary,
    summaryCopied,
    onNavigate,
    onToggleEnabled,
    onToggleAutoExtract,
    onCopyMemoryNotes,
    onExportMemoryJson,
    onCopySummary,
    onStartEditSummary,
    onCancelEditSummary,
    onSaveSummaryEdit,
    onSummaryDraftChange,
    onGenerateSummary,
  }) => {
    const nothingToExport = memoryCount === 0 && !summary.trim() && !customInstruction.trim();

    return (
      <div
        role="tabpanel"
        id="memory-panel-hub"
        aria-labelledby="memory-tab-hub"
        tabIndex={0}
        className="outline-none"
      >
        <section className="space-y-3.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 px-1">
            Your data &amp; preferences
          </h2>

          {/* Memory Toggle Card */}
          <div className="rounded-xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-white/10 p-4 sm:p-5">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-2 min-w-0">
                <Brain size={20} className="text-zinc-700 dark:text-zinc-300" />
                <div>
                  <h3 className="text-[15px] font-semibold text-zinc-900 dark:text-white">
                    Memory
                  </h3>
                  <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-0.5 leading-relaxed">
                    WesAI uses your saved facts, preferences, and imported context to understand more about you.
                  </p>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2.5 text-sm">
                    <button
                      type="button"
                      onClick={() => onNavigate('manage')}
                      className="font-medium text-zinc-900 dark:text-[#f3f4f7] underline decoration-dotted underline-offset-4 hover:text-accent-ink transition-colors"
                    >
                      Manage and delete ({memoryCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate('import')}
                      className="font-medium text-zinc-900 dark:text-[#f3f4f7] underline decoration-dotted underline-offset-4 hover:text-accent transition-colors"
                    >
                      Import memory
                    </button>
                  </div>
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={enabled}
                aria-label="Toggle memory"
                onClick={onToggleEnabled}
                className={clsx(
                  'relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200',
                  enabled ? 'bg-accent-gradient' : 'bg-zinc-300 dark:bg-zinc-700'
                )}
              >
                <span
                  className={clsx(
                    'pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow transition duration-200',
                    enabled ? 'translate-x-5' : 'translate-x-0'
                  )}
                />
              </button>
            </div>

            <div className="mt-4 pt-4 border-t border-zinc-200/70 dark:border-white/[0.06] flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
                  Suggest memories from chats
                </div>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Offer 1-click memory cards when a chat reveals new preferences or project details
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={autoExtract}
                aria-label="Toggle post-chat memory suggestions"
                onClick={onToggleAutoExtract}
                disabled={!enabled}
                className={clsx(
                  'relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 disabled:opacity-40 disabled:cursor-not-allowed',
                  autoExtract && enabled ? 'bg-accent-solid' : 'bg-zinc-300 dark:bg-zinc-700'
                )}
              >
                <span
                  className={clsx(
                    'pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition duration-200',
                    autoExtract && enabled ? 'translate-x-5' : 'translate-x-0'
                  )}
                />
              </button>
            </div>
          </div>

          {/* Import Memory & Chats Card */}
          <button
            type="button"
            onClick={() => onNavigate('import')}
            className="w-full text-left rounded-xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-white/10 p-4 sm:p-5 hover:border-zinc-300 dark:hover:border-white/20 transition-colors flex items-center justify-between gap-4 group"
          >
            <div className="space-y-2 min-w-0">
              <Upload size={20} className="text-zinc-700 dark:text-zinc-300" aria-hidden="true" />
              <div>
                <h3 className="text-[15px] font-semibold text-zinc-900 dark:text-white">
                  Import memory &amp; chats
                </h3>
                <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-0.5 leading-relaxed">
                  Bring over context from ChatGPT, Claude, Gemini, or upload exported .json chats &amp; memories
                </p>
              </div>
            </div>
            <ChevronRight
              size={18}
              aria-hidden="true"
              className="text-zinc-400 group-hover:translate-x-0.5 transition-transform shrink-0"
            />
          </button>

          {/* Export Memory Card */}
          <div className="rounded-xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-white/10 p-4 sm:p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-2 min-w-0">
                <Download size={20} className="text-zinc-700 dark:text-zinc-300" aria-hidden="true" />
                <div>
                  <h3 className="text-[15px] font-semibold text-zinc-900 dark:text-white">
                    Export memory (WesAI format)
                  </h3>
                  <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-0.5 leading-relaxed">
                    Download your saved memories, summary, and instructions as a portable <code>.json</code> file you can back up or re-import anytime.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onCopyMemoryNotes}
                  disabled={nothingToExport}
                  className="inline-flex items-center gap-1.5 min-h-[44px] lg:min-h-0 px-3 py-2 rounded-lg text-xs font-medium text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/[0.06] disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
                >
                  <Copy size={13} aria-hidden="true" />
                  <span>Copy notes</span>
                </button>
                <button
                  type="button"
                  onClick={onExportMemoryJson}
                  disabled={nothingToExport}
                  className="inline-flex items-center gap-1.5 min-h-[44px] lg:min-h-0 px-3.5 py-2 rounded-lg text-xs font-semibold bg-zinc-900 dark:bg-white text-white dark:text-[#020202] hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition-opacity whitespace-nowrap"
                >
                  <Download size={13} aria-hidden="true" />
                  <span>Export .json</span>
                </button>
              </div>
            </div>
          </div>

          {/* Instructions for WesAI Card */}
          <button
            type="button"
            onClick={() => onNavigate('instructions')}
            className="w-full text-left rounded-xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-white/10 p-4 sm:p-5 hover:border-zinc-300 dark:hover:border-white/20 transition-colors flex items-center justify-between gap-4 group"
          >
            <div className="space-y-2 min-w-0">
              <ClipboardList size={20} className="text-zinc-700 dark:text-zinc-300" />
              <div>
                <h3 className="text-[15px] font-semibold text-zinc-900 dark:text-white">
                  Instructions for WesAI
                </h3>
                <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-0.5 leading-relaxed">
                  {customInstruction.trim()
                    ? 'Custom instructions active — tap to edit'
                    : 'Customize WesAI’s responses, like “Use bullet points for long paragraphs”'}
                </p>
              </div>
            </div>
            <ChevronRight
              size={18}
              className="text-zinc-400 group-hover:translate-x-0.5 transition-transform shrink-0"
            />
          </button>
        </section>

        {/* About You / Memory Summary */}
        <section className="mt-9 space-y-3.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 px-1">
            About you
          </h2>

          <div className="rounded-xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-white/10 p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200/70 dark:border-white/[0.06] pb-3.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <Sparkles size={18} className="text-accent-ink shrink-0" aria-hidden="true" />
                <div>
                  <h3 className="text-[15px] font-semibold text-zinc-900 dark:text-white leading-tight">
                    Memory summary
                  </h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                    Synthesized profile built from your saved memories and preferences
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                {summary && !isEditingSummary && (
                  <>
                    <button
                      type="button"
                      onClick={onCopySummary}
                      className="inline-flex items-center gap-1.5 min-h-[44px] lg:min-h-0 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors"
                      aria-label="Copy memory summary"
                    >
                      {summaryCopied ? (
                        <Check size={13} className="text-emerald-500" aria-hidden="true" />
                      ) : (
                        <Copy size={13} aria-hidden="true" />
                      )}
                      <span>{summaryCopied ? 'Copied' : 'Copy'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={onStartEditSummary}
                      className="inline-flex items-center gap-1.5 min-h-[44px] lg:min-h-0 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors"
                      aria-label="Edit memory summary"
                    >
                      <Pencil size={13} aria-hidden="true" />
                      <span>Edit</span>
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={onGenerateSummary}
                  disabled={isSummarizing || memoryCount === 0}
                  className="inline-flex items-center gap-1.5 min-h-[44px] lg:min-h-0 px-3 py-1.5 rounded-lg text-xs font-semibold bg-zinc-900 dark:bg-white text-white dark:text-[#020202] hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition-opacity"
                >
                  {isSummarizing ? (
                    <Loader2 size={13} className="animate-spin" aria-hidden="true" />
                  ) : (
                    <RefreshCw size={13} aria-hidden="true" />
                  )}
                  <span>
                    {isSummarizing ? 'Synthesizing…' : summary ? 'Refresh' : 'Generate'}
                  </span>
                </button>
              </div>
            </div>

            {isLoading ? (
              <p role="status" aria-live="polite" className="text-sm text-zinc-400">
                Syncing your memories...
              </p>
            ) : isEditingSummary ? (
              <div className="space-y-3">
                <textarea
                  value={summaryDraft}
                  onChange={(e) => onSummaryDraftChange(e.target.value)}
                  rows={8}
                  maxLength={4000}
                  aria-label="Edit memory summary"
                  placeholder="Write or refine your personal summary..."
                  className="w-full rounded-xl bg-zinc-50 dark:bg-[#09090b] border border-zinc-200 dark:border-white/10 p-3 text-sm text-zinc-900 dark:text-zinc-100 leading-relaxed focus:outline-none focus:border-primary custom-scrollbar"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-mono text-zinc-400 tabular-nums">
                    {summaryDraft.length} / 4000
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={onCancelEditSummary}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={onSaveSummaryEdit}
                      disabled={isSavingSummary}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-accent-solid hover:opacity-90 disabled:opacity-50 transition-opacity"
                    >
                      {isSavingSummary && (
                        <Loader2 size={12} className="animate-spin" aria-hidden="true" />
                      )}
                      <span>Save summary</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : summary ? (
              <div className="text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed space-y-3">
                <ReactMarkdown
                  remarkPlugins={[remarkGfm]}
                  components={SUMMARY_MARKDOWN_COMPONENTS}
                >
                  {summary}
                </ReactMarkdown>
              </div>
            ) : (
              <p className="text-sm text-zinc-500 dark:text-zinc-400 leading-relaxed">
                {memoryCount === 0
                  ? 'Add or import a few memories to generate a personal profile summary.'
                  : `Tap Generate to synthesize an organized profile from your ${memoryCount} saved ${memoryCount === 1 ? 'memory' : 'memories'}.`}
              </p>
            )}
          </div>
        </section>
      </div>
    );
  }
);

MemoryHubPanel.displayName = 'MemoryHubPanel';

export default MemoryHubPanel;
