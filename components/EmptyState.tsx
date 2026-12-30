import React, { memo, useState } from 'react';
import { Image as ImageIcon, Pencil, Globe, Wrench, LayoutTemplate, Scale, FileSpreadsheet, FileText, FileCode2, Upload, Blocks } from 'lucide-react';
import InputArea from './InputArea';
import { AppMode, Attachment, Skill } from '../types';
import type { TagSearchEntry } from '../utils/globalSearchUtils';
import type { BlankSandboxPreset } from '../utils/sandboxModeUtils';
import { useIsShortViewport } from '../hooks/useIsMobile';
import clsx from 'clsx';

interface EmptyStateProps {
  mode: AppMode;
  isLoading: boolean;
  onSend: (text: string, attachments: Attachment[]) => void;
  onStop?: () => void;
  onSetMode: (mode: AppMode) => void;
  onPreviewImage: (url: string) => void;
  onPrefill: (text: string) => void;
  prefill: { text: string; seq: number } | null;
  onOpenTemplates?: () => void;
  onOpenDecisions?: () => void;
  onOpenSkills?: () => void;
  onOpenProjects?: () => void;
  onOpenTasks?: () => void;
  onToggleRecall?: () => void;
  workspaceRecallEnabled?: boolean;
  customSkills?: Skill[];
  defaultSkillId?: string | null;
  activeSkillId?: string | null;
  lastAutoPickedSkill?: Skill | null;
  isLoadingSkills?: boolean;
  onSelectSkill?: (skillId: string | null) => void;
  onClearThread?: () => void;
  artifactContextInfo?: {
    title: string;
    kindLabel: string;
    errorCount: number;
    logCount: number;
    enabled: boolean;
    isPanelOpen?: boolean;
  } | null;
  onToggleArtifactContext?: () => void;
  onReopenArtifact?: () => void;
  focusSignal?: number;
  availableTags?: readonly TagSearchEntry[];
  aiEnabled?: boolean;
  onToggleAiEnabled?: () => void;
  onOpenSandboxBlank?: (preset?: BlankSandboxPreset) => void;
}

type CapabilityCategory = 'discover' | 'ask' | 'task' | 'create';

const CATEGORY_LABELS: Record<CapabilityCategory, string> = {
  discover: 'Discover',
  ask: 'Ask',
  task: 'Task',
  create: 'Create',
};

interface CapabilityAction {
  id: string;
  label: string;
  icon: React.ElementType;
  onClick: () => void;
}

