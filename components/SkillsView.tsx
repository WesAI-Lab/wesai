import React, { useState, useMemo, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import clsx from 'clsx';
import {
  Sparkles,
  Plus,
  Search,
  Check,
  Edit3,
  Trash2,
  Layers,
  X,
  Loader2,
  Copy,
  ChevronDown,
  ChevronUp,
  Wand2,
  Star,
  Upload,
  Download,
  LayoutGrid,
  Code2,
  PenTool,
  Globe,
  BarChart3,
  CheckSquare,
} from 'lucide-react';
import WorkspaceViewShell from './WorkspaceViewShell';
import Tooltip from './Tooltip';
import IconTabBar from './IconTabBar';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { SKILL_CATEGORIES, SKILL_CATEGORY_LABELS, SKILL_TEMPLATES } from '../data/skills';
import { Skill, SkillCategory, SkillModeHint } from '../types';
import {
  AUTO_SKILL_ID,
  MAX_CUSTOM_SKILLS,
  MAX_SKILL_NAME_LEN,
  MAX_SKILL_DESC_LEN,
  MAX_SKILL_INSTRUCTIONS_LEN,
  MAX_SKILL_STARTER_LEN,
  cloneTemplateToSkillDraft,
  filterSkills,
  isAutoSkillMode,
  SkillDraftInput,
} from '../utils/skillUtils';
import {
  loadPinnedSkillIds,
  parseSkillsImportJson,
  savePinnedSkillIds,
  serializeSkillsExport,
  sortSkillsWithPins,
  togglePinnedSkillId,
} from '../utils/skillPreferences';
import { downloadTextFile } from '../utils/conversationExport';
import { useToast } from '../contexts/ToastContext';
import { useConfirm } from '../contexts/ConfirmationContext';
import { useWorkspaceLayout } from '../contexts/WorkspaceLayoutContext';
import { useIsShortViewport } from '../hooks/useIsMobile';

interface SkillsViewProps {
  userId?: string;
  customSkills: Skill[];
  defaultSkillId: string;
  onSaveDefaultSkill: (skillId: string | null) => Promise<string>;
  onAddSkill: (draft: SkillDraftInput) => Promise<Skill>;
  onEditSkill: (id: string, draft: SkillDraftInput) => Promise<Skill>;
  onRemoveSkill: (id: string) => Promise<void>;
  onUseSkillInChat: (skill: Skill) => void;
  onUseAutoSkillInChat?: () => void;
  isSidebarCollapsed?: boolean;
}

export const SkillsView: React.FC<SkillsViewProps> = ({
  userId,
  customSkills,
  defaultSkillId,
  onSaveDefaultSkill,
  onAddSkill,
  onEditSkill,
  onRemoveSkill,
  onUseSkillInChat,
  onUseAutoSkillInChat,
  isSidebarCollapsed = false,
}) => {
  const { addToast } = useToast();
  const confirm = useConfirm();
  const isAutoDefault = isAutoSkillMode(defaultSkillId);
  const [activeTab, setActiveTab] = useState<'templates' | 'custom'>('templates');
  const [selectedCategory, setSelectedCategory] = useState<'all' | SkillCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [pinnedSkillIds, setPinnedSkillIds] = useState<Set<string>>(() =>
    loadPinnedSkillIds(userId)
  );
  const [isImporting, setIsImporting] = useState(false);
  const importInputRef = useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    setPinnedSkillIds(loadPinnedSkillIds(userId));
  }, [userId]);

  const { isCompact, isMedium, isWide } = useWorkspaceLayout();
  const isShortViewport = useIsShortViewport();
  // Editor Modal State
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingSkillId, setEditingSkillId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [draftDesc, setDraftDesc] = useState('');
  const [draftCategory, setDraftCategory] = useState<SkillCategory>('custom');
  const [draftMode, setDraftMode] = useState<SkillModeHint | ''>('chat');
  const [draftInstructions, setDraftInstructions] = useState('');
  const [draftStarter, setDraftStarter] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [editorError, setEditorError] = useState<string | null>(null);

  // Expanded card instructions preview
  const [expandedSkillIds, setExpandedSkillIds] = useState<Record<string, boolean>>({});

  const editorDialogRef = useRef<HTMLDivElement>(null);
  useDialogFocus(isEditorOpen, editorDialogRef, () => setIsEditorOpen(false));

  const handleTogglePin = useCallback(
    (skill: Skill) => {
      setPinnedSkillIds((prev) => {
        const next = togglePinnedSkillId(prev, skill.id);
        savePinnedSkillIds(next, userId);
        return next;
      });
    },
    [userId]
  );

  const filteredTemplates = useMemo(() => {
    const matched = filterSkills(SKILL_TEMPLATES, { category: selectedCategory, query: searchQuery });
    const pinFiltered = pinnedOnly ? matched.filter((s) => pinnedSkillIds.has(s.id)) : matched;
    return sortSkillsWithPins(pinFiltered, pinnedSkillIds);
  }, [selectedCategory, searchQuery, pinnedOnly, pinnedSkillIds]);

  const filteredCustom = useMemo(() => {
    const matched = filterSkills(customSkills, { category: selectedCategory, query: searchQuery });
    const pinFiltered = pinnedOnly ? matched.filter((s) => pinnedSkillIds.has(s.id)) : matched;
    return sortSkillsWithPins(pinFiltered, pinnedSkillIds);
  }, [customSkills, selectedCategory, searchQuery, pinnedOnly, pinnedSkillIds]);

  const handleOpenCreate = useCallback((templateToClone?: Skill) => {
    if (templateToClone) {
      const cloned = cloneTemplateToSkillDraft(templateToClone);
      setDraftName(cloned.name);
      setDraftDesc(cloned.description || '');
      setDraftCategory(cloned.category || 'custom');
      setDraftMode(cloned.recommendedMode || 'chat');
      setDraftInstructions(cloned.instructions);
      setDraftStarter(cloned.starterPrompt || '');
    } else {
      setDraftName('');
      setDraftDesc('');
      setDraftCategory('custom');
      setDraftMode('chat');
      setDraftInstructions('');
      setDraftStarter('');
    }
    setEditingSkillId(null);
    setEditorError(null);
    setIsEditorOpen(true);
  }, []);

  const handleOpenEdit = useCallback((skill: Skill) => {
    setEditingSkillId(skill.id);
    setDraftName(skill.name);
    setDraftDesc(skill.description || '');
    setDraftCategory(skill.category || 'custom');
    setDraftMode(skill.recommendedMode || '');
    setDraftInstructions(skill.instructions);
    setDraftStarter(skill.starterPrompt || '');
    setEditorError(null);
    setIsEditorOpen(true);
  }, []);

  const handleSaveSkill = useCallback(async () => {
    const cleanName = draftName.trim();
    const cleanInstructions = draftInstructions.trim();
    if (!cleanName) {
      setEditorError('Skill name is required.');
      return;
    }
    if (!cleanInstructions) {
      setEditorError('Skill instructions are required.');
      return;
    }

    setIsSaving(true);
    setEditorError(null);
    try {
      const input: SkillDraftInput = {
        name: cleanName,
        description: draftDesc.trim(),
        category: draftCategory,
        instructions: cleanInstructions,
        starterPrompt: draftStarter.trim(),
        recommendedMode: draftMode || undefined,
      };

      if (editingSkillId) {
        await onEditSkill(editingSkillId, input);
        addToast('Skill updated successfully', 'success');
      } else {
        await onAddSkill(input);
        addToast('Custom skill created', 'success');
      }
      setIsEditorOpen(false);
    } catch (err: any) {
      setEditorError(err?.message || 'Could not save skill.');
    } finally {
      setIsSaving(false);
    }
  }, [
    draftName,
    draftInstructions,
    draftDesc,
    draftCategory,
    draftStarter,
    draftMode,
    editingSkillId,
    onEditSkill,
    onAddSkill,
    addToast,
  ]);

  const handleToggleDefault = useCallback(
    async (skill: Skill) => {
      const isCurrentDefault = defaultSkillId === skill.id;
      const nextId = isCurrentDefault ? null : skill.id;
      await onSaveDefaultSkill(nextId);
      addToast(
        isCurrentDefault ? 'Cleared default skill' : `Set "${skill.name}" as default for new chats`,
        'success'
      );
    },
    [defaultSkillId, onSaveDefaultSkill, addToast]
  );

  const toggleExpand = useCallback((id: string) => {
    setExpandedSkillIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }, []);

  const handleRequestDeleteSkill = useCallback(
    (skill: Skill) => {
      void confirm({
        title: `Delete "${skill.name}"?`,
        message:
          'This permanently removes this custom skill from your account. Existing conversation threads using this skill will revert to the default setting.',
        confirmLabel: 'Delete skill',
        variant: 'danger',
        onConfirm: async () => {
          try {
            await onRemoveSkill(skill.id);
            addToast('Custom skill deleted', 'success');
          } catch (err) {
            addToast('Could not delete skill', 'error');
            throw err;
          }
        },
      });
    },
    [confirm, onRemoveSkill, addToast]
  );

  const handleExportSkillsJson = useCallback(() => {
    const sourceList = activeTab === 'custom' && customSkills.length > 0
      ? customSkills
      : activeTab === 'templates'
      ? filteredTemplates
      : customSkills;

    if (sourceList.length === 0) {
      addToast('No skills to export in this view', 'info');
      return;
    }

    const json = serializeSkillsExport(sourceList);
    const filename = `wesai-skills-${activeTab}-${new Date().toISOString().slice(0, 10)}.json`;
    downloadTextFile(filename, json, 'application/json;charset=utf-8;');
    addToast(`Exported ${sourceList.length} ${sourceList.length === 1 ? 'skill' : 'skills'} to JSON`, 'success');
  }, [activeTab, customSkills, filteredTemplates, addToast]);

  const handleImportSkillsFile = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;

      setIsImporting(true);
      try {
        const text = await file.text();
        const parsed = parseSkillsImportJson(text);
        if (parsed.error) {
          addToast(parsed.error, 'error');
          return;
        }

        const remainingSlots = Math.max(0, MAX_CUSTOM_SKILLS - customSkills.length);
        if (remainingSlots === 0) {
          addToast(`Custom skill limit (${MAX_CUSTOM_SKILLS}) reached. Delete one before importing.`, 'error');
          return;
        }

        const toImport = parsed.drafts.slice(0, remainingSlots);
        let importedCount = 0;
        for (const draft of toImport) {
          await onAddSkill(draft);
          importedCount += 1;
        }

        setActiveTab('custom');
        const skippedTotal = parsed.skippedCount + Math.max(0, parsed.drafts.length - toImport.length);
        addToast(
          skippedTotal > 0
            ? `Imported ${importedCount} skills (${skippedTotal} skipped)`
            : `Imported ${importedCount} ${importedCount === 1 ? 'skill' : 'skills'}`,
          'success'
        );
      } catch (err: any) {
        addToast(err?.message || 'Could not import skills JSON', 'error');
      } finally {
        setIsImporting(false);
      }
    },
    [customSkills.length, onAddSkill, addToast]
  );

  return (
    <WorkspaceViewShell
      title="WesAI Skills"
      subtitle="Equip your AI workspace with ready-made expert templates or custom system workflows."
      isSidebarCollapsed={isSidebarCollapsed}
      mobileActions={[
        {
          id: 'skills-new',
          label: 'New custom skill',
          icon: Plus,
          onSelect: () => handleOpenCreate(),
        },
        {
          id: 'skills-import',
          label: isImporting ? 'Importing JSON…' : 'Import skills JSON',
          icon: Upload,
          disabled: isImporting,
          onSelect: () => importInputRef.current?.click(),
        },
        {
          id: 'skills-export',
          label: 'Export skills JSON',
          icon: Download,
          onSelect: handleExportSkillsJson,
        },
        {
          id: 'skills-tab-templates',
          label: 'Ready-made Templates',
          icon: Layers,
          checked: activeTab === 'templates',
          statusText: String(SKILL_TEMPLATES.length),
          dividerBefore: true,
          sectionLabel: 'Section',
          onSelect: () => setActiveTab('templates'),
        },
        {
          id: 'skills-tab-custom',
          label: 'Custom Skills',
          icon: Sparkles,
          checked: activeTab === 'custom',
          statusText: String(customSkills.length),
          onSelect: () => setActiveTab('custom'),
        },
      ]}
      headerActions={
        <div className={clsx('flex items-center', isCompact ? 'gap-1' : 'gap-1.5 sm:gap-2')}>
          <Tooltip content="Import skills from JSON" side="bottom">
            <button
              type="button"
              disabled={isImporting}
              onClick={() => importInputRef.current?.click()}
              aria-label="Import skills JSON"
              className={clsx(
                'inline-flex items-center justify-center gap-1.5 min-w-[44px] min-h-[44px] px-2.5 py-2 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-white/[0.06] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0',
                isWide ? 'lg:min-w-0 lg:min-h-0 sm:px-3 lg:py-1.5' : 'lg:min-h-0 lg:min-w-[36px] lg:py-1.5'
              )}
            >
              {isImporting ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <Upload size={14} aria-hidden="true" />}
              {isWide && <span>Import</span>}
            </button>
          </Tooltip>
          <Tooltip content="Export visible skills to JSON" side="bottom">
            <button
              type="button"
              onClick={handleExportSkillsJson}
              aria-label="Export skills JSON"
              className={clsx(
                'inline-flex items-center justify-center gap-1.5 min-w-[44px] min-h-[44px] px-2.5 py-2 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0',
                isWide ? 'lg:min-w-0 lg:min-h-0 sm:px-3 lg:py-1.5' : 'lg:min-h-0 lg:min-w-[36px] lg:py-1.5'
              )}
            >
              <Download size={14} aria-hidden="true" />
              {isWide && <span>Export</span>}
            </button>
          </Tooltip>
          <Tooltip content="New custom skill" side="bottom">
            <button
              type="button"
              onClick={() => handleOpenCreate()}
              aria-label="New custom skill"
              className={clsx(
                'inline-flex items-center justify-center gap-2 min-w-[44px] min-h-[44px] px-2.5 py-2 rounded-xl text-sm font-semibold bg-zinc-900 dark:bg-white text-white dark:text-[#020202] hover:opacity-90 transition-opacity shadow-sm whitespace-nowrap shrink-0',
                !isCompact && 'lg:min-w-0 lg:min-h-0 sm:px-3.5 lg:py-1.5'
              )}
            >
              <Plus size={16} aria-hidden="true" />
              {!isCompact && <span>{isWide ? 'New custom skill' : 'New skill'}</span>}
            </button>
          </Tooltip>
        </div>
      }
      headerSubBar={
        <div className={isShortViewport ? 'space-y-2' : 'space-y-2.5'}>
          <input
            ref={importInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportSkillsFile}
            className="hidden"
            aria-hidden="true"
          />
          {/* Tabs & Search */}
          <div
            className={clsx(
              'flex justify-between gap-2.5 min-w-0',
              isWide ? 'flex-row items-center' : 'flex-col'
            )}
          >
            <IconTabBar
              tabIdPrefix="skills-tab"
              ariaLabel="Skills sections"
              activeId={activeTab}
              onChange={(tabId) => setActiveTab(tabId)}
              items={[
                { id: 'templates', label: 'Ready-made Templates', shortLabel: 'Templates', icon: Layers, count: SKILL_TEMPLATES.length },
                { id: 'custom', label: 'Custom Skills', shortLabel: 'Custom', icon: Sparkles, count: customSkills.length },
              ]}
            />

            <div className={clsx('relative min-w-0', isWide ? 'w-64 shrink-0' : 'w-full')}>
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search skills..."
                aria-label="Search skills"
                className="w-full bg-zinc-100 dark:bg-black/30 border border-zinc-200 dark:border-white/10 rounded-xl pl-9 pr-8 py-2 sm:py-1.5 text-sm sm:text-xs text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 focus:outline-none focus:border-primary"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear skill search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                >
                  <X size={13} />
                </button>
              )}
            </div>
          </div>

          {/* Unified Category & Pinned Icon Tiles */}
          <IconTabBar<'pinned' | 'all' | SkillCategory>
            tabIdPrefix="skills-category"
            ariaLabel="Skill categories"
            asFilterGroup
            activeId={selectedCategory}
            onChange={(id) => {
              if (id === 'pinned') {
                setPinnedOnly((prev) => !prev);
              } else {
                setSelectedCategory(id);
              }
            }}
            items={[
              {
                id: 'pinned',
                label: 'Pinned',
                shortLabel: 'Pinned',
                icon: Star,
                isActive: pinnedOnly,
              },
              ...SKILL_CATEGORIES.map((cat) => {
                const iconMap: Record<'all' | SkillCategory, React.ElementType> = {
                  all: LayoutGrid,
                  coding: Code2,
                  writing: PenTool,
                  research: Globe,
                  analysis: BarChart3,
                  productivity: CheckSquare,
                  custom: Sparkles,
                };
                return {
                  id: cat.id,
                  label: cat.label,
                  shortLabel: cat.id === 'productivity' ? 'Tasks' : cat.label,
                  icon: iconMap[cat.id],
                  isActive: selectedCategory === cat.id,
                };
              }),
            ]}
          />
        </div>
      }
    >
      <div className="max-w-6xl pb-12">
        {/* Agentic Auto Skill Routing Default Banner */}
        <section
          aria-label="Auto skill picking configuration"
          className={clsx(
            'rounded-2xl border flex justify-between transition-colors min-w-0',
            isShortViewport ? 'mb-4 p-3.5 sm:p-4 gap-3' : 'mb-5 p-4 sm:p-5 gap-4',
            isWide ? 'flex-row items-center' : 'flex-col',
            isAutoDefault
              ? 'bg-primary/[0.06] border-primary/40'
              : 'bg-white dark:bg-[#111114] border-zinc-200 dark:border-white/10'
          )}
        >
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <div className="w-10 h-10 rounded-xl bg-primary/15 text-accent-ink flex items-center justify-center shrink-0">
              <Wand2 size={18} aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm sm:text-base font-semibold text-zinc-950 dark:text-white tracking-tight">
                  Auto Skill Picking
                </h2>
                {isAutoDefault && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-primary/15 text-accent-ink">
                    <Check size={11} aria-hidden="true" />
                    Default for new chats
                  </span>
                )}
              </div>
              <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 mt-1 leading-relaxed">
                Let WesAI evaluate each message and pick the best template or custom skill automatically—while still letting you override manually in any thread.
              </p>
            </div>
          </div>

          <div
            className={clsx(
              'flex flex-wrap items-center gap-2 shrink-0',
              !isWide && 'w-full'
            )}
          >
            <button
              type="button"
              onClick={async () => {
                const nextId = isAutoDefault ? null : AUTO_SKILL_ID;
                await onSaveDefaultSkill(nextId);
                addToast(
                  isAutoDefault
                    ? 'Cleared Auto skill default'
                    : 'Auto skill picking set as default for new chats',
                  'success'
                );
              }}
              className={clsx(
                'min-h-[44px] lg:min-h-0 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap',
                !isWide && 'flex-1 text-center',
                isAutoDefault
                  ? 'bg-primary/15 text-accent-ink hover:bg-primary/25'
                  : 'border border-zinc-200 dark:border-white/10 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-white/[0.06]'
              )}
            >
              {isAutoDefault ? 'Auto default active ✓' : 'Set Auto as default'}
            </button>
            {onUseAutoSkillInChat && (
              <button
                type="button"
                onClick={onUseAutoSkillInChat}
                className={clsx(
                  'inline-flex items-center justify-center gap-1.5 min-h-[44px] lg:min-h-0 px-3.5 py-2 rounded-xl text-xs font-semibold bg-zinc-900 dark:bg-white text-white dark:text-[#020202] hover:opacity-90 transition-opacity whitespace-nowrap',
                  !isWide && 'flex-1'
                )}
              >
                <Wand2 size={13} aria-hidden="true" />
                <span>Enable in active chat</span>
              </button>
            )}
          </div>
        </section>

        {activeTab === 'templates' && (
          <div role="tabpanel" aria-label="Templates" className="outline-none">
            {filteredTemplates.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-zinc-300 dark:border-white/15 py-16 px-6 text-center">
                <Layers size={32} className="mx-auto text-zinc-400 mb-2 stroke-1" />
                <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">No matching templates found</p>
                <p className="text-xs text-zinc-400 mt-1">Try adjusting your search query or category filter.</p>
              </div>
            ) : (
              <div className={clsx('grid gap-4', isWide ? 'grid-cols-2' : 'grid-cols-1')}>
                {filteredTemplates.map((skill) => {
                  const isDefault = defaultSkillId === skill.id;
                  const isExpanded = Boolean(expandedSkillIds[skill.id]);
                  return (
                    <div
                      key={skill.id}
                      className={clsx(
                        'min-w-0 rounded-2xl bg-white dark:bg-[#111114] border p-4 sm:p-5 flex flex-col justify-between transition-all duration-200 hover:shadow-md',
                        isDefault
                          ? 'border-primary/50 ring-1 ring-primary/25'
                          : 'border-zinc-200 dark:border-white/10 hover:border-zinc-300 dark:hover:border-white/20'
                      )}
                    >
                      <div>
                        {/* Header & Meta */}
                        <div className="flex items-start justify-between gap-2 mb-2">
                          <h3 className="text-base font-semibold text-zinc-950 dark:text-white tracking-tight">
                            {skill.name}
                          </h3>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {isDefault && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-primary/10 text-accent-ink">
                                <Check size={11} />
                                Default
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => handleTogglePin(skill)}
                              aria-label={pinnedSkillIds.has(skill.id) ? `Unpin ${skill.name}` : `Pin ${skill.name}`}
                              aria-pressed={pinnedSkillIds.has(skill.id)}
                              className={clsx(
                                'min-h-[36px] min-w-[36px] lg:min-h-[28px] lg:min-w-[28px] flex items-center justify-center rounded-lg transition-colors',
                                pinnedSkillIds.has(skill.id)
                                  ? 'text-amber-500 hover:bg-amber-500/10'
                                  : 'text-zinc-400 hover:text-amber-500 hover:bg-zinc-100 dark:hover:bg-white/5'
                              )}
                            >
                              <Star size={14} className={clsx(pinnedSkillIds.has(skill.id) && 'fill-current')} />
                            </button>
                          </div>
                        </div>

                        {/* Unboxed clean metadata with · separator */}
                        <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400 mb-3">
                          <span className="font-medium text-zinc-700 dark:text-zinc-300">
                            {SKILL_CATEGORY_LABELS[skill.category]}
                          </span>
                          {skill.recommendedMode && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="capitalize">{skill.recommendedMode} mode</span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span>Ready-made</span>
                        </div>

                        <p className="text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed mb-4">
                          {skill.description}
                        </p>

                        {/* Collapsible Instructions preview */}
                        <div className="mb-4">
                          <button
                            type="button"
                            onClick={() => toggleExpand(skill.id)}
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white transition-colors"
                          >
                            <span>{isExpanded ? 'Hide system instructions' : 'View instructions'}</span>
                            {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                          </button>
                          {isExpanded && (
                            <div className="mt-2.5 p-3 rounded-xl bg-zinc-50 dark:bg-black/40 border border-zinc-200 dark:border-white/10 text-xs font-mono text-zinc-700 dark:text-zinc-300 whitespace-pre-wrap leading-relaxed max-h-48 overflow-y-auto custom-scrollbar">
                              {skill.instructions}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Action footer */}
                      <div className="pt-3 border-t border-zinc-100 dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => handleToggleDefault(skill)}
                          className={clsx(
                            'min-h-[44px] lg:min-h-0 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap',
                            isDefault
                              ? 'bg-primary/10 text-accent-ink hover:bg-primary/20'
                              : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-white/5'
                          )}
                        >
                          {isDefault ? 'Default active ✓' : 'Set as default'}
                        </button>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleOpenCreate(skill)}
                            className="inline-flex items-center gap-1 min-h-[44px] lg:min-h-0 px-3 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap"
                          >
                            <Copy size={12} />
                            <span>Customize</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onUseSkillInChat(skill)}
                            className="inline-flex items-center gap-1 min-h-[44px] lg:min-h-0 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-zinc-900 dark:bg-white text-white dark:text-[#020202] hover:opacity-90 transition-opacity whitespace-nowrap"
                          >
                            <span>Use in chat</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeTab === 'custom' && (
          <div role="tabpanel" aria-label="Custom Skills" className="outline-none">
            {filteredCustom.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-zinc-300 dark:border-white/15 py-16 px-6 text-center">
                <Sparkles size={32} className="mx-auto text-zinc-400 mb-2 stroke-1" />
                <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">No custom skills created yet</p>
                <p className="text-xs text-zinc-400 mt-1 mb-5">
                  Create custom workflows or clone any ready-made template to tailor instructions to your stack.
                </p>
                <button
                  type="button"
                  onClick={() => handleOpenCreate()}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-zinc-900 dark:bg-white text-white dark:text-[#020202] hover:opacity-90 transition-opacity"
                >
                  <Plus size={15} />
                  <span>Create custom skill</span>
                </button>
              </div>
            ) : (
              <div className={clsx('grid gap-4', isWide ? 'grid-cols-2' : 'grid-cols-1')}>
                {filteredCustom.map((skill) => {
                  const isDefault = defaultSkillId === skill.id;
                  const isExpanded = Boolean(expandedSkillIds[skill.id]);
                  return (
                    <div
                      key={skill.id}
                      className={clsx(
                        'min-w-0 rounded-2xl bg-white dark:bg-[#111114] border p-4 sm:p-5 flex flex-col justify-between transition-all duration-200 hover:shadow-md',
                        isDefault
                          ? 'border-primary/50 ring-1 ring-primary/25'
                          : 'border-zinc-200 dark:border-white/10 hover:border-zinc-300 dark:hover:border-white/20'
                      )}
                    >
                      <div>
                        {/* Header & Meta */}
                        <div className="flex items-start justify-between gap-2 mb-2">
                          <h3 className="text-base font-semibold text-zinc-950 dark:text-white tracking-tight">
                            {skill.name}
                          </h3>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {isDefault && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-primary/10 text-accent-ink">
                                <Check size={11} />
                                Default
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => handleTogglePin(skill)}
                              aria-label={pinnedSkillIds.has(skill.id) ? `Unpin ${skill.name}` : `Pin ${skill.name}`}
                              aria-pressed={pinnedSkillIds.has(skill.id)}
                              className={clsx(
                                'min-h-[36px] min-w-[36px] lg:min-h-[28px] lg:min-w-[28px] flex items-center justify-center rounded-lg transition-colors',
                                pinnedSkillIds.has(skill.id)
                                  ? 'text-amber-500 hover:bg-amber-500/10'
                                  : 'text-zinc-400 hover:text-amber-500 hover:bg-zinc-100 dark:hover:bg-white/5'
                              )}
                            >
                              <Star size={14} className={clsx(pinnedSkillIds.has(skill.id) && 'fill-current')} />
                            </button>
                          </div>
                        </div>

                        {/* Unboxed clean metadata with · separator */}
                        <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400 mb-3">
                          <span className="font-medium text-zinc-700 dark:text-zinc-300">
                            {SKILL_CATEGORY_LABELS[skill.category]}
                          </span>
                          {skill.recommendedMode && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="capitalize">{skill.recommendedMode} mode</span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span>Custom</span>
                        </div>

                        <p className="text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed mb-4">
                          {skill.description || 'No description provided.'}
                        </p>

                        {/* Collapsible Instructions preview */}
                        <div className="mb-4">
                          <button
                            type="button"
                            onClick={() => toggleExpand(skill.id)}
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white transition-colors"
                          >
                            <span>{isExpanded ? 'Hide system instructions' : 'View instructions'}</span>
                            {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                          </button>
                          {isExpanded && (
                            <div className="mt-2.5 p-3 rounded-xl bg-zinc-50 dark:bg-black/40 border border-zinc-200 dark:border-white/10 text-xs font-mono text-zinc-700 dark:text-zinc-300 whitespace-pre-wrap leading-relaxed max-h-48 overflow-y-auto custom-scrollbar">
                              {skill.instructions}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Action footer */}
                      <div className="pt-3 border-t border-zinc-100 dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleToggleDefault(skill)}
                            className={clsx(
                              'min-h-[44px] lg:min-h-0 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap',
                              isDefault
                                ? 'bg-primary/10 text-accent-ink hover:bg-primary/20'
                                : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-white/5'
                            )}
                          >
                            {isDefault ? 'Default active ✓' : 'Set as default'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(skill)}
                            aria-label={`Edit skill ${skill.name}`}
                            className="min-h-[44px] min-w-[44px] lg:min-h-[32px] lg:min-w-[32px] flex items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors"
                          >
                            <Edit3 size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRequestDeleteSkill(skill)}
                            aria-label={`Delete skill ${skill.name}`}
                            className="min-h-[44px] min-w-[44px] lg:min-h-[32px] lg:min-w-[32px] flex items-center justify-center rounded-lg text-zinc-400 hover:text-red-500 hover:bg-red-500/10 transition-colors"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => onUseSkillInChat(skill)}
                          className="inline-flex items-center gap-1 min-h-[44px] lg:min-h-0 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-zinc-900 dark:bg-white text-white dark:text-[#020202] hover:opacity-90 transition-opacity whitespace-nowrap"
                        >
                          <span>Use in chat</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Skill Editor Modal */}
      {isEditorOpen &&
        createPortal(
          <div
            ref={editorDialogRef}
            tabIndex={-1}
            className="fixed inset-0 z-[100] flex items-center justify-center overflow-hidden p-3 sm:p-4 outline-none"
            role="dialog"
            aria-modal="true"
            aria-labelledby="skill-editor-title"
          >
            <div
              className="modal-backdrop fixed inset-0 transition-opacity animate-in fade-in duration-200"
              onClick={() => setIsEditorOpen(false)}
              aria-hidden="true"
            />

            <div className="modal-surface relative z-10 flex flex-col w-full max-w-2xl max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-2.5rem)] overflow-hidden animate-in fade-in zoom-in-95 duration-200">
              {/* Pinned Header */}
              <div className="shrink-0 flex items-center justify-between gap-3 px-5 sm:px-6 py-4 border-b border-zinc-200 dark:border-white/10">
                <h2 id="skill-editor-title" className="text-base sm:text-lg font-bold text-zinc-950 dark:text-white truncate">
                  {editingSkillId ? 'Edit custom skill' : 'Create custom skill'}
                </h2>
                <button
                  type="button"
                  onClick={() => setIsEditorOpen(false)}
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors shrink-0"
                  aria-label="Close skill editor"
                >
                  <X size={18} aria-hidden="true" />
                </button>
              </div>

              {/* Scrollable Form Body */}
              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 sm:px-6 py-4 custom-scrollbar">
                {editorError && (
                  <div role="alert" className="mb-4 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-600 dark:text-red-400">
                    {editorError}
                  </div>
                )}

                <div className="space-y-4 min-w-0">
              <div>
                <label htmlFor="skill-name-input" className="block text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1.5">
                  Skill Name <span className="text-red-500">*</span>
                </label>
                <input
                  id="skill-name-input"
                  type="text"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  maxLength={MAX_SKILL_NAME_LEN}
                  placeholder="e.g., Code Auditor & Security Guard"
                  className="w-full bg-zinc-50 dark:bg-black/40 border border-zinc-200 dark:border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-zinc-900 dark:text-white focus:outline-none focus:border-primary"
                />
                <div className="mt-1 text-[11px] text-zinc-400 text-right tabular-nums">
                  {draftName.length} / {MAX_SKILL_NAME_LEN}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="skill-category-select" className="block text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1.5">
                    Category
                  </label>
                  <select
                    id="skill-category-select"
                    value={draftCategory}
                    onChange={(e) => setDraftCategory(e.target.value as SkillCategory)}
                    className="w-full bg-zinc-50 dark:bg-black/40 border border-zinc-200 dark:border-white/10 rounded-xl px-3 py-2.5 text-sm text-zinc-900 dark:text-white focus:outline-none focus:border-primary"
                  >
                    <option value="coding">Coding</option>
                    <option value="writing">Writing</option>
                    <option value="research">Research</option>
                    <option value="analysis">Analysis</option>
                    <option value="productivity">Productivity</option>
                    <option value="custom">Custom</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="skill-mode-select" className="block text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1.5">
                    Recommended Chat Mode
                  </label>
                  <select
                    id="skill-mode-select"
                    value={draftMode}
                    onChange={(e) => setDraftMode(e.target.value as any)}
                    className="w-full bg-zinc-50 dark:bg-black/40 border border-zinc-200 dark:border-white/10 rounded-xl px-3 py-2.5 text-sm text-zinc-900 dark:text-white focus:outline-none focus:border-primary"
                  >
                    <option value="chat">Standard Chat</option>
                    <option value="thinking">Deep Reasoning (Thinking)</option>
                    <option value="search">Web Search</option>
                    <option value="fast">Fast Response</option>
                    <option value="image">Image Generation</option>
                    <option value="video">Video Processing</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="skill-desc-input" className="block text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1.5">
                  Description
                </label>
                <input
                  id="skill-desc-input"
                  type="text"
                  value={draftDesc}
                  onChange={(e) => setDraftDesc(e.target.value)}
                  maxLength={MAX_SKILL_DESC_LEN}
                  placeholder="Briefly describe what this skill helps accomplish..."
                  className="w-full bg-zinc-50 dark:bg-black/40 border border-zinc-200 dark:border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-zinc-900 dark:text-white focus:outline-none focus:border-primary"
                />
                <div className="mt-1 text-[11px] text-zinc-400 text-right tabular-nums">
                  {draftDesc.length} / {MAX_SKILL_DESC_LEN}
                </div>
              </div>

              <div>
                <label htmlFor="skill-instructions-input" className="block text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1.5">
                  System Instructions <span className="text-red-500">*</span>
                </label>
                <textarea
                  id="skill-instructions-input"
                  value={draftInstructions}
                  onChange={(e) => setDraftInstructions(e.target.value)}
                  maxLength={MAX_SKILL_INSTRUCTIONS_LEN}
                  rows={5}
                  placeholder="Detailed behavior rules, formatting constraints, and steps injected into the system prompt when this skill is active..."
                  className="w-full min-h-[120px] max-h-[32vh] bg-zinc-50 dark:bg-black/40 border border-zinc-200 dark:border-white/10 rounded-xl p-3 text-xs font-mono text-zinc-900 dark:text-white focus:outline-none focus:border-primary resize-y custom-scrollbar"
                />
                <div className="mt-1 text-[11px] text-zinc-400 text-right tabular-nums">
                  {draftInstructions.length.toLocaleString()} / {MAX_SKILL_INSTRUCTIONS_LEN.toLocaleString()}
                </div>
              </div>

              <div>
                <label htmlFor="skill-starter-input" className="block text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1.5">
                  Optional Starter Prompt
                </label>
                <input
                  id="skill-starter-input"
                  type="text"
                  value={draftStarter}
                  onChange={(e) => setDraftStarter(e.target.value)}
                  maxLength={MAX_SKILL_STARTER_LEN}
                  placeholder="Prefix pre-filled into message input when activating this skill..."
                  className="w-full bg-zinc-50 dark:bg-black/40 border border-zinc-200 dark:border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-zinc-900 dark:text-white focus:outline-none focus:border-primary"
                />
                <div className="mt-1 text-[11px] text-zinc-400 text-right tabular-nums">
                  {draftStarter.length} / {MAX_SKILL_STARTER_LEN}
                </div>
              </div>
                </div>
              </div>

              {/* Pinned Footer */}
              <div className="shrink-0 px-5 sm:px-6 py-3.5 border-t border-zinc-200 dark:border-white/10 bg-zinc-50/70 dark:bg-white/[0.02] flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsEditorOpen(false)}
                  className="min-h-[44px] lg:min-h-0 px-4 py-2 rounded-xl text-sm font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveSkill}
                  disabled={isSaving || !draftName.trim() || !draftInstructions.trim()}
                  className="inline-flex items-center gap-1.5 min-h-[44px] lg:min-h-0 px-5 py-2 rounded-xl text-sm font-semibold bg-zinc-900 dark:bg-white text-white dark:text-[#020202] hover:opacity-90 disabled:opacity-40 transition-opacity shadow-sm"
                >
                  {isSaving && <Loader2 size={14} className="animate-spin" aria-hidden="true" />}
                  <span>{editingSkillId ? 'Save changes' : 'Create skill'}</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </WorkspaceViewShell>
  );
};

export default SkillsView;
