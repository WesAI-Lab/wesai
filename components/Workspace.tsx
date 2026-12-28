
import React, { useMemo, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Menu, PanelLeft } from 'lucide-react';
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
import { ArtifactProvider, useArtifact } from '../contexts/ArtifactContext';
import ChatInterface from './ChatInterface';
import { getInitialGreeting } from '../utils/promptUtils';
import { createMessage } from '../utils/appUtils';
import { extractArtifactsFromSessions } from '../utils/artifactExtractor';
import { loadMemoryState } from '../services/memoryService';
import { checkCurrentUserAdminAccess } from '../services/adminService';
import { resolveSkillById } from '../utils/skillUtils';
import { useSkills } from '../hooks/useSkills';
import { useProjects } from '../hooks/useProjects';
import { useBackgroundTasks } from '../hooks/useBackgroundTasks';
import { getWorkspaceRecallEnabled, setWorkspaceRecallEnabled } from '../utils/workspaceRecallUtils';
import type { ArtifactTemplate } from '../data/artifactTemplates';
import type { ArtifactItem } from '../contexts/ArtifactContext';
import type { BackgroundJobRecord } from '../services/backgroundJobService';
import type { BackgroundJobPreset } from '../utils/backgroundJobUtils';
import ConfirmationModal from './ConfirmationModal';
import type { Project, Skill } from '../types';

const ArtifactSessionSync: React.FC<{ sessionId: string | null }> = ({ sessionId }) => {
    const { closeArtifact } = useArtifact();
    useEffect(() => {
        closeArtifact();
    }, [sessionId, closeArtifact]);
    return null;
};

// Lazy Load heavy components and deferred overlays
const Sidebar = React.lazy(() => import('./Sidebar'));
const WelcomeTour = React.lazy(() => import('./WelcomeTour'));
const LiveInterface = React.lazy(() => import('./LiveInterface'));
const SettingsModal = React.lazy(() => import('./SettingsModal'));
const ArtifactsLibrary = React.lazy(() => import('./ArtifactsLibrary'));
const MemoryView = React.lazy(() => import('./MemoryView'));
const SkillsView = React.lazy(() => import('./SkillsView'));
const AdminDashboardView = React.lazy(() => import('./AdminDashboardView'));
const TemplateLibraryView = React.lazy(() => import('./TemplateLibraryView'));
const DecisionEvaluatorView = React.lazy(() => import('./DecisionEvaluatorView'));
const ProjectsView = React.lazy(() => import('./ProjectsView'));
const BackgroundTasksView = React.lazy(() => import('./BackgroundTasksView'));
const ArtifactPanel = React.lazy(() => import('./ArtifactPanel'));
const GlobalSearchModal = React.lazy(() => import('./GlobalSearchModal'));
const ImagePreview = React.lazy(() => import('./ImagePreview'));

const LazyArtifactPanel: React.FC<{ userId: string }> = ({ userId }) => {
    const { activeArtifact } = useArtifact();
    const [hasEverOpened, setHasEverOpened] = useState(() => Boolean(activeArtifact));

    useEffect(() => {
        if (activeArtifact && !hasEverOpened) {
            setHasEverOpened(true);
        }
    }, [activeArtifact, hasEverOpened]);

    if (!hasEverOpened && !activeArtifact) {
        return null;
    }

    return (
        <Suspense fallback={null}>
            <ArtifactPanel userId={userId} />
        </Suspense>
    );
};

const TemplateLibraryBridge: React.FC<{
    isSidebarCollapsed: boolean;
    onLoadTemplate: (template: ArtifactTemplate, openArtifact: (item: ArtifactItem) => void) => void;
}> = ({ isSidebarCollapsed, onLoadTemplate }) => {
    const { openArtifact } = useArtifact();
    return (
        <Suspense fallback={<LoadingScreen status="Loading Templates..." />}>
            <TemplateLibraryView
                isSidebarCollapsed={isSidebarCollapsed}
                onLoadTemplate={(template) => onLoadTemplate(template, openArtifact)}
            />
        </Suspense>
    );
};

