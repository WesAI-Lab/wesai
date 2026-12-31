import React, { memo, useState, useCallback, useRef, useEffect } from 'react';
import ChatStream from './ChatStream';
import EmptyState from './EmptyState';
import InputArea from './InputArea';
import MemorySuggestionBar from './MemorySuggestionBar';
import ScrollToBottomButton from './ScrollToBottomButton';
import Tooltip from './Tooltip';
import {
  RotateCcw,
  FolderKanban,
  History,
  ChevronDown,
  ChevronRight,
  ArrowLeft,
  Check,
  Plus,
  Menu,
  Download,
  FileText,
  FileJson,
  Search,
  SquarePen,
} from 'lucide-react';
import clsx from 'clsx';
import { Message, AppMode, Attachment, Skill, Project } from '../types';
import { PROJECT_COLOR_META } from '../utils/projectUtils';
import type { TagSearchEntry } from '../utils/globalSearchUtils';
import type { BlankSandboxPreset } from '../utils/sandboxModeUtils';
import type { AutoPickedSkillMeta } from '../hooks/useChatHandler';
import type { StreamFallbackNotice } from '../services/geminiService';
import { useWorkspaceLayout } from '../contexts/WorkspaceLayoutContext';
import { useIsCompactNav, useIsMobile, useIsShortViewport } from '../hooks/useIsMobile';
import MobileActionMenu from './MobileActionMenu';

interface ChatInterfaceProps {
  // Stream Props
  sessionId?: string;
  messages: Message[];
  isLoading: boolean;
  error: string | null;
  userName: string;
  userAvatar: string | null;
  currentMode: AppMode;
  onRetry: (id: string) => void;
  onEdit: (id: string, newText: string) => void;
  onDelete?: (id: string) => void;
  onPreviewImage: (url: string) => void;
  onAction: (prompt: string) => void;

  // Scroll Props
  scrollRef: React.RefObject<HTMLDivElement | null>;
  bottomRef: React.RefObject<HTMLDivElement | null>;
  onScroll: () => void;
  showScrollButton: boolean;
  isHeaderHidden?: boolean;
  onScrollToBottom: () => void;

  // Input Props
  onSend: (text: string, attachments: Attachment[]) => void;
  onStop: () => void;
  onSetMode: (mode: AppMode) => void;

  // Management
  onOpenMobileMenu?: () => void;
  onClearThread?: () => void;
  onExportConversation?: (format: 'md' | 'json') => void;

  // Post-chat Memory Suggestions
  memorySuggestions?: string[];
  onSaveMemorySuggestion?: (index: number) => void;
  onSaveAllMemorySuggestions?: () => void;
  onDismissMemorySuggestion?: (index: number) => void;
  onDismissAllMemorySuggestions?: () => void;

  // Built-in Template Library, Decisions, Skills, Projects & Tasks
  onOpenTemplates?: () => void;
  onOpenDecisions?: () => void;
  onOpenSkills?: () => void;
  onOpenProjects?: () => void;
  onOpenTasks?: () => void;

  // WesAI Skills
  customSkills?: Skill[];
  defaultSkillId?: string | null;
  activeSkillId?: string | null;
  lastAutoPickedSkill?: Skill | null;
  isRoutingSkill?: boolean;
  autoPickedSkillsByMsgId?: Record<string, AutoPickedSkillMeta>;
  fallbackNoticesByMsgId?: Record<string, StreamFallbackNotice>;
  isLoadingSkills?: boolean;
  onSelectSessionSkill?: (skillId: string | null) => Promise<void>;
  onLockAutoSkill?: (skillId: string) => void;

  // Projects & Cross-Chat Workspace Recall
  projects?: Project[];
  activeProjectId?: string | null;
  onSelectSessionProject?: (projectId: string | null) => Promise<void>;
  workspaceRecallEnabled?: boolean;
  onToggleWorkspaceRecall?: () => void;

