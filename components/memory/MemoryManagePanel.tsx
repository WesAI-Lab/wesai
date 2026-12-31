import React from 'react';
import clsx from 'clsx';
import {
  Download,
  GitMerge,
  Hash,
  Loader2,
  Plus,
  Search,
  Wand2,
  X,
} from 'lucide-react';
import type { Project } from '../../types';
import { MEMORY_TAGS, type MemoryEntry, type MemoryTag } from '../../services/memoryService';
import type { MemoryMergeProposal } from '../../utils/memoryCleanupUtils';
import AccessibleSelect from '../AccessibleSelect';
import SubViewBackHeader from '../SubViewBackHeader';
import MemoryItemRow from './MemoryItemRow';
import { MEMORY_TAG_OPTIONS } from './useMemoryViewState';

interface MemoryManagePanelProps {
  memories: MemoryEntry[];
  memoriesById: Map<string, MemoryEntry>;
  categoryTagCounts: Map<string, number>;
  contextTagCounts: Array<{ tag: string; count: number }>;
  filteredMemories: MemoryEntry[];
  resolvedProjects: Project[];
  newMemoryText: string;
  newMemoryTag: MemoryTag;
  newMemoryAutoSuggestion: { tags: string[]; matchedFolders: string[] };
  searchQuery: string;
  selectedMemoryTag: string | null;
  selectedContextTag: string | null;
  editingId: string | null;
  isSaving: boolean;
  isAutoTagging: boolean;
  isScanningCleanup: boolean;
  isApplyingCleanup: boolean;
  cleanupProposals: MemoryMergeProposal[];
  selectedProposalIds: Record<string, boolean>;
  cleanupNotice: string | null;
  onBack: () => void;
  onNewMemoryTextChange: (value: string) => void;
  onNewMemoryTagChange: (tag: MemoryTag) => void;
  onDismissDraftTag: (tag: string) => void;
  onAddSingleMemory: () => void;
  onSearchQueryChange: (value: string) => void;
  onSelectMemoryTag: (tag: string | null) => void;
  onSelectContextTag: (tag: string | null) => void;
  onToggleContextTag: (tag: string) => void;
  onAutoTagAllMemories: () => void;
  onScanDuplicates: () => void;
  onExportMemoryJson: () => void;
  onClearAll: () => void;
  onDismissNotice: () => void;
  onDismissProposals: () => void;
  onApplySelectedMerges: () => void;
  onToggleProposal: (id: string, checked: boolean) => void;
  onUpdateProposalContent: (id: string, mergedContent: string) => void;
  onStartEdit: (id: string) => void;
  onCancelEdit: () => void;
  onSaveEdit: (
    id: string,
    nextText: string,
    nextTag: MemoryTag,
    nextContextTags: string[]
  ) => void;
  onDeleteMemory: (item: MemoryEntry) => void;
}