const BackgroundTasksBridge: React.FC<{
    jobs: BackgroundJobRecord[];
    projects: Project[];
    initialProjectId: string | null;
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
    onInsertIntoChat: (job: BackgroundJobRecord) => void;
    isSidebarCollapsed: boolean;
}> = ({
    jobs,
    projects,
    initialProjectId,
    isSubmitting,
    onScheduleJob,
    onCancelJob,
    onRemoveJob,
    onClearCompleted,
    onInsertIntoChat,
    isSidebarCollapsed,
}) => {
    const { openArtifact } = useArtifact();
    return (
        <Suspense fallback={<LoadingScreen status="Loading Background Tasks..." />}>
            <BackgroundTasksView
                jobs={jobs}
                projects={projects}
                initialProjectId={initialProjectId}
                isSubmitting={isSubmitting}
                onScheduleJob={onScheduleJob}
                onCancelJob={onCancelJob}
                onRemoveJob={onRemoveJob}
                onClearCompleted={onClearCompleted}
                onOpenArtifact={openArtifact}
                onInsertIntoChat={onInsertIntoChat}
                isSidebarCollapsed={isSidebarCollapsed}
            />
        </Suspense>
    );
};

interface WorkspaceProps {
    user: UserProfile;
    onSignOut: () => Promise<void>;
    onSwitchAccount?: () => Promise<UserProfile>;
}

