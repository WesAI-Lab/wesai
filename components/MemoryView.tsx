import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import clsx from 'clsx';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Brain,
  ClipboardList,
  ChevronRight,
  ChevronLeft,
  Sparkles,
  Download,
  Copy,
  Check,
  Plus,
  Trash2,
  Pencil,
  Search,
  X,
  Upload,
  Loader2,
  RefreshCw,
  GitMerge,
  LayoutGrid,
  SlidersHorizontal,
  Hash,
  Wand2,
} from 'lucide-react';
import IconTabBar from './IconTabBar';
import { v4 as uuidv4 } from 'uuid';
import { Session, Role, MessageType, Project } from '../types';
import { HoverActionGroup, HoverIconButton } from './HoverActions';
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
} from '../services/memoryService';
import type { MemoryMergeProposal } from '../utils/memoryCleanupUtils';
import { saveCustomInstructionToCloud } from '../services/authService';
import { saveSession } from '../services/storageService';
import { getCachedProjects } from '../services/projectService';
import { useToast } from '../contexts/ToastContext';
import { useConfirm } from '../contexts/ConfirmationContext';
import {
  buildWesAiMemoryExport,
  downloadWesAiMemoryExport,
  formatMemoriesAsBullets,
  parseWesAiMemoryExportJson,
} from '../utils/memoryExportUtils';
import { generateMemoryTemplateTags } from '../utils/templateAutoTagUtils';
import { MAX_SESSION_TAGS, normalizeSessionTags, normalizeTag } from '../utils/sessionUtils';
import {
  shouldConfirmClearInstruction,
  truncateConfirmationLabel,
} from '../utils/confirmationUtils';
import AccessibleSelect, { type AccessibleSelectOption } from './AccessibleSelect';
import WorkspaceViewShell from './WorkspaceViewShell';

type MemorySubView = 'hub' | 'manage' | 'import' | 'instructions';

const MEMORY_TAG_OPTIONS: readonly AccessibleSelectOption<MemoryTag>[] = MEMORY_TAGS.map((tag) => ({
  value: tag,
  label: tag,
}));

interface MemoryViewProps {
  userId?: string;
  userName?: string;
  projects?: Project[];
  onSessionsImported?: (sessions: Session[]) => void;
  isSidebarCollapsed?: boolean;
}

function parseChatExportJson(rawText: string): Session[] {
  const parsed = JSON.parse(rawText);
  const sessions: Session[] = [];

  const items = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.sessions)
      ? parsed.sessions
      : Array.isArray(parsed?.conversations)
        ? parsed.conversations
        : [];

  for (const item of items.slice(0, 25)) {
    if (!item || typeof item !== 'object') continue;
    const title = String(item.title || 'Imported Chat').trim().slice(0, 120) || 'Imported Chat';
    const messages: Session['messages'] = [];

    // Format A: WesAI / standard { messages: [{ role, content }] }
    if (Array.isArray(item.messages)) {
      for (const m of item.messages.slice(-80)) {
        const text = typeof m?.content === 'string' ? m.content.trim() : '';
        if (!text) continue;
        const role =
          m.role === 'user' ? Role.USER : m.role === 'system' ? Role.SYSTEM : Role.MODEL;
        messages.push({
          id: uuidv4(),
          role,
          type: MessageType.TEXT,
          content: text.slice(0, 40000),
          timestamp: typeof m.timestamp === 'number' ? m.timestamp : Date.now(),
        });
      }
    }
    // Format B: ChatGPT export { mapping: { [id]: { message: { author, content: { parts } } } } }
    else if (item.mapping && typeof item.mapping === 'object') {
      const nodes = Object.values(item.mapping as Record<string, any>)
        .map((n) => n?.message)
        .filter(
          (m) =>
            m &&
            (m.author?.role === 'user' || m.author?.role === 'assistant') &&
            Array.isArray(m.content?.parts)
        )
        .sort((a, b) => (a.create_time || 0) - (b.create_time || 0));

      for (const m of nodes.slice(-80)) {
        const text = m.content.parts
          .filter((p: unknown) => typeof p === 'string')
          .join('\n')
          .trim();
        if (!text) continue;
        messages.push({
          id: uuidv4(),
          role: m.author.role === 'user' ? Role.USER : Role.MODEL,
          type: MessageType.TEXT,
          content: text.slice(0, 40000),
          timestamp:
            typeof m.create_time === 'number' ? Math.round(m.create_time * 1000) : Date.now(),
        });
      }
    }

    if (messages.length > 0) {
      const createdAt = messages[0].timestamp;
      const updatedAt = messages[messages.length - 1].timestamp;
      sessions.push({
        id: uuidv4(),
        title,
        mode: 'chat',
        messages,
        createdAt,
        updatedAt,
      });
    }
  }

  return sessions;
}

