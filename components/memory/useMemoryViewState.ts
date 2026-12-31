import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import type { Project, Session } from '../../types';
import {
  MemoryEntry,
  MEMORY_TAGS,
  MemoryTag,
  IMPORT_MEMORY_PROMPT,
  getCachedMemories,
  getCachedMemoryEnabled,
  getCachedAutoExtractEnabled,
  getCachedMemorySummary,
  loadMemoryState,
  setMemoryEnabled as persistMemoryEnabled,
  setAutoExtractEnabled as persistAutoExtractEnabled,
  addMemory,
  addMemoriesBulk,
  updateMemory,
  deleteMemory,
  clearAllMemories,
  parseImportedMemories,
  generateMemorySummary,
  saveMemorySummary,
  proposeMemoryCleanup,
  applyMemoryCleanupBatch,
  autoTagMemoriesBatch,
} from '../../services/memoryService';
import type { MemoryMergeProposal } from '../../utils/memoryCleanupUtils';
import { saveCustomInstructionToCloud } from '../../services/authService';
import { saveSession } from '../../services/storageService';
import { getCachedProjects } from '../../services/projectService';
import { useToast } from '../../contexts/ToastContext';
import { useConfirm } from '../../contexts/ConfirmationContext';
import {
  buildWesAiMemoryExport,
  downloadWesAiMemoryExport,
  formatMemoriesAsBullets,
  parseWesAiMemoryExportJson,
} from '../../utils/memoryExportUtils';
import { generateMemoryTemplateTags } from '../../utils/templateAutoTagUtils';
import { normalizeSessionTags, normalizeTag } from '../../utils/sessionUtils';
import {
  shouldConfirmClearInstruction,
  truncateConfirmationLabel,
} from '../../utils/confirmationUtils';
import { parseChatExportJson } from '../../utils/chatExportParser';
import type { AccessibleSelectOption } from '../AccessibleSelect';

export type MemorySubView = 'hub' | 'manage' | 'import' | 'instructions';

export const MEMORY_TAG_OPTIONS: readonly AccessibleSelectOption<MemoryTag>[] = MEMORY_TAGS.map(
  (tag) => ({
    value: tag,
    label: tag,
  })
);

interface UseMemoryViewStateParams {
  userId?: string;
  userName?: string;
  projects?: Project[];
  onSessionsImported?: (sessions: Session[]) => void;
}