const Workspace: React.FC<WorkspaceProps> = ({ user, onSignOut, onSwitchAccount }) => {
    // --- Data & Session Layer ---
    const { 
        sessions, 
        currentSessionId, 
        currentMode, 
        isInitializing, 
        renamingSessionIds,
        actions: sessionActions 
    } = useSessionManager(user);

    // --- UI State Layer ---
    const ui = useWorkspaceUI({ user, isInitializing });
    const { theme, toggleTheme } = useTheme();
    const { addToast } = useToast();
    const [activeView, setActiveView] = useState<'chat' | 'library' | 'projects' | 'tasks' | 'templates' | 'decisions' | 'memory' | 'skills' | 'admin'>('chat');
    const [isAdmin, setIsAdmin] = useState(false);
    const [isClearThreadModalOpen, setIsClearThreadModalOpen] = useState(false);
    const [taskInitialProjectId, setTaskInitialProjectId] = useState<string | null>(null);
    const [workspaceRecallEnabled, setWorkspaceRecallEnabledState] = useState<boolean>(() =>
        getWorkspaceRecallEnabled(user?.id)
    );
    const mainRef = useRef<HTMLElement>(null);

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
        activeCount: activeTasksCount,
        isSubmitting: isSubmittingBackgroundTask,
        scheduleJob,
        cancelJob,
        removeJob,
        clearCompletedJobs,
    } = useBackgroundTasks(user?.id);

    useEffect(() => {
        setWorkspaceRecallEnabledState(getWorkspaceRecallEnabled(user?.id));
    }, [user?.id]);

    useEffect(() => {
        const titles: Record<typeof activeView, string> = {
            chat: 'Chat - WesAI',
            library: 'Library - WesAI',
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

    // Silently hydrate Personal Intelligence memory and verify admin allowlist on sign-in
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

    // --- Derived Data ---
    const currentSession = useMemo(() => 
        sessions.find(s => s.id === currentSessionId), 
    [sessions, currentSessionId]);

    const artifactCount = useMemo(
        () => extractArtifactsFromSessions(sessions).length,
        [sessions]
    );

    const userName = useMemo(() => 
        user.user_metadata?.full_name || user.email?.split('@')[0] || 'Partner',
    [user]);

    // --- Logic & Controller Layer ---
    const controller = useWorkspaceController({
        sessions,
        currentSessionId,
        userName,
        sessionActions,
        toggleSidebar: ui.toggleSidebar,
        closeMobileSidebar: ui.closeMobileSidebar
    });

    // --- Interaction Hooks ---
    const { handleTouchStart, handleTouchMove, handleTouchEnd } = useMobileSwipe(ui.sidebarOpen, ui.setSidebarOpen);

    const { 
        scrollContainerRef, 
        bottomRef, 
        isAtBottomRef, 
        handleScroll, 
        showScrollButton, 
        scrollToBottom 
    } = useAutoScroll(
        [currentSessionId, sessions], 
        !!currentSession && currentMode !== AppMode.LIVE
    );

    const resolveSkillForSession = useCallback(
        (skillId: string) => resolveSkillById(skillId, customSkills),
        [customSkills]
    );

    const handleSendStart = useCallback(() => {
        isAtBottomRef.current = true;
    }, [isAtBottomRef]);

    const {
        isLoading,
        error,
        sendMessage,
        stopGeneration,
        retryMessage,
        editMessage,
        memorySuggestions,
        saveMemorySuggestion,
        saveAllMemorySuggestions,
        dismissMemorySuggestion,
        clearMemorySuggestions,
    } = useChatHandler({
        sessionActions,
        userName,
        currentMode,
        sessions,
        projects,
        workspaceRecallEnabled,
        resolveSkillForSession,
        onSendStart: handleSendStart
    });

    useEffect(() => {
        clearMemorySuggestions();
    }, [currentSessionId, clearMemorySuggestions]);

    const handleClearThread = useCallback(() => {
        if (!currentSessionId) return;
        setIsClearThreadModalOpen(true);
    }, [currentSessionId]);

    const handleConfirmClearThread = useCallback(async () => {
        if (!currentSessionId) return;
        setIsClearThreadModalOpen(false);
        const initialMsg = createMessage(Role.MODEL, getInitialGreeting(userName));
        await sessionActions.setSessionMessages(currentSessionId, [initialMsg]);
        addToast('Thread context reset', 'success');
    }, [currentSessionId, userName, sessionActions, addToast]);

    const handleLoadTemplate = useCallback(async (
        template: ArtifactTemplate,
        openArtifact: (item: ArtifactItem) => void
    ) => {
        setActiveView('chat');
        ui.closeMobileSidebar();

        let targetSessionId = currentSessionId;
        const needsNewChatSession = !targetSessionId || currentMode === AppMode.LIVE;
        if (needsNewChatSession) {
            const { session } = await sessionActions.openOrReuseEmptySession(userName, AppMode.CHAT);
            targetSessionId = session.id;
        }
        if (!targetSessionId) return;

        isAtBottomRef.current = true;
        const userMsg = createMessage(
            Role.USER,
            `Load template: **${template.title}** (\`${template.fileName}\`)`
        );
        const modelContent = [
            `Loaded **${template.title}** (\`${template.fileName}\`). ${template.followUpHint}`,
            '',
            `\`\`\`html:${template.fileName}`,
            template.html,
            '\`\`\`',
        ].join('\n');
        const modelMsg = createMessage(Role.MODEL, modelContent);

        await sessionActions.addMessage(targetSessionId, userMsg, true);
        await sessionActions.addMessage(targetSessionId, modelMsg);

        const artifactItem: ArtifactItem = {
            id: `template:${template.id}:${Date.now()}`,
            title: template.fileName,
            language: 'html',
            kind: 'html',
            content: template.html,
            fileName: template.fileName,
            initialView: 'preview',
        };
        if (needsNewChatSession) {
            requestAnimationFrame(() => openArtifact(artifactItem));
        } else {
            openArtifact(artifactItem);
        }
        addToast(`Loaded ${template.title}`, 'success');
    }, [currentSessionId, currentMode, userName, sessionActions, ui, isAtBottomRef, addToast]);

    const handleInsertDecisionSummary = useCallback(async (summaryMarkdown: string) => {
        setActiveView('chat');
        ui.closeMobileSidebar();

        let targetSessionId = currentSessionId;
        const needsNewChatSession = !targetSessionId || currentMode === AppMode.LIVE;
        if (needsNewChatSession) {
            const { session } = await sessionActions.openOrReuseEmptySession(userName, AppMode.CHAT);
            targetSessionId = session.id;
        }
        if (!targetSessionId) return;

        isAtBottomRef.current = true;
        const userMsg = createMessage(Role.USER, `Decision Evaluation Summary:\n\n${summaryMarkdown}`);
        await sessionActions.addMessage(targetSessionId, userMsg, true);
        addToast('Decision summary inserted into chat', 'success');
    }, [currentSessionId, currentMode, userName, sessionActions, ui, isAtBottomRef, addToast]);

    const handleUseSkillInChat = useCallback(async (skill: Skill) => {
        setActiveView('chat');
        ui.closeMobileSidebar();

        const targetMode = skill.recommendedMode
            ? (skill.recommendedMode as unknown as AppMode)
            : AppMode.CHAT;

        let targetSessionId = currentSessionId;
        const needsNewChatSession = !targetSessionId || currentMode === AppMode.LIVE;
        if (needsNewChatSession) {
            const { session } = await sessionActions.openOrReuseEmptySession(userName, targetMode);
            targetSessionId = session.id;
        }
        if (!targetSessionId) return;

        await sessionActions.updateSessionSkill(targetSessionId, skill.id);
        if (targetMode !== currentMode) {
            sessionActions.updateMode(targetMode, userName);
        }

        if (skill.starterPrompt) {
            // Prefill starter prompt into input area via session or event
        }

        addToast(`Activated skill "${skill.name}"`, 'success');
    }, [currentSessionId, currentMode, userName, sessionActions, ui, addToast]);

    const handleToggleWorkspaceRecall = useCallback(() => {
        setWorkspaceRecallEnabledState((prev) => {
            const next = !prev;
            setWorkspaceRecallEnabled(next, user?.id);
            addToast(
                next
                    ? 'Cross-chat workspace recall enabled'
                    : 'Cross-chat workspace recall paused',
                'info'
            );
            return next;
        });
    }, [user?.id, addToast]);

    const handleStartChatInProject = useCallback(
        async (projectId: string) => {
            setActiveView('chat');
            ui.closeMobileSidebar();
            const proj = projects.find((p) => p.id === projectId);
            await sessionActions.openOrReuseEmptySession(userName, AppMode.CHAT, projectId);
            requestAnimationFrame(() => {
                document.getElementById('wesai-message-input')?.focus();
            });
            if (proj) {
                addToast(`Started chat in "${proj.name}"`, 'success');
            }
        },
        [projects, sessionActions, userName, ui, addToast]
    );

    const handleSelectSessionProject = useCallback(
        async (projectId: string | null) => {
            let targetSessionId = currentSessionId;
            if (!targetSessionId) {
                const { session } = await sessionActions.openOrReuseEmptySession(
                    userName,
                    AppMode.CHAT,
                    projectId
                );
                targetSessionId = session.id;
            }
            if (!targetSessionId) return;
            await sessionActions.updateSessionProject(targetSessionId, projectId);
            if (projectId) {
                const chosen = projects.find((p) => p.id === projectId);
                addToast(
                    chosen ? `Assigned to project "${chosen.name}"` : 'Assigned to project',
                    'success'
                );
            } else {
                addToast('Removed from project', 'info');
            }
        },
        [currentSessionId, sessionActions, userName, projects, addToast]
    );

    const handleScheduleTaskInProject = useCallback(
        (project: Project) => {
            setTaskInitialProjectId(project.id);
            setActiveView('tasks');
            ui.closeMobileSidebar();
        },
        [ui]
    );

    const handleInsertBackgroundJobIntoChat = useCallback(
        async (job: BackgroundJobRecord) => {
            if (!job.result) return;
            setActiveView('chat');
            ui.closeMobileSidebar();

            let targetSessionId = currentSessionId;
            const currentProjId = currentSession?.projectId || '';
            const jobProjId = job.projectId || '';
            const needsNewOrMatchingSession =
                !targetSessionId ||
                currentMode === AppMode.LIVE ||
                (Boolean(jobProjId) && currentProjId !== jobProjId);

            if (needsNewOrMatchingSession) {
                const { session } = await sessionActions.openOrReuseEmptySession(
                    userName,
                    AppMode.CHAT,
                    jobProjId || undefined
                );
                targetSessionId = session.id;
            }
            if (!targetSessionId) return;

            isAtBottomRef.current = true;
            const userMsg = createMessage(
                Role.USER,
                `[Background Task: **${job.title}**]\n\n${job.prompt}`
            );
            const modelMsg = createMessage(Role.MODEL, job.result);
            await sessionActions.addMessage(targetSessionId, userMsg, true);
            await sessionActions.addMessage(targetSessionId, modelMsg);
            addToast(`Inserted "${job.title}" into chat`, 'success');
        },
        [
            currentSessionId,
            currentSession?.projectId,
            currentMode,
            sessionActions,
            userName,
            ui,
            isAtBottomRef,
            addToast,
        ]
    );

    const handleChatAction = useCallback(
        (prompt: string) => sendMessage(prompt, []),
        [sendMessage]
    );

    const handleOpenTemplates = useCallback(() => setActiveView('templates'), []);
    const handleOpenDecisions = useCallback(() => setActiveView('decisions'), []);
    const handleOpenSkills = useCallback(() => setActiveView('skills'), []);
    const handleOpenProjects = useCallback(() => setActiveView('projects'), []);
    const handleOpenTasks = useCallback(() => {
        setTaskInitialProjectId(currentSession?.projectId ?? null);
        setActiveView('tasks');
    }, [currentSession?.projectId]);

    const handleSelectSessionSkill = useCallback(
        async (skillId: string | null) => {
            let targetSessionId = currentSessionId;
            if (!targetSessionId) {
                const { session } = await sessionActions.openOrReuseEmptySession(userName, AppMode.CHAT);
                targetSessionId = session.id;
            }
            if (!targetSessionId) return;
            await sessionActions.updateSessionSkill(targetSessionId, skillId);
            if (skillId) {
                const chosen = resolveSkillById(skillId, customSkills, builtInSkills);
                addToast(
                    chosen ? `Skill loaded: "${chosen.name}"` : 'Skill loaded',
                    'success'
                );
            } else {
                addToast('Skill cleared (standard chat)', 'info');
            }
        },
        [currentSessionId, sessionActions, userName, customSkills, builtInSkills, addToast]
    );

    const [isGlobalSearchOpen, setIsGlobalSearchOpen] = useState(false);

    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
                e.preventDefault();
                setIsGlobalSearchOpen(prev => !prev);
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, []);

    // --- Keyboard Shortcuts ---
    useKeyboardShortcuts({
        onNewSession: controller.handleNewSession,
        onToggleSettings: () => ui.setIsSettingsOpen(prev => !prev),
        onSetMode: controller.handleModeChange,
        onNavigateSession: controller.handleNavigateSession,
        onToggleSidebar: ui.toggleSidebar,
        onFocusInput: () => document.getElementById('wesai-message-input')?.focus()
    });

    if (isInitializing) return <LoadingScreen status="Decrypting Codex History..." />;

    return (
        <ArtifactProvider>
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
                    artifactCount={artifactCount}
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
                    activeTasksCount={activeTasksCount}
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
                />
                
                {ui.sidebarOpen && (
                    <div 
                        data-dialog-keep-alive="true"
                        className="fixed inset-0 bg-black/50 z-30 lg:hidden backdrop-blur-sm animate-in fade-in duration-200"
                        onClick={ui.closeMobileSidebar}
                        aria-hidden="true"
                    />
                )}

                <main id="main" ref={mainRef} tabIndex={-1} className="flex-1 flex flex-col h-full relative min-w-0 transition-all duration-300 outline-none overflow-hidden">
                    {!ui.desktopSidebarOpen && (
                        <div className="fixed lg:absolute top-[calc(0.75rem+env(safe-area-inset-top))] left-3 z-30 hidden lg:block">
                            <button 
                                type="button"
                                onClick={ui.toggleSidebar}
                                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                aria-label="Open Sidebar"
                            >
                                <PanelLeft size={22} />
                            </button>
                        </div>
                    )}
                    {(activeView !== 'chat' || currentMode === AppMode.LIVE) && (
                        <div className="absolute top-[calc(0.625rem+env(safe-area-inset-top))] left-3 z-30 lg:hidden">
                            <button 
                                type="button"
                                onClick={ui.toggleSidebar}
                                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-white/80 dark:bg-zinc-900/80 backdrop-blur-md border border-zinc-200/80 dark:border-white/10 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                aria-label="Open Sidebar"
                            >
                                <Menu size={20} />
                            </button>
                        </div>
                    )}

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
                                isSidebarCollapsed={!ui.desktopSidebarOpen}
                            />
                        </Suspense>
                    ) : activeView === 'projects' ? (
                        <Suspense fallback={<LoadingScreen status="Loading Projects Workspace..." />}>
                            <ProjectsView
                                projects={projects}
                                sessions={sessions}
                                isLoading={isProjectsLoading}
                                workspaceRecallEnabled={workspaceRecallEnabled}
                                onToggleWorkspaceRecall={handleToggleWorkspaceRecall}
                                onAddProject={addProject}
                                onEditProject={editProject}
                                onRemoveProject={removeProject}
                                onDetachProjectFromSessions={sessionActions.detachProjectFromSessions}
                                onStartChatInProject={handleStartChatInProject}
                                onOpenSession={(sessionId) => {
                                    setActiveView('chat');
                                    controller.handleSelectSession(sessionId);
                                }}
                                onAssignSessionToProject={sessionActions.updateSessionProject}
                                onScheduleTaskInProject={handleScheduleTaskInProject}
                                isSidebarCollapsed={!ui.desktopSidebarOpen}
                            />
                        </Suspense>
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
                                sessions={sessions}
                                onJumpToSession={(sessionId) => {
                                    setActiveView('chat');
                                    controller.handleSelectSession(sessionId);
                                }}
                                onPreviewImage={ui.setPreviewImage}
                                onNewSession={() => {
                                    setActiveView('chat');
                                    controller.handleNewSession();
                                }}
                                isSidebarCollapsed={!ui.desktopSidebarOpen}
                            />
                        </Suspense>
                    ) : currentMode === AppMode.LIVE ? (
                        <Suspense fallback={<LoadingScreen status="Establishing Secure Link..." />}>
                            <LiveInterface 
                                onClose={() => controller.handleModeChange(AppMode.CHAT)}
                            />
                        </Suspense>
                    ) : (
                        <ChatInterface 
                            messages={currentSession?.messages || []}
                            isLoading={isLoading}
                            error={error}
                            userName={userName}
                            /* Fixed: Access userAvatar from ui state */
                            userAvatar={ui.userAvatar}
                            currentMode={currentMode}
                            onRetry={retryMessage}
                            onEdit={editMessage}
                            onPreviewImage={ui.setPreviewImage}
                            onAction={handleChatAction}
                            scrollRef={scrollContainerRef}
                            bottomRef={bottomRef}
                            onScroll={handleScroll}
                            showScrollButton={showScrollButton}
                            onScrollToBottom={scrollToBottom}
                            onSend={sendMessage}
                            onStop={stopGeneration}
                            onSetMode={controller.handleModeChange}
                            onOpenMobileMenu={ui.toggleSidebar}
                            onClearThread={handleClearThread}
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
                            activeSkillId={currentSession?.skillId ?? null}
                            isLoadingSkills={isSkillsLoading}
                            onSelectSessionSkill={handleSelectSessionSkill}
                            projects={projects}
                            activeProjectId={currentSession?.projectId ?? null}
                            onSelectSessionProject={handleSelectSessionProject}
                            workspaceRecallEnabled={workspaceRecallEnabled}
                            onToggleWorkspaceRecall={handleToggleWorkspaceRecall}
                        />
                    )}
                </main>

                {(activeView === 'library' || activeView === 'tasks' || (activeView === 'chat' && currentMode !== AppMode.LIVE)) && (
                    <LazyArtifactPanel userId={user.id} />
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
                />

                {isGlobalSearchOpen && (
                    <Suspense fallback={null}>
                        <GlobalSearchModal
                            isOpen={isGlobalSearchOpen}
                            onClose={() => setIsGlobalSearchOpen(false)}
                            sessions={sessions}
                            onSelectSession={(id) => {
                                setActiveView('chat');
                                controller.handleSelectSession(id);
                            }}
                            onOpenMemory={() => {
                                setActiveView('memory');
                                ui.closeMobileSidebar();
                            }}
                            userId={user.id}
                        />
                    </Suspense>
                )}

                <ConfirmationModal
                    isOpen={isClearThreadModalOpen}
                    onClose={() => setIsClearThreadModalOpen(false)}
                    onConfirm={handleConfirmClearThread}
                    title="Reset thread context?"
                    message="This clears the messages in this thread and restores the initial greeting. Your other chats and saved memories won't be affected."
                    confirmLabel="Reset Thread"
                    variant="warning"
                />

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
        </ArtifactProvider>
    );
};

export default Workspace;