const MemoryView: React.FC<MemoryViewProps> = ({
  userId,
  userName,
  projects,
  onSessionsImported,
  isSidebarCollapsed = false,
}) => {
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
  const [editingText, setEditingText] = useState('');
  const [editingTag, setEditingTag] = useState<MemoryTag>('Context');
  const [editingContextTags, setEditingContextTags] = useState<string[]>([]);
  const [editingTagInput, setEditingTagInput] = useState('');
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
    hydrate();
    return () => {
      active = false;
    };
  }, [userId]);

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

  const filteredMemories = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const qTag = q.startsWith('#') ? normalizeTag(q) : q;
    return memories.filter((m) => {
      const cTags = normalizeSessionTags(m.contextTags);
      const matchesQ =
        !q ||
        m.content.toLowerCase().includes(q) ||
        m.tag.toLowerCase().includes(q) ||
        (qTag.length > 0 && cTags.some((t) => t.includes(qTag)));
      const matchesTag = !selectedMemoryTag || m.tag.toLowerCase() === selectedMemoryTag.toLowerCase();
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

  const handleSaveEdit = useCallback(async (id: string) => {
    const text = editingText.trim();
    if (!text) return;
    try {
      const savedContextTags = await updateMemory(id, text, editingTag, editingContextTags);
      setMemories((prev) =>
        prev.map((m) =>
          m.id === id
            ? { ...m, content: text, tag: editingTag, contextTags: savedContextTags, updatedAt: Date.now() }
            : m
        )
      );
      setEditingId(null);
      setEditingText('');
      setEditingContextTags([]);
      setEditingTagInput('');
      addToast('Memory updated', 'success');
    } catch {
      addToast('Could not update memory', 'error');
    }
  }, [editingText, editingTag, editingContextTags, addToast]);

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

  const handleDeleteMemory = useCallback((item: MemoryEntry) => {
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
  }, [confirm, addToast]);

  const handleClearAll = useCallback(() => {
    void confirm({
      title: 'Delete all saved memories?',
      message: 'This permanently removes every saved memory from Personal Intelligence across your synced workspace. This cannot be undone.',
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
      const removedCount = selected.reduce((sum, g) => sum + Math.max(0, g.sourceIds.length - 1), 0);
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

        // Check if this is a WesAI memory export file first for seamless round-trip import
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
        addToast(`Imported ${imported.length} conversation${imported.length === 1 ? '' : 's'}`, 'success');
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

  const renderBackHeader = (title: string, subtitle?: string) => (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
      <div>
        <h2 className="text-base font-semibold text-zinc-950 dark:text-[#f3f4f7]">{title}</h2>
        {subtitle && (
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">{subtitle}</p>
        )}
      </div>
      <button
        type="button"
        onClick={() => setSubView('hub')}
        className="inline-flex items-center gap-1 min-h-[44px] lg:min-h-0 px-3 py-1.5 lg:px-2.5 lg:py-1 rounded-lg text-xs font-medium text-zinc-600 dark:text-zinc-300 border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap"
      >
        <ChevronLeft size={14} />
        <span>Overview</span>
      </button>
    </div>
  );

  return (
    <WorkspaceViewShell
      title="Personal Intelligence"
      subtitle="Get more helpful responses and recommendations based on info about you and your world."
      isSidebarCollapsed={isSidebarCollapsed}
      mobileActions={[
        {
          id: 'memory-tab-hub',
          label: 'Overview',
          icon: LayoutGrid,
          checked: subView === 'hub',
          sectionLabel: 'Memory Sections',
          onSelect: () => setSubView('hub'),
        },
        {
          id: 'memory-tab-manage',
          label: 'Memories',
          icon: Brain,
          checked: subView === 'manage',
          statusText: String(memories.length),
          onSelect: () => setSubView('manage'),
        },
        {
          id: 'memory-tab-import',
          label: 'Import',
          icon: Upload,
          checked: subView === 'import',
          onSelect: () => setSubView('import'),
        },
        {
          id: 'memory-tab-instructions',
          label: 'Instructions',
          icon: SlidersHorizontal,
          checked: subView === 'instructions',
          onSelect: () => setSubView('instructions'),
        },
      ]}
      headerSubBar={
        <IconTabBar
          tabIdPrefix="memory-tab"
          ariaLabel="Memory sections"
          activeId={subView}
          onChange={setSubView}
          items={[
            { id: 'hub', label: 'Overview', icon: LayoutGrid, controlsId: 'memory-panel-hub' },
            { id: 'manage', label: 'Memories', icon: Brain, count: memories.length, controlsId: 'memory-panel-manage' },
            { id: 'import', label: 'Import', icon: Upload, controlsId: 'memory-panel-import' },
            { id: 'instructions', label: 'Instructions', shortLabel: 'Instruct', icon: SlidersHorizontal, controlsId: 'memory-panel-instructions' },
          ]}
        />
      }
    >
      <div className="max-w-4xl">
        {subView === 'hub' && (
          <div role="tabpanel" id="memory-panel-hub" aria-labelledby="memory-tab-hub" tabIndex={0} className="outline-none">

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
                          onClick={() => setSubView('manage')}
                          className="font-medium text-zinc-900 dark:text-[#f3f4f7] underline decoration-dotted underline-offset-4 hover:text-accent-ink transition-colors"
                        >
                          Manage and delete ({memories.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => setSubView('import')}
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
                    onClick={handleToggleEnabled}
                    className={clsx(
                      'relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200',
                      enabled
                        ? 'bg-accent-gradient'
                        : 'bg-zinc-300 dark:bg-zinc-700'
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
                    onClick={handleToggleAutoExtract}
                    disabled={!enabled}
                    className={clsx(
                      'relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 disabled:opacity-40 disabled:cursor-not-allowed',
                      autoExtract && enabled
                        ? 'bg-accent-solid'
                        : 'bg-zinc-300 dark:bg-zinc-700'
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
                onClick={() => setSubView('import')}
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
                      onClick={handleCopyMemoryNotes}
                      disabled={memories.length === 0 && !summary.trim() && !customInstruction.trim()}
                      className="inline-flex items-center gap-1.5 min-h-[44px] lg:min-h-0 px-3 py-2 rounded-lg text-xs font-medium text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/[0.06] disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
                    >
                      <Copy size={13} aria-hidden="true" />
                      <span>Copy notes</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleExportMemoryJson}
                      disabled={memories.length === 0 && !summary.trim() && !customInstruction.trim()}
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
                onClick={() => setSubView('instructions')}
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
                          onClick={handleCopySummary}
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
                          onClick={() => {
                            setSummaryDraft(summary);
                            setIsEditingSummary(true);
                          }}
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
                      onClick={handleGenerateSummary}
                      disabled={isSummarizing || memories.length === 0}
                      className="inline-flex items-center gap-1.5 min-h-[44px] lg:min-h-0 px-3 py-1.5 rounded-lg text-xs font-semibold bg-zinc-900 dark:bg-white text-white dark:text-[#020202] hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition-opacity"
                    >
                      {isSummarizing ? (
                        <Loader2 size={13} className="animate-spin" aria-hidden="true" />
                      ) : (
                        <RefreshCw size={13} aria-hidden="true" />
                      )}
                      <span>
                        {isSummarizing
                          ? 'Synthesizing…'
                          : summary
                            ? 'Refresh'
                            : 'Generate'}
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
                      onChange={(e) => setSummaryDraft(e.target.value)}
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
                          onClick={() => {
                            setIsEditingSummary(false);
                            setSummaryDraft(summary);
                          }}
                          className="px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={handleSaveSummaryEdit}
                          disabled={isSavingSummary}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-accent-solid hover:opacity-90 disabled:opacity-50 transition-opacity"
                        >
                          {isSavingSummary && <Loader2 size={12} className="animate-spin" aria-hidden="true" />}
                          <span>Save summary</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ) : summary ? (
                  <div className="text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed space-y-3">
                    <ReactMarkdown
                      remarkPlugins={[remarkGfm]}
                      components={{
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
                          <p className="text-sm text-zinc-700 dark:text-zinc-200 leading-relaxed">
                            {children}
                          </p>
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
                          <strong className="font-semibold text-zinc-950 dark:text-white">
                            {children}
                          </strong>
                        ),
                      }}
                    >
                      {summary}
                    </ReactMarkdown>
                  </div>
                ) : (
                  <p className="text-sm text-zinc-500 dark:text-zinc-400 leading-relaxed">
                    {memories.length === 0
                      ? 'Add or import a few memories to generate a personal profile summary.'
                      : `Tap Generate to synthesize an organized profile from your ${memories.length} saved ${memories.length === 1 ? 'memory' : 'memories'}.`}
                  </p>
                )}
              </div>
            </section>
          </div>
        )}

        {subView === 'import' && (
          <div role="tabpanel" id="memory-panel-import" aria-labelledby="memory-tab-import" tabIndex={0} className="outline-none">
            {renderBackHeader('Import memory to WesAI')}

            {/* Step 1: Copy prompt */}
            <div className="mb-7">
              <div className="flex items-center gap-2.5 mb-3">
                <span className="w-6 h-6 rounded-full bg-zinc-200 dark:bg-white/10 text-zinc-700 dark:text-zinc-200 text-xs font-semibold flex items-center justify-center shrink-0">
                  1
                </span>
                <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                  Copy this prompt into a chat with your other AI provider
                </p>
              </div>

              <div className="rounded-xl bg-zinc-200/60 dark:bg-[#111114] border border-zinc-200 dark:border-white/10 p-4">
                <p className="text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed whitespace-pre-line max-h-40 overflow-y-auto custom-scrollbar">
                  {IMPORT_MEMORY_PROMPT}
                </p>
                <div className="flex justify-end pt-3 mt-3 border-t border-zinc-300/60 dark:border-white/[0.06]">
                  <button
                    type="button"
                    onClick={handleCopyPrompt}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-white/10 text-xs font-medium text-zinc-800 dark:text-zinc-100 hover:bg-zinc-50 dark:hover:bg-zinc-700 transition-colors whitespace-nowrap"
                  >
                    {promptCopied ? (
                      <Check size={13} className="text-emerald-500" />
                    ) : (
                      <Copy size={13} />
                    )}
                    <span>{promptCopied ? 'Copied' : 'Copy prompt'}</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Step 2: Paste response */}
            <div className="mb-10">
              <div className="flex items-center gap-2.5 mb-3">
                <span className="w-6 h-6 rounded-full bg-zinc-200 dark:bg-white/10 text-zinc-700 dark:text-zinc-200 text-xs font-semibold flex items-center justify-center shrink-0">
                  2
                </span>
                <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                  Paste the response here
                </p>
              </div>

              <div className="rounded-xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-white/10 p-4 focus-within:border-primary transition-colors">
                <textarea
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  placeholder="Paste your info here..."
                  aria-label="Import chat data"
                  rows={5}
                  className="w-full resize-none bg-transparent text-sm text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 focus:outline-none leading-relaxed"
                />
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-zinc-100 dark:border-white/5 mt-2">
                  <span className="text-xs text-zinc-400">
                    Bullet points are saved as individual editable memories.
                  </span>
                  <button
                    type="button"
                    onClick={handleImportMemories}
                    disabled={!importText.trim() || isImporting}
                    className={clsx(
                      'inline-flex items-center justify-center gap-1.5 min-h-[44px] lg:min-h-0 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0',
                      importText.trim()
                        ? 'bg-zinc-900 dark:bg-white text-white dark:text-[#020202] hover:opacity-90'
                        : 'bg-zinc-200 dark:bg-white/10 text-zinc-400 cursor-not-allowed'
                    )}
                  >
                    {isImporting ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <Plus size={14} />
                    )}
                    <span>Add memory</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Import chats (.json) */}
            <div className="pt-6 border-t border-zinc-200 dark:border-white/10">
              <h2 className="text-lg font-semibold text-zinc-950 dark:text-white">Import chats or memory backup</h2>
              <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
                Upload a <code>.json</code> export (ChatGPT chats, WesAI chats, or a WesAI memory backup file).
              </p>

              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                aria-label="Import chat history JSON file"
                onChange={handleImportChatsFile}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isImportingChats}
                className="mt-4 inline-flex items-center gap-2 min-h-[44px] lg:min-h-0 px-4 py-2 rounded-lg text-xs font-semibold bg-zinc-900 dark:bg-white text-white dark:text-[#020202] hover:opacity-90 disabled:opacity-60 transition-opacity whitespace-nowrap"
              >
                {isImportingChats ? (
                  <Loader2 size={15} className="animate-spin" />
                ) : (
                  <Upload size={15} />
                )}
                <span>{isImportingChats ? 'Importing...' : 'Add .json file'}</span>
              </button>
            </div>
          </div>
        )}

        {subView === 'manage' && (
          <div role="tabpanel" id="memory-panel-manage" aria-labelledby="memory-tab-manage" tabIndex={0} className="outline-none">
            {renderBackHeader(
              'Saved memories',
              `${memories.length} ${memories.length === 1 ? 'memory' : 'memories'} stored securely in your account.`
            )}

            {/* Add new memory */}
            <div className="rounded-xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-white/10 p-3 space-y-2.5 mb-4">
              <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                <input
                  type="text"
                  value={newMemoryText}
                  onChange={(e) => {
                    setNewMemoryText(e.target.value);
                    if (!e.target.value.trim()) setDismissedDraftTags([]);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && newMemoryText.trim()) handleAddSingleMemory();
                  }}
                  placeholder="Add a fact, goal, or preference for WesAI to remember..."
                  aria-label="New memory"
                  className="min-w-0 flex-1 bg-transparent px-2 py-1.5 text-sm text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 focus:outline-none"
                />
                <AccessibleSelect<MemoryTag>
                  value={newMemoryTag}
                  onChange={setNewMemoryTag}
                  options={MEMORY_TAG_OPTIONS}
                  ariaLabel="Select memory category"
                  align="right"
                />
                <button
                  type="button"
                  onClick={handleAddSingleMemory}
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
                      onClick={() => setDismissedDraftTags((prev) => [...prev, tag])}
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
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search saved memories or #tags..."
                      aria-label="Search saved memories"
                      className="w-full bg-white dark:bg-[#111114] border border-zinc-200 dark:border-white/10 rounded-xl pl-9 pr-8 py-2 text-sm text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 focus:outline-none focus:border-primary"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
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
                      onClick={handleAutoTagAllMemories}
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
                        onClick={handleScanDuplicates}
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
                      onClick={handleExportMemoryJson}
                      className="inline-flex items-center gap-1.5 min-h-[44px] lg:min-h-0 text-xs font-medium text-zinc-700 dark:text-zinc-200 px-2.5 py-2 rounded-lg border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap"
                    >
                      <Download size={13} aria-hidden="true" />
                      <span>Export</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleClearAll}
                      className="min-h-[44px] lg:min-h-0 text-xs font-medium text-red-500 hover:text-red-400 px-2.5 py-2 rounded-lg hover:bg-red-500/10 transition-colors shrink-0 whitespace-nowrap"
                    >
                      Delete all
                    </button>
                  </div>
                </div>

                {/* Category Filter Row */}
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1" role="group" aria-label="Filter memories by category">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedMemoryTag(null);
                      setSelectedContextTag(null);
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
                    const count = memories.filter((m) => m.tag.toLowerCase() === t.toLowerCase()).length;
                    const isSelected = selectedMemoryTag?.toLowerCase() === t.toLowerCase();
                    return (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setSelectedMemoryTag(isSelected ? null : t)}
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
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1" role="group" aria-label="Filter memories by folder context tag">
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
                          onClick={() => setSelectedContextTag(isSelected ? null : tag)}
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
                  onClick={() => setCleanupNotice(null)}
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
                      onClick={() => {
                        setCleanupProposals([]);
                        setSelectedProposalIds({});
                      }}
                      disabled={isApplyingCleanup}
                      className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors"
                    >
                      Dismiss
                    </button>
                    <button
                      type="button"
                      onClick={handleApplySelectedMerges}
                      disabled={
                        isApplyingCleanup ||
                        !cleanupProposals.some((p) => selectedProposalIds[p.id])
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-accent-solid hover:opacity-90 disabled:opacity-40 transition-opacity whitespace-nowrap"
                    >
                      {isApplyingCleanup && <Loader2 size={12} className="animate-spin" aria-hidden="true" />}
                      <span>Apply selected</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-3">
                  {cleanupProposals.map((proposal) => {
                    const checked = Boolean(selectedProposalIds[proposal.id]);
                    const sourceItems = proposal.sourceIds
                      .map((id) => memories.find((m) => m.id === id))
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
                              onChange={(e) =>
                                setSelectedProposalIds((prev) => ({
                                  ...prev,
                                  [proposal.id]: e.target.checked,
                                }))
                              }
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
                          onChange={(e) =>
                            setCleanupProposals((prev) =>
                              prev.map((item) =>
                                item.id === proposal.id
                                  ? { ...item, mergedContent: e.target.value }
                                  : item
                              )
                            )
                          }
                          aria-label={`Merged fact for ${proposal.reason}`}
                          maxLength={2000}
                          className="w-full rounded-lg bg-white dark:bg-[#09090b] border border-zinc-200 dark:border-white/10 px-3 py-1.5 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-primary"
                        />

                        <ul className="space-y-1 pl-2 text-xs text-zinc-500 dark:text-zinc-400">
                          {sourceItems.map((src) => (
                            <li key={src.id} className="flex items-start gap-1.5">
                              <span aria-hidden="true" className="text-zinc-400 select-none">−</span>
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
                  <div
                    key={item.id}
                    className="rounded-xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-white/10 p-4 flex items-start gap-3 group"
                  >
                    {editingId === item.id ? (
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
                                      setEditingContextTags((prev) => [...prev, clean].slice(0, MAX_SESSION_TAGS));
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
                            onClick={() => handleSaveEdit(item.id)}
                            className="min-h-[38px] lg:min-h-[32px] px-3 py-1.5 rounded-lg text-xs font-semibold bg-accent-solid hover:opacity-90 transition-opacity whitespace-nowrap"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(null);
                              setEditingContextTags([]);
                              setEditingTagInput('');
                            }}
                            className="min-h-[38px] lg:min-h-[32px] px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 whitespace-nowrap"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="flex-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2 mb-1">
                            <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold bg-primary/10 text-accent-ink">
                              {item.tag}
                            </span>
                            <span className="text-[10px] font-medium text-zinc-400 uppercase tracking-wider">
                              {item.source}
                            </span>
                            {normalizeSessionTags(item.contextTags).map((cTag) => {
                              const isActiveFilter = selectedContextTag === cTag;
                              return (
                                <button
                                  key={cTag}
                                  type="button"
                                  onClick={() => setSelectedContextTag(isActiveFilter ? null : cTag)}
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
                            onClick={() => {
                              setEditingId(item.id);
                              setEditingText(item.content);
                              setEditingTag(item.tag || 'Context');
                              setEditingContextTags(normalizeSessionTags(item.contextTags));
                              setEditingTagInput('');
                            }}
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
                            onClick={() => handleDeleteMemory(item)}
                            aria-label="Delete memory"
                            className="min-h-[40px] min-w-[40px] lg:min-h-0 lg:min-w-0"
                          >
                            <Trash2 size={14} />
                          </HoverIconButton>
                        </HoverActionGroup>
                      </>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {subView === 'instructions' && (
          <div role="tabpanel" id="memory-panel-instructions" aria-labelledby="memory-tab-instructions" tabIndex={0} className="outline-none">
            {renderBackHeader(
              'Instructions for WesAI',
              'Tell WesAI how you want it to think, format, and respond across every conversation.'
            )}

            <div className="rounded-xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-white/10 p-4 sm:p-5">
              <textarea
                value={customInstruction}
                onChange={(e) => setCustomInstruction(e.target.value)}
                rows={7}
                placeholder='E.g., "Use concise bullet points for long explanations. Prefer TypeScript and Tailwind examples. Be direct and skip fluff."'
                aria-label="Personal instructions"
                className="w-full resize-none bg-transparent text-sm text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 focus:outline-none leading-relaxed"
              />
              <div className="flex items-center justify-between pt-3 border-t border-zinc-100 dark:border-white/5 mt-3">
                <button
                  type="button"
                  disabled={!shouldConfirmClearInstruction(customInstruction) || isInstructionSaving}
                  onClick={() => {
                    if (!shouldConfirmClearInstruction(customInstruction)) return;
                    void confirm({
                      title: 'Clear custom instructions?',
                      message: 'This clears the personal instructions editor. Click "Save instructions" afterward if you want to remove saved instructions from your account.',
                      confirmLabel: 'Clear Instructions',
                      variant: 'warning',
                      onConfirm: () => {
                        setCustomInstruction('');
                        addToast('Instructions cleared from editor', 'info');
                      },
                    });
                  }}
                  className="min-h-[44px] lg:min-h-0 px-2 text-xs font-medium text-zinc-500 hover:text-red-500 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  Clear
                </button>
                <button
                  type="button"
                  onClick={handleSaveInstructions}
                  disabled={isInstructionSaving}
                  className="inline-flex items-center gap-1.5 min-h-[44px] lg:min-h-0 px-4 py-2 rounded-lg text-xs font-semibold bg-zinc-900 dark:bg-white text-white dark:text-[#020202] hover:opacity-90 transition-opacity whitespace-nowrap"
                >
                  {isInstructionSaving && <Loader2 size={13} className="animate-spin" />}
                  <span>Save instructions</span>
                </button>
              </div>
            </div>
          </div>
        )}
        {(['hub', 'manage', 'import', 'instructions'] as const)
          .filter((id) => id !== subView)
          .map((id) => (
            <div key={id} role="tabpanel" id={`memory-panel-${id}`} aria-labelledby={`memory-tab-${id}`} hidden />
          ))}
      </div>
    </WorkspaceViewShell>
  );
};

export default MemoryView;
