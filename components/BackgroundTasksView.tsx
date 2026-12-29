import React, { useMemo, useState, useEffect, useRef } from 'react';
import {
  Clock,
  Play,
  XCircle,
  Trash2,
  Eye,
  MessageSquarePlus,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  FolderKanban,
} from 'lucide-react';
import clsx from 'clsx';
import WorkspaceViewShell from './WorkspaceViewShell';
import Tooltip from './Tooltip';
import type { BackgroundJobRecord } from '../services/backgroundJobService';
import type { ArtifactItem } from '../contexts/ArtifactContext';
import type { Project } from '../types';
import {
  BACKGROUND_JOB_PRESETS,
  BackgroundJobPreset,
  MAX_BACKGROUND_JOB_PROMPT_LEN,
  MAX_BACKGROUND_JOB_TITLE_LEN,
} from '../utils/backgroundJobUtils';
import { buildProjectPromptContext } from '../utils/projectUtils';
import { useToast } from '../contexts/ToastContext';
import { useConfirm } from '../contexts/ConfirmationContext';
import { useWorkspaceLayout } from '../contexts/WorkspaceLayoutContext';

interface BackgroundTasksViewProps {
  jobs: BackgroundJobRecord[];
  projects: Project[];
  initialProjectId?: string | null;
  isSubmitting: boolean;
  onScheduleJob: (params: {
    title?: string;
    prompt: string;
    preset: BackgroundJobPreset;
    delayMs?: number;
    projectId?: string;
    projectName?: string;
    projectContext?: string;
  }) => Promise<BackgroundJobRecord>;
  onCancelJob: (id: string) => Promise<BackgroundJobRecord | null>;
  onRemoveJob: (id: string) => void;
  onClearCompleted: () => void;
  onOpenArtifact: (item: ArtifactItem) => void;
  onInsertIntoChat: (job: BackgroundJobRecord) => void;
  isSidebarCollapsed?: boolean;
}

const DELAY_OPTIONS: Array<{ label: string; ms: number }> = [
  { label: 'Run now', ms: 0 },
  { label: 'In 1 min', ms: 60_000 },
  { label: 'In 5 min', ms: 5 * 60_000 },
  { label: 'In 15 min', ms: 15 * 60_000 },
];

function formatCountdown(targetMs: number, nowMs: number): string {
  const diffSec = Math.max(0, Math.ceil((targetMs - nowMs) / 1000));
  if (diffSec < 60) return `${diffSec}s`;
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
}