const EmptyState: React.FC<EmptyStateProps> = ({
  mode,
  isLoading,
  onSend,
  onStop,
  onSetMode,
  onPreviewImage,
  onPrefill,
  prefill,
  onOpenTemplates,
  onOpenDecisions,
  onOpenSkills,
  onOpenProjects,
  onOpenTasks,
  onToggleRecall,
  workspaceRecallEnabled = true,
  customSkills = [],
  defaultSkillId = null,
  activeSkillId = null,
  lastAutoPickedSkill = null,
  isLoadingSkills = false,
  onSelectSkill,
  onClearThread,
  artifactContextInfo = null,
  onToggleArtifactContext,
  onReopenArtifact,
  focusSignal = 0,
  availableTags = [],
  aiEnabled = true,
  onToggleAiEnabled,
  onOpenSandboxBlank,
}) => {
  const [activeCategory, setActiveCategory] = useState<CapabilityCategory | null>(null);
  const isShortViewport = useIsShortViewport();

  const focusInput = () => {
    requestAnimationFrame(() => document.getElementById('wesai-message-input')?.focus());
  };

  const capabilities: Record<CapabilityCategory, CapabilityAction[]> = {
    discover: [
      ...(onOpenTemplates
        ? [{ id: 'templates', label: 'Browse dashboard & tool templates', icon: LayoutTemplate, onClick: onOpenTemplates }]
        : []),
      {
        id: 'search',
        label: 'Search the web',
        icon: Globe,
        onClick: () => {
          onSetMode(AppMode.SEARCH);
          focusInput();
        },
      },
    ],
    ask: [
      {
        id: 'write',
        label: 'Write or edit',
        icon: Pencil,
        onClick: () => {
          if (mode !== AppMode.CHAT) onSetMode(AppMode.CHAT);
          onPrefill('Help me write or edit: ');
        },
      },
    ],
    task: [
      ...(onOpenDecisions
        ? [{ id: 'decisions', label: 'Sort, score & decide on text or docs', icon: Scale, onClick: onOpenDecisions }]
        : []),
      {
        id: 'build-artifact',
        label: 'Build an artifact',
        icon: Wrench,
        onClick: () => {
          if (mode !== AppMode.CHAT) onSetMode(AppMode.CHAT);
          onPrefill('Build an artifact for: ');
        },
      },
      {
        id: 'build-react-app',
        label: 'Build a React tool or mini-app',
        icon: Blocks,
        onClick: () => {
          if (mode !== AppMode.CHAT) onSetMode(AppMode.CHAT);
          onPrefill(
            'Build an interactive React mini-app using a multi-file app.manifest.json artifact (App.tsx, components/, and index.css) with clean light/dark Tailwind styling for: '
          );
        },
      },
    ],
    create: [
      {
        id: 'image',
        label: 'Create an image or visual',
        icon: ImageIcon,
        onClick: () => {
          onSetMode(AppMode.IMAGE);
          focusInput();
        },
      },
    ],
  };

  const activeCapabilities = activeCategory ? capabilities[activeCategory] : [];

  return (
    <div
      className={clsx(
        'flex-1 min-h-0 overflow-y-auto custom-scrollbar flex flex-col items-center justify-center px-3.5 sm:px-6 animate-in fade-in duration-300',
        isShortViewport
          ? 'pt-[calc(3.5rem+env(safe-area-inset-top))] lg:pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-6'
          : 'pt-[calc(4.25rem+env(safe-area-inset-top))] lg:pt-8 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:pb-16'
      )}
    >
      <div className="w-full max-w-[680px] flex flex-col items-center my-auto">
        <h2
          className={clsx(
            'font-medium tracking-tight text-zinc-900 dark:text-[#f3f4f7] text-center text-balance',
            isShortViewport
              ? aiEnabled ? 'text-[22px] sm:text-[28px] mb-4' : 'text-[22px] sm:text-[28px] mb-1.5'
              : aiEnabled ? 'text-[26px] sm:text-[32px] mb-6 sm:mb-7' : 'text-[26px] sm:text-[32px] mb-2'
          )}
        >
          {aiEnabled ? 'What can I do for you?' : 'Sandbox Workspace'}
        </h2>
        {!aiEnabled && (
          <p className={clsx('text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 text-center', isShortViewport ? 'mb-4' : 'mb-6')}>
            AI is off — open CSV, Excel, Word, or code artifacts offline. Switch AI On anytime to chat.
          </p>
        )}

        <div className="w-full">
          <InputArea
            variant="hero"
            onSend={onSend}
            onStop={onStop}
            isLoading={isLoading}
            mode={mode}
            onSetMode={onSetMode}
            onPreviewImage={onPreviewImage}
            prefill={prefill}
            onOpenTemplates={onOpenTemplates}
            onOpenDecisions={onOpenDecisions}
            onOpenSkills={onOpenSkills}
            onOpenProjects={onOpenProjects}
            onOpenTasks={onOpenTasks}
            onToggleRecall={onToggleRecall}
            workspaceRecallEnabled={workspaceRecallEnabled}
            customSkills={customSkills}
            defaultSkillId={defaultSkillId}
            activeSkillId={activeSkillId}
            lastAutoPickedSkill={lastAutoPickedSkill}
            isLoadingSkills={isLoadingSkills}
            onSelectSkill={onSelectSkill}
            onClearThread={onClearThread}
            artifactContextInfo={artifactContextInfo}
            onToggleArtifactContext={onToggleArtifactContext}
            onReopenArtifact={onReopenArtifact}
            focusSignal={focusSignal}
            availableTags={availableTags}
            aiEnabled={aiEnabled}
            onToggleAiEnabled={onToggleAiEnabled}
            onOpenSandboxBlank={onOpenSandboxBlank}
          />
        </div>

        <div className={clsx('w-full', isShortViewport ? 'mt-3.5' : 'mt-5')}>
          {!aiEnabled ? (
            <div className="flex flex-wrap items-center justify-center gap-2" role="group" aria-label="Sandbox starters">
              <button
                type="button"
                onClick={() => {
                  const fileInput = document.querySelector<HTMLInputElement>('input[type="file"][aria-label="Attach files to message"]');
                  fileInput?.click();
                }}
                className="inline-flex items-center gap-1.5 min-h-[44px] lg:min-h-0 rounded-full border border-zinc-200 bg-white/70 px-3.5 py-2 lg:py-1.5 text-xs sm:text-sm font-medium text-zinc-700 hover:border-zinc-300 hover:bg-white hover:text-zinc-950 dark:border-white/10 dark:bg-white/[0.03] dark:text-zinc-300 dark:hover:bg-white/10 dark:hover:text-white transition-colors whitespace-nowrap"
              >
                <Upload size={14} aria-hidden="true" />
                <span>Open CSV / Excel / Doc</span>
              </button>
              {onOpenSandboxBlank && (
                <>
                  <button
                    type="button"
                    onClick={() => onOpenSandboxBlank('csv')}
                    className="inline-flex items-center gap-1.5 min-h-[44px] lg:min-h-0 rounded-full border border-zinc-200 bg-white/70 px-3.5 py-2 lg:py-1.5 text-xs sm:text-sm font-medium text-zinc-700 hover:border-zinc-300 hover:bg-white hover:text-zinc-950 dark:border-white/10 dark:bg-white/[0.03] dark:text-zinc-300 dark:hover:bg-white/10 dark:hover:text-white transition-colors whitespace-nowrap"
                  >
                    <FileSpreadsheet size={14} className="text-emerald-500" aria-hidden="true" />
                    <span>New CSV Sheet</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenSandboxBlank('markdown')}
                    className="inline-flex items-center gap-1.5 min-h-[44px] lg:min-h-0 rounded-full border border-zinc-200 bg-white/70 px-3.5 py-2 lg:py-1.5 text-xs sm:text-sm font-medium text-zinc-700 hover:border-zinc-300 hover:bg-white hover:text-zinc-950 dark:border-white/10 dark:bg-white/[0.03] dark:text-zinc-300 dark:hover:bg-white/10 dark:hover:text-white transition-colors whitespace-nowrap"
                  >
                    <FileText size={14} className="text-sky-500" aria-hidden="true" />
                    <span>New Markdown Doc</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenSandboxBlank('html')}
                    className="inline-flex items-center gap-1.5 min-h-[44px] lg:min-h-0 rounded-full border border-zinc-200 bg-white/70 px-3.5 py-2 lg:py-1.5 text-xs sm:text-sm font-medium text-zinc-700 hover:border-zinc-300 hover:bg-white hover:text-zinc-950 dark:border-white/10 dark:bg-white/[0.03] dark:text-zinc-300 dark:hover:bg-white/10 dark:hover:text-white transition-colors whitespace-nowrap"
                  >
                    <FileCode2 size={14} className="text-indigo-500" aria-hidden="true" />
                    <span>New HTML Sandbox</span>
                  </button>
                </>
              )}
            </div>
          ) : (
            <>
          <div role="group" className="flex flex-wrap items-center justify-center gap-2" aria-label="Capability categories">
            {(Object.keys(CATEGORY_LABELS) as CapabilityCategory[]).map((category) => {
              const isActive = activeCategory === category;
              return (
                <button
                  key={category}
                  type="button"
                  aria-expanded={isActive}
                  aria-controls={isActive ? 'empty-state-capabilities' : undefined}
                  onClick={() => setActiveCategory(isActive ? null : category)}
                  className={`min-h-[44px] lg:min-h-0 rounded-full border px-3.5 py-2 lg:py-1.5 text-xs font-medium transition-colors whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:text-sm ${
                    isActive
                      ? 'border-primary bg-accent-solid'
                      : 'border-zinc-200 bg-white/70 text-zinc-600 hover:border-zinc-300 hover:bg-white hover:text-zinc-950 dark:border-white/10 dark:bg-white/[0.03] dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-white'
                  }`}
                >
                  {category === 'ask' ? 'Ask anything' : category === 'task' ? 'Take action' : category === 'create' ? 'Create images' : CATEGORY_LABELS[category]}
                </button>
              );
            })}
          </div>

          {activeCategory && (
          <div id="empty-state-capabilities" role="region" className={clsx('grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3', isShortViewport ? 'mt-3.5' : 'mt-5')} aria-label={`${CATEGORY_LABELS[activeCategory]} capabilities`}>
          {activeCapabilities.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={item.onClick}
                className="flex min-h-16 items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-white/5 dark:hover:text-[#f3f4f7]"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-zinc-600 dark:bg-white/10 dark:text-zinc-300">
                  <Icon size={17} strokeWidth={1.75} />
                </span>
                <span>{item.label}</span>
              </button>
            );
          })}
          </div>
          )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default memo(EmptyState);