export function useMemoryViewState({
  userId,
  userName,
  projects,
  onSessionsImported,
}: UseMemoryViewStateParams) {
  const { addToast } = useToast();
  const confirm = useConfirm();

  const resolvedProjects = useMemo(
    () => (projects && projects.length > 0 ? projects : getCachedProjects(userId)),
    [projects, userId]
  );

  const [subView, setSubView] = useState<MemorySubView>('hub');
  const [memories, setMemories] = useState<MemoryEntry[]>(() => getCachedMemories(userId));
  const [enabled, setEnabled] = useState<boolean>(() => getCachedMemoryEnabled(userId));
  const [autoExtract, setAutoExtract] = useState<boolean>(() => getCachedAutoExtractEnabled(userId));
  const [summary, setSummary] = useState<string>(() => getCachedMemorySummary(userId));
  const [isLoading, setIsLoading] = useState(true);
  const [isSummarizing, setIsSummarizing] = useState(false);
  const [isEditingSummary, setIsEditingSummary] = useState(false);
  const [summaryDraft, setSummaryDraft] = useState('');
  const [isSavingSummary, setIsSavingSummary] = useState(false);
  const [summaryCopied, setSummaryCopied] = useState(false);

  // Manage memories state
  const [newMemoryText, setNewMemoryText] = useState('');
  const [newMemoryTag, setNewMemoryTag] = useState<MemoryTag>('Context');
  const [dismissedDraftTags, setDismissedDraftTags] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedMemoryTag, setSelectedMemoryTag] = useState<string | null>(null);
  const [selectedContextTag, setSelectedContextTag] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isAutoTagging, setIsAutoTagging] = useState(false);

  // Smart duplicate merge state
  const [isScanningCleanup, setIsScanningCleanup] = useState(false);
  const [isApplyingCleanup, setIsApplyingCleanup] = useState(false);
  const [cleanupProposals, setCleanupProposals] = useState<MemoryMergeProposal[]>([]);
  const [selectedProposalIds, setSelectedProposalIds] = useState<Record<string, boolean>>({});
  const [cleanupNotice, setCleanupNotice] = useState<string | null>(null);

  // Import state
  const [promptCopied, setPromptCopied] = useState(false);
  const [importText, setImportText] = useState('');
  const [isImporting, setIsImporting] = useState(false);
  const [isImportingChats, setIsImportingChats] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Instructions state
  const [customInstruction, setCustomInstruction] = useState(() =>
    typeof window !== 'undefined' ? localStorage.getItem('wesai_custom_instruction') || '' : ''
  );
  const [isInstructionSaving, setIsInstructionSaving] = useState(false);

  useEffect(() => {
    let active = true;
    const hydrate = async () => {
      try {
        const state = await loadMemoryState();
        if (!active) return;
        setMemories(state.memories);
        setEnabled(state.enabled);
        setSummary(state.summary);
      } catch (err) {
        console.warn('Could not sync memory state:', err);
      } finally {
        if (active) setIsLoading(false);
      }
    };
    void hydrate();
    return () => {
      active = false;
    };
  }, [userId]);

  const memoriesById = useMemo(() => {
    const map = new Map<string, MemoryEntry>();
    for (const m of memories) {
      map.set(m.id, m);
    }
    return map;
  }, [memories]);

  const categoryTagCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const m of memories) {
      const key = m.tag.toLowerCase();
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
  }, [memories]);

  const contextTagCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const m of memories) {
      for (const raw of normalizeSessionTags(m.contextTags)) {
        counts.set(raw, (counts.get(raw) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
  }, [memories]);

  const newMemoryAutoSuggestion = useMemo(() => {
    if (newMemoryText.trim().length < 3) {
      return { tags: [] as string[], matchedFolders: [] as string[] };
    }
    const generated = generateMemoryTemplateTags(newMemoryText, resolvedProjects);
    const dismissed = new Set(dismissedDraftTags);
    return {
      tags: generated.tags.filter((t) => !dismissed.has(t)),
      matchedFolders: generated.matchedFolders,
    };
  }, [newMemoryText, resolvedProjects, dismissedDraftTags]);

  const filteredMemories = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const qTag = q.startsWith('#') ? normalizeTag(q) : q;
    const selectedTagLower = selectedMemoryTag?.toLowerCase() ?? null;
    return memories.filter((m) => {
      const cTags = normalizeSessionTags(m.contextTags);
      const matchesQ =
        !q ||
        m.content.toLowerCase().includes(q) ||
        m.tag.toLowerCase().includes(q) ||
        (qTag.length > 0 && cTags.some((t) => t.includes(qTag)));
      const matchesTag = !selectedTagLower || m.tag.toLowerCase() === selectedTagLower;
      const matchesContextTag = !selectedContextTag || cTags.includes(selectedContextTag);
      return matchesQ && matchesTag && matchesContextTag;
    });
  }, [memories, searchQuery, selectedMemoryTag, selectedContextTag]);

  const handleToggleEnabled = useCallback(async () => {
    const next = !enabled;
    setEnabled(next);
    try {
      await persistMemoryEnabled(next);
      addToast(next ? 'Memory enabled' : 'Memory paused', 'success');
    } catch {
      setEnabled(!next);
      addToast('Could not update memory setting', 'error');
    }
  }, [enabled, addToast]);

  const handleToggleAutoExtract = useCallback(() => {
    const next = !autoExtract;
    setAutoExtract(next);
    persistAutoExtractEnabled(next);
    addToast(
      next ? 'Post-chat memory suggestions enabled' : 'Post-chat memory suggestions paused',
      'success'
    );
  }, [autoExtract, addToast]);

  const handleGenerateSummary = useCallback(async () => {
    if (memories.length === 0) {
      addToast('Add or import a memory first', 'info');
      return;
    }
    setIsSummarizing(true);
    try {
      const nextSummary = await generateMemorySummary(memories, userName, {
        customInstruction,
        previousSummary: summary,
      });
      setSummary(nextSummary);
      setIsEditingSummary(false);
      setSummaryDraft(nextSummary);
      addToast('Memory summary updated', 'success');
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Failed to update summary', 'error');
    } finally {
      setIsSummarizing(false);
    }
  }, [memories, userName, customInstruction, summary, addToast]);

  const handleStartEditSummary = useCallback(() => {
    setSummaryDraft(summary);
    setIsEditingSummary(true);
  }, [summary]);

  const handleCancelEditSummary = useCallback(() => {
    setIsEditingSummary(false);
    setSummaryDraft(summary);
  }, [summary]);

  const handleSaveSummaryEdit = useCallback(async () => {
    if (isSavingSummary) return;
    setIsSavingSummary(true);
    try {
      const saved = await saveMemorySummary(summaryDraft);
      setSummary(saved);
      setSummaryDraft(saved);
      setIsEditingSummary(false);
      addToast(saved ? 'Memory summary saved' : 'Memory summary cleared', 'success');
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Failed to save summary', 'error');
    } finally {
      setIsSavingSummary(false);
    }
  }, [isSavingSummary, summaryDraft, addToast]);

  const handleCopySummary = useCallback(async () => {
    if (!summary.trim()) return;
    try {
      await navigator.clipboard.writeText(summary);
      setSummaryCopied(true);
      addToast('Memory summary copied', 'success');
      setTimeout(() => setSummaryCopied(false), 1800);
    } catch {
      addToast('Could not copy memory summary', 'error');
    }
  }, [summary, addToast]);

  const handleAddSingleMemory = useCallback(async () => {
    const text = newMemoryText.trim();
    if (!text) return;
    setIsSaving(true);
    try {
      const created = await addMemory(text, 'manual', newMemoryTag, newMemoryAutoSuggestion.tags);
      setMemories((prev) => [created, ...prev]);
      setNewMemoryText('');
      setDismissedDraftTags([]);
      addToast('Memory saved', 'success');
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Could not save memory', 'error');
    } finally {
      setIsSaving(false);
    }
  }, [newMemoryText, newMemoryTag, newMemoryAutoSuggestion.tags, addToast]);

  const handleStartEdit = useCallback((id: string) => {
    setEditingId(id);
  }, []);

  const handleCancelEdit = useCallback(() => {
    setEditingId(null);
  }, []);

  const handleSaveEdit = useCallback(
    async (id: string, nextText: string, nextTag: MemoryTag, nextContextTags: string[]) => {
      const text = nextText.trim();
      if (!text) return;
      try {
        const savedContextTags = await updateMemory(id, text, nextTag, nextContextTags);
        setMemories((prev) =>
          prev.map((m) =>
            m.id === id
              ? {
                  ...m,
                  content: text,
                  tag: nextTag,
                  contextTags: savedContextTags,
                  updatedAt: Date.now(),
                }
              : m
          )
        );
        setEditingId(null);
        addToast('Memory updated', 'success');
      } catch {
        addToast('Could not update memory', 'error');
      }
    },
    [addToast]
  );

  const handleToggleContextTag = useCallback((tag: string) => {
    setSelectedContextTag((prev) => (prev === tag ? null : tag));
  }, []);

  const handleAutoTagAllMemories = useCallback(async () => {
    if (memories.length === 0 || isAutoTagging) return;
    setIsAutoTagging(true);
    try {
      const res = await autoTagMemoriesBatch(resolvedProjects);
      setMemories(res.memories);
      if (res.updatedCount === 0) {
        addToast('All memories already have matching folder-template tags', 'info');
      } else {
        addToast(
          `Added ${res.tagsAdded} connection ${res.tagsAdded === 1 ? 'tag' : 'tags'} across ${res.updatedCount} ${res.updatedCount === 1 ? 'memory' : 'memories'}`,
          'success'
        );
      }
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Could not auto-tag memories', 'error');
    } finally {
      setIsAutoTagging(false);
    }
  }, [memories.length, isAutoTagging, resolvedProjects, addToast]);

  const handleDeleteMemory = useCallback(
    (item: MemoryEntry) => {
      const preview = truncateConfirmationLabel(item.content, 96);
      void confirm({
        title: 'Delete saved memory?',
        message: `Permanently delete "${preview}" from your synced memories?`,
        confirmLabel: 'Delete Memory',
        variant: 'danger',
        onConfirm: async () => {
          try {
            await deleteMemory(item.id);
            setMemories((prev) => prev.filter((m) => m.id !== item.id));
            addToast('Memory deleted', 'success');
          } catch (err) {
            addToast('Could not delete memory', 'error');
            throw err;
          }
        },
      });
    },
    [confirm, addToast]
  );

  const handleClearAll = useCallback(() => {
    void confirm({
      title: 'Delete all saved memories?',
      message:
        'This permanently removes every saved memory from Personal Intelligence across your synced workspace. This cannot be undone.',
      confirmLabel: 'Clear All Memories',
      variant: 'danger',
      onConfirm: async () => {
        try {
          await clearAllMemories();
          setMemories([]);
          setSummary('');
          setCleanupProposals([]);
          setCleanupNotice(null);
          addToast('All memories cleared', 'success');
        } catch (err) {
          addToast('Could not clear memories', 'error');
          throw err;
        }
      },
    });
  }, [confirm, addToast]);

  const handleScanDuplicates = useCallback(async () => {
    if (memories.length < 2 || isScanningCleanup) return;
    setIsScanningCleanup(true);
    setCleanupNotice(null);
    try {
      const proposals = await proposeMemoryCleanup(memories);
      setCleanupProposals(proposals);
      if (proposals.length === 0) {
        setCleanupNotice('All saved memories look distinct — no overlapping facts found.');
        addToast('No overlapping memories found', 'info');
      } else {
        const nextSelected: Record<string, boolean> = {};
        for (const p of proposals) nextSelected[p.id] = true;
        setSelectedProposalIds(nextSelected);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to scan memories.';
      setCleanupNotice(msg);
      addToast(msg, 'error');
    } finally {
      setIsScanningCleanup(false);
    }
  }, [memories, isScanningCleanup, addToast]);

  const handleApplySelectedMerges = useCallback(async () => {
    const selected = cleanupProposals.filter((p) => selectedProposalIds[p.id]);
    if (selected.length === 0 || isApplyingCleanup) return;
    setIsApplyingCleanup(true);
    try {
      const nextMemories = await applyMemoryCleanupBatch(selected);
      const removedCount = selected.reduce(
        (sum, g) => sum + Math.max(0, g.sourceIds.length - 1),
        0
      );
      setMemories(nextMemories);
      setCleanupProposals([]);
      setSelectedProposalIds({});
      setCleanupNotice(null);
      addToast(
        `Merged ${selected.length} ${selected.length === 1 ? 'group' : 'groups'} (cleaned ${removedCount} redundant ${removedCount === 1 ? 'entry' : 'entries'})`,
        'success'
      );
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Could not apply memory merges', 'error');
    } finally {
      setIsApplyingCleanup(false);
    }
  }, [cleanupProposals, selectedProposalIds, isApplyingCleanup, addToast]);

  const handleDismissCleanupProposals = useCallback(() => {
    setCleanupProposals([]);
    setSelectedProposalIds({});
  }, []);

  const handleCopyPrompt = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(IMPORT_MEMORY_PROMPT);
      setPromptCopied(true);
      addToast('Import prompt copied', 'success');
      setTimeout(() => setPromptCopied(false), 1800);
    } catch {
      addToast('Could not copy prompt', 'error');
    }
  }, [addToast]);

  const handleImportMemories = useCallback(async () => {
    const items = parseImportedMemories(importText);
    if (items.length === 0) {
      addToast('Paste some context notes first', 'info');
      return;
    }
    setIsImporting(true);
    try {
      const added = await addMemoriesBulk(items, 'import');
      setMemories((prev) => [...added.slice().reverse(), ...prev]);
      setImportText('');
      addToast(`Added ${added.length} ${added.length === 1 ? 'memory' : 'memories'}`, 'success');
      setSubView('manage');
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Failed to import memories', 'error');
    } finally {
      setIsImporting(false);
    }
  }, [importText, addToast]);

  const handleExportMemoryJson = useCallback(() => {
    if (memories.length === 0 && !summary.trim() && !customInstruction.trim()) {
      addToast('No memories or instructions to export yet', 'info');
      return;
    }
    const payload = buildWesAiMemoryExport({
      memories,
      enabled,
      summary,
      customInstruction,
    });
    downloadWesAiMemoryExport(payload);
    addToast(
      `Exported ${payload.memories.length} ${payload.memories.length === 1 ? 'memory' : 'memories'} (WesAI format)`,
      'success'
    );
  }, [memories, enabled, summary, customInstruction, addToast]);

  const handleCopyMemoryNotes = useCallback(async () => {
    const notes = formatMemoriesAsBullets({ memories, summary, customInstruction });
    if (!notes.trim()) {
      addToast('No memories or instructions to copy yet', 'info');
      return;
    }
    try {
      await navigator.clipboard.writeText(notes);
      addToast('Memories copied as notes', 'success');
    } catch {
      addToast('Could not copy memories', 'error');
    }
  }, [memories, summary, customInstruction, addToast]);

  const handleImportChatsFile = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      if (fileInputRef.current) fileInputRef.current.value = '';

      setIsImportingChats(true);
      try {
        const text = await file.text();

        const memoryExport = parseWesAiMemoryExportJson(text);
        if (memoryExport) {
          if (memoryExport.memories.length > 0) {
            const existingSet = new Set(memories.map((m) => m.content.trim().toLowerCase()));
            const newItems = memoryExport.memories
              .map((m) => m.content)
              .filter((c) => !existingSet.has(c.trim().toLowerCase()));
            if (newItems.length > 0) {
              const added = await addMemoriesBulk(newItems, 'import');
              setMemories((prev) => [...added.slice().reverse(), ...prev]);
            }
            addToast(
              newItems.length > 0
                ? `Imported ${newItems.length} ${newItems.length === 1 ? 'memory' : 'memories'} from WesAI export`
                : 'All memories in that file are already saved',
              newItems.length > 0 ? 'success' : 'info'
            );
          } else {
            addToast('That WesAI memory export has no saved facts', 'info');
          }
          if (memoryExport.customInstruction && !customInstruction.trim()) {
            setCustomInstruction(memoryExport.customInstruction);
            localStorage.setItem('wesai_custom_instruction', memoryExport.customInstruction);
            await saveCustomInstructionToCloud(memoryExport.customInstruction);
          }
          return;
        }

        const imported = parseChatExportJson(text);
        if (imported.length === 0) {
          addToast('No compatible conversations or memories found in that JSON file', 'info');
          return;
        }
        for (const session of imported) {
          await saveSession(session, userId);
        }
        onSessionsImported?.(imported);
        addToast(
          `Imported ${imported.length} conversation${imported.length === 1 ? '' : 's'}`,
          'success'
        );
      } catch {
        addToast('Invalid JSON export file', 'error');
      } finally {
        setIsImportingChats(false);
      }
    },
    [userId, onSessionsImported, addToast, memories, customInstruction]
  );

  const handleSaveInstructions = useCallback(async () => {
    const trimmed = customInstruction.trim();
    setIsInstructionSaving(true);
    try {
      if (trimmed) {
        localStorage.setItem('wesai_custom_instruction', trimmed);
      } else {
        localStorage.removeItem('wesai_custom_instruction');
      }
      await saveCustomInstructionToCloud(trimmed || null);
      addToast('Instructions saved', 'success');
    } catch {
      addToast('Could not save instructions', 'error');
    } finally {
      setIsInstructionSaving(false);
    }
  }, [customInstruction, addToast]);

  const handleRequestClearInstruction = useCallback(() => {
    if (!shouldConfirmClearInstruction(customInstruction)) return;
    void confirm({
      title: 'Clear custom instructions?',
      message:
        'This clears the personal instructions editor. Click "Save instructions" afterward if you want to remove saved instructions from your account.',
      confirmLabel: 'Clear Instructions',
      variant: 'warning',
      onConfirm: () => {
        setCustomInstruction('');
        addToast('Instructions cleared from editor', 'info');
      },
    });
  }, [customInstruction, confirm, addToast]);

  return {
    resolvedProjects,
    subView,
    setSubView,
    memories,
    memoriesById,
    categoryTagCounts,
    contextTagCounts,
    filteredMemories,
    enabled,
    autoExtract,
    summary,
    isLoading,
    isSummarizing,
    isEditingSummary,
    summaryDraft,
    setSummaryDraft,
    isSavingSummary,
    summaryCopied,
    newMemoryText,
    setNewMemoryText,
    newMemoryTag,
    setNewMemoryTag,
    setDismissedDraftTags,
    newMemoryAutoSuggestion,
    searchQuery,
    setSearchQuery,
    selectedMemoryTag,
    setSelectedMemoryTag,
    selectedContextTag,
    setSelectedContextTag,
    editingId,
    isSaving,
    isAutoTagging,
    isScanningCleanup,
    isApplyingCleanup,
    cleanupProposals,
    setCleanupProposals,
    selectedProposalIds,
    setSelectedProposalIds,
    cleanupNotice,
    setCleanupNotice,
    promptCopied,
    importText,
    setImportText,
    isImporting,
    isImportingChats,
    fileInputRef,
    customInstruction,
    setCustomInstruction,
    isInstructionSaving,
    handleToggleEnabled,
    handleToggleAutoExtract,
    handleGenerateSummary,
    handleStartEditSummary,
    handleCancelEditSummary,
    handleSaveSummaryEdit,
    handleCopySummary,
    handleAddSingleMemory,
    handleStartEdit,
    handleCancelEdit,
    handleSaveEdit,
    handleToggleContextTag,
    handleAutoTagAllMemories,
    handleDeleteMemory,
    handleClearAll,
    handleScanDuplicates,
    handleApplySelectedMerges,
    handleDismissCleanupProposals,
    handleCopyPrompt,
    handleImportMemories,
    handleExportMemoryJson,
    handleCopyMemoryNotes,
    handleImportChatsFile,
    handleSaveInstructions,
    handleRequestClearInstruction,
  };
}
