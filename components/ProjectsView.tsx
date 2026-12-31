import React, { useMemo, useState, useEffect, useRef } from 'react';
import {
  FolderKanban,
  FolderPlus,
  MessageSquarePlus,
  Trash2,
  Save,
  Clock,
  ArrowUpRight,
  Plus,
  X,
  Check,
  History,
  ChevronDown,
  ChevronUp,
  Layers,
  Copy,
  Hash,
  Search,
  FolderOpen,
  Brain,
  FileCode,
  FileSpreadsheet,
  FileText,
  Globe,
  Shapes,
  Image as ImageIcon,
  BookmarkCheck,
  Wand2,
} from 'lucide-react';
import clsx from 'clsx';
import WorkspaceViewShell from './WorkspaceViewShell';
import Tooltip from './Tooltip';
import IconTabBar from './IconTabBar';
import { Project, ProjectColor, ProjectDraftInput, ProjectTemplate, Session } from '../types';
import { PROJECT_TEMPLATES } from '../data/projectTemplates';
import {
  ALLOWED_PROJECT_COLORS,
  MAX_PROJECT_DESC_LEN,
  MAX_PROJECT_INSTRUCTIONS_LEN,
  MAX_PROJECT_NAME_LEN,
  MAX_PROJECT_NOTES_LEN,
  MAX_PROJECT_PRESET_TAGS,
  PROJECT_COLOR_META,
  cloneTemplateToProjectDraft,
  computeMissingPresetTags,
  normalizeProjectPresetTags,
  parseTagInputTokens,
} from '../utils/projectUtils';
import {
  extractArtifactsFromSessions,
  type LibraryArtifactItem,
} from '../utils/artifactExtractor';
import {
  countPrivateArtifactsByProject,
  privateArtifactToLibraryItem,
  type PrivateArtifactRecord,
} from '../utils/privateArtifactUtils';
import { getCachedMemories, MEMORIES_CHANGE_EVENT } from '../services/memoryService';
import { filterProjectsForList, findProjectMemories } from '../utils/projectInsights';
import { MAX_TAG_LENGTH } from '../utils/sessionUtils';
import { useToast } from '../contexts/ToastContext';
import { useConfirm } from '../contexts/ConfirmationContext';
import { useWorkspaceLayout } from '../contexts/WorkspaceLayoutContext';

interface ProjectsViewProps {
  userId?: string;
  projects: Project[];
  sessions: Session[];
  privateArtifacts?: PrivateArtifactRecord[];
  isLoading: boolean;
  initialProjectId?: string | null;
  workspaceRecallEnabled: boolean;
  onToggleWorkspaceRecall: () => void;
  onAddProject: (draft: ProjectDraftInput) => Promise<Project>;
  onEditProject: (id: string, draft: ProjectDraftInput) => Promise<Project>;
  onRemoveProject: (id: string) => Promise<void>;
  onDetachProjectFromSessions: (projectId: string) => Promise<void>;
  onDetachProjectFromPrivateArtifacts?: (projectId: string) => Promise<void>;
  onAssignPrivateArtifactToProject?: (
    artifactId: string,
    projectId: string | null
  ) => Promise<PrivateArtifactRecord | null>;
  onUsePrivateArtifactInChat?: (record: PrivateArtifactRecord, projectId?: string) => void;
  onOpenPrivateArtifact?: (record: PrivateArtifactRecord) => void;
  onStartChatInProject: (projectId: string) => void;
  onOpenSession: (sessionId: string) => void;
  onAssignSessionToProject: (sessionId: string, projectId: string | null) => Promise<string>;
  onUpdateSessionTags: (sessionId: string, tags: string[]) => Promise<string[]>;
  onScheduleTaskInProject?: (project: Project) => void;
  onOpenArtifact?: (item: LibraryArtifactItem) => void;
  onOpenMemory?: () => void;
  isSidebarCollapsed?: boolean;
}

const EMPTY_DRAFT: ProjectDraftInput = {
  name: '',
  description: '',
  instructions: '',
  notes: '',
  color: 'indigo',
  presetTags: [],
};

interface PendingPresetTagOffer {
  sessionId: string;
  projectId: string;
}