const MemoryManagePanel: React.FC<MemoryManagePanelProps> = React.memo(
  ({
    memories,
    memoriesById,
    categoryTagCounts,
    contextTagCounts,
    filteredMemories,
    resolvedProjects,
    newMemoryText,
    newMemoryTag,
    newMemoryAutoSuggestion,
    searchQuery,
    selectedMemoryTag,
    selectedContextTag,
    editingId,
    isSaving,
    isAutoTagging,
    isScanningCleanup,
    isApplyingCleanup,
    cleanupProposals,
    selectedProposalIds,
    cleanupNotice,
    onBack,
    onNewMemoryTextChange,
    onNewMemoryTagChange,
    onDismissDraftTag,
    onAddSingleMemory,
    onSearchQueryChange,
    onSelectMemoryTag,
    onSelectContextTag,
    onToggleContextTag,
    onAutoTagAllMemories,
    onScanDuplicates,
    onExportMemoryJson,
    onClearAll,
    onDismissNotice,
    onDismissProposals,
    onApplySelectedMerges,
    onToggleProposal,
    onUpdateProposalContent,
    onStartEdit,
    onCancelEdit,
    onSaveEdit,
    onDeleteMemory,
  }) => (
    <div
      role="tabpanel"
      id="memory-panel-manage"
      aria-labelledby="memory-tab-manage"
      tabIndex={0}
      className="outline-none"
    >
      <SubViewBackHeader
        title="Saved memories"
        subtitle={`${memories.length} ${memories.length === 1 ? 'memory' : 'memories'} stored securely in your account.`}
        onBack={onBack}
      />

      {/* Add new memory */}
      <div className="rounded-xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-white/10 p-3 space-y-2.5 mb-4">
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
          <input
            type="text"
            value={newMemoryText}
            onChange={(e) => onNewMemoryTextChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && newMemoryText.trim()) onAddSingleMemory();
            }}
            placeholder="Add a fact, goal, or preference for WesAI to remember..."
            aria-label="New memory"
            className="min-w-0 flex-1 bg-transparent px-2 py-1.5 text-sm text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 focus:outline-none"
          />
          <AccessibleSelect<MemoryTag>
            value={newMemoryTag}
            onChange={onNewMemoryTagChange}
            options={MEMORY_TAG_OPTIONS}
            ariaLabel="Select memory category"
            align="right"
          />
          <button
            type="button"
            onClick={onAddSingleMemory}
            disabled={!newMemoryText.trim() || isSaving}
            className="inline-flex items-center gap-1.5 min-h-[38px] lg:min-h-[32px] px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-zinc-900 dark:bg-white text-white dark:text-[#020202] disabled:opacity-40 transition-opacity shrink-0 whitespace-nowrap"
          >
            {isSaving ? <Loader2 size={13} className="animate-spin" /> : <Plus size={14} />}
            <span>Add</span>
          </button>
        </div>
        {newMemoryAutoSuggestion.tags.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 px-2 pt-2 border-t border-zinc-100 dark:border-white/[0.06] text-[11px]">
            <span className="inline-flex items-center gap-1 text-zinc-500 dark:text-zinc-400 mr-1">
              <Wand2 size={11} className="text-accent-ink" aria-hidden="true" />
              <span>
                {newMemoryAutoSuggestion.matchedFolders.length > 0
                  ? `Auto-linked (${newMemoryAutoSuggestion.matchedFolders.join(', ')}):`
                  : 'Context #tags:'}
              </span>
            </span>
            {newMemoryAutoSuggestion.tags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => onDismissDraftTag(tag)}
                aria-label={`Remove auto tag ${tag}`}
                title={`Click to remove #${tag}`}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-primary/10 text-accent-ink font-medium hover:bg-red-500/15 hover:text-red-500 transition-colors"
              >
                <span>#{tag}</span>
                <X size={10} aria-hidden="true" />
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Search + Clear All */}
      {memories.length > 0 && (
        <div className="space-y-3 mb-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
            <div className="relative flex-1 min-w-0">
              <Search
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchQueryChange(e.target.value)}
                placeholder="Search saved memories or #tags..."
                aria-label="Search saved memories"
                className="w-full bg-white dark:bg-[#111114] border border-zinc-200 dark:border-white/10 rounded-xl pl-9 pr-8 py-2 text-sm text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 focus:outline-none focus:border-primary"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchQueryChange('')}
                  aria-label="Clear memory search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onAutoTagAllMemories}
                disabled={isAutoTagging || isScanningCleanup || isApplyingCleanup}
                title="Generate #tags from project folder templates to link memories with chats"
                className="inline-flex items-center gap-1.5 min-h-[44px] lg:min-h-0 text-xs font-medium text-zinc-700 dark:text-zinc-200 px-2.5 py-2 rounded-lg border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/[0.06] disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                {isAutoTagging ? (
                  <Loader2 size={13} className="animate-spin" aria-hidden="true" />
                ) : (
                  <Wand2 size={13} className="text-accent-ink" aria-hidden="true" />
                )}
                <span>{isAutoTagging ? 'Tagging…' : 'Auto-tag'}</span>
              </button>
              {memories.length >= 2 && (
                <button
                  type="button"
                  onClick={onScanDuplicates}
                  disabled={isScanningCleanup || isApplyingCleanup}
                  className="inline-flex items-center gap-1.5 min-h-[44px] lg:min-h-0 text-xs font-medium text-accent-ink px-2.5 py-2 rounded-lg border border-primary/25 bg-primary/5 hover:bg-primary/10 disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  {isScanningCleanup ? (
                    <Loader2 size={13} className="animate-spin" aria-hidden="true" />
                  ) : (
                    <GitMerge size={13} aria-hidden="true" />
                  )}
                  <span>{isScanningCleanup ? 'Scanning…' : 'Merge duplicates'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onExportMemoryJson}
                className="inline-flex items-center gap-1.5 min-h-[44px] lg:min-h-0 text-xs font-medium text-zinc-700 dark:text-zinc-200 px-2.5 py-2 rounded-lg border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap"
              >
                <Download size={13} aria-hidden="true" />
                <span>Export</span>
              </button>
              <button
                type="button"
                onClick={onClearAll}
                className="min-h-[44px] lg:min-h-0 text-xs font-medium text-red-500 hover:text-red-400 px-2.5 py-2 rounded-lg hover:bg-red-500/10 transition-colors shrink-0 whitespace-nowrap"
              >
                Delete all
              </button>
            </div>
          </div>

          {/* Category Filter Row */}
          <div
            className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1"
            role="group"
            aria-label="Filter memories by category"
          >
            <button
              type="button"
              onClick={() => {
                onSelectMemoryTag(null);
                onSelectContextTag(null);
              }}
              className={clsx(
                'px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors border',
                selectedMemoryTag === null && selectedContextTag === null
                  ? 'bg-zinc-900 dark:bg-white text-white dark:text-[#020202] border-transparent'
                  : 'text-zinc-600 dark:text-zinc-400 bg-white dark:bg-white/5 border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/10'
              )}
            >
              All ({memories.length})
            </button>
            {MEMORY_TAGS.map((t) => {
              const count = categoryTagCounts.get(t.toLowerCase()) ?? 0;
              const isSelected = selectedMemoryTag?.toLowerCase() === t.toLowerCase();
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => onSelectMemoryTag(isSelected ? null : t)}
                  className={clsx(
                    'px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors border',
                    isSelected
                      ? 'bg-accent-solid border-transparent'
                      : 'text-zinc-600 dark:text-zinc-400 bg-white dark:bg-white/5 border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/10'
                  )}
                >
                  {t} ({count})
                </button>
              );
            })}
          </div>

          {/* Folder-Template Context #Tag Filter Row */}
          {contextTagCounts.length > 0 && (
            <div
              className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1"
              role="group"
              aria-label="Filter memories by folder context tag"
            >
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-500 dark:text-zinc-400 shrink-0 pr-1">
                <Hash size={11} aria-hidden="true" />
                <span>Context links:</span>
              </span>
              {contextTagCounts.slice(0, 12).map(({ tag, count }) => {
                const isSelected = selectedContextTag === tag;
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => onSelectContextTag(isSelected ? null : tag)}
                    className={clsx(
                      'inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors border',
                      isSelected
                        ? 'bg-primary/20 border-primary/50 text-accent-ink'
                        : 'text-zinc-600 dark:text-zinc-300 bg-white dark:bg-white/[0.04] border-zinc-200 dark:border-white/10 hover:border-primary/40 hover:text-accent-ink'
                    )}
                  >
                    <span>#{tag}</span>
                    <span className="text-[10px] font-mono tabular-nums opacity-70">{count}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {cleanupNotice && cleanupProposals.length === 0 && (
        <div
          role="status"
          aria-live="polite"
          className="mb-4 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] px-4 py-3 flex items-center justify-between gap-3 text-xs text-zinc-600 dark:text-zinc-300"
        >
          <span>{cleanupNotice}</span>
          <button
            type="button"
            onClick={onDismissNotice}
            aria-label="Dismiss notice"
            className="text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {cleanupProposals.length > 0 && (
        <div className="mb-5 rounded-xl border border-primary/30 bg-white dark:bg-[#111114] p-4 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-zinc-200/70 dark:border-white/[0.06]">
            <div>
              <h3 className="text-sm font-semibold text-zinc-950 dark:text-white flex items-center gap-1.5">
                <GitMerge size={14} className="text-accent-ink" aria-hidden="true" />
                <span>Review suggested merges ({cleanupProposals.length})</span>
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                Select the overlapping groups you want to consolidate into one crisp fact.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onDismissProposals}
                disabled={isApplyingCleanup}
                className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors"
              >
                Dismiss
              </button>
              <button
                type="button"
                onClick={onApplySelectedMerges}
                disabled={
                  isApplyingCleanup || !cleanupProposals.some((p) => selectedProposalIds[p.id])
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-accent-solid hover:opacity-90 disabled:opacity-40 transition-opacity whitespace-nowrap"
              >
                {isApplyingCleanup && (
                  <Loader2 size={12} className="animate-spin" aria-hidden="true" />
                )}
                <span>Apply selected</span>
              </button>
            </div>
          </div>

          <div className="space-y-3">
            {cleanupProposals.map((proposal) => {
              const checked = Boolean(selectedProposalIds[proposal.id]);
              const sourceItems = proposal.sourceIds
                .map((id) => memoriesById.get(id))
                .filter((m): m is MemoryEntry => Boolean(m));

              return (
                <div
                  key={proposal.id}
                  className={clsx(
                    'rounded-lg border p-3 space-y-2 transition-colors',
                    checked
                      ? 'border-primary/40 bg-zinc-50/70 dark:bg-white/[0.03]'
                      : 'border-zinc-200 dark:border-white/10 opacity-65'
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <label className="flex items-center gap-2 cursor-pointer text-xs font-medium text-zinc-700 dark:text-zinc-200">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => onToggleProposal(proposal.id, e.target.checked)}
                        className="rounded border-zinc-300 dark:border-zinc-600 text-primary focus:ring-primary"
                      />
                      <span>{proposal.reason}</span>
                      <span className="text-zinc-400 font-normal tabular-nums">
                        · {sourceItems.length} entries → 1
                      </span>
                    </label>
                  </div>

                  <input
                    type="text"
                    value={proposal.mergedContent}
                    onChange={(e) => onUpdateProposalContent(proposal.id, e.target.value)}
                    aria-label={`Merged fact for ${proposal.reason}`}
                    maxLength={2000}
                    className="w-full rounded-lg bg-white dark:bg-[#09090b] border border-zinc-200 dark:border-white/10 px-3 py-1.5 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-primary"
                  />

                  <ul className="space-y-1 pl-2 text-xs text-zinc-500 dark:text-zinc-400">
                    {sourceItems.map((src) => (
                      <li key={src.id} className="flex items-start gap-1.5">
                        <span aria-hidden="true" className="text-zinc-400 select-none">
                          −
                        </span>
                        <span className="line-through decoration-zinc-400/70">{src.content}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Memories List */}
      <span role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {searchQuery.trim()
          ? `${filteredMemories.length} ${filteredMemories.length === 1 ? 'memory matches' : 'memories match'} ${searchQuery.trim()}`
          : ''}
      </span>
      {filteredMemories.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-300 dark:border-white/15 py-14 px-6 text-center">
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            {memories.length === 0
              ? 'No memories saved yet. Add one above or import context from another AI.'
              : 'No memories match your search.'}
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredMemories.map((item) => (
            <MemoryItemRow
              key={item.id}
              item={item}
              isEditing={editingId === item.id}
              selectedContextTag={selectedContextTag}
              resolvedProjects={resolvedProjects}
              onStartEdit={onStartEdit}
              onCancelEdit={onCancelEdit}
              onSaveEdit={onSaveEdit}
              onDelete={onDeleteMemory}
              onToggleContextTag={onToggleContextTag}
            />
          ))}
        </div>
      )}
    </div>
  )
);

MemoryManagePanel.displayName = 'MemoryManagePanel';

export default MemoryManagePanel;