const BackgroundTasksView: React.FC<BackgroundTasksViewProps> = ({
  jobs,
  projects,
  initialProjectId = null,
  isSubmitting,
  onScheduleJob,
  onCancelJob,
  onRemoveJob,
  onClearCompleted,
  onOpenArtifact,
  onInsertIntoChat,
  isSidebarCollapsed = false,
}) => {
  const { addToast } = useToast();
  const confirm = useConfirm();
  const { isCompact, isWide } = useWorkspaceLayout();
  const [title, setTitle] = useState('');
  const [prompt, setPrompt] = useState('');
  const [preset, setPreset] = useState<BackgroundJobPreset>('deep_brief');
  const [delayMs, setDelayMs] = useState<number>(0);
  const [selectedProjectId, setSelectedProjectId] = useState<string>(initialProjectId || '');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const queueRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (initialProjectId) {
      setSelectedProjectId(initialProjectId);
    }
  }, [initialProjectId]);

  const hasScheduledJobs = useMemo(
    () => jobs.some((j) => j.status === 'scheduled'),
    [jobs]
  );

  useEffect(() => {
    if (!hasScheduledJobs) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [hasScheduledJobs]);

  const selectedProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) ?? null,
    [projects, selectedProjectId]
  );

  const completedCount = useMemo(
    () => jobs.filter((j) => j.status === 'completed' || j.status === 'failed' || j.status === 'cancelled').length,
    [jobs]
  );
  const hasCompleted = completedCount > 0;

  const handleRequestClearCompleted = () => {
    void confirm({
      title: `Clear ${completedCount} finished ${completedCount === 1 ? 'task' : 'tasks'}?`,
      message: 'This removes all completed, failed, and cancelled tasks from your task list. This cannot be undone.',
      confirmLabel: 'Clear Finished',
      variant: 'danger',
      onConfirm: () => {
        onClearCompleted();
      },
    });
  };

  const handleRequestRemoveJob = (job: BackgroundJobRecord) => {
    void confirm({
      title: 'Remove background task?',
      message: `Remove "${job.title}" and its saved output from your task list? This cannot be undone.`,
      confirmLabel: 'Remove Task',
      variant: 'danger',
      onConfirm: () => {
        onRemoveJob(job.id);
      },
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) {
      addToast('Describe what WesAI should generate', 'error');
      return;
    }

    try {
      const created = await onScheduleJob({
        title: title.trim() || undefined,
        prompt: prompt.trim(),
        preset,
        delayMs,
        projectId: selectedProject?.id,
        projectName: selectedProject?.name,
        projectContext: buildProjectPromptContext(selectedProject),
      });
      setTitle('');
      setPrompt('');
      addToast(
        created.status === 'scheduled'
          ? `Scheduled "${created.title}"`
          : `Queued "${created.title}" in background`,
        'success'
      );
    } catch (err: any) {
      addToast(err?.message || 'Could not start background task', 'error');
    }
  };

  const handlePreview = (job: BackgroundJobRecord) => {
    if (!job.result) return;
    const isHtml = job.artifactKind === 'html';
    onOpenArtifact({
      id: `bgjob:${job.id}`,
      title: job.suggestedFileName || job.title,
      language: isHtml ? 'html' : 'markdown',
      kind: isHtml ? 'html' : 'markdown',
      content: job.result,
      fileName: job.suggestedFileName,
      initialView: 'preview',
    });
  };

  const headerActions = hasCompleted ? (
    <Tooltip content="Clear finished tasks" side="bottom">
      <button
        type="button"
        onClick={handleRequestClearCompleted}
        aria-label="Clear finished tasks"
        className={clsx(
          'inline-flex items-center justify-center gap-1.5 min-w-[44px] min-h-[44px] px-2.5 py-2 rounded-xl border border-zinc-200 dark:border-white/10 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0',
          !isCompact && 'sm:min-w-0 lg:min-h-0 sm:px-3'
        )}
      >
        <Trash2 size={14} aria-hidden="true" />
        {!isCompact && <span className="hidden sm:inline">Clear finished</span>}
      </button>
    </Tooltip>
  ) : undefined;

  return (
    <WorkspaceViewShell
      title="Background Tasks"
      subtitle="Run long-form research briefs, architecture blueprints, or HTML builds in the background or on a schedule without blocking your active chat."
      headerActions={headerActions}
      mobileActions={
        hasCompleted
          ? [
              {
                id: 'tasks-clear-completed',
                label: 'Clear finished tasks',
                icon: Trash2,
                destructive: true,
                onSelect: handleRequestClearCompleted,
              },
            ]
          : undefined
      }
      isSidebarCollapsed={isSidebarCollapsed}
    >
      <div className={clsx('grid gap-5 items-start', isWide ? 'grid-cols-1 lg:grid-cols-12' : 'grid-cols-1')}>
        {/* Left: Schedule Form */}
        <form
          onSubmit={handleSubmit}
          className={clsx(
            'rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] p-4 sm:p-5 space-y-4',
            isWide && 'lg:col-span-5'
          )}
        >
          <div className="pb-2 border-b border-zinc-100 dark:border-white/10 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
                Schedule or queue generation
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                Tasks execute one at a time on your free-tier pool so live chat stays snappy.
              </p>
            </div>
            {jobs.length > 0 && (
              <button
                type="button"
                onClick={() => queueRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                className="lg:hidden inline-flex items-center gap-1 min-h-[36px] px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-white/10 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-white/[0.06] whitespace-nowrap shrink-0"
              >
                <Clock size={12} />
                <span>Queue ({jobs.length})</span>
              </button>
            )}
          </div>

          <div>
            <span className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
              Output format
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {BACKGROUND_JOB_PRESETS.map((opt) => {
                const active = preset === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPreset(opt.id)}
                    className={clsx(
                      'p-2.5 rounded-xl border text-left transition-colors',
                      active
                        ? 'border-primary bg-primary/10 text-zinc-950 dark:text-white'
                        : 'border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-white/[0.04]'
                    )}
                  >
                    <div className="text-xs font-semibold">{opt.label}</div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 line-clamp-2">
                      {opt.description}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
              Task title (optional)
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={MAX_BACKGROUND_JOB_TITLE_LEN}
              placeholder="e.g. Competitor Teardown Brief"
              className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0b0b0e] text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-primary"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Generation instructions
              </label>
              <span className="text-[11px] font-mono tabular-nums text-zinc-400">
                {prompt.length}/{MAX_BACKGROUND_JOB_PROMPT_LEN}
              </span>
            </div>
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              maxLength={MAX_BACKGROUND_JOB_PROMPT_LEN}
              rows={4}
              required
              placeholder="Describe the complete deliverable you want generated..."
              className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0b0b0e] text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-primary resize-y"
            />
          </div>

          {projects.length > 0 && (
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                Include project context (optional)
              </label>
              <div className="flex items-center gap-2">
                <FolderKanban size={15} className="text-zinc-400 shrink-0" />
                <select
                  value={selectedProjectId}
                  onChange={(e) => setSelectedProjectId(e.target.value)}
                  aria-label="Select project context for background task"
                  className="flex-1 px-3 py-2 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0b0b0e] text-xs text-zinc-800 dark:text-zinc-200 focus:outline-none focus:border-primary"
                >
                  <option value="">No project attached</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div>
            <span className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
              Schedule
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 rounded-xl bg-zinc-100 dark:bg-white/[0.06] p-1">
              {DELAY_OPTIONS.map((opt) => (
                <button
                  key={opt.ms}
                  type="button"
                  onClick={() => setDelayMs(opt.ms)}
                  className={clsx(
                    'min-h-[44px] lg:min-h-[32px] py-2 lg:py-1.5 px-2 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap',
                    delayMs === opt.ms
                      ? 'bg-white dark:bg-[#27272c] text-zinc-950 dark:text-white shadow-sm'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting || !prompt.trim()}
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-accent-solid text-xs font-semibold shadow-sm hover:opacity-90 disabled:opacity-50 transition-opacity"
          >
            {isSubmitting ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
            <span>{delayMs > 0 ? 'Schedule task' : 'Start background task'}</span>
          </button>
        </form>

        {/* Right: Task Queue & Results */}
        <section
          ref={queueRef}
          aria-label="Task queue and outputs"
          className={clsx(
            'rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] p-4 sm:p-5 space-y-3 scroll-mt-4',
            isWide && 'lg:col-span-7'
          )}
        >
          <div className="flex items-center justify-between pb-2 border-b border-zinc-100 dark:border-white/10">
            <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
              Task queue ({jobs.length})
            </h2>
          </div>

          {jobs.length === 0 ? (
            <div className="py-12 px-4 text-center space-y-2">
              <Clock size={26} className="mx-auto text-zinc-400" />
              <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
                No background tasks yet
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-sm mx-auto">
                Queue a research brief or HTML prototype on the left, then keep chatting while it runs.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {jobs.map((job) => {
                const isActive =
                  job.status === 'scheduled' ||
                  job.status === 'queued' ||
                  job.status === 'running';
                return (
                  <article
                    key={job.id}
                    className="rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50/70 dark:bg-[#0b0b0e] p-3.5 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-semibold text-zinc-900 dark:text-white truncate">
                            {job.title}
                          </h3>
                          <span
                            className={clsx(
                              'inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium tabular-nums',
                              job.status === 'completed'
                                ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                : job.status === 'failed'
                                ? 'bg-red-500/10 text-red-600 dark:text-red-300'
                                : job.status === 'cancelled'
                                ? 'bg-zinc-200/80 dark:bg-white/10 text-zinc-500 dark:text-zinc-400'
                                : 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-300'
                            )}
                          >
                            {job.status === 'running' && (
                              <Loader2 size={11} className="animate-spin" />
                            )}
                            {job.status === 'completed' && <CheckCircle2 size={11} />}
                            {job.status === 'failed' && <AlertTriangle size={11} />}
                            {job.status === 'scheduled'
                              ? `Starts in ${formatCountdown(job.runAt, nowMs)}`
                              : job.status}
                          </span>
                          {job.projectName && (
                            <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                              · {job.projectName}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 line-clamp-2">
                          {job.prompt}
                        </p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {isActive ? (
                          <button
                            type="button"
                            onClick={() => onCancelJob(job.id)}
                            aria-label={`Cancel ${job.title}`}
                            className="inline-flex items-center gap-1 min-h-[44px] lg:min-h-0 px-2.5 py-2 lg:px-2 lg:py-1 rounded-lg text-xs text-zinc-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                          >
                            <XCircle size={13} />
                            <span>Cancel</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleRequestRemoveJob(job)}
                            aria-label={`Remove ${job.title}`}
                            className="min-h-[44px] min-w-[44px] lg:min-h-[30px] lg:min-w-[30px] flex items-center justify-center rounded-lg text-zinc-400 hover:text-red-500 hover:bg-red-500/10 transition-colors"
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    </div>

                    {job.error && (
                      <div className="text-xs text-red-600 dark:text-red-300 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-500/20 rounded-lg px-3 py-2">
                        {job.error}
                      </div>
                    )}

                    {job.status === 'completed' && job.result && (
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-zinc-200/70 dark:border-white/[0.06]">
                        <span className="text-[11px] font-mono tabular-nums text-zinc-400">
                          {job.result.length.toLocaleString()} chars · {job.model || 'Gemini'}
                        </span>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handlePreview(job)}
                            className="inline-flex items-center gap-1.5 min-h-[44px] lg:min-h-0 px-3 py-2 lg:px-2.5 lg:py-1.5 rounded-lg border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap"
                          >
                            <Eye size={13} />
                            <span>Open in Artifact Viewer</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onInsertIntoChat(job)}
                            className="inline-flex items-center gap-1.5 min-h-[44px] lg:min-h-0 px-3 py-2 lg:px-2.5 lg:py-1.5 rounded-lg bg-zinc-900 dark:bg-white text-white dark:text-zinc-950 text-xs font-medium hover:opacity-90 transition-opacity whitespace-nowrap"
                          >
                            <MessageSquarePlus size={13} />
                            <span>Insert into Chat</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </WorkspaceViewShell>
  );
};

export default BackgroundTasksView;