  // Open Artifact Context Strip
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
  externalPrefill?: { text: string; seq: number } | null;
  availableTags?: readonly TagSearchEntry[];
  aiEnabled?: boolean;
  onToggleAiEnabled?: () => void;
  onOpenSandboxBlank?: (preset?: BlankSandboxPreset) => void;
  onOpenNinjaGame?: () => void;
}

const ChatInterface: React.FC<ChatInterfaceProps> = ({
  sessionId,
  messages,
  isLoading,
  error,
  userName,
  userAvatar,
  currentMode,
  onRetry,
  onEdit,
  onDelete,
  onPreviewImage,
  onAction,
  scrollRef,
  bottomRef,
  onScroll,
  showScrollButton,
  isHeaderHidden = false,
  onScrollToBottom,
  onSend,
  onStop,
  onSetMode,
  onOpenMobileMenu,
  onClearThread,
  onExportConversation,
  memorySuggestions = [],
  onSaveMemorySuggestion,
  onSaveAllMemorySuggestions,
  onDismissMemorySuggestion,
  onDismissAllMemorySuggestions,
  onOpenTemplates,
  onOpenDecisions,
  onOpenSkills,
  onOpenProjects,
  onOpenTasks,
  customSkills,
  defaultSkillId,
  activeSkillId,
  lastAutoPickedSkill = null,
  isRoutingSkill = false,
  autoPickedSkillsByMsgId = {},
  fallbackNoticesByMsgId = {},
  isLoadingSkills,
  onSelectSessionSkill,
  onLockAutoSkill,
  projects = [],
  activeProjectId = null,
  onSelectSessionProject,
  workspaceRecallEnabled = true,
  onToggleWorkspaceRecall,
  artifactContextInfo = null,
  onToggleArtifactContext,
  onReopenArtifact,
  focusSignal = 0,
  externalPrefill = null,
  availableTags = [],
  aiEnabled = true,
  onToggleAiEnabled,
  onOpenSandboxBlank,
  onOpenNinjaGame,
}) => {
  const [prefill, setPrefill] = useState<{ text: string; seq: number } | null>(null);
  const [isProjectMenuOpen, setIsProjectMenuOpen] = useState(false);
  const [isExportMenuOpen, setIsExportMenuOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [mobileMenuScreen, setMobileMenuScreen] = useState<'main' | 'projects'>('main');
  const [headerHasFocus, setHeaderHasFocus] = useState(false);
  const projectMenuRef = useRef<HTMLDivElement>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);

  const handlePrefill = useCallback((text: string) => {
    setPrefill((prev) => ({ text, seq: (prev?.seq ?? 0) + 1 }));
  }, []);

  useEffect(() => {
    if (!externalPrefill) return;
    setPrefill((prev) => ({ text: externalPrefill.text, seq: (prev?.seq ?? 0) + 1 }));
  }, [externalPrefill]);

  useEffect(() => {
    if (!isProjectMenuOpen && !isExportMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (isProjectMenuOpen && projectMenuRef.current && !projectMenuRef.current.contains(e.target as Node)) {
        setIsProjectMenuOpen(false);
      }
      if (isExportMenuOpen && exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setIsExportMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsProjectMenuOpen(false);
        setIsExportMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isProjectMenuOpen, isExportMenuOpen]);

  const { isCompact, onNewChat, onOpenSearch } = useWorkspaceLayout();
  const isMobile = useIsMobile();
  const isCompactNav = useIsCompactNav();
  const isShortViewport = useIsShortViewport();
  const useInlineHeader = isCompact || isCompactNav;

  const activeProject = activeProjectId
    ? projects.find((p) => p.id === activeProjectId) ?? null
    : null;

  const isEmptyState = !isLoading && messages.length <= 1 && currentMode !== AppMode.LIVE;
  const shouldHideHeader =
    Boolean(isHeaderHidden) &&
    !isEmptyState &&
    !isProjectMenuOpen &&
    !isExportMenuOpen &&
    !isMobileMenuOpen &&
    !headerHasFocus;

  return (
    <>
      <h1 className="sr-only">WesAI Chat</h1>
      {/* Header / Thread Actions: 2-button ChatGPT-style bar on mobile, inline bar on compact/tablet, floating on wide desktop */}
      <header
        aria-label="Chat thread toolbar"
        onFocusCapture={() => setHeaderHasFocus(true)}
        onBlurCapture={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setHeaderHasFocus(false);
          }
        }}
        className={clsx(
          'absolute z-20 transition-[transform,opacity] duration-200 ease-out motion-reduce:transition-none',
          isMobile
            ? 'top-0 inset-x-0 px-2.5 pt-[calc(0.25rem+env(safe-area-inset-top))] pb-1.5 min-h-[52px] grid grid-cols-[44px_minmax(0,1fr)_44px] items-center gap-2'
            : useInlineHeader
              ? isCompactNav
                ? 'top-0 inset-x-0 flex items-center justify-between gap-2 px-3 pb-2 pt-[calc(0.5rem+env(safe-area-inset-top))]'
                : 'top-0 inset-x-0 flex items-center justify-between gap-2 px-3 py-1.5'
              : 'inset-x-auto top-3 right-4 p-0 flex items-center justify-end gap-2',
          shouldHideHeader
            ? isMobile || useInlineHeader
              ? '-translate-y-full opacity-0 pointer-events-none'
              : '-translate-y-4 opacity-0 pointer-events-none'
            : 'opacity-100'
        )}
      >
        {(isMobile || useInlineHeader) && (
          <div
            aria-hidden="true"
            className={clsx(
              'absolute inset-0 -z-10 backdrop-blur-md',
              isMobile
                ? 'border-b border-zinc-200/70 dark:border-white/[0.06] bg-[#f3f4f7]/90 dark:bg-[#020202]/90'
                : 'border-b border-zinc-200/80 dark:border-white/10 bg-white/85 dark:bg-[#0a0a0c]/85'
            )}
          />
        )}

        {isMobile ? (
          <>
            {onOpenMobileMenu ? (
              <button
                type="button"
                onClick={onOpenMobileMenu}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/60 dark:hover:bg-white/10 active:scale-95 transition-all shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                aria-label="Open Sidebar"
              >
                <Menu size={20} aria-hidden="true" />
              </button>
            ) : (
              <div aria-hidden="true" />
            )}

            <div className="min-w-0 flex items-center justify-center gap-1.5 px-1">
              {activeProject && (
                <span
                  className={clsx(
                    'w-2 h-2 rounded-full shrink-0',
                    PROJECT_COLOR_META[activeProject.color].dotClass
                  )}
                  aria-hidden="true"
                />
              )}
              <span className="text-[15px] font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 truncate">
                {activeProject ? activeProject.name : 'WesAI'}
              </span>
            </div>

            <div className="flex items-center justify-end">
              <MobileActionMenu
                triggerAriaLabel="Chat actions"
                menuAriaLabel="Chat actions"
                onOpenChange={(open) => {
                  setIsMobileMenuOpen(open);
                  if (!open) setMobileMenuScreen('main');
                }}
                renderContent={({ close }) =>
                  mobileMenuScreen === 'projects' && onSelectSessionProject ? (
                    <div className="space-y-0.5">
                      <button
                        type="button"
                        onClick={() => setMobileMenuScreen('main')}
                        className="w-full min-h-[40px] flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-xs font-semibold text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100/80 dark:hover:bg-white/[0.06] transition-colors"
                      >
                        <ArrowLeft size={14} aria-hidden="true" />
                        <span>Assign Thread to Project</span>
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          close();
                          onSelectSessionProject(null);
                        }}
                        className={clsx(
                          'w-full min-h-[44px] flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-[13px] text-left transition-colors',
                          !activeProjectId
                            ? 'bg-zinc-100 dark:bg-white/10 text-zinc-950 dark:text-white font-medium'
                            : 'text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100/80 dark:hover:bg-white/[0.06]'
                        )}
                      >
                        <span className="truncate">No project (standalone)</span>
                        {!activeProjectId && <Check size={15} className="text-accent-ink dark:text-primary shrink-0" />}
                      </button>

                      {projects.length > 0 && (
                        <div className="my-1 border-t border-zinc-100 dark:border-white/10 pt-1 max-h-56 overflow-y-auto custom-scrollbar space-y-0.5">
                          {projects.map((proj) => {
                            const isSelected = activeProjectId === proj.id;
                            const colorMeta = PROJECT_COLOR_META[proj.color];
                            return (
                              <button
                                key={proj.id}
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  close();
                                  onSelectSessionProject(proj.id);
                                }}
                                className={clsx(
                                  'w-full min-h-[44px] flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-[13px] text-left transition-colors',
                                  isSelected
                                    ? 'bg-zinc-100 dark:bg-white/10 text-zinc-950 dark:text-white font-medium'
                                    : 'text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100/80 dark:hover:bg-white/[0.06]'
                                )}
                              >
                                <span className="flex items-center gap-2 min-w-0">
                                  <span
                                    className={clsx('w-2 h-2 rounded-full shrink-0', colorMeta.dotClass)}
                                    aria-hidden="true"
                                  />
                                  <span className="truncate">{proj.name}</span>
                                </span>
                                {isSelected && <Check size={15} className="text-accent-ink dark:text-primary shrink-0" />}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {onOpenProjects && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            close();
                            onOpenProjects();
                          }}
                          className="w-full min-h-[44px] flex items-center gap-2 px-2.5 py-2 mt-1 border-t border-zinc-100 dark:border-white/10 text-[13px] font-medium text-accent-ink dark:text-primary hover:bg-zinc-100/80 dark:hover:bg-white/[0.06] rounded-xl transition-colors"
                        >
                          <Plus size={15} className="shrink-0" aria-hidden="true" />
                          <span>Manage Projects</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-0.5">
                      {onSelectSessionProject && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => setMobileMenuScreen('projects')}
                          className="w-full min-h-[44px] flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl text-[13px] font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100/80 dark:hover:bg-white/[0.07] transition-colors"
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <FolderKanban size={16} className="shrink-0 text-zinc-500 dark:text-zinc-400" aria-hidden="true" />
                            <span className="truncate">Project</span>
                          </span>
                          <span className="flex items-center gap-1 text-xs text-zinc-500 dark:text-zinc-400 shrink-0 max-w-[110px]">
                            <span className="truncate">{activeProject ? activeProject.name : 'None'}</span>
                            <ChevronRight size={14} className="shrink-0" aria-hidden="true" />
                          </span>
                        </button>
                      )}

                      {onToggleWorkspaceRecall && (
                        <button
                          type="button"
                          role="menuitemcheckbox"
                          aria-checked={workspaceRecallEnabled}
                          onClick={() => onToggleWorkspaceRecall()}
                          className="w-full min-h-[44px] flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl text-[13px] font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100/80 dark:hover:bg-white/[0.07] transition-colors"
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <History
                              size={16}
                              className={clsx(
                                'shrink-0',
                                workspaceRecallEnabled ? 'text-accent-ink dark:text-primary' : 'text-zinc-500 dark:text-zinc-400'
                              )}
                              aria-hidden="true"
                            />
                            <span className="truncate">Workspace recall</span>
                          </span>
                          <span
                            className={clsx(
                              'text-xs font-medium shrink-0',
                              workspaceRecallEnabled ? 'text-accent-ink dark:text-primary' : 'text-zinc-400 dark:text-zinc-500'
                            )}
                          >
                            {workspaceRecallEnabled ? 'On' : 'Off'}
                          </span>
                        </button>
                      )}

                      {messages.length > 0 && !isLoading && onExportConversation && (
                        <>
                          <div className="my-1 border-t border-zinc-100 dark:border-white/10" role="separator" />
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              close();
                              onExportConversation('md');
                            }}
                            className="w-full min-h-[44px] flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-[13px] font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100/80 dark:hover:bg-white/[0.07] transition-colors"
                          >
                            <FileText size={16} className="shrink-0 text-accent-ink dark:text-primary" aria-hidden="true" />
                            <span className="truncate">Export Markdown (.md)</span>
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              close();
                              onExportConversation('json');
                            }}
                            className="w-full min-h-[44px] flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-[13px] font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100/80 dark:hover:bg-white/[0.07] transition-colors"
                          >
                            <FileJson size={16} className="shrink-0 text-sky-500" aria-hidden="true" />
                            <span className="truncate">Export JSON (.json)</span>
                          </button>
                        </>
                      )}

                      {messages.length > 1 && !isLoading && onClearThread && (
                        <>
                          <div className="my-1 border-t border-zinc-100 dark:border-white/10" role="separator" />
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              close();
                              onClearThread();
                            }}
                            className="w-full min-h-[44px] flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-[13px] font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100/80 dark:hover:bg-white/[0.07] transition-colors"
                          >
                            <RotateCcw size={16} className="shrink-0 text-zinc-500 dark:text-zinc-400" aria-hidden="true" />
                            <span className="truncate">Reset thread context</span>
                          </button>
                        </>
                      )}

                      {(onNewChat || onOpenSearch) && (
                        <>
                          <div className="my-1 border-t border-zinc-100 dark:border-white/10" role="separator" />
                          {onNewChat && (
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                close();
                                onNewChat();
                              }}
                              className="w-full min-h-[44px] flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-[13px] font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100/80 dark:hover:bg-white/[0.07] transition-colors"
                            >
                              <SquarePen size={16} className="shrink-0 text-zinc-500 dark:text-zinc-400" aria-hidden="true" />
                              <span className="truncate">New chat</span>
                            </button>
                          )}
                          {onOpenSearch && (
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                close();
                                onOpenSearch();
                              }}
                              className="w-full min-h-[44px] flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-[13px] font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100/80 dark:hover:bg-white/[0.07] transition-colors"
                            >
                              <Search size={16} className="shrink-0 text-zinc-500 dark:text-zinc-400" aria-hidden="true" />
                              <span className="truncate">Quick Search</span>
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  )
                }
              />
            </div>
          </>
        ) : (
          <>
        {isCompactNav && (
          <div className="flex items-center gap-2 min-w-0">
            {onOpenMobileMenu && (
              <button
                type="button"
                onClick={onOpenMobileMenu}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-zinc-100/80 dark:bg-white/5 border border-zinc-200/80 dark:border-white/10 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                aria-label="Open Sidebar"
              >
                <Menu size={20} />
              </button>
            )}
            <span className="hidden sm:inline text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 truncate">
              WesAI
            </span>
          </div>
        )}

        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 ml-auto">
        {onSelectSessionProject && (
          <div className="relative" ref={projectMenuRef}>
            <Tooltip
              content={
                activeProject
                  ? `Project: ${activeProject.name} (shared context active)`
                  : 'Assign chat to a Project'
              }
              side="bottom"
            >
              <button
                type="button"
                onClick={() => setIsProjectMenuOpen((prev) => !prev)}
                aria-haspopup="menu"
                aria-expanded={isProjectMenuOpen}
                aria-label={activeProject ? `Project: ${activeProject.name}` : 'Assign chat to a Project'}
                className={clsx(
                  'px-2.5 lg:px-3 flex items-center gap-1.5 backdrop-blur-md border text-xs font-medium transition-all shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                  isCompactNav ? 'min-h-[44px] rounded-xl' : 'min-h-[34px] rounded-lg',
                  activeProject
                    ? 'bg-primary/15 border-primary/35 text-accent-ink dark:text-primary'
                    : useInlineHeader
                      ? 'bg-zinc-50 dark:bg-zinc-900/80 border-zinc-200/80 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white'
                      : 'bg-white/60 dark:bg-zinc-800/60 border-zinc-200/80 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white'
                )}
              >
                {activeProject ? (
                  <span
                    className={clsx(
                      'w-2 h-2 rounded-full shrink-0',
                      PROJECT_COLOR_META[activeProject.color].dotClass
                    )}
                    aria-hidden="true"
                  />
                ) : (
                  <FolderKanban size={14} className="shrink-0" aria-hidden="true" />
                )}
                <span className="truncate max-w-[92px] sm:max-w-[140px]">
                  {activeProject ? activeProject.name : 'Project'}
                </span>
                <ChevronDown size={13} className="shrink-0 opacity-70" aria-hidden="true" />
              </button>
            </Tooltip>

            {isProjectMenuOpen && (
              <>
                <div
                  className="fixed inset-0 bg-black/50 backdrop-blur-xs z-50 sm:hidden"
                  onClick={() => setIsProjectMenuOpen(false)}
                  aria-hidden="true"
                />
                <div
                  role="menu"
                  aria-label="Assign chat to project"
                  className="fixed inset-x-4 top-1/2 -translate-y-1/2 z-50 max-h-[80vh] overflow-y-auto sm:absolute sm:inset-auto sm:right-0 sm:top-full sm:translate-y-0 sm:mt-1.5 w-auto sm:w-60 max-w-[calc(100vw-2rem)] rounded-2xl sm:rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#18181b] p-3 sm:p-1.5 shadow-2xl animate-in zoom-in-95 sm:slide-in-from-top-1 duration-150 custom-scrollbar"
                >
                <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                  Assign Thread to Project
                </div>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsProjectMenuOpen(false);
                    onSelectSessionProject(null);
                  }}
                  className={clsx(
                    'w-full min-h-[44px] lg:min-h-[36px] flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs text-left transition-colors',
                    !activeProjectId
                      ? 'bg-zinc-100 dark:bg-white/10 text-zinc-900 dark:text-white font-medium'
                      : 'text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-white/5'
                  )}
                >
                  <span>No project (standalone chat)</span>
                  {!activeProjectId && <Check size={13} className="shrink-0" />}
                </button>

                {projects.length > 0 && (
                  <div className="my-1 border-t border-zinc-100 dark:border-white/5 max-h-52 overflow-y-auto custom-scrollbar space-y-0.5 pt-1">
                    {projects.map((proj) => {
                      const isSelected = activeProjectId === proj.id;
                      const colorMeta = PROJECT_COLOR_META[proj.color];
                      return (
                        <button
                          key={proj.id}
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setIsProjectMenuOpen(false);
                            onSelectSessionProject(proj.id);
                          }}
                          className={clsx(
                            'w-full min-h-[44px] lg:min-h-[36px] flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs text-left transition-colors',
                            isSelected
                              ? 'bg-primary/12 text-accent-ink dark:text-primary font-medium'
                              : 'text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-white/5'
                          )}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <span
                              className={clsx('w-2 h-2 rounded-full shrink-0', colorMeta.dotClass)}
                              aria-hidden="true"
                            />
                            <span className="truncate">{proj.name}</span>
                          </span>
                          {isSelected && <Check size={13} className="shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                )}

                {onOpenProjects && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsProjectMenuOpen(false);
                      onOpenProjects();
                    }}
                    className="w-full min-h-[44px] lg:min-h-[36px] flex items-center gap-2 px-2.5 py-2 mt-1 border-t border-zinc-100 dark:border-white/5 rounded-b-lg text-xs font-medium text-accent-ink dark:text-primary hover:bg-zinc-50 dark:hover:bg-white/5 transition-colors"
                  >
                    <Plus size={13} className="shrink-0" />
                    <span>Manage Projects</span>
                  </button>
                )}
              </div>
              </>
            )}
          </div>
        )}

        {onToggleWorkspaceRecall && (
          <Tooltip
            content={
              workspaceRecallEnabled
                ? 'Cross-chat workspace recall ON — clicks past threads cleanly without extra Firestore reads'
                : 'Cross-chat workspace recall OFF — click to enable'
            }
            side="bottom"
          >
            <button
              type="button"
              onClick={onToggleWorkspaceRecall}
              aria-pressed={workspaceRecallEnabled}
              aria-label={
                workspaceRecallEnabled
                  ? 'Disable cross-chat workspace recall'
                  : 'Enable cross-chat workspace recall'
              }
              className={clsx(
                'px-2.5 flex items-center justify-center gap-1.5 backdrop-blur-md border text-xs font-medium transition-all shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                isCompactNav ? 'min-h-[44px] min-w-[44px] rounded-xl' : 'min-h-[34px] rounded-lg',
                workspaceRecallEnabled
                  ? useInlineHeader
                    ? 'bg-zinc-50 dark:bg-zinc-900/85 border-zinc-200/90 dark:border-white/15 text-zinc-800 dark:text-zinc-100'
                    : 'bg-white/60 dark:bg-zinc-800/60 border-zinc-200/90 dark:border-white/15 text-zinc-800 dark:text-zinc-100'
                  : 'bg-zinc-50/70 dark:bg-zinc-900/60 border-zinc-200/70 dark:border-white/10 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200'
              )}
            >
              <History
                size={14}
                className={clsx('shrink-0', workspaceRecallEnabled && 'text-accent-ink dark:text-primary')}
                aria-hidden="true"
              />
              {!isCompact && (
                <span className="hidden md:inline">
                  {workspaceRecallEnabled ? 'Recall On' : 'Recall Off'}
                </span>
              )}
            </button>
          </Tooltip>
        )}

        {messages.length > 0 && !isLoading && onExportConversation && (
          <div className="relative" ref={exportMenuRef}>
            <Tooltip content="Export conversation" side="bottom">
              <button
                type="button"
                onClick={() => setIsExportMenuOpen((prev) => !prev)}
                aria-haspopup="menu"
                aria-expanded={isExportMenuOpen}
                aria-label="Export conversation"
                className={clsx(
                  'flex items-center justify-center backdrop-blur-md border border-zinc-200/80 dark:border-white/10 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 transition-all shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                  isCompactNav ? 'min-h-[44px] min-w-[44px] rounded-xl bg-zinc-50 dark:bg-zinc-900/80' : 'min-h-[34px] min-w-[34px] rounded-lg bg-white/60 dark:bg-zinc-800/60'
                )}
              >
                <Download size={15} aria-hidden="true" />
              </button>
            </Tooltip>

            {isExportMenuOpen && (
              <div
                role="menu"
                aria-label="Export conversation format"
                className="absolute right-0 top-full mt-1.5 z-50 w-48 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#18181b] p-1.5 shadow-2xl animate-in zoom-in-95 duration-150"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsExportMenuOpen(false);
                    onExportConversation('md');
                  }}
                  className="w-full min-h-[40px] lg:min-h-[34px] flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors text-left"
                >
                  <FileText size={14} className="shrink-0 text-accent-ink" aria-hidden="true" />
                  <span>Export Markdown (.md)</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsExportMenuOpen(false);
                    onExportConversation('json');
                  }}
                  className="w-full min-h-[40px] lg:min-h-[34px] flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors text-left"
                >
                  <FileJson size={14} className="shrink-0 text-sky-500" aria-hidden="true" />
                  <span>Export JSON (.json)</span>
                </button>
              </div>
            )}
          </div>
        )}

        {messages.length > 1 && !isLoading && onClearThread && (
          <Tooltip content="Reset Thread Context" side="left">
            <button
              type="button"
              onClick={onClearThread}
              aria-label="Reset thread context"
              className={clsx(
                'flex items-center justify-center backdrop-blur-md border border-zinc-200/80 dark:border-white/10 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 transition-all shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                isCompactNav ? 'min-h-[44px] min-w-[44px] rounded-xl bg-zinc-50 dark:bg-zinc-900/80' : 'min-h-[34px] min-w-[34px] rounded-lg bg-white/60 dark:bg-zinc-800/60'
              )}
            >
              <RotateCcw size={16} />
            </button>
          </Tooltip>
        )}
        </div>
          </>
        )}
      </header>

      {isEmptyState ? (
        <EmptyState
          mode={currentMode}
          isLoading={isLoading}
          onSend={onSend}
          onStop={onStop}
          onSetMode={onSetMode}
          onPreviewImage={onPreviewImage}
          onPrefill={handlePrefill}
          prefill={prefill}
          onOpenTemplates={onOpenTemplates}
          onOpenDecisions={onOpenDecisions}
          onOpenSkills={onOpenSkills}
          onOpenProjects={onOpenProjects}
          onOpenTasks={onOpenTasks}
          onToggleRecall={onToggleWorkspaceRecall}
          workspaceRecallEnabled={workspaceRecallEnabled}
          customSkills={customSkills}
          defaultSkillId={defaultSkillId}
          activeSkillId={activeSkillId}
          lastAutoPickedSkill={lastAutoPickedSkill}
          isLoadingSkills={isLoadingSkills}
          onSelectSkill={onSelectSessionSkill}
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
      ) : (
        <>
          {/* Main Chat Stream */}
          <ChatStream
            sessionId={sessionId}
            messages={messages}
            isLoading={isLoading}
            isRoutingSkill={isRoutingSkill}
            error={error}
            userName={userName}
            userAvatar={userAvatar}
            currentMode={currentMode}
            onRetry={onRetry}
            onEdit={onEdit}
            onDelete={onDelete}
            onPreviewImage={onPreviewImage}
            onAction={onAction}
            scrollRef={scrollRef}
            bottomRef={bottomRef}
            onScroll={onScroll}
            autoPickedSkillsByMsgId={autoPickedSkillsByMsgId}
            fallbackNoticesByMsgId={fallbackNoticesByMsgId}
            activeSkillId={activeSkillId}
            onLockAutoSkill={onLockAutoSkill}
            onOpenNinjaGame={onOpenNinjaGame}
          />

          {/* Scroll to Bottom Button */}
          {showScrollButton && <ScrollToBottomButton onClick={onScrollToBottom} />}

          {/* Input Area */}
          <div
            className={clsx(
              'w-full shrink-0 bg-gradient-to-t from-[#f3f4f7] dark:from-[#020202] via-[#f3f4f7]/90 dark:via-[#020202]/90 to-transparent',
              isShortViewport ? 'pt-2' : 'pt-3 sm:pt-5'
            )}
          >
            {memorySuggestions.length > 0 &&
              onSaveMemorySuggestion &&
              onSaveAllMemorySuggestions &&
              onDismissMemorySuggestion &&
              onDismissAllMemorySuggestions && (
                <MemorySuggestionBar
                  suggestions={memorySuggestions}
                  onSave={onSaveMemorySuggestion}
                  onSaveAll={onSaveAllMemorySuggestions}
                  onDismissItem={onDismissMemorySuggestion}
                  onDismissAll={onDismissAllMemorySuggestions}
                />
              )}
            <InputArea
              onSend={onSend}
              onStop={onStop}
              isLoading={isLoading}
              mode={currentMode}
              onSetMode={onSetMode}
              onPreviewImage={onPreviewImage}
              prefill={prefill}
              onOpenTemplates={onOpenTemplates}
              onOpenDecisions={onOpenDecisions}
              onOpenSkills={onOpenSkills}
              onOpenProjects={onOpenProjects}
              onOpenTasks={onOpenTasks}
              onToggleRecall={onToggleWorkspaceRecall}
              workspaceRecallEnabled={workspaceRecallEnabled}
              customSkills={customSkills}
              defaultSkillId={defaultSkillId}
              activeSkillId={activeSkillId}
              lastAutoPickedSkill={lastAutoPickedSkill}
              isLoadingSkills={isLoadingSkills}
              onSelectSkill={onSelectSessionSkill}
              onClearThread={onClearThread}
              artifactContextInfo={artifactContextInfo}
              onToggleArtifactContext={onToggleArtifactContext}
              onReopenArtifact={onReopenArtifact}
              focusSignal={focusSignal}
              availableTags={availableTags}
              aiEnabled={aiEnabled}
              onToggleAiEnabled={onToggleAiEnabled}
              onOpenSandboxBlank={onOpenSandboxBlank}
              onOpenNinjaGame={onOpenNinjaGame}
            />
          </div>
        </>
      )}
    </>
  );
};

export default memo(ChatInterface);
