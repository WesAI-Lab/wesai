import React, { useMemo, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import LoadingScreen from './LoadingScreen';
import ErrorBoundary from './ErrorBoundary';
import { Role, AppMode, UserProfile } from '../types';
import { useMobileSwipe } from '../hooks/useMobileSwipe';
import { useAutoScroll } from '../hooks/useAutoScroll';
import { useSessionManager } from '../hooks/useSessionManager';
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts';
import { useChatHandler } from '../hooks/useChatHandler';
import { useWorkspaceController } from '../hooks/useWorkspaceController';
import { useWorkspaceUI } from '../hooks/useWorkspaceUI';
import { useTheme } from '../hooks/useTheme';
import { useToast } from '../contexts/ToastContext';
import { useConfirm } from '../contexts/ConfirmationContext';
import { ArtifactProvider, useArtifact } from '../contexts/ArtifactContext';
import { WorkspaceLayoutProvider } from '../contexts/WorkspaceLayoutContext';
import ChatInterface from './ChatInterface';
import NinjaGameModal from './NinjaGameModal';
import { getNinjaAiPhase } from '../utils/ninjaGameUtils';
import { getCachedMemories, loadMemoryState, MEMORIES_CHANGE_EVENT } from '../services/memoryService';
import { checkCurrentUserAdminAccess } from '../services/adminService';
import { resolveSkillById } from '../utils/skillUtils';
import { useSkills } from '../hooks/useSkills';
import { useProjects } from '../hooks/useProjects';
import { useBackgroundTasks } from '../hooks/useBackgroundTasks';
import { getWorkspaceRecallEnabled } from '../utils/workspaceRecallUtils';
import { collectSearchTags } from '../utils/globalSearchUtils';
import { buildUnifiedTagCatalog } from '../utils/templateAutoTagUtils';
import { type SharedArtifact } from '../services/sharedArtifactService';
import { useIsCompactNav } from '../hooks/useIsMobile';
import {
  DESKTOP_SIDEBAR_BREAKPOINT_PX,
  SIDEBAR_COLLAPSED_WIDTH_PX,
  shouldAutoCollapseSidebarForArtifact,
} from '../utils/responsiveLayout';
import { setAiEnabledPreference } from '../utils/sandboxModeUtils';
import {
  ArtifactSessionSync,
  BackgroundTasksBridge,
  CommandPaletteBridge,
  LazyArtifactPanel,
  ProjectsBridge,
  TemplateLibraryBridge,
} from './workspace/WorkspaceBridges';
import { useWorkspaceArtifactSync } from '../hooks/useWorkspaceArtifactSync';
import { useWorkspaceSessionActions } from '../hooks/useWorkspaceSessionActions';
import { usePrivateArtifacts } from '../hooks/usePrivateArtifacts';
import { privateArtifactToLoadableTemplate, type PrivateArtifactRecord } from '../utils/privateArtifactUtils';

const Sidebar = React.lazy(() => import('./Sidebar'));
const WelcomeTour = React.lazy(() => import('./WelcomeTour'));
const LiveInterface = React.lazy(() => import('./LiveInterface'));
const SettingsModal = React.lazy(() => import('./SettingsModal'));
const ArtifactsLibrary = React.lazy(() => import('./ArtifactsLibrary'));
const MemoryView = React.lazy(() => import('./MemoryView'));
const SkillsView = React.lazy(() => import('./SkillsView'));
const AdminDashboardView = React.lazy(() => import('./AdminDashboardView'));
const DecisionEvaluatorView = React.lazy(() => import('./DecisionEvaluatorView'));
const PublishTemplateModal = React.lazy(() => import('./PublishTemplateModal'));
const ImagePreview = React.lazy(() => import('./ImagePreview'));

interface WorkspaceProps {
  user: UserProfile;
  onSignOut: () => Promise<void>;
  onSwitchAccount?: () => Promise<UserProfile>;
}

const WorkspaceInner: React.FC<WorkspaceProps> = ({ user, onSignOut, onSwitchAccount }) => {
  const {
    activeArtifact,
    isPanelOpen,
    openArtifact,
    reopenArtifact,
    updateActiveArtifactContent,
    updateActiveArtifactMeta,
    consoleLogs,
    clearConsoleLogs,
    artifactContextEnabled,
    setArtifactContextEnabled,
    setDiffBaseline,
    bumpRefreshKey,
    pendingChatAction,
    clearPendingChatAction,
  } = useArtifact();

  const {
    sessions,
    currentSessionId,
    currentMode,
    isInitializing,
    renamingSessionIds,
    actions: sessionActions,
  } = useSessionManager(user);

  const ui = useWorkspaceUI({ user, isInitializing });
  const isCompactNav = useIsCompactNav();
  const [desktopSidebarWidth, setDesktopSidebarWidth] = useState(260);
  const reservedSidebarWidth = isCompactNav
    ? 0
    : ui.desktopSidebarOpen
      ? desktopSidebarWidth
      : SIDEBAR_COLLAPSED_WIDTH_PX;
  const isArtifactVisible = Boolean(activeArtifact && isPanelOpen);
  const autoCollapsedForArtifactRef = useRef(false);
  const prevArtifactVisibleRef = useRef(false);

  useEffect(() => {
    if (ui.desktopSidebarOpen) {
      autoCollapsedForArtifactRef.current = false;
    }
  }, [ui.desktopSidebarOpen]);

  useEffect(() => {
    const wasVisible = prevArtifactVisibleRef.current;
    prevArtifactVisibleRef.current = isArtifactVisible;
    if (typeof window === 'undefined') return;

    if (!wasVisible && isArtifactVisible) {
      if (shouldAutoCollapseSidebarForArtifact(window.innerWidth, ui.desktopSidebarOpen)) {
        autoCollapsedForArtifactRef.current = true;
        ui.setDesktopSidebarOpen(false);
      }
    } else if (wasVisible && !isArtifactVisible) {
      if (
        autoCollapsedForArtifactRef.current &&
        !ui.desktopSidebarOpen &&
        window.innerWidth >= DESKTOP_SIDEBAR_BREAKPOINT_PX
      ) {
        autoCollapsedForArtifactRef.current = false;
        ui.setDesktopSidebarOpen(true);
      } else {
        autoCollapsedForArtifactRef.current = false;
      }
    }
  }, [isArtifactVisible, ui.desktopSidebarOpen, ui.setDesktopSidebarOpen]);

  const { theme, toggleTheme } = useTheme();
  const { addToast } = useToast();
  const confirm = useConfirm();
  const [activeView, setActiveView] = useState<
    'chat' | 'library' | 'projects' | 'tasks' | 'templates' | 'decisions' | 'memory' | 'skills' | 'admin'
  >('chat');
  const [isAdmin, setIsAdmin] = useState(false);
  const [focusSignal, setFocusSignal] = useState(0);
  const [externalPrefill, setExternalPrefill] = useState<{ text: string; seq: number } | null>(null);
  const [taskInitialProjectId, setTaskInitialProjectId] = useState<string | null>(null);
  const [selectedProjectViewId, setSelectedProjectViewId] = useState<string | null>(null);
  const [forkedTemplateModalTarget, setForkedTemplateModalTarget] = useState<SharedArtifact | null>(null);
  const [memoryRefreshTick, setMemoryRefreshTick] = useState(0);
  const [workspaceRecallEnabled, setWorkspaceRecallEnabledState] = useState<boolean>(() =>
    getWorkspaceRecallEnabled(user?.id)
  );
  const [isGlobalSearchOpen, setIsGlobalSearchOpen] = useState(false);
  const [isNinjaGameOpen, setIsNinjaGameOpen] = useState(false);
  const [trackNinjaResponse, setTrackNinjaResponse] = useState(false);
  const mainRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const handleMemoriesChange = () => setMemoryRefreshTick((t) => t + 1);
    window.addEventListener(MEMORIES_CHANGE_EVENT, handleMemoriesChange);
    return () => window.removeEventListener(MEMORIES_CHANGE_EVENT, handleMemoriesChange);
  }, []);

  const {
    customSkills,
    builtInSkills,
    defaultSkillId,
    isLoading: isSkillsLoading,
    saveDefaultSkill,
    addSkill,
    editSkill,
    removeSkill,
  } = useSkills(user?.id);

  const {
    projects,
    isLoading: isProjectsLoading,
    addProject,
    editProject,
    removeProject,
  } = useProjects(user?.id);

  const {
    jobs: backgroundJobs,
    isSubmitting: isSubmittingBackgroundTask,
    scheduleJob,
    cancelJob,
    removeJob,
    clearCompletedJobs,
  } = useBackgroundTasks(user?.id);

  const {
    privateArtifacts,
    isLoading: isPrivateArtifactsLoading,
    reloadPrivateArtifacts,
    savePrivateArtifactItem,
    assignPrivateArtifactProject,
    detachProjectFromPrivateArtifacts,
    removePrivateArtifactItem,
  } = usePrivateArtifacts(user?.id);

  useEffect(() => {
    setWorkspaceRecallEnabledState(getWorkspaceRecallEnabled(user?.id));
  }, [user?.id]);

  useEffect(() => {
    const titles: Record<typeof activeView, string> = {
      chat: 'Chat - WesAI',
      library: 'Artifacts - WesAI',
      projects: 'Projects - WesAI',
      tasks: 'Background Tasks - WesAI',
      templates: 'Templates - WesAI',
      decisions: 'Sort & Decide - WesAI',
      memory: 'Memory - WesAI',
      skills: 'Skills - WesAI',
      admin: 'Admin & Quotas - WesAI',
    };
    document.title = titles[activeView];
    mainRef.current?.focus();
  }, [activeView]);

  useEffect(() => {
    if (!user?.id) {
      setIsAdmin(false);
      return;
    }
    loadMemoryState().catch(() => {});

    let cancelled = false;
    checkCurrentUserAdminAccess()
      .then((res) => {
        if (cancelled) return;
        setIsAdmin(Boolean(res.isAdmin));
        if (!res.isAdmin) {
          setActiveView((prev) => (prev === 'admin' ? 'chat' : prev));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setIsAdmin(false);
          setActiveView((prev) => (prev === 'admin' ? 'chat' : prev));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [user?.id, user?.email]);

  const currentSession = useMemo(
    () => sessions.find((s) => s.id === currentSessionId),
    [sessions, currentSessionId]
  );

  const userName = useMemo(
    () => user.user_metadata?.full_name || user.email?.split('@')[0] || 'Partner',
    [user]
  );

  const controller = useWorkspaceController({
    sessions,
    currentSessionId,
    userName,
    sessionActions,
    toggleSidebar: ui.toggleSidebar,
    closeMobileSidebar: ui.closeMobileSidebar,
  });

  const { handleTouchStart, handleTouchMove, handleTouchEnd } = useMobileSwipe(
    ui.sidebarOpen,
    ui.setSidebarOpen
  );

  const {
    scrollContainerRef,
    bottomRef,
    isAtBottomRef,
    handleScroll,
    showScrollButton,
    isHeaderHidden,
    scrollToBottom,
  } = useAutoScroll(
    [currentSessionId, sessions],
    !!currentSession && currentMode !== AppMode.LIVE,
    currentSessionId
  );

  const resolveSkillForSession = useCallback(
    (skillId: string) => resolveSkillById(skillId, customSkills),
    [customSkills]
  );

  const handleSendStart = useCallback(() => {
    isAtBottomRef.current = true;
  }, [isAtBottomRef]);

  const setActiveViewChat = useCallback(() => setActiveView('chat'), []);
  const setActiveViewArtifacts = useCallback(() => setActiveView('library'), []);
  const setActiveViewTasks = useCallback(() => setActiveView('tasks'), []);

  const {
    aiEnabled,
    setAiEnabledState,
    getArtifactContext,
    onAssistantReplyComplete,
    handleToggleAiEnabled,
    handleOpenBlankSandbox,
    handleSandboxSubmit,
    handleSaveArtifactToLibrary,
    artifactContextInfo,
    handleToggleArtifactContext,
  } = useWorkspaceArtifactSync({
    userId: user?.id,
    userName,
    currentSessionId,
    sessionActions,
    activeArtifact,
    isPanelOpen,
    consoleLogs,
    artifactContextEnabled,
    openArtifact,
    updateActiveArtifactContent,
    updateActiveArtifactMeta,
    setArtifactContextEnabled,
    setDiffBaseline,
    clearConsoleLogs,
    bumpRefreshKey,
    closeMobileSidebar: ui.closeMobileSidebar,
    setActiveViewChat,
    addToast,
  });

  const {
    isLoading,
    isRoutingSkill,
    error,
    sendMessage,
    stopGeneration,
    retryMessage,
    editMessage,
    deleteMessage,
    memorySuggestions,
    saveMemorySuggestion,
    saveAllMemorySuggestions,
    dismissMemorySuggestion,
    clearMemorySuggestions,
    autoPickedSkillsByMsgId,
    fallbackNoticesByMsgId,
    lastAutoPickedSkillBySession,
  } = useChatHandler({
    sessionActions,
    userName,
    currentMode,
    aiEnabled,
    onSandboxSubmit: handleSandboxSubmit,
    sessions,
    projects,
    customSkills,
    workspaceRecallEnabled,
    resolveSkillForSession,
    getArtifactContext,
    onAssistantReplyComplete,
    onSendStart: handleSendStart,
  });

  const availableTags = useMemo(() => {
    const memoryContextTags = getCachedMemories(user?.id).map((m) => m.contextTags ?? []);
    return buildUnifiedTagCatalog({
      sessionTags: collectSearchTags(sessions),
      projects,
      memoryContextTags,
    });
  }, [sessions, projects, user?.id, memoryRefreshTick]);

  useEffect(() => {
    if (!pendingChatAction) return;
    clearPendingChatAction();
    setActiveView('chat');
    if (pendingChatAction.type === 'focus') {
      setFocusSignal((prev) => prev + 1);
    } else if (pendingChatAction.type === 'send') {
      if (isLoading) {
        addToast('Wait for the current response to finish before sending a fix.', 'info');
        return;
      }
      if (!aiEnabled) {
        setAiEnabledState(true);
        setAiEnabledPreference(true, user?.id);
        addToast('Turned AI on to chat about this artifact', 'info');
      }
      sendMessage(pendingChatAction.text, [], { forceAi: true });
    }
  }, [pendingChatAction, clearPendingChatAction, isLoading, aiEnabled, setAiEnabledState, user?.id, sendMessage, addToast]);

  useEffect(() => {
    clearMemorySuggestions();
  }, [currentSessionId, clearMemorySuggestions]);

  const {
    handleClearThread,
    handleRequestDeleteMessage,
    handleLoadTemplate,
    handleInsertDecisionSummary,
    handleUseSkillInChat,
    handleUseAutoSkillInChat,
    handleToggleWorkspaceRecall,
    handleStartChatInProject,
    handleSelectSessionProject,
    handleAssignSessionToProject,
    handleScheduleTaskInProject,
    handleInsertBackgroundJobIntoChat,
    handleSelectSessionSkill,
    handleExportSession,
  } = useWorkspaceSessionActions({
    userId: user?.id,
    userName,
    isInitializing,
    isLoading,
    currentSessionId,
    currentSession,
    currentMode,
    projects,
    customSkills,
    builtInSkills,
    workspaceRecallEnabled,
    setWorkspaceRecallEnabledState,
    sessionActions,
    deleteMessage,
    isAtBottomRef,
    openArtifact,
    setActiveViewChat,
    setActiveViewArtifacts,
    setActiveViewTasks,
    setTaskInitialProjectId,
    setExternalPrefill,
    setFocusSignal,
    setForkedTemplateModalTarget,
    closeMobileSidebar: ui.closeMobileSidebar,
    confirm,
    addToast,
  });

  const handleChatAction = useCallback((prompt: string) => sendMessage(prompt, []), [sendMessage]);
  const handleUsePrivateArtifactInChat = useCallback(
    (record: PrivateArtifactRecord, overrideProjectId?: string | null) => {
      const targetProjectId =
        overrideProjectId !== undefined ? overrideProjectId : (record.projectId ?? null);
      const targetProj = targetProjectId
        ? projects.find((p) => p.id === targetProjectId)
        : undefined;
      void handleLoadTemplate(privateArtifactToLoadableTemplate(record), openArtifact, {
        projectId: targetProj?.id ?? null,
        toastMessage: targetProj
          ? `Opened "${record.title}" in project "${targetProj.name}" (instructions loaded)`
          : undefined,
      });
    },
    [handleLoadTemplate, openArtifact, projects]
  );
  const handleOpenTemplates = useCallback(() => setActiveView('templates'), []);
  const handleOpenDecisions = useCallback(() => setActiveView('decisions'), []);
  const handleOpenSkills = useCallback(() => setActiveView('skills'), []);
  const handleOpenProjects = useCallback(() => setActiveView('projects'), []);
  const handleOpenTasks = useCallback(() => {
    setTaskInitialProjectId(currentSession?.projectId ?? null);
    setActiveView('tasks');
  }, [currentSession?.projectId]);

  const handleOpenNinjaGame = useCallback(() => {
    setTrackNinjaResponse(isLoading);
    setIsNinjaGameOpen(true);
  }, [isLoading]);
  const handleCloseNinjaGame = useCallback(() => setIsNinjaGameOpen(false), []);
  const handleToggleNinjaGame = useCallback(() => {
    setIsNinjaGameOpen((prev) => {
      if (!prev) setTrackNinjaResponse(isLoading);
      return !prev;
    });
  }, [isLoading]);

  const ninjaMessages = currentSession?.messages ?? [];
  const isNinjaAwaitingFirstToken =
    isLoading && ninjaMessages[ninjaMessages.length - 1]?.role === Role.USER;
  const ninjaAiPhase = getNinjaAiPhase(isLoading, isNinjaAwaitingFirstToken, trackNinjaResponse);
  const ninjaWaitingLabel = isRoutingSkill ? 'Choosing best skill...' : 'Thinking...';

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsGlobalSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  useKeyboardShortcuts({
    onNewSession: controller.handleNewSession,
    onToggleSettings: () => ui.setIsSettingsOpen((prev) => !prev),
    onSetMode: controller.handleModeChange,
    onNavigateSession: controller.handleNavigateSession,
    onToggleSidebar: ui.toggleSidebar,
    onFocusInput: () => document.getElementById('wesai-message-input')?.focus(),
    onToggleNinjaGame: handleToggleNinjaGame,
  });

  if (isInitializing) return <LoadingScreen status="Loading Workspace History..." />;

  return (
    <>
      <ArtifactSessionSync sessionId={currentSessionId} />
      <div
        className="flex h-[100dvh] bg-background text-zinc-900 dark:text-zinc-100 overflow-hidden font-sans"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        <ErrorBoundary scope="workspace">
          <Suspense fallback={<LoadingScreen status="Loading Workspace Modules..." />}>
            <Sidebar
              sessions={sessions}
              currentSessionId={currentSessionId}
              user={user}
              userAvatar={ui.userAvatar}
              currentMode={currentMode}
              theme={theme}
              isOpen={ui.sidebarOpen}
              isDesktopOpen={ui.desktopSidebarOpen}
              onSelectSession={(id) => {
                setActiveView('chat');
                controller.handleSelectSession(id);
              }}
              onDeleteSession={controller.handleDeleteSession}
              onUpdateSessionTitle={controller.handleUpdateSessionTitle}
              onAutoRenameSession={controller.handleAutoRenameSession}
              onTogglePinSession={controller.handleTogglePinSession}
              onToggleArchiveSession={controller.handleToggleArchiveSession}
              onUpdateSessionTags={controller.handleUpdateSessionTags}
              renamingSessionIds={renamingSessionIds}
              onNewSession={() => {
                setActiveView('chat');
                controller.handleNewSession();
              }}
              onSetMode={(mode) => {
                setActiveView('chat');
                controller.handleModeChange(mode);
              }}
              onLogout={onSignOut}
              onClearAllHistory={() => sessionActions.clearAllSessions(userName)}
              onCloseMobile={ui.closeMobileSidebar}
              onToggleTheme={toggleTheme}
              onUpdateAvatar={ui.handleUpdateAvatar}
              toggleSidebar={ui.toggleSidebar}
              onRestartTour={ui.handleRestartTour}
              onOpenSettings={() => ui.setIsSettingsOpen(true)}
              onOpenSearch={() => {
                ui.closeMobileSidebar();
                setIsGlobalSearchOpen(true);
              }}
              isSearchOpen={isGlobalSearchOpen}
              onOpenLibrary={() => {
                setActiveView('library');
                ui.closeMobileSidebar();
              }}
              isLibraryOpen={activeView === 'library'}
              projects={projects}
              onOpenProjects={() => {
                setActiveView('projects');
                ui.closeMobileSidebar();
              }}
              isProjectsOpen={activeView === 'projects'}
              onOpenTasks={() => {
                setTaskInitialProjectId(currentSession?.projectId ?? null);
                setActiveView('tasks');
                ui.closeMobileSidebar();
              }}
              isTasksOpen={activeView === 'tasks'}
              onOpenTemplates={() => {
                setActiveView('templates');
                ui.closeMobileSidebar();
              }}
              isTemplatesOpen={activeView === 'templates'}
              onOpenDecisions={() => {
                setActiveView('decisions');
                ui.closeMobileSidebar();
              }}
              isDecisionsOpen={activeView === 'decisions'}
              onOpenMemory={() => {
                setActiveView('memory');
                ui.closeMobileSidebar();
              }}
              isMemoryOpen={activeView === 'memory'}
              onOpenSkills={() => {
                setActiveView('skills');
                ui.closeMobileSidebar();
              }}
              isSkillsOpen={activeView === 'skills'}
              onOpenAdmin={
                isAdmin
                  ? () => {
                      setActiveView('admin');
                      ui.closeMobileSidebar();
                    }
                  : undefined
              }
              isAdminOpen={activeView === 'admin'}
              onWidthChange={setDesktopSidebarWidth}
            />

            <main
              id="main"
              ref={mainRef}
              tabIndex={-1}
              className="flex-1 flex flex-col h-full relative min-w-0 transition-all duration-300 outline-none overflow-hidden"
            >
              <WorkspaceLayoutProvider
                targetRef={mainRef}
                onOpenMobileMenu={ui.toggleSidebar}
                onBackToChat={
                  activeView !== 'chat'
                    ? () => {
                        setActiveView('chat');
                        ui.closeMobileSidebar();
                      }
                    : undefined
                }
                onNewChat={() => {
                  setActiveView('chat');
                  controller.handleNewSession();
                  ui.closeMobileSidebar();
                }}
                onOpenSearch={() => {
                  ui.closeMobileSidebar();
                  setIsGlobalSearchOpen(true);
                }}
              >
                {activeView === 'admin' && isAdmin ? (
                  <Suspense fallback={<LoadingScreen status="Loading Admin & Quotas..." />}>
                    <AdminDashboardView
                      userId={user.id}
                      userEmail={user.email || ''}
                      sessions={sessions}
                      onJumpToSession={(sessionId) => {
                        setActiveView('chat');
                        controller.handleSelectSession(sessionId);
                      }}
                      isSidebarCollapsed={!ui.desktopSidebarOpen}
                    />
                  </Suspense>
                ) : activeView === 'memory' ? (
                  <Suspense fallback={<LoadingScreen status="Loading Personal Intelligence..." />}>
                    <MemoryView
                      userId={user.id}
                      userName={userName}
                      projects={projects}
                      onSessionsImported={(imported) => {
                        sessionActions.prependSessions(imported);
                      }}
                      isSidebarCollapsed={!ui.desktopSidebarOpen}
                    />
                  </Suspense>
                ) : activeView === 'skills' ? (
                  <Suspense fallback={<LoadingScreen status="Loading Skills Studio..." />}>
                    <SkillsView
                      userId={user.id}
                      customSkills={customSkills}
                      defaultSkillId={defaultSkillId}
                      onSaveDefaultSkill={saveDefaultSkill}
                      onAddSkill={addSkill}
                      onEditSkill={editSkill}
                      onRemoveSkill={removeSkill}
                      onUseSkillInChat={handleUseSkillInChat}
                      onUseAutoSkillInChat={handleUseAutoSkillInChat}
                      isSidebarCollapsed={!ui.desktopSidebarOpen}
                    />
                  </Suspense>
                ) : activeView === 'projects' ? (
                  <ProjectsBridge
                    userId={user.id}
                    projects={projects}
                    sessions={sessions}
                    privateArtifacts={privateArtifacts}
                    isLoading={isProjectsLoading}
                    initialProjectId={selectedProjectViewId}
                    workspaceRecallEnabled={workspaceRecallEnabled}
                    onToggleWorkspaceRecall={handleToggleWorkspaceRecall}
                    onAddProject={addProject}
                    onEditProject={editProject}
                    onRemoveProject={removeProject}
                    onDetachProjectFromSessions={sessionActions.detachProjectFromSessions}
                    onDetachProjectFromPrivateArtifacts={detachProjectFromPrivateArtifacts}
                    onAssignPrivateArtifactToProject={assignPrivateArtifactProject}
                    onUsePrivateArtifactInChat={handleUsePrivateArtifactInChat}
                    onStartChatInProject={handleStartChatInProject}
                    onOpenSession={(sessionId) => {
                      setActiveView('chat');
                      controller.handleSelectSession(sessionId);
                    }}
                    onAssignSessionToProject={handleAssignSessionToProject}
                    onUpdateSessionTags={sessionActions.updateSessionTags}
                    onScheduleTaskInProject={handleScheduleTaskInProject}
                    onPreviewImage={ui.setPreviewImage}
                    onOpenMemory={() => setActiveView('memory')}
                    isSidebarCollapsed={!ui.desktopSidebarOpen}
                  />
                ) : activeView === 'tasks' ? (
                  <BackgroundTasksBridge
                    jobs={backgroundJobs}
                    projects={projects}
                    initialProjectId={taskInitialProjectId}
                    isSubmitting={isSubmittingBackgroundTask}
                    onScheduleJob={scheduleJob}
                    onCancelJob={cancelJob}
                    onRemoveJob={removeJob}
                    onClearCompleted={clearCompletedJobs}
                    onInsertIntoChat={handleInsertBackgroundJobIntoChat}
                    isSidebarCollapsed={!ui.desktopSidebarOpen}
                  />
                ) : activeView === 'templates' ? (
                  <TemplateLibraryBridge
                    userId={user.id}
                    isSidebarCollapsed={!ui.desktopSidebarOpen}
                    onLoadTemplate={handleLoadTemplate}
                  />
                ) : activeView === 'decisions' ? (
                  <Suspense fallback={<LoadingScreen status="Loading Sort & Decide..." />}>
                    <DecisionEvaluatorView
                      onSendSummaryToChat={handleInsertDecisionSummary}
                      isSidebarCollapsed={!ui.desktopSidebarOpen}
                    />
                  </Suspense>
                ) : activeView === 'library' ? (
                  <Suspense fallback={<LoadingScreen status="Opening Artifacts Library..." />}>
                    <ArtifactsLibrary
                      userId={user.id}
                      sessions={sessions}
                      projects={projects}
                      sessionActions={sessionActions}
                      privateArtifacts={privateArtifacts}
                      isPrivateArtifactsLoading={isPrivateArtifactsLoading}
                      onReloadPrivateArtifacts={reloadPrivateArtifacts}
                      onSavePrivateArtifact={savePrivateArtifactItem}
                      onAssignPrivateArtifactToProject={assignPrivateArtifactProject}
                      onDeletePrivateArtifact={removePrivateArtifactItem}
                      onUsePrivateArtifactInChat={(record) => handleUsePrivateArtifactInChat(record)}
                      onJumpToSession={(sessionId) => {
                        setActiveView('chat');
                        controller.handleSelectSession(sessionId);
                      }}
                      onOpenProject={(projectId) => {
                        setSelectedProjectViewId(projectId);
                        setActiveView('projects');
                        ui.closeMobileSidebar();
                      }}
                      onPreviewImage={ui.setPreviewImage}
                      onNewSession={() => {
                        setActiveView('chat');
                        controller.handleNewSession();
                      }}
                      onOpenTemplates={handleOpenTemplates}
                      isSidebarCollapsed={!ui.desktopSidebarOpen}
                    />
                  </Suspense>
                ) : currentMode === AppMode.LIVE ? (
                  <Suspense fallback={<LoadingScreen status="Establishing Secure Link..." />}>
                    <LiveInterface onClose={() => controller.handleModeChange(AppMode.CHAT)} />
                  </Suspense>
                ) : (
                  <ChatInterface
                    sessionId={currentSessionId ?? undefined}
                    messages={currentSession?.messages || []}
                    isLoading={isLoading}
                    error={error}
                    userName={userName}
                    userAvatar={ui.userAvatar}
                    currentMode={currentMode}
                    onRetry={retryMessage}
                    onEdit={editMessage}
                    onDelete={handleRequestDeleteMessage}
                    onPreviewImage={ui.setPreviewImage}
                    onAction={handleChatAction}
                    scrollRef={scrollContainerRef}
                    bottomRef={bottomRef}
                    onScroll={handleScroll}
                    showScrollButton={showScrollButton}
                    isHeaderHidden={isHeaderHidden}
                    onScrollToBottom={scrollToBottom}
                    onSend={sendMessage}
                    onStop={stopGeneration}
                    onSetMode={controller.handleModeChange}
                    onOpenMobileMenu={ui.toggleSidebar}
                    onClearThread={handleClearThread}
                    onExportConversation={handleExportSession}
                    memorySuggestions={memorySuggestions}
                    onSaveMemorySuggestion={saveMemorySuggestion}
                    onSaveAllMemorySuggestions={saveAllMemorySuggestions}
                    onDismissMemorySuggestion={dismissMemorySuggestion}
                    onDismissAllMemorySuggestions={clearMemorySuggestions}
                    onOpenTemplates={handleOpenTemplates}
                    onOpenDecisions={handleOpenDecisions}
                    onOpenSkills={handleOpenSkills}
                    onOpenProjects={handleOpenProjects}
                    onOpenTasks={handleOpenTasks}
                    customSkills={customSkills}
                    defaultSkillId={defaultSkillId}
                    activeSkillId={
                      currentSession ? (currentSession.skillId ?? null) : (defaultSkillId ?? null)
                    }
                    lastAutoPickedSkill={
                      currentSessionId
                        ? (lastAutoPickedSkillBySession[currentSessionId] ?? null)
                        : null
                    }
                    isRoutingSkill={isRoutingSkill}
                    autoPickedSkillsByMsgId={autoPickedSkillsByMsgId}
                    fallbackNoticesByMsgId={fallbackNoticesByMsgId}
                    isLoadingSkills={isSkillsLoading}
                    onSelectSessionSkill={handleSelectSessionSkill}
                    onLockAutoSkill={(skillId) => {
                      void handleSelectSessionSkill(skillId);
                    }}
                    projects={projects}
                    activeProjectId={currentSession?.projectId ?? null}
                    onSelectSessionProject={handleSelectSessionProject}
                    workspaceRecallEnabled={workspaceRecallEnabled}
                    onToggleWorkspaceRecall={handleToggleWorkspaceRecall}
                    artifactContextInfo={artifactContextInfo}
                    onToggleArtifactContext={handleToggleArtifactContext}
                    onReopenArtifact={reopenArtifact}
                    focusSignal={focusSignal}
                    externalPrefill={externalPrefill}
                    availableTags={availableTags}
                    aiEnabled={aiEnabled}
                    onToggleAiEnabled={handleToggleAiEnabled}
                    onOpenSandboxBlank={handleOpenBlankSandbox}
                    onOpenNinjaGame={handleOpenNinjaGame}
                  />
                )}
              </WorkspaceLayoutProvider>
            </main>

            {(activeView === 'library' ||
              activeView === 'projects' ||
              activeView === 'tasks' ||
              (activeView === 'chat' && currentMode !== AppMode.LIVE)) && (
              <LazyArtifactPanel
                userId={user.id}
                reservedSidebarWidth={reservedSidebarWidth}
                projects={projects}
                currentProjectId={currentSession?.projectId ?? null}
                onSaveToLibrary={handleSaveArtifactToLibrary}
                onTemplatePublished={() => setActiveView('templates')}
              />
            )}

            {ui.previewImage && (
              <Suspense fallback={null}>
                <ImagePreview
                  src={ui.previewImage}
                  onClose={() => ui.setPreviewImage(null)}
                  alt="Content Preview"
                />
              </Suspense>
            )}

            <WelcomeTour
              isOpen={ui.isTourOpen}
              onComplete={ui.handleTourComplete}
              onStartStarterSkill={() => {
                const starter = resolveSkillById('frontend-ui-builder', customSkills);
                if (starter) {
                  void handleUseSkillInChat(starter);
                } else {
                  handleOpenSkills();
                }
              }}
              onOpenSkillsLibrary={handleOpenSkills}
            />

            <NinjaGameModal
              isOpen={isNinjaGameOpen}
              onClose={handleCloseNinjaGame}
              aiPhase={ninjaAiPhase}
              waitingLabel={ninjaWaitingLabel}
            />

            {isGlobalSearchOpen && (
              <CommandPaletteBridge
                isOpen={isGlobalSearchOpen}
                onClose={() => setIsGlobalSearchOpen(false)}
                sessions={sessions}
                projects={projects}
                customSkills={customSkills}
                hasActiveMessages={(currentSession?.messages.length ?? 0) > 0}
                isAdmin={isAdmin}
                theme={theme}
                userId={user.id}
                onSelectSession={(id) => {
                  setActiveView('chat');
                  controller.handleSelectSession(id);
                  ui.closeMobileSidebar();
                }}
                onPreviewImage={ui.setPreviewImage}
                onNavigateView={(view) => {
                  if (view === 'projects') setSelectedProjectViewId(null);
                  setActiveView(view);
                  ui.closeMobileSidebar();
                }}
                onNewSession={() => {
                  setActiveView('chat');
                  controller.handleNewSession();
                  ui.closeMobileSidebar();
                }}
                onLoadTemplate={handleLoadTemplate}
                onSelectSkill={handleUseSkillInChat}
                onUseAutoSkillInChat={handleUseAutoSkillInChat}
                onStartChatInProject={handleStartChatInProject}
                onOpenProject={(projectId) => {
                  setSelectedProjectViewId(projectId);
                  setActiveView('projects');
                  ui.closeMobileSidebar();
                }}
                onExportActiveSession={handleExportSession}
                onToggleTheme={toggleTheme}
                onOpenSettings={() => ui.setIsSettingsOpen(true)}
              />
            )}

            {forkedTemplateModalTarget && (
              <Suspense fallback={null}>
                <PublishTemplateModal
                  isOpen={Boolean(forkedTemplateModalTarget)}
                  onClose={() => setForkedTemplateModalTarget(null)}
                  userId={user.id}
                  initialTitle={forkedTemplateModalTarget.title}
                  initialFileName={forkedTemplateModalTarget.fileName}
                  kind={forkedTemplateModalTarget.kind}
                  language={forkedTemplateModalTarget.language}
                  content={forkedTemplateModalTarget.content}
                  modeLabel="Save Shared Artifact as Template"
                  onPublished={() => {
                    addToast('Saved shared artifact as a template!', 'success', {
                      duration: 6000,
                      action: {
                        label: 'View Templates',
                        onClick: () => setActiveView('templates'),
                      },
                    });
                  }}
                />
              </Suspense>
            )}

            {ui.isSettingsOpen && (
              <Suspense fallback={null}>
                <SettingsModal
                  isOpen={ui.isSettingsOpen}
                  onClose={() => ui.setIsSettingsOpen(false)}
                  user={user}
                  onSignOut={onSignOut}
                  onSwitchAccount={onSwitchAccount}
                  onClearAllHistory={() => sessionActions.clearAllSessions(userName)}
                  theme={theme}
                  onToggleTheme={toggleTheme}
                  userAvatar={ui.userAvatar}
                  googleAvatar={ui.googleAvatar}
                  hasCustomAvatar={ui.hasCustomAvatar}
                  onUpdateAvatar={ui.handleUpdateAvatar}
                  onRestartTour={() => {
                    ui.setIsSettingsOpen(false);
                    ui.handleRestartTour();
                  }}
                  onOpenMemory={() => {
                    setActiveView('memory');
                    ui.closeMobileSidebar();
                  }}
                  onOpenSkills={() => {
                    setActiveView('skills');
                    ui.closeMobileSidebar();
                  }}
                  sessions={sessions}
                />
              </Suspense>
            )}
          </Suspense>
        </ErrorBoundary>
      </div>
    </>
  );
};

const Workspace: React.FC<WorkspaceProps> = (props) => (
  <ArtifactProvider>
    <WorkspaceInner {...props} />
  </ArtifactProvider>
);

export default Workspace;