const ProjectsView: React.FC<ProjectsViewProps> = ({
  userId,
  projects,
  sessions,
  privateArtifacts = [],
  isLoading,
  initialProjectId = null,
  workspaceRecallEnabled,
  onToggleWorkspaceRecall,
  onAddProject,
  onEditProject,
  onRemoveProject,
  onDetachProjectFromSessions,
  onDetachProjectFromPrivateArtifacts,
  onAssignPrivateArtifactToProject,
  onUsePrivateArtifactInChat,
  onOpenPrivateArtifact,
  onStartChatInProject,
  onOpenSession,
  onAssignSessionToProject,
  onUpdateSessionTags,
  onScheduleTaskInProject,
  onOpenArtifact,
  onOpenMemory,
  isSidebarCollapsed = false,
}) => {
  const { addToast } = useToast();
  const confirm = useConfirm();
  const { isCompact, isMedium, isWide } = useWorkspaceLayout();
  const [activeTab, setActiveTab] = useState<'folders' | 'templates'>('folders');
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(
    () => initialProjectId || projects[0]?.id || null
  );
  const [isCreating, setIsCreating] = useState(projects.length === 0 && !initialProjectId);
  const [draft, setDraft] = useState<ProjectDraftInput>(EMPTY_DRAFT);
  const [tagInput, setTagInput] = useState('');
  const [projectSearch, setProjectSearch] = useState('');
  const [memoryTick, setMemoryTick] = useState(0);
  const [copiedArtifactId, setCopiedArtifactId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isAddingTemplateId, setIsAddingTemplateId] = useState<string | null>(null);
  const [expandedTemplateIds, setExpandedTemplateIds] = useState<Record<string, boolean>>({});
  const [attachSessionId, setAttachSessionId] = useState('');
  const [isAttachDropdownOpen, setIsAttachDropdownOpen] = useState(false);
  const [attachArtifactId, setAttachArtifactId] = useState('');
  const [isAttachArtifactDropdownOpen, setIsAttachArtifactDropdownOpen] = useState(false);
  const [pendingTagOffer, setPendingTagOffer] = useState<PendingPresetTagOffer | null>(null);
  const editorRef = useRef<HTMLElement>(null);

  const scrollToEditorOnCompact = () => {
    if (typeof window === 'undefined' || window.matchMedia('(min-width: 1024px)').matches) return;
    requestAnimationFrame(() => {
      editorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const selectedProject = useMemo(
    () => (selectedProjectId ? projects.find((p) => p.id === selectedProjectId) ?? null : null),
    [projects, selectedProjectId]
  );

  // Keep draft synced when user picks an existing project
  useEffect(() => {
    if (!initialProjectId) return;
    if (projects.some((p) => p.id === initialProjectId)) {
      setActiveTab('folders');
      setIsCreating(false);
      setSelectedProjectId(initialProjectId);
    }
  }, [initialProjectId, projects]);

  useEffect(() => {
    const handleMemoriesChange = () => setMemoryTick((t) => t + 1);
    window.addEventListener(MEMORIES_CHANGE_EVENT, handleMemoriesChange);
    return () => window.removeEventListener(MEMORIES_CHANGE_EVENT, handleMemoriesChange);
  }, []);

  useEffect(() => {
    if (isCreating) return;
    if (selectedProject) {
      setDraft({
        name: selectedProject.name,
        description: selectedProject.description,
        instructions: selectedProject.instructions,
        notes: selectedProject.notes,
        color: selectedProject.color,
        presetTags: normalizeProjectPresetTags(selectedProject.presetTags),
      });
      setTagInput('');
    } else if (projects.length > 0) {
      setSelectedProjectId(projects[0].id);
    }
  }, [selectedProject, projects, isCreating]);

  const existingFolderNames = useMemo(
    () => new Set(projects.map((p) => p.name.trim().toLowerCase())),
    [projects]
  );

  const visibleProjects = useMemo(
    () => filterProjectsForList(projects, projectSearch),
    [projects, projectSearch]
  );

  const projectChatCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of sessions) {
      if (s.projectId && !s.archived) {
        map.set(s.projectId, (map.get(s.projectId) ?? 0) + 1);
      }
    }
    return map;
  }, [sessions]);

  const projectPrivateArtifactCounts = useMemo(
    () => countPrivateArtifactsByProject(privateArtifacts),
    [privateArtifacts]
  );

  const projectSessions = useMemo(() => {
    if (!selectedProject || isCreating) return [];
    return sessions
      .filter((s) => s.projectId === selectedProject.id && !s.archived)
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }, [sessions, selectedProject, isCreating]);

  const projectPrivateArtifacts = useMemo(() => {
    if (!selectedProject || isCreating) return [];
    return privateArtifacts
      .filter((a) => a.projectId === selectedProject.id)
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  }, [privateArtifacts, selectedProject, isCreating]);

  const unassignedPrivateArtifacts = useMemo(() => {
    if (!selectedProject || isCreating) return [];
    return privateArtifacts
      .filter((a) => a.projectId !== selectedProject.id)
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  }, [privateArtifacts, selectedProject, isCreating]);

  const projectArtifacts = useMemo(() => {
    if (!selectedProject || isCreating || projectSessions.length === 0) return [];
    return extractArtifactsFromSessions(projectSessions);
  }, [selectedProject, isCreating, projectSessions]);

  const projectMemories = useMemo(() => {
    if (!selectedProject || isCreating) return [];
    const cached = getCachedMemories(userId);
    return findProjectMemories(selectedProject, cached, 8);
  }, [selectedProject, isCreating, userId, memoryTick]);

  const unassignedSessions = useMemo(() => {
    if (!selectedProject || isCreating) return [];
    return sessions
      .filter((s) => !s.archived && s.projectId !== selectedProject.id)
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }, [sessions, selectedProject, isCreating]);

  const draftPresetTags = useMemo(
    () => normalizeProjectPresetTags(draft.presetTags),
    [draft.presetTags]
  );

  const activePendingTagOffer = useMemo(() => {
    if (!pendingTagOffer || !selectedProject || pendingTagOffer.projectId !== selectedProject.id) {
      return null;
    }
    const targetSession = sessions.find((s) => s.id === pendingTagOffer.sessionId);
    if (!targetSession || targetSession.projectId !== selectedProject.id) return null;
    const { added, merged } = computeMissingPresetTags(
      targetSession.tags,
      selectedProject.presetTags
    );
    if (added.length === 0) return null;
    return {
      sessionId: targetSession.id,
      sessionTitle: targetSession.title,
      addedTags: added,
      mergedTags: merged,
    };
  }, [pendingTagOffer, selectedProject, sessions]);

  const handleStartCreate = () => {
    setActiveTab('folders');
    setIsCreating(true);
    setSelectedProjectId(null);
    setDraft(EMPTY_DRAFT);
    setTagInput('');
    setAttachSessionId('');
    setIsAttachDropdownOpen(false);
    setAttachArtifactId('');
    setIsAttachArtifactDropdownOpen(false);
    setPendingTagOffer(null);
    scrollToEditorOnCompact();
  };

  const handleSelectProject = (project: Project) => {
    setActiveTab('folders');
    setIsCreating(false);
    setSelectedProjectId(project.id);
    setAttachSessionId('');
    setIsAttachDropdownOpen(false);
    setAttachArtifactId('');
    setIsAttachArtifactDropdownOpen(false);
    setTagInput('');
    setPendingTagOffer(null);
    scrollToEditorOnCompact();
  };

  const handleCustomizeTemplate = (template: ProjectTemplate) => {
    setActiveTab('folders');
    setIsCreating(true);
    setSelectedProjectId(null);
    setDraft(cloneTemplateToProjectDraft(template));
    setTagInput('');
    setPendingTagOffer(null);
    scrollToEditorOnCompact();
  };

  const handleUseTemplateNow = async (template: ProjectTemplate) => {
    setIsAddingTemplateId(template.id);
    try {
      const created = await onAddProject(cloneTemplateToProjectDraft(template));
      setActiveTab('folders');
      setIsCreating(false);
      setSelectedProjectId(created.id);
      setPendingTagOffer(null);
      addToast(`Added "${created.name}" project folder`, 'success');
      scrollToEditorOnCompact();
    } catch (err: any) {
      addToast(err?.message || 'Could not add template folder', 'error');
    } finally {
      setIsAddingTemplateId(null);
    }
  };

  const handleAddPresetTagsFromInput = () => {
    const parsed = parseTagInputTokens(tagInput);
    if (parsed.length === 0) {
      setTagInput('');
      return;
    }

    const next = normalizeProjectPresetTags([...draftPresetTags, ...parsed]);
    if (
      next.length === draftPresetTags.length &&
      draftPresetTags.length >= MAX_PROJECT_PRESET_TAGS
    ) {
      addToast(`Maximum ${MAX_PROJECT_PRESET_TAGS} preset tags per project`, 'info');
      return;
    }

    setDraft((prev) => ({ ...prev, presetTags: next }));
    setTagInput('');
  };

  const handleRemovePresetTag = (tagToRemove: string) => {
    setDraft((prev) => ({
      ...prev,
      presetTags: normalizeProjectPresetTags(prev.presetTags).filter((t) => t !== tagToRemove),
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.name?.trim()) {
      addToast('Project name is required', 'error');
      return;
    }

    // Flush any pending typed tag before saving so user input isn't silently lost
    const pendingTokens = tagInput.trim() ? parseTagInputTokens(tagInput) : [];
    const mergedTags = normalizeProjectPresetTags([...draftPresetTags, ...pendingTokens]);
    const finalDraft: ProjectDraftInput = {
      ...draft,
      presetTags: mergedTags,
    };

    setIsSaving(true);
    try {
      if (isCreating || !selectedProject) {
        const created = await onAddProject(finalDraft);
        setIsCreating(false);
        setSelectedProjectId(created.id);
        setTagInput('');
        addToast(`Created project "${created.name}"`, 'success');
      } else {
        const updated = await onEditProject(selectedProject.id, finalDraft);
        setTagInput('');
        addToast(`Saved "${updated.name}"`, 'success');
      }
    } catch (err: any) {
      addToast(err?.message || 'Could not save project', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleRequestDeleteProject = (target: Project) => {
    void confirm({
      title: 'Delete Project Folder?',
      message: `Delete "${target.name}"? Your chats and saved Private Artifacts will stay safe and simply become uncategorized.`,
      confirmLabel: 'Delete Project',
      variant: 'danger',
      onConfirm: async () => {
        try {
          await onDetachProjectFromSessions(target.id);
          await onDetachProjectFromPrivateArtifacts?.(target.id);
          await onRemoveProject(target.id);
          const next = projects.find((p) => p.id !== target.id);
          setSelectedProjectId(next?.id ?? null);
          if (!next) setIsCreating(true);
          setPendingTagOffer(null);
          addToast(`Deleted project "${target.name}"`, 'success');
        } catch (err: any) {
          addToast(err?.message || 'Could not delete project', 'error');
          throw err;
        }
      },
    });
  };

  const handleRequestRemoveSessionFromProject = (
    sessionId: string,
    sessionTitle: string,
    projectName: string
  ) => {
    void confirm({
      title: 'Remove chat from project?',
      message: `Remove "${sessionTitle}" from "${projectName}"? Your conversation will stay in your chat history.`,
      confirmLabel: 'Remove',
      variant: 'warning',
      onConfirm: async () => {
        await onAssignSessionToProject(sessionId, null);
        addToast(`Removed "${sessionTitle}" from "${projectName}"`, 'info');
      },
    });
  };

  const handleAttachExistingChat = async () => {
    if (!selectedProject || !attachSessionId) return;
    const targetSession = sessions.find((s) => s.id === attachSessionId);
    const sessionId = attachSessionId;
    setAttachSessionId('');
    await onAssignSessionToProject(sessionId, selectedProject.id);

    if (targetSession) {
      const { added } = computeMissingPresetTags(targetSession.tags, selectedProject.presetTags);
      setPendingTagOffer(
        added.length > 0 ? { sessionId: targetSession.id, projectId: selectedProject.id } : null
      );
    }
  };

  const handleAttachExistingArtifact = async () => {
    if (!selectedProject || !attachArtifactId || !onAssignPrivateArtifactToProject) return;
    const targetArtifact = privateArtifacts.find((a) => a.id === attachArtifactId);
    const idToAttach = attachArtifactId;
    setAttachArtifactId('');
    setIsAttachArtifactDropdownOpen(false);
    await onAssignPrivateArtifactToProject(idToAttach, selectedProject.id);
    if (targetArtifact) {
      addToast(`Moved "${targetArtifact.title}" into "${selectedProject.name}"`, 'success');
    }
  };

  const handleRemovePrivateArtifactFromProject = async (record: PrivateArtifactRecord) => {
    if (!selectedProject || !onAssignPrivateArtifactToProject) return;
    await onAssignPrivateArtifactToProject(record.id, null);
    addToast(`Removed "${record.title}" from "${selectedProject.name}"`, 'info');
  };

  const handleAcceptPendingTagOffer = async () => {
    if (!activePendingTagOffer) return;
    const offer = activePendingTagOffer;
    setPendingTagOffer(null);
    await onUpdateSessionTags(offer.sessionId, offer.mergedTags);
    addToast(
      `Applied ${offer.addedTags.map((t) => `#${t}`).join(', ')} to "${offer.sessionTitle}"`,
      'success'
    );
  };

  const headerActions = (
    <div className={clsx('flex items-center', isCompact ? 'gap-1' : 'gap-1.5 sm:gap-2')}>
      <Tooltip content={`Cross-chat recall: ${workspaceRecallEnabled ? 'On' : 'Off'}`} side="bottom">
        <button
          type="button"
          onClick={onToggleWorkspaceRecall}
          role="switch"
          aria-checked={workspaceRecallEnabled}
          aria-label={`Cross-chat recall: ${workspaceRecallEnabled ? 'On' : 'Off'}`}
          className={clsx(
            'inline-flex items-center justify-center gap-2 min-w-[44px] min-h-[44px] px-2.5 py-2 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap shrink-0',
            !isCompact && 'lg:min-w-0 lg:min-h-0 sm:px-3 lg:py-1.5',
            workspaceRecallEnabled
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : 'border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] text-zinc-600 dark:text-zinc-300'
          )}
        >
          <History size={15} className="shrink-0" aria-hidden="true" />
          {!isCompact && (
            <span>
              {isWide ? 'Cross-chat recall: ' : isMedium ? 'Recall: ' : ''}
              {workspaceRecallEnabled ? 'On' : 'Off'}
            </span>
          )}
        </button>
      </Tooltip>

      <Tooltip content="New custom folder" side="bottom">
        <button
          type="button"
          onClick={handleStartCreate}
          aria-label="New project"
          className={clsx(
            'inline-flex items-center justify-center gap-2 min-w-[44px] min-h-[44px] px-2.5 py-2 rounded-xl bg-accent-solid text-xs font-semibold shadow-sm hover:opacity-90 transition-opacity whitespace-nowrap shrink-0',
            !isCompact && 'lg:min-w-0 lg:min-h-0 sm:px-3.5 lg:py-1.5'
          )}
        >
          <FolderPlus size={15} aria-hidden="true" />
          {!isCompact && <span>{isWide ? 'New project' : 'New'}</span>}
        </button>
      </Tooltip>
    </div>
  );

  return (
    <WorkspaceViewShell
      title="Projects"
      subtitle="Organize custom folders or start from domain templates with shared instructions, notes, and preset #tags."
      headerActions={headerActions}
      mobileActions={[
        {
          id: 'projects-new',
          label: 'New project',
          icon: FolderPlus,
          onSelect: handleStartCreate,
        },
        {
          id: 'projects-recall',
          label: 'Cross-chat recall',
          icon: History,
          checked: workspaceRecallEnabled,
          statusText: workspaceRecallEnabled ? 'On' : 'Off',
          keepOpenOnSelect: true,
          onSelect: onToggleWorkspaceRecall,
        },
        {
          id: 'projects-tab-folders',
          label: 'My Folders',
          icon: FolderKanban,
          checked: activeTab === 'folders',
          statusText: String(projects.length),
          dividerBefore: true,
          sectionLabel: 'Section',
          onSelect: () => setActiveTab('folders'),
        },
        {
          id: 'projects-tab-templates',
          label: 'Starter Templates',
          icon: Layers,
          checked: activeTab === 'templates',
          statusText: String(PROJECT_TEMPLATES.length),
          onSelect: () => setActiveTab('templates'),
        },
      ]}
      isSidebarCollapsed={isSidebarCollapsed}
      headerSubBar={
        <div className="flex items-center justify-between gap-3 min-w-0 w-full">
          <IconTabBar
            tabIdPrefix="projects-tab"
            ariaLabel="Projects sections"
            activeId={activeTab}
            onChange={(tabId) => setActiveTab(tabId)}
            items={[
              {
                id: 'folders',
                label: 'My Folders',
                shortLabel: 'Folders',
                icon: FolderKanban,
                count: projects.length,
              },
              {
                id: 'templates',
                label: 'Starter Templates',
                shortLabel: 'Templates',
                icon: Layers,
                count: PROJECT_TEMPLATES.length,
              },
            ]}
          />
        </div>
      }
    >
      {activeTab === 'templates' ? (
        <div role="tabpanel" aria-label="Starter Templates" className="max-w-6xl pb-10 space-y-4">
          <div className={clsx('grid gap-4', isWide ? 'grid-cols-2' : 'grid-cols-1')}>
            {PROJECT_TEMPLATES.map((template) => {
              const colorMeta = PROJECT_COLOR_META[template.color] || PROJECT_COLOR_META.indigo;
              const isExpanded = Boolean(expandedTemplateIds[template.id]);
              const isAlreadyAdded = existingFolderNames.has(template.name.toLowerCase());
              const isAddingThis = isAddingTemplateId === template.id;

              return (
                <div
                  key={template.id}
                  className="min-w-0 rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] p-4 sm:p-5 flex flex-col justify-between transition-colors hover:border-zinc-300 dark:hover:border-white/20"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3 mb-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={clsx('w-2.5 h-2.5 rounded-full shrink-0', colorMeta.dotClass)}
                          aria-hidden="true"
                        />
                        <h3 className="text-base font-semibold text-zinc-950 dark:text-white tracking-tight truncate">
                          {template.name}
                        </h3>
                      </div>
                      {isAlreadyAdded && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-accent-ink shrink-0">
                          <Check size={12} aria-hidden="true" />
                          <span>In folders</span>
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400 mb-3 tabular-nums">
                      <span className="font-medium text-zinc-700 dark:text-zinc-300">
                        {template.categoryLabel}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{template.presetTags.length} preset tags</span>
                    </div>

                    <p className="text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed mb-3.5">
                      {template.description}
                    </p>

                    <div className="flex flex-wrap items-center gap-1.5 mb-4">
                      {template.presetTags.map((tag) => (
                        <span
                          key={tag}
                          className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-white/[0.04] text-[11px] font-mono text-zinc-700 dark:text-zinc-300"
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>

                    <div className="mb-4">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedTemplateIds((prev) => ({
                            ...prev,
                            [template.id]: !prev[template.id],
                          }))
                        }
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white transition-colors"
                      >
                        <span>{isExpanded ? 'Hide instructions & notes' : 'Preview instructions & notes'}</span>
                        {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                      </button>
                      {isExpanded && (
                        <div className="mt-2.5 p-3 rounded-xl bg-zinc-50 dark:bg-black/40 border border-zinc-200 dark:border-white/10 text-xs font-mono text-zinc-700 dark:text-zinc-300 whitespace-pre-wrap leading-relaxed max-h-48 overflow-y-auto custom-scrollbar space-y-2">
                          <div>{template.instructions}</div>
                          <div className="pt-2 border-t border-zinc-200/70 dark:border-white/10 text-zinc-500 dark:text-zinc-400">
                            {template.notes}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="pt-3 border-t border-zinc-100 dark:border-white/[0.06] flex flex-wrap items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => handleCustomizeTemplate(template)}
                      className="inline-flex items-center gap-1.5 min-h-[44px] lg:min-h-0 px-3 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0"
                    >
                      <Copy size={12} aria-hidden="true" />
                      <span>Customize</span>
                    </button>
                    <button
                      type="button"
                      disabled={isAddingThis}
                      onClick={() => handleUseTemplateNow(template)}
                      className="inline-flex items-center gap-1.5 min-h-[44px] lg:min-h-0 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-zinc-900 dark:bg-white text-white dark:text-[#020202] hover:opacity-90 disabled:opacity-50 transition-opacity whitespace-nowrap shrink-0"
                    >
                      <Plus size={13} aria-hidden="true" />
                      <span>{isAddingThis ? 'Adding…' : 'Use template'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div
          role="tabpanel"
          aria-label="My Folders"
          className={clsx(
            'grid gap-5 items-start pb-10',
            isWide ? 'grid-cols-1 lg:grid-cols-12' : 'grid-cols-1'
          )}
        >
          {/* Left: Project List */}
          <section
            aria-label="Workspace projects"
            className={clsx(
              'rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] p-3 space-y-2',
              isWide && 'lg:col-span-4'
            )}
          >
            <div className="flex items-center justify-between px-2 py-1">
              <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">
                Folders
              </span>
              <span className="text-xs font-mono tabular-nums text-zinc-400 dark:text-zinc-500">
                {projects.length}
              </span>
            </div>

            {isLoading && projects.length === 0 ? (
              <div className="py-8 text-center text-xs text-zinc-400">Loading projects…</div>
            ) : projects.length === 0 ? (
              <div className="py-7 px-3 text-center space-y-3">
                <FolderKanban size={24} className="mx-auto text-zinc-400" />
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Create a custom folder on the right or start fast from a domain template.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab('templates')}
                  className="inline-flex items-center gap-1.5 min-h-[40px] lg:min-h-0 px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-white/10 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-white/[0.06] transition-colors"
                >
                  <Layers size={13} aria-hidden="true" />
                  <span>Browse Starter Templates</span>
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                {projects.length > 1 && (
                  <div className="relative">
                    <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" aria-hidden="true" />
                    <input
                      type="text"
                      value={projectSearch}
                      onChange={(e) => setProjectSearch(e.target.value)}
                      placeholder="Filter folders or #tags…"
                      aria-label="Filter project folders"
                      className="w-full pl-8 pr-7 py-1.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0b0b0e] text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-primary"
                    />
                    {projectSearch && (
                      <button
                        type="button"
                        onClick={() => setProjectSearch('')}
                        aria-label="Clear folder filter"
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                      >
                        <X size={12} />
                      </button>
                    )}
                  </div>
                )}

                {visibleProjects.length === 0 ? (
                  <div className="py-5 text-center text-xs text-zinc-400">
                    No folders match "{projectSearch.trim()}"
                  </div>
                ) : (
                  <div className={clsx('space-y-1 overflow-y-auto custom-scrollbar', isWide ? 'max-h-none' : 'max-h-56')}>
                    {visibleProjects.map((project) => {
                      const isSelected = !isCreating && selectedProject?.id === project.id;
                      const colorMeta = PROJECT_COLOR_META[project.color] || PROJECT_COLOR_META.indigo;
                      const chatCount = projectChatCounts.get(project.id) ?? 0;
                      const artifactCount = projectPrivateArtifactCounts.get(project.id) ?? 0;
                      const presetTags = normalizeProjectPresetTags(project.presetTags);
                      return (
                        <button
                          key={project.id}
                          type="button"
                          onClick={() => handleSelectProject(project)}
                          title={
                            artifactCount > 0
                              ? `${chatCount} chats · ${artifactCount} saved artifacts`
                              : `${chatCount} chats`
                          }
                          className={clsx(
                            'w-full min-h-[48px] flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl text-left transition-colors',
                            isSelected
                              ? 'bg-zinc-100 dark:bg-white/[0.08] text-zinc-950 dark:text-white'
                              : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-white/[0.04]'
                          )}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={clsx('w-2.5 h-2.5 rounded-full shrink-0', colorMeta.dotClass)}
                              aria-hidden="true"
                            />
                            <div className="min-w-0">
                              <div className="text-sm font-medium truncate">{project.name}</div>
                              {presetTags.length > 0 ? (
                                <div className="text-[11px] font-mono text-zinc-400 dark:text-zinc-500 truncate">
                                  {presetTags.map((t) => `#${t}`).join(' · ')}
                                </div>
                              ) : project.description ? (
                                <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                                  {project.description}
                                </div>
                              ) : null}
                            </div>
                          </div>
                          <span className="text-[11px] font-mono tabular-nums text-zinc-400 dark:text-zinc-500 shrink-0">
                            {chatCount}
                            {artifactCount > 0 ? ` · ${artifactCount}` : ''}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Right: Project Editor + Linked Chats */}
          <section
            ref={editorRef}
            aria-label={isCreating ? 'Create project' : 'Project settings and chats'}
            className={clsx('space-y-5 scroll-mt-4', isWide && 'lg:col-span-8')}
          >
            <form
              onSubmit={handleSave}
              className={clsx(
                'rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] space-y-4',
                isWide ? 'p-5 sm:p-6' : 'p-4'
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-zinc-100 dark:border-white/10">
                <div className="min-w-0">
                  <h2 className="text-base font-semibold text-zinc-950 dark:text-white truncate">
                    {isCreating
                      ? draft.name.trim()
                        ? `Create "${draft.name.trim()}"`
                        : 'Create Custom Folder'
                      : selectedProject?.name || 'Project Workspace'}
                  </h2>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                    Chats in this folder automatically inherit these instructions, preset #tags, and same-project recall.
                  </p>
                </div>

                {isCreating ? (
                  <button
                    type="button"
                    onClick={() => setActiveTab('templates')}
                    className="inline-flex items-center gap-1.5 min-h-[40px] lg:min-h-0 px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-white/10 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0"
                  >
                    <Layers size={13} aria-hidden="true" />
                    <span>Browse templates</span>
                  </button>
                ) : (
                  selectedProject && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onStartChatInProject(selectedProject.id)}
                        className="inline-flex items-center gap-1.5 min-h-[44px] lg:min-h-0 px-3 py-2 lg:py-1.5 rounded-lg bg-zinc-900 dark:bg-white text-white dark:text-zinc-950 text-xs font-medium hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
                      >
                        <MessageSquarePlus size={13} />
                        <span>New chat</span>
                      </button>

                      {onScheduleTaskInProject && (
                        <button
                          type="button"
                          onClick={() => onScheduleTaskInProject(selectedProject)}
                          className="inline-flex items-center gap-1.5 min-h-[44px] lg:min-h-0 px-3 py-2 lg:py-1.5 rounded-lg border border-zinc-200 dark:border-white/10 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0"
                        >
                          <Clock size={13} />
                          <span>Schedule task</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleRequestDeleteProject(selectedProject)}
                        aria-label={`Delete project ${selectedProject.name}`}
                        className="min-h-[44px] min-w-[44px] lg:min-h-[32px] lg:min-w-[32px] flex items-center justify-center rounded-lg text-zinc-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  )
                )}
              </div>

              <div className={clsx('grid gap-4', isCompact ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-3')}>
                <div className={clsx(!isCompact && 'sm:col-span-2')}>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                    Project name
                  </label>
                  <input
                    type="text"
                    value={draft.name}
                    onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
                    maxLength={MAX_PROJECT_NAME_LEN}
                    placeholder="e.g. Q4 Product Launch"
                    required
                    className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0b0b0e] text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-primary"
                  />
                </div>

                <div>
                  <span className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                    Color tag
                  </span>
                  <div className="flex flex-wrap items-center gap-2.5 pt-1.5">
                    {ALLOWED_PROJECT_COLORS.map((colorKey: ProjectColor) => {
                      const meta = PROJECT_COLOR_META[colorKey];
                      const selected = (draft.color || 'indigo') === colorKey;
                      return (
                        <button
                          key={colorKey}
                          type="button"
                          onClick={() => setDraft((prev) => ({ ...prev, color: colorKey }))}
                          aria-label={`Select ${meta.label} color`}
                          aria-pressed={selected}
                          className={clsx(
                            'w-9 h-9 lg:w-7 lg:h-7 rounded-full flex items-center justify-center transition-transform',
                            meta.dotClass,
                            selected
                              ? `ring-2 ring-offset-2 ring-offset-white dark:ring-offset-[#111114] ${meta.ringClass} scale-110`
                              : 'opacity-75 hover:opacity-100'
                          )}
                        >
                          {selected && <Check size={12} className="text-white" strokeWidth={3} />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Summary
                </label>
                <input
                  type="text"
                  value={draft.description || ''}
                  onChange={(e) => setDraft((prev) => ({ ...prev, description: e.target.value }))}
                  maxLength={MAX_PROJECT_DESC_LEN}
                  placeholder="One-line goal or scope for this project"
                  className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0b0b0e] text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-primary"
                />
              </div>

              {/* Preset Tags Editor */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <div>
                    <label
                      htmlFor="project-preset-tag-input"
                      className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
                    >
                      Preset tags
                    </label>
                    <span className="ml-2 text-[11px] text-zinc-400 dark:text-zinc-500">
                      Auto-applied to new chats in this folder
                    </span>
                  </div>
                  <span className="text-[11px] font-mono tabular-nums text-zinc-400 shrink-0">
                    {draftPresetTags.length}/{MAX_PROJECT_PRESET_TAGS}
                  </span>
                </div>

                {draftPresetTags.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 mb-2">
                    {draftPresetTags.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => handleRemovePresetTag(tag)}
                        aria-label={`Remove preset tag #${tag}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-white/[0.05] text-xs font-mono text-zinc-800 dark:text-zinc-200 hover:border-red-400/50 hover:text-red-600 dark:hover:text-red-400 transition-colors"
                      >
                        <span>#{tag}</span>
                        <X size={11} aria-hidden="true" />
                      </button>
                    ))}
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <div className="relative flex-1 min-w-0">
                    <Hash
                      size={13}
                      aria-hidden="true"
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400"
                    />
                    <input
                      id="project-preset-tag-input"
                      type="text"
                      value={tagInput}
                      disabled={draftPresetTags.length >= MAX_PROJECT_PRESET_TAGS}
                      onChange={(e) => setTagInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ',') {
                          e.preventDefault();
                          handleAddPresetTagsFromInput();
                        }
                      }}
                      maxLength={MAX_TAG_LENGTH * 2}
                      placeholder={
                        draftPresetTags.length >= MAX_PROJECT_PRESET_TAGS
                          ? `Maximum ${MAX_PROJECT_PRESET_TAGS} preset tags reached`
                          : 'Add preset tag (e.g. coding, launch, docs)…'
                      }
                      className="w-full pl-8 pr-3 py-2 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0b0b0e] text-xs sm:text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-primary disabled:opacity-50"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleAddPresetTagsFromInput}
                    disabled={
                      !tagInput.trim() || draftPresetTags.length >= MAX_PROJECT_PRESET_TAGS
                    }
                    className="inline-flex items-center justify-center gap-1 min-h-[40px] lg:min-h-[38px] px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-white/10 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-white/[0.06] disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Plus size={13} aria-hidden="true" />
                    <span>Add tag</span>
                  </button>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Project instructions
                  </label>
                  <span className="text-[11px] font-mono tabular-nums text-zinc-400">
                    {(draft.instructions || '').length}/{MAX_PROJECT_INSTRUCTIONS_LEN}
                  </span>
                </div>
                <textarea
                  value={draft.instructions || ''}
                  onChange={(e) => setDraft((prev) => ({ ...prev, instructions: e.target.value }))}
                  maxLength={MAX_PROJECT_INSTRUCTIONS_LEN}
                  rows={3}
                  placeholder="Tone, coding standards, constraints, or formatting rules specific to this project..."
                  className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0b0b0e] text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-primary resize-y"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Pinned knowledge notes
                  </label>
                  <span className="text-[11px] font-mono tabular-nums text-zinc-400">
                    {(draft.notes || '').length}/{MAX_PROJECT_NOTES_LEN}
                  </span>
                </div>
                <textarea
                  value={draft.notes || ''}
                  onChange={(e) => setDraft((prev) => ({ ...prev, notes: e.target.value }))}
                  maxLength={MAX_PROJECT_NOTES_LEN}
                  rows={4}
                  placeholder="Key specs, links, decisions, or reference context every chat in this project should know..."
                  className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0b0b0e] text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-primary resize-y"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                {isCreating && projects.length > 0 && (
                  <button
                    type="button"
                    onClick={() => handleSelectProject(projects[0])}
                    className="min-h-[44px] lg:min-h-0 px-3.5 py-2 rounded-xl text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors"
                  >
                    Cancel
                  </button>
                )}
                <button
                  type="submit"
                  disabled={isSaving || !draft.name?.trim()}
                  className="inline-flex items-center gap-2 min-h-[44px] lg:min-h-0 px-4 py-2 rounded-xl bg-accent-solid text-xs font-semibold shadow-sm hover:opacity-90 disabled:opacity-50 transition-opacity whitespace-nowrap"
                >
                  <Save size={14} />
                  <span>
                    {isSaving
                      ? 'Saving…'
                      : isCreating
                      ? 'Create project'
                      : 'Save changes'}
                  </span>
                </button>
              </div>
            </form>

            {!isCreating && selectedProject && (
              <div className={clsx('rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] space-y-4', isWide ? 'p-5' : 'p-4')}>
                <div className={clsx('flex justify-between gap-3', isWide ? 'flex-row items-center' : 'flex-col')}>
                  <div>
                    <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">
                      Chats in this project ({projectSessions.length})
                    </h3>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      Sibling chats in this folder automatically receive priority boost in cross-chat recall.
                    </p>
                  </div>

                  {unassignedSessions.length > 0 && (
                    <div className={clsx('flex items-stretch gap-2 min-w-0', isCompact ? 'flex-col w-full' : 'flex-row items-center w-auto')}>
                      <div className={clsx('relative', isCompact ? 'w-full' : 'w-60')}>
                        <button
                          type="button"
                          onClick={() => setIsAttachDropdownOpen((prev) => !prev)}
                          aria-haspopup="listbox"
                          aria-expanded={isAttachDropdownOpen}
                          aria-label="Select existing chat to move into project"
                          className="w-full flex items-center justify-between gap-2 min-h-[44px] px-3 py-2 rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0b0b0e] text-xs text-zinc-800 dark:text-zinc-200 focus:outline-none focus:border-primary truncate"
                        >
                          <span className="truncate">
                            {unassignedSessions.find((s) => s.id === attachSessionId)?.title || 'Move existing chat…'}
                          </span>
                          <ChevronDown size={14} className="shrink-0 text-zinc-400" />
                        </button>

                        {isAttachDropdownOpen && (
                          <div
                            role="listbox"
                            aria-label="Unassigned chats"
                            className="absolute left-0 right-0 top-full mt-1.5 z-40 max-h-60 overflow-y-auto rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#18181b] shadow-xl p-1 space-y-0.5 custom-scrollbar"
                          >
                            <button
                              type="button"
                              role="option"
                              aria-selected={!attachSessionId}
                              onClick={() => {
                                setAttachSessionId('');
                                setIsAttachDropdownOpen(false);
                              }}
                              className="w-full text-left px-2.5 py-2 rounded-lg text-xs font-medium text-zinc-500 hover:bg-zinc-100 dark:hover:bg-white/5 truncate"
                            >
                              Move existing chat…
                            </button>
                            {unassignedSessions.slice(0, 40).map((s) => {
                              const isSelected = s.id === attachSessionId;
                              return (
                                <button
                                  key={s.id}
                                  type="button"
                                  role="option"
                                  aria-selected={isSelected}
                                  onClick={() => {
                                    setAttachSessionId(s.id);
                                    setIsAttachDropdownOpen(false);
                                  }}
                                  className={clsx(
                                    'w-full text-left px-2.5 py-2 rounded-lg text-xs font-medium truncate transition-colors',
                                    isSelected
                                      ? 'bg-primary/10 text-accent-ink'
                                      : 'text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/5'
                                  )}
                                >
                                  {s.title}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={handleAttachExistingChat}
                        disabled={!attachSessionId}
                        aria-label="Add selected chat to project"
                        className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2.5 sm:py-2 rounded-lg bg-zinc-900 dark:bg-white text-white dark:text-zinc-950 text-xs font-medium disabled:opacity-40 w-full sm:w-auto shrink-0"
                      >
                        <Plus size={14} />
                        <span>Add</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Contextual offer to apply preset tags when an existing chat is attached */}
                {activePendingTagOffer && (
                  <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-primary/30 bg-primary/5 text-xs">
                    <div className="min-w-0 text-zinc-700 dark:text-zinc-200">
                      Apply folder preset tags{' '}
                      <span className="font-mono font-semibold text-accent-ink">
                        {activePendingTagOffer.addedTags.map((t) => `#${t}`).join(' ')}
                      </span>{' '}
                      to <span className="font-medium">"{activePendingTagOffer.sessionTitle}"</span>?
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={handleAcceptPendingTagOffer}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-zinc-900 dark:bg-white text-white dark:text-zinc-950 font-semibold hover:opacity-90 transition-opacity whitespace-nowrap"
                      >
                        <Check size={12} aria-hidden="true" />
                        <span>Apply tags</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingTagOffer(null)}
                        aria-label="Dismiss preset tag offer"
                        className="p-1 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                      >
                        <X size={13} />
                      </button>
                    </div>
                  </div>
                )}

                {projectSessions.length === 0 ? (
                  <div className="py-6 text-center text-xs text-zinc-500 dark:text-zinc-400 border border-dashed border-zinc-200 dark:border-white/10 rounded-xl">
                    No chats assigned yet. Start a new chat or move an existing one into this folder.
                  </div>
                ) : (
                  <div className="divide-y divide-zinc-100 dark:divide-white/[0.06]">
                    {projectSessions.map((session) => (
                      <div
                        key={session.id}
                        className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                      >
                        <button
                          type="button"
                          onClick={() => onOpenSession(session.id)}
                          className="flex items-center gap-2 min-h-[44px] lg:min-h-0 min-w-0 flex-1 text-left group"
                        >
                          <span className="text-sm font-medium text-zinc-800 dark:text-zinc-200 group-hover:text-accent-ink truncate">
                            {session.title}
                          </span>
                          <ArrowUpRight
                            size={13}
                            className="shrink-0 text-zinc-400 opacity-0 group-hover:opacity-100 transition-opacity"
                          />
                        </button>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-[11px] font-mono tabular-nums text-zinc-400">
                            {new Date(session.updatedAt).toLocaleDateString()}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              handleRequestRemoveSessionFromProject(
                                session.id,
                                session.title,
                                selectedProject.name
                              )
                            }
                            aria-label={`Remove ${session.title} from ${selectedProject.name}`}
                            className="min-h-[44px] min-w-[44px] lg:min-h-[30px] lg:min-w-[30px] flex items-center justify-center rounded-md text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors"
                          >
                            <X size={13} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {!isCreating && selectedProject && (
              <div className="rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] p-4 sm:p-5 space-y-4">
                <div className={clsx('flex justify-between gap-3', isWide ? 'flex-row items-center' : 'flex-col')}>
                  <div>
                    <h3 className="text-sm font-semibold text-zinc-900 dark:text-white flex items-center gap-2 tabular-nums">
                      <FolderOpen size={15} className="text-accent-ink" aria-hidden="true" />
                      <span>
                        Project Artifacts ({projectPrivateArtifacts.length + projectArtifacts.length})
                      </span>
                    </h3>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                      Saved Private Artifacts and generated outputs ready to preview or iterate in chat with this project&apos;s instructions.
                    </p>
                  </div>

                  {unassignedPrivateArtifacts.length > 0 && onAssignPrivateArtifactToProject && (
                    <div className={clsx('flex items-stretch gap-2 min-w-0', isCompact ? 'flex-col w-full' : 'flex-row items-center w-auto')}>
                      <div className={clsx('relative', isCompact ? 'w-full' : 'w-60')}>
                        <button
                          type="button"
                          onClick={() => setIsAttachArtifactDropdownOpen((prev) => !prev)}
                          aria-haspopup="listbox"
                          aria-expanded={isAttachArtifactDropdownOpen}
                          aria-label="Select saved private artifact to move into project"
                          className="w-full flex items-center justify-between gap-2 min-h-[44px] px-3 py-2 rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0b0b0e] text-xs text-zinc-800 dark:text-zinc-200 focus:outline-none focus:border-primary truncate"
                        >
                          <span className="truncate">
                            {unassignedPrivateArtifacts.find((a) => a.id === attachArtifactId)?.title ||
                              'Move saved artifact…'}
                          </span>
                          <ChevronDown size={14} className="shrink-0 text-zinc-400" />
                        </button>

                        {isAttachArtifactDropdownOpen && (
                          <div
                            role="listbox"
                            aria-label="Unassigned private artifacts"
                            className="absolute left-0 right-0 top-full mt-1.5 z-40 max-h-60 overflow-y-auto rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#18181b] shadow-xl p-1 space-y-0.5 custom-scrollbar"
                          >
                            <button
                              type="button"
                              role="option"
                              aria-selected={!attachArtifactId}
                              onClick={() => {
                                setAttachArtifactId('');
                                setIsAttachArtifactDropdownOpen(false);
                              }}
                              className="w-full text-left px-2.5 py-2 rounded-lg text-xs font-medium text-zinc-500 hover:bg-zinc-100 dark:hover:bg-white/5 truncate"
                            >
                              Move saved artifact…
                            </button>
                            {unassignedPrivateArtifacts.slice(0, 40).map((art) => {
                              const isSelected = art.id === attachArtifactId;
                              return (
                                <button
                                  key={art.id}
                                  type="button"
                                  role="option"
                                  aria-selected={isSelected}
                                  onClick={() => {
                                    setAttachArtifactId(art.id);
                                    setIsAttachArtifactDropdownOpen(false);
                                  }}
                                  className={clsx(
                                    'w-full text-left px-2.5 py-2 rounded-lg text-xs font-medium truncate transition-colors',
                                    isSelected
                                      ? 'bg-primary/10 text-accent-ink'
                                      : 'text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/5'
                                  )}
                                >
                                  {art.title}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={handleAttachExistingArtifact}
                        disabled={!attachArtifactId}
                        aria-label="Add selected artifact to project"
                        className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2.5 sm:py-2 rounded-lg bg-zinc-900 dark:bg-white text-white dark:text-zinc-950 text-xs font-medium disabled:opacity-40 w-full sm:w-auto shrink-0"
                      >
                        <Plus size={14} />
                        <span>Add</span>
                      </button>
                    </div>
                  )}
                </div>

                {projectPrivateArtifacts.length === 0 && projectArtifacts.length === 0 ? (
                  <div className="py-5 text-center text-xs text-zinc-500 dark:text-zinc-400 border border-dashed border-zinc-200 dark:border-white/10 rounded-xl">
                    No saved Private Artifacts or chat outputs in this project yet.
                  </div>
                ) : (
                  <div className="space-y-4">
                    {projectPrivateArtifacts.length > 0 && (
                      <div className="space-y-2">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                          <BookmarkCheck size={12} className="text-accent-ink" aria-hidden="true" />
                          <span>Saved Private Artifacts ({projectPrivateArtifacts.length})</span>
                        </div>
                        <div className={clsx('grid gap-2.5', isCompact ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2')}>
                          {projectPrivateArtifacts.map((record) => {
                            const KindIcon =
                              record.kind === 'html'
                                ? Globe
                                : record.kind === 'svg'
                                ? Shapes
                                : record.kind === 'csv'
                                ? FileSpreadsheet
                                : record.kind === 'markdown'
                                ? FileText
                                : FileCode;
                            const isJustCopied = copiedArtifactId === record.id;
                            return (
                              <div
                                key={record.id}
                                className="flex flex-col gap-2.5 p-3 rounded-xl border border-zinc-200/80 dark:border-white/10 bg-zinc-50/70 dark:bg-[#0b0b0e] hover:border-zinc-300 dark:hover:border-white/20 transition-colors min-w-0"
                              >
                                <div className="flex items-start justify-between gap-2 min-w-0">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (onOpenPrivateArtifact) {
                                        onOpenPrivateArtifact(record);
                                      } else if (onOpenArtifact) {
                                        onOpenArtifact(privateArtifactToLibraryItem(record));
                                      }
                                    }}
                                    className="flex items-center gap-2.5 min-w-0 flex-1 text-left group"
                                  >
                                    <div className="w-8 h-8 rounded-lg bg-primary/10 text-accent-ink flex items-center justify-center shrink-0">
                                      <KindIcon size={15} aria-hidden="true" />
                                    </div>
                                    <div className="min-w-0">
                                      <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 group-hover:text-accent-ink truncate">
                                        {record.title}
                                      </div>
                                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                                        {record.kind.toUpperCase()} · {record.fileName}
                                        {record.note ? ` · ${record.note}` : ''}
                                      </div>
                                    </div>
                                  </button>

                                  {onAssignPrivateArtifactToProject && (
                                    <Tooltip content={`Remove "${record.title}" from folder`} side="top">
                                      <button
                                        type="button"
                                        onClick={() => void handleRemovePrivateArtifactFromProject(record)}
                                        aria-label={`Remove ${record.title} from ${selectedProject.name}`}
                                        className="min-h-[36px] min-w-[36px] sm:min-h-[28px] sm:min-w-[28px] flex items-center justify-center rounded-md text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-100 hover:bg-zinc-200/60 dark:hover:bg-white/10 transition-colors shrink-0"
                                      >
                                        <X size={13} aria-hidden="true" />
                                      </button>
                                    </Tooltip>
                                  )}
                                </div>

                                <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-200/70 dark:border-white/[0.06]">
                                  {onUsePrivateArtifactInChat ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onUsePrivateArtifactInChat(record, selectedProject.id)
                                      }
                                      className="inline-flex items-center gap-1.5 min-h-[36px] sm:min-h-[28px] px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-primary/10 text-accent-ink border border-primary/20 hover:bg-primary/20 transition-colors whitespace-nowrap"
                                    >
                                      <Wand2 size={12} aria-hidden="true" />
                                      <span>Iterate in Chat</span>
                                    </button>
                                  ) : (
                                    <span />
                                  )}

                                  <div className="flex items-center gap-1 shrink-0">
                                    <Tooltip content={isJustCopied ? 'Copied' : 'Copy content'} side="top">
                                      <button
                                        type="button"
                                        onClick={async () => {
                                          try {
                                            await navigator.clipboard.writeText(record.content);
                                            setCopiedArtifactId(record.id);
                                            addToast(`Copied "${record.title}"`, 'success');
                                            setTimeout(
                                              () =>
                                                setCopiedArtifactId((prev) =>
                                                  prev === record.id ? null : prev
                                                ),
                                              1800
                                            );
                                          } catch {
                                            addToast('Could not copy artifact content', 'error');
                                          }
                                        }}
                                        aria-label={`Copy ${record.title}`}
                                        className="min-h-[36px] min-w-[36px] sm:min-h-[28px] sm:min-w-[28px] flex items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-100 hover:bg-zinc-200/60 dark:hover:bg-white/10 transition-colors"
                                      >
                                        {isJustCopied ? (
                                          <Check size={13} className="text-emerald-500" />
                                        ) : (
                                          <Copy size={13} />
                                        )}
                                      </button>
                                    </Tooltip>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {projectArtifacts.length > 0 && (
                      <div className="space-y-2">
                        {projectPrivateArtifacts.length > 0 && (
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                            Generated in Project Chats ({projectArtifacts.length})
                          </div>
                        )}
                        <div className={clsx('grid gap-2.5', isCompact ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2')}>
                          {projectArtifacts.slice(0, 8).map((item) => {
                            const KindIcon =
                              item.kind === 'html'
                                ? Globe
                                : item.kind === 'svg'
                                ? Shapes
                                : item.kind === 'csv'
                                ? FileSpreadsheet
                                : item.kind === 'markdown'
                                ? FileText
                                : item.kind === 'image'
                                ? ImageIcon
                                : FileCode;
                            const isJustCopied = copiedArtifactId === item.id;
                            return (
                              <div
                                key={item.id}
                                className="flex items-center justify-between gap-2 p-3 rounded-xl border border-zinc-200/80 dark:border-white/10 bg-zinc-50/70 dark:bg-[#0b0b0e] hover:border-zinc-300 dark:hover:border-white/20 transition-colors min-w-0"
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (onOpenArtifact) {
                                      onOpenArtifact(item);
                                    } else {
                                      onOpenSession(item.sessionId);
                                    }
                                  }}
                                  className="flex items-center gap-2.5 min-w-0 flex-1 text-left group"
                                >
                                  <div className="w-8 h-8 rounded-lg bg-primary/10 text-accent-ink flex items-center justify-center shrink-0">
                                    <KindIcon size={15} aria-hidden="true" />
                                  </div>
                                  <div className="min-w-0">
                                    <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 group-hover:text-accent-ink truncate">
                                      {item.title}
                                    </div>
                                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                                      {item.kind.toUpperCase()} · {item.sessionTitle}
                                    </div>
                                  </div>
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      await navigator.clipboard.writeText(item.content);
                                      setCopiedArtifactId(item.id);
                                      addToast(`Copied "${item.title}"`, 'success');
                                      setTimeout(() => setCopiedArtifactId((prev) => (prev === item.id ? null : prev)), 1800);
                                    } catch {
                                      addToast('Could not copy artifact content', 'error');
                                    }
                                  }}
                                  aria-label={`Copy ${item.title}`}
                                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-100 hover:bg-zinc-200/60 dark:hover:bg-white/10 transition-colors shrink-0"
                                >
                                  {isJustCopied ? <Check size={14} className="text-emerald-500" /> : <Copy size={14} />}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {!isCreating && selectedProject && (
              <div className="rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-zinc-900 dark:text-white flex items-center gap-2">
                      <Brain size={15} className="text-accent-ink" aria-hidden="true" />
                      <span>Related Memories ({projectMemories.length})</span>
                    </h3>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                      Personal Intelligence matched by this folder's name and preset #tags.
                    </p>
                  </div>
                  {onOpenMemory && (
                    <button
                      type="button"
                      onClick={onOpenMemory}
                      className="inline-flex items-center gap-1 min-h-[36px] px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-white/10 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-white/[0.06] transition-colors shrink-0"
                    >
                      <span>Manage in Memory</span>
                      <ArrowUpRight size={13} aria-hidden="true" />
                    </button>
                  )}
                </div>

                {projectMemories.length === 0 ? (
                  <div className="py-5 text-center text-xs text-zinc-500 dark:text-zinc-400 border border-dashed border-zinc-200 dark:border-white/10 rounded-xl">
                    No saved memories match this project's preset #tags or title yet.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {projectMemories.map((mem) => (
                      <div
                        key={mem.id}
                        className="p-3 rounded-xl border border-zinc-200/70 dark:border-white/10 bg-zinc-50/70 dark:bg-[#0b0b0e] space-y-1.5"
                      >
                        <p className="text-xs sm:text-sm text-zinc-800 dark:text-zinc-200 leading-relaxed">
                          {mem.content}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                          <span className="font-medium text-accent-ink">{mem.tag}</span>
                          <span aria-hidden="true">·</span>
                          <span className="capitalize">{mem.source}</span>
                          {(mem.contextTags || []).map((tag) => (
                            <span
                              key={tag}
                              className="px-1.5 py-0.5 rounded bg-zinc-200/60 dark:bg-white/[0.06] font-mono text-[10px] text-zinc-600 dark:text-zinc-300"
                            >
                              #{tag}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      )}
    </WorkspaceViewShell>
  );
};

export default ProjectsView;
