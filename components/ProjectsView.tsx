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
} from 'lucide-react';
import clsx from 'clsx';
import WorkspaceViewShell from './WorkspaceViewShell';
import Tooltip from './Tooltip';
import ConfirmationModal from './ConfirmationModal';
import { Project, ProjectColor, ProjectDraftInput, Session } from '../types';
import {
  ALLOWED_PROJECT_COLORS,
  MAX_PROJECT_DESC_LEN,
  MAX_PROJECT_INSTRUCTIONS_LEN,
  MAX_PROJECT_NAME_LEN,
  MAX_PROJECT_NOTES_LEN,
  PROJECT_COLOR_META,
} from '../utils/projectUtils';
import { useToast } from '../contexts/ToastContext';

interface ProjectsViewProps {
  projects: Project[];
  sessions: Session[];
  isLoading: boolean;
  workspaceRecallEnabled: boolean;
  onToggleWorkspaceRecall: () => void;
  onAddProject: (draft: ProjectDraftInput) => Promise<Project>;
  onEditProject: (id: string, draft: ProjectDraftInput) => Promise<Project>;
  onRemoveProject: (id: string) => Promise<void>;
  onDetachProjectFromSessions: (projectId: string) => Promise<void>;
  onStartChatInProject: (projectId: string) => void;
  onOpenSession: (sessionId: string) => void;
  onAssignSessionToProject: (sessionId: string, projectId: string | null) => Promise<string>;
  onScheduleTaskInProject?: (project: Project) => void;
  isSidebarCollapsed?: boolean;
}

const EMPTY_DRAFT: ProjectDraftInput = {
  name: '',
  description: '',
  instructions: '',
  notes: '',
  color: 'indigo',
};

