import React, { useState, useEffect, useMemo } from 'react';
import clsx from 'clsx';
import { Pencil, Trash2, Wand2, X } from 'lucide-react';
import type { Project } from '../../types';
import type { MemoryEntry, MemoryTag } from '../../services/memoryService';
import { HoverActionGroup, HoverIconButton } from '../HoverActions';
import AccessibleSelect from '../AccessibleSelect';
import { generateMemoryTemplateTags } from '../../utils/templateAutoTagUtils';
import { MAX_SESSION_TAGS, normalizeSessionTags, normalizeTag } from '../../utils/sessionUtils';
import { MEMORY_TAG_OPTIONS } from './useMemoryViewState';

interface MemoryItemRowProps {
  item: MemoryEntry;
  isEditing: boolean;
  selectedContextTag: string | null;
  resolvedProjects: Project[];
  onStartEdit: (id: string) => void;
  onCancelEdit: () => void;
  onSaveEdit: (
    id: string,
    nextText: string,
    nextTag: MemoryTag,
    nextContextTags: string[]
  ) => void;
  onDelete: (item: MemoryEntry) => void;
  onToggleContextTag: (tag: string) => void;
}

const MemoryItemRow: React.FC<MemoryItemRowProps> = React.memo(
  ({
    item,
    isEditing,
    selectedContextTag,
    resolvedProjects,
    onStartEdit,
    onCancelEdit,
    onSaveEdit,
    onDelete,
    onToggleContextTag,
  }) => {
    const [editingText, setEditingText] = useState(item.content);
    const [editingTag, setEditingTag] = useState<MemoryTag>(item.tag || 'Context');
    const [editingContextTags, setEditingContextTags] = useState<string[]>(() =>
      normalizeSessionTags(item.contextTags)
    );
    const [editingTagInput, setEditingTagInput] = useState('');

    useEffect(() => {
      if (isEditing) {
        setEditingText(item.content);
        setEditingTag(item.tag || 'Context');
        setEditingContextTags(normalizeSessionTags(item.contextTags));
        setEditingTagInput('');
      }
    }, [isEditing, item.content, item.tag, item.contextTags]);

    const normalizedContextTags = useMemo(
      () => normalizeSessionTags(item.contextTags),
      [item.contextTags]
    );

    if (isEditing) {
      return (
        <div className="rounded-xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-white/10 p-4 flex items-start gap-3 group">
          <div className="flex-1 space-y-2.5">
            <textarea
              value={editingText}
              onChange={(e) => setEditingText(e.target.value)}
              rows={2}
              aria-label="Edit memory"
              className="w-full rounded-lg bg-zinc-50 dark:bg-black/40 border border-zinc-200 dark:border-white/10 p-2 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-primary"
            />

            {/* Edit Context Tags */}
            <div className="flex flex-wrap items-center gap-1.5">
              {editingContextTags.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-primary/10 text-accent-ink text-[11px] font-medium"
                >
                  <span>#{tag}</span>
                  <button
                    type="button"
                    onClick={() => setEditingContextTags((prev) => prev.filter((t) => t !== tag))}
                    aria-label={`Remove context tag ${tag}`}
                    className="hover:text-red-500 transition-colors"
                  >
                    <X size={10} />
                  </button>
                </span>
              ))}
              {editingContextTags.length < MAX_SESSION_TAGS && (
                <div className="inline-flex items-center gap-1">
                  <input
                    type="text"
                    value={editingTagInput}
                    onChange={(e) => setEditingTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        const clean = normalizeTag(editingTagInput);
                        if (clean && !editingContextTags.includes(clean)) {
                          setEditingContextTags((prev) =>
                            [...prev, clean].slice(0, MAX_SESSION_TAGS)
                          );
                        }
                        setEditingTagInput('');
                      }
                    }}
                    placeholder="+ #tag"
                    aria-label="Add context tag"
                    maxLength={24}
                    className="w-24 px-2 py-0.5 rounded-md bg-zinc-50 dark:bg-black/40 border border-zinc-200 dark:border-white/10 text-[11px] text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-primary"
                  />
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  const generated = generateMemoryTemplateTags(
                    editingText,
                    resolvedProjects,
                    editingContextTags
                  );
                  setEditingContextTags(generated.tags);
                }}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium text-zinc-600 dark:text-zinc-300 border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap"
              >
                <Wand2 size={11} className="text-accent-ink" aria-hidden="true" />
                <span>Auto-tag</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <AccessibleSelect<MemoryTag>
                value={editingTag}
                onChange={setEditingTag}
                options={MEMORY_TAG_OPTIONS}
                ariaLabel="Edit memory category"
                align="left"
              />
              <button
                type="button"
                onClick={() => onSaveEdit(item.id, editingText, editingTag, editingContextTags)}
                className="min-h-[38px] lg:min-h-[32px] px-3 py-1.5 rounded-lg text-xs font-semibold bg-accent-solid hover:opacity-90 transition-opacity whitespace-nowrap"
              >
                Save
              </button>
              <button
                type="button"
                onClick={onCancelEdit}
                className="min-h-[38px] lg:min-h-[32px] px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 whitespace-nowrap"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="rounded-xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-white/10 p-4 flex items-start gap-3 group">
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold bg-primary/10 text-accent-ink">
              {item.tag}
            </span>
            <span className="text-[10px] font-medium text-zinc-400 uppercase tracking-wider">
              {item.source}
            </span>
            {normalizedContextTags.map((cTag) => {
              const isActiveFilter = selectedContextTag === cTag;
              return (
                <button
                  key={cTag}
                  type="button"
                  onClick={() => onToggleContextTag(cTag)}
                  aria-label={`Filter memories by #${cTag}`}
                  className={clsx(
                    'text-[11px] font-medium transition-colors rounded px-1 -mx-0.5',
                    isActiveFilter
                      ? 'text-accent-ink bg-primary/15'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-accent-ink'
                  )}
                >
                  #{cTag}
                </button>
              );
            })}
          </div>
          <p className="text-sm text-zinc-800 dark:text-zinc-200 leading-relaxed whitespace-pre-wrap">
            {item.content}
          </p>
        </div>
        <HoverActionGroup reveal="hover" className="gap-1">
          <HoverIconButton
            size="sm"
            tone="neutral"
            tooltip="Edit memory"
            tooltipSide="top"
            onClick={() => onStartEdit(item.id)}
            aria-label="Edit memory"
            className="min-h-[40px] min-w-[40px] lg:min-h-0 lg:min-w-0"
          >
            <Pencil size={14} />
          </HoverIconButton>
          <HoverIconButton
            size="sm"
            tone="danger"
            tooltip="Delete memory"
            tooltipSide="top"
            onClick={() => onDelete(item)}
            aria-label="Delete memory"
            className="min-h-[40px] min-w-[40px] lg:min-h-0 lg:min-w-0"
          >
            <Trash2 size={14} />
          </HoverIconButton>
        </HoverActionGroup>
      </div>
    );
  }
);

MemoryItemRow.displayName = 'MemoryItemRow';

export default MemoryItemRow;