const ProjectsView: React.FC<ProjectsViewProps> = ({
  projects,
  sessions,
  isLoading,
  workspaceRecallEnabled,
  onToggleWorkspaceRecall,
  onAddProject,
  onEditProject,
  onRemoveProject,
  onDetachProjectFromSessions,
  onStartChatInProject,
  onOpenSession,
  onAssignSessionToProject,
  onScheduleTaskInProject,
  isSidebarCollapsed = false,
}) => {
  const { addToast } = useToast();
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(
    projects[0]?.id ?? null
  );
  const [isCreating, setIsCreating] = useState(projects.length === 0);
  const [draft, setDraft] = useState<ProjectDraftInput>(EMPTY_DRAFT);
  const [isSaving, setIsSaving] = useState(false);
  const [projectToDelete, setProjectToDelete] = useState<Project | null>(null);
  const [attachSessionId, setAttachSessionId] = useState('');
  const [isAttachDropdownOpen, setIsAttachDropdownOpen] = useState(false);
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
    if (isCreating) return;
    if (selectedProject) {
      setDraft({
        name: selectedProject.name,
        description: selectedProject.description,
        instructions: selectedProject.instructions,
        notes: selectedProject.notes,
        color: selectedProject.color,
      });
    } else if (projects.length > 0) {
      setSelectedProjectId(projects[0].id);
    }
  }, [selectedProject, projects, isCreating]);

  const projectChatCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of sessions) {
      if (s.projectId && !s.archived) {
        map.set(s.projectId, (map.get(s.projectId) ?? 0) + 1);
      }
    }
    return map;
  }, [sessions]);

  const projectSessions = useMemo(() => {
    if (!selectedProject || isCreating) return [];
    return sessions
      .filter((s) => s.projectId === selectedProject.id && !s.archived)
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }, [sessions, selectedProject, isCreating]);

  const unassignedSessions = useMemo(() => {
    if (!selectedProject || isCreating) return [];
    return sessions
      .filter((s) => !s.archived && s.projectId !== selectedProject.id)
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }, [sessions, selectedProject, isCreating]);

  const handleStartCreate = () => {
    setIsCreating(true);
    setSelectedProjectId(null);
    setDraft(EMPTY_DRAFT);
    scrollToEditorOnCompact();
  };

  const handleSelectProject = (project: Project) => {
    setIsCreating(false);
    setSelectedProjectId(project.id);
    setAttachSessionId('');
    scrollToEditorOnCompact();
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.name?.trim()) {
      addToast('Project name is required', 'error');
      return;
    }

    setIsSaving(true);
    try {
      if (isCreating || !selectedProject) {
        const created = await onAddProject(draft);
        setIsCreating(false);
        setSelectedProjectId(created.id);
        addToast(`Created project "${created.name}"`, 'success');
      } else {
        const updated = await onEditProject(selectedProject.id, draft);
        addToast(`Saved "${updated.name}"`, 'success');
      }
    } catch (err: any) {
      addToast(err?.message || 'Could not save project', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!projectToDelete) return;
    const target = projectToDelete;
    setProjectToDelete(null);
    try {
      await onDetachProjectFromSessions(target.id);
      await onRemoveProject(target.id);
      const next = projects.find((p) => p.id !== target.id);
      setSelectedProjectId(next?.id ?? null);
      if (!next) setIsCreating(true);
      addToast(`Deleted project "${target.name}"`, 'success');
    } catch (err: any) {
      addToast(err?.message || 'Could not delete project', 'error');
    }
  };

  const handleAttachExistingChat = async () => {
    if (!selectedProject || !attachSessionId) return;
    await onAssignSessionToProject(attachSessionId, selectedProject.id);
    setAttachSessionId('');
    addToast(`Added chat to "${selectedProject.name}"`, 'success');
  };

  const headerActions = (
    <div className="flex items-center gap-1 sm:gap-2">
      <Tooltip content={`Cross-chat recall: ${workspaceRecallEnabled ? 'On' : 'Off'}`} side="bottom">
        <button
          type="button"
          onClick={onToggleWorkspaceRecall}
          role="switch"
          aria-checked={workspaceRecallEnabled}
          aria-label={`Cross-chat recall: ${workspaceRecallEnabled ? 'On' : 'Off'}`}
          className={clsx(
            'inline-flex items-center justify-center gap-2 min-w-[44px] min-h-[44px] sm:min-w-0 lg:min-h-0 px-2.5 sm:px-3 py-2 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap shrink-0',
            workspaceRecallEnabled
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : 'border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] text-zinc-600 dark:text-zinc-300'
          )}
        >
          <History size={15} className="shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline">Cross-chat recall: {workspaceRecallEnabled ? 'On' : 'Off'}</span>
        </button>
      </Tooltip>

      <Tooltip content="New project" side="bottom">
        <button
          type="button"
          onClick={handleStartCreate}
          aria-label="New project"
          className="inline-flex items-center justify-center gap-2 min-w-[44px] min-h-[44px] sm:min-w-0 lg:min-h-0 px-2.5 sm:px-3.5 py-2 rounded-xl bg-accent-solid text-xs font-semibold shadow-sm hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
        >
          <FolderPlus size={15} aria-hidden="true" />
          <span className="hidden sm:inline">New project</span>
        </button>
      </Tooltip>
    </div>
  );

  return (
    <WorkspaceViewShell
      title="Projects"
      subtitle="Group related conversations, shared project instructions, and pinned workspace notes."
      headerActions={headerActions}
      isSidebarCollapsed={isSidebarCollapsed}
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Project List */}
        <section
          aria-label="Workspace projects"
          className="lg:col-span-4 rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] p-3 space-y-2"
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
            <div className="py-8 px-3 text-center space-y-2">
              <FolderKanban size={24} className="mx-auto text-zinc-400" />
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Create your first project to share instructions and notes across related chats.
              </p>
            </div>
          ) : (
            <div className="space-y-1 max-h-64 lg:max-h-none overflow-y-auto custom-scrollbar">
              {projects.map((project) => {
                const isSelected = !isCreating && selectedProject?.id === project.id;
                const colorMeta = PROJECT_COLOR_META[project.color] || PROJECT_COLOR_META.indigo;
                const chatCount = projectChatCounts.get(project.id) ?? 0;
                return (
                  <button
                    key={project.id}
                    type="button"
                    onClick={() => handleSelectProject(project)}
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
                        {project.description && (
                          <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                            {project.description}
                          </div>
                        )}
                      </div>
                    </div>
                    <span className="text-[11px] font-mono tabular-nums text-zinc-400 dark:text-zinc-500 shrink-0">
                      {chatCount}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Right: Project Editor + Linked Chats */}
        <section
          ref={editorRef}
          aria-label={isCreating ? 'Create project' : 'Project settings and chats'}
          className="lg:col-span-8 space-y-5 scroll-mt-4"
        >
          <form
            onSubmit={handleSave}
            className="rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] p-4 sm:p-6 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-zinc-100 dark:border-white/10">
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-zinc-950 dark:text-white truncate">
                  {isCreating
                    ? 'Create Project'
                    : selectedProject?.name || 'Project Workspace'}
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Chats in this project automatically inherit these instructions and boost same-project recall.
                </p>
              </div>

              {!isCreating && selectedProject && (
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
                    onClick={() => setProjectToDelete(selectedProject)}
                    aria-label={`Delete project ${selectedProject.name}`}
                    className="min-h-[44px] min-w-[44px] lg:min-h-[32px] lg:min-w-[32px] flex items-center justify-center rounded-lg text-zinc-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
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
            <div className="rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] p-4 sm:p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">
                    Chats in this project ({projectSessions.length})
                  </h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    Sibling chats in this folder automatically receive priority boost in cross-chat recall.
                  </p>
                </div>

                {unassignedSessions.length > 0 && (
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto min-w-0">
                    <div className="relative w-full sm:w-60">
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
                          onClick={() => onAssignSessionToProject(session.id, null)}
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
        </section>
      </div>

      <ConfirmationModal
        isOpen={!!projectToDelete}
        onClose={() => setProjectToDelete(null)}
        onConfirm={handleConfirmDelete}
        title="Delete Project Folder?"
        message={`Delete "${projectToDelete?.name || ''}"? Your chats will stay in your history and simply become uncategorized.`}
        confirmLabel="Delete Project"
        variant="danger"
      />
    </WorkspaceViewShell>
  );
};

export default ProjectsView;
