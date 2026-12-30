
import React, { useMemo, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import LoadingScreen from './LoadingScreen';
import ErrorBoundary from './ErrorBoundary';
import { Role, AppMode, UserProfile, Session, Attachment } from '../types';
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
import { getInitialGreeting } from '../utils/promptUtils';
import { createMessage } from '../utils/appUtils';
import { updateArtifactInMessage } from '../utils/artifactExtractor';
import { isArtifactManifest, isReactRunnableCode } from '../utils/sandboxUtils';
import { getCachedMemories, loadMemoryState, MEMORIES_CHANGE_EVENT } from '../services/memoryService';
import { checkCurrentUserAdminAccess } from '../services/adminService';
import { AUTO_SKILL_ID, isAutoSkillMode, resolveSkillById } from '../utils/skillUtils';
import { useSkills } from '../hooks/useSkills';
import { useProjects } from '../hooks/useProjects';
import { useBackgroundTasks } from '../hooks/useBackgroundTasks';
import { getWorkspaceRecallEnabled, setWorkspaceRecallEnabled } from '../utils/workspaceRecallUtils';
import type { LoadableTemplate } from './TemplateLibraryView';
import type { ArtifactItem } from '../contexts/ArtifactContext';
import type { BackgroundJobRecord } from '../services/backgroundJobService';
import type { BackgroundJobPreset } from '../utils/backgroundJobUtils';
import { hasPairedModelReply } from '../utils/messageUtils';
import {
    buildArtifactPromptContext,
    extractUpdatedArtifactCode,
    isArtifactKindAutoSyncable,
} from '../utils/artifactContextUtils';
import { hasVersionContentChanged } from '../utils/artifactVersionUtils';
import {
    computeArtifactKey,
    getCachedArtifactVersions,
    getNextVersionNumber,
    saveArtifactVersion,
} from '../services/artifactVersionService';
import { collectSearchTags } from '../utils/globalSearchUtils';
import { buildUnifiedTagCatalog } from '../utils/templateAutoTagUtils';
import { computeMissingPresetTags } from '../utils/projectUtils';
import { isSessionEmpty } from '../utils/sessionUtils';
import type { Project, ProjectDraftInput, Skill } from '../types';
import { getSharedArtifact, type SharedArtifact } from '../services/sharedArtifactService';
import {
    buildConversationExportFilename,
    downloadTextFile,
    formatSessionAsJson,
    formatSessionAsMarkdown,
} from '../utils/conversationExport';
import type { LibraryArtifactItem } from '../utils/artifactExtractor';
import { useIsCompactNav } from '../hooks/useIsMobile';
import {
    DESKTOP_SIDEBAR_BREAKPOINT_PX,
    SIDEBAR_COLLAPSED_WIDTH_PX,
    shouldAutoCollapseSidebarForArtifact,
} from '../utils/responsiveLayout';
import {
    getAiEnabledPreference,
    setAiEnabledPreference,
    extractSandboxArtifactFromText,
    createBlankSandboxArtifact,
    type BlankSandboxPreset,
} from '../utils/sandboxModeUtils';
import { convertAttachmentToArtifact } from '../utils/attachmentArtifactUtils';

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
const PublishTemplateModal = React.lazy(() => import('./PublishTemplateModal'));
const GlobalSearchModal = React.lazy(() => import('./GlobalSearchModal'));
const ImagePreview = React.lazy(() => import('./ImagePreview'));

const LazyArtifactPanel: React.FC<{
    userId: string;
    reservedSidebarWidth: number;
    onSaveToLibrary?: (
        artifact: ArtifactItem,
        newContent: string,
        options?: {
            newFileName?: string;
            newLanguage?: string;
            newKind?: Exclude<ArtifactItem['kind'], 'pdf'>;
            versionNote?: string;
        }
    ) => Promise<void>;
    onTemplatePublished?: () => void;
}> = ({ userId, reservedSidebarWidth, onSaveToLibrary, onTemplatePublished }) => {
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
            <ArtifactPanel
                userId={userId}
                reservedSidebarWidth={reservedSidebarWidth}
                onSaveToLibrary={onSaveToLibrary}
                onTemplatePublished={onTemplatePublished}
            />
        </Suspense>
    );
};

const TemplateLibraryBridge: React.FC<{
    userId: string;
    isSidebarCollapsed: boolean;
    onLoadTemplate: (template: LoadableTemplate, openArtifact: (item: ArtifactItem) => void) => void;
}> = ({ userId, isSidebarCollapsed, onLoadTemplate }) => {
    const { openArtifact } = useArtifact();
    return (
        <Suspense fallback={<LoadingScreen status="Loading Templates..." />}>
            <TemplateLibraryView
                userId={userId}
                isSidebarCollapsed={isSidebarCollapsed}
                onLoadTemplate={(template) => onLoadTemplate(template, openArtifact)}
            />
        </Suspense>
    );
};

const ProjectsBridge: React.FC<{
    userId: string;
    projects: Project[];
    sessions: Session[];
    isLoading: boolean;
    initialProjectId: string | null;
    workspaceRecallEnabled: boolean;
    onToggleWorkspaceRecall: () => void;
    onAddProject: (draft: ProjectDraftInput) => Promise<Project>;
    onEditProject: (id: string, draft: ProjectDraftInput) => Promise<Project>;
    onRemoveProject: (id: string) => Promise<void>;
    onDetachProjectFromSessions: (projectId: string) => Promise<void>;
    onStartChatInProject: (projectId: string) => void;
    onOpenSession: (sessionId: string) => void;
    onAssignSessionToProject: (sessionId: string, projectId: string | null) => Promise<string>;
    onUpdateSessionTags: (sessionId: string, tags: string[]) => Promise<string[]>;
    onScheduleTaskInProject?: (project: Project) => void;
    onPreviewImage: (src: string) => void;
    onOpenMemory: () => void;
    isSidebarCollapsed: boolean;
}> = ({
    userId,
    projects,
    sessions,
    isLoading,
    initialProjectId,
    workspaceRecallEnabled,
    onToggleWorkspaceRecall,
    onAddProject,
    onEditProject,
    onRemoveProject,
    onDetachProjectFromSessions,
    onStartChatInProject,
    onOpenSession,
    onAssignSessionToProject,
    onUpdateSessionTags,
    onScheduleTaskInProject,
    onPreviewImage,
    onOpenMemory,
    isSidebarCollapsed,
}) => {
    const { openArtifact } = useArtifact();
    const handleOpenArtifact = useCallback(
        (item: LibraryArtifactItem) => {
            if (item.kind === 'image') {
                onPreviewImage(item.content);
                return;
            }
            openArtifact({
                id: item.id,
                title: item.title,
                language: item.language,
                kind: item.kind,
                content: item.content,
                fileName: item.fileName,
                initialView: item.kind === 'code' ? 'code' : 'preview',
                sessionId: item.sessionId,
                sessionTitle: item.sessionTitle,
                messageId: item.messageId,
                timestamp: item.timestamp,
            });
        },
        [onPreviewImage, openArtifact]
    );
    return (
        <Suspense fallback={<LoadingScreen status="Loading Projects Workspace..." />}>
            <ProjectsView
                userId={userId}
                projects={projects}
                sessions={sessions}
                isLoading={isLoading}
                initialProjectId={initialProjectId}
                workspaceRecallEnabled={workspaceRecallEnabled}
                onToggleWorkspaceRecall={onToggleWorkspaceRecall}
                onAddProject={onAddProject}
                onEditProject={onEditProject}
                onRemoveProject={onRemoveProject}
                onDetachProjectFromSessions={onDetachProjectFromSessions}
                onStartChatInProject={onStartChatInProject}
                onOpenSession={onOpenSession}
                onAssignSessionToProject={onAssignSessionToProject}
                onUpdateSessionTags={onUpdateSessionTags}
                onScheduleTaskInProject={onScheduleTaskInProject}
                onOpenArtifact={handleOpenArtifact}
                onOpenMemory={onOpenMemory}
                isSidebarCollapsed={isSidebarCollapsed}
            />
        </Suspense>
    );
};

const CommandPaletteBridge: React.FC<{
    isOpen: boolean;
    onClose: () => void;
    sessions: Session[];
    projects: Project[];
    customSkills: Skill[];
    hasActiveMessages: boolean;
    isAdmin: boolean;
    theme: 'light' | 'dark';
    userId: string;
    onSelectSession: (sessionId: string) => void;
    onPreviewImage: (src: string) => void;
    onNavigateView: (view: 'chat' | 'library' | 'projects' | 'tasks' | 'templates' | 'decisions' | 'memory' | 'skills' | 'admin') => void;
    onNewSession: () => void;
    onLoadTemplate: (template: LoadableTemplate, openArtifact: (item: ArtifactItem) => void) => void;
    onSelectSkill: (skill: Skill) => void;
    onUseAutoSkillInChat: () => void;
    onStartChatInProject: (projectId: string) => void;
    onOpenProject: (projectId: string) => void;
    onExportActiveSession: (format: 'md' | 'json') => void;
    onToggleTheme: () => void;
    onOpenSettings: () => void;
}> = ({
    isOpen,
    onClose,
    sessions,
    projects,
    customSkills,
    hasActiveMessages,
    isAdmin,
    theme,
    userId,
    onSelectSession,
    onPreviewImage,
    onNavigateView,
    onNewSession,
    onLoadTemplate,
    onSelectSkill,
    onUseAutoSkillInChat,
    onStartChatInProject,
    onOpenProject,
    onExportActiveSession,
    onToggleTheme,
    onOpenSettings,
}) => {
    const { openArtifact } = useArtifact();
    return (
        <Suspense fallback={null}>
            <GlobalSearchModal
                isOpen={isOpen}
                onClose={onClose}
                sessions={sessions}
                projects={projects}
                customSkills={customSkills}
                hasActiveMessages={hasActiveMessages}
                isAdmin={isAdmin}
                theme={theme}
                userId={userId}
                onSelectSession={onSelectSession}
                onOpenMemory={() => onNavigateView('memory')}
                onNavigateView={onNavigateView}
                onNewSession={onNewSession}
                onOpenArtifact={(item) => {
                    if (item.kind === 'image') {
                        onPreviewImage(item.content);
                        return;
                    }
                    openArtifact({
                        id: item.id,
                        title: item.title,
                        language: item.language,
                        kind: item.kind,
                        content: item.content,
                        fileName: item.fileName,
                        initialView: item.kind === 'code' ? 'code' : 'preview',
                        sessionId: item.sessionId,
                        sessionTitle: item.sessionTitle,
                        messageId: item.messageId,
                        timestamp: item.timestamp,
                    });
                }}
                onLoadTemplate={(template) => onLoadTemplate(template as LoadableTemplate, openArtifact)}
                onSelectSkill={onSelectSkill}
                onUseAutoSkillInChat={onUseAutoSkillInChat}
                onStartChatInProject={onStartChatInProject}
                onOpenProject={onOpenProject}
                onExportActiveSession={onExportActiveSession}
                onToggleTheme={onToggleTheme}
                onOpenSettings={onOpenSettings}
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

const WorkspaceInner: React.FC<WorkspaceProps> = ({ user, onSignOut, onSwitchAccount }) => {
    // --- Shared Artifact & Console Layer ---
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
    const [activeView, setActiveView] = useState<'chat' | 'library' | 'projects' | 'tasks' | 'templates' | 'decisions' | 'memory' | 'skills' | 'admin'>('chat');
    const [isAdmin, setIsAdmin] = useState(false);
    const [focusSignal, setFocusSignal] = useState(0);
    const [externalPrefill, setExternalPrefill] = useState<{ text: string; seq: number } | null>(null);
    const [taskInitialProjectId, setTaskInitialProjectId] = useState<string | null>(null);
    const [selectedProjectViewId, setSelectedProjectViewId] = useState<string | null>(null);
    const [forkedTemplateModalTarget, setForkedTemplateModalTarget] = useState<SharedArtifact | null>(null);
    const consumedForkShareRef = useRef<string | null>(null);
    const [memoryRefreshTick, setMemoryRefreshTick] = useState(0);
    const [workspaceRecallEnabled, setWorkspaceRecallEnabledState] = useState<boolean>(() =>
        getWorkspaceRecallEnabled(user?.id)
    );
    const [aiEnabled, setAiEnabledState] = useState<boolean>(() =>
        getAiEnabledPreference(user?.id)
    );

    useEffect(() => {
        const handleMemoriesChange = () => setMemoryRefreshTick((t) => t + 1);
        window.addEventListener(MEMORIES_CHANGE_EVENT, handleMemoriesChange);
        return () => window.removeEventListener(MEMORIES_CHANGE_EVENT, handleMemoriesChange);
    }, []);
    const mainRef = useRef<HTMLElement>(null);
    const activeArtifactRef = useRef(activeArtifact);
    const consoleLogsRef = useRef(consoleLogs);
    const artifactContextEnabledRef = useRef(artifactContextEnabled);
    const lastSentWithArtifactRef = useRef<string | null>(null);

    useEffect(() => { activeArtifactRef.current = activeArtifact; }, [activeArtifact]);
    useEffect(() => { consoleLogsRef.current = consoleLogs; }, [consoleLogs]);
    useEffect(() => { artifactContextEnabledRef.current = artifactContextEnabled; }, [artifactContextEnabled]);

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

    useEffect(() => {
        setWorkspaceRecallEnabledState(getWorkspaceRecallEnabled(user?.id));
        setAiEnabledState(getAiEnabledPreference(user?.id));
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
        isHeaderHidden,
        scrollToBottom 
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

    const getArtifactContext = useCallback(() => {
        const artifact = activeArtifactRef.current;
        if (!artifact || !artifactContextEnabledRef.current || artifact.kind === 'pdf') {
            lastSentWithArtifactRef.current = null;
            return undefined;
        }
        const ctx = buildArtifactPromptContext({
            artifact,
            consoleLogs: consoleLogsRef.current,
        });
        lastSentWithArtifactRef.current = ctx ? artifact.id : null;
        return ctx;
    }, []);

    const onAssistantReplyComplete = useCallback(
        async (fullResponseText: string) => {
            const artifact = activeArtifactRef.current;
            const sentForId = lastSentWithArtifactRef.current;
            lastSentWithArtifactRef.current = null;
            if (!artifact || !sentForId || artifact.id !== sentForId || !isArtifactKindAutoSyncable(artifact.kind)) {
                return;
            }
            const nextCode = extractUpdatedArtifactCode(fullResponseText, artifact);
            if (!nextCode || !hasVersionContentChanged(nextCode, artifact.content)) {
                return;
            }

            const prevContent = artifact.content;
            const artifactKey = artifact.artifactKey || computeArtifactKey({
                id: artifact.id,
                sessionId: artifact.sessionId,
                fileName: artifact.fileName,
                title: artifact.title,
            });
            let previousLabel = 'Previous';
            let savedVersionNum: number | null = null;

            if (artifact.kind !== 'pdf' && artifactKey) {
                try {
                    let currentVersions = getCachedArtifactVersions(user?.id, artifactKey);
                    if (currentVersions.length === 0) {
                        const original = await saveArtifactVersion({
                            userId: user?.id,
                            artifactKey,
                            title: artifact.title,
                            language: artifact.language || artifact.kind || 'text',
                            content: prevContent,
                            label: 'Original',
                            versionNumber: 1,
                        });
                        currentVersions = [original];
                    }
                    const matchedPrevVersion = currentVersions.find(
                        (v) => !hasVersionContentChanged(v.content, prevContent)
                    );
                    previousLabel = matchedPrevVersion
                        ? `v${matchedPrevVersion.versionNumber}`
                        : `v${currentVersions[0].versionNumber}`;
                    if (hasVersionContentChanged(nextCode, currentVersions[0].content)) {
                        const nextNum = getNextVersionNumber(currentVersions);
                        const saved = await saveArtifactVersion({
                            userId: user?.id,
                            artifactKey,
                            title: artifact.title,
                            language: artifact.language || artifact.kind || 'text',
                            content: nextCode,
                            label: 'Updated in chat',
                            versionNumber: nextNum,
                        });
                        savedVersionNum = saved.versionNumber;
                    }
                } catch {
                    // Continue applying live update even if version persistence fails
                }
            }

            setDiffBaseline({ content: prevContent, label: previousLabel });
            updateActiveArtifactContent(nextCode);
            clearConsoleLogs();
            bumpRefreshKey();
            const label = artifact.fileName || artifact.title;
            addToast(
                savedVersionNum
                    ? `Updated ${label} · saved v${savedVersionNum}`
                    : `Updated ${label}`,
                'success'
            );
        },
        [user?.id, setDiffBaseline, updateActiveArtifactContent, clearConsoleLogs, bumpRefreshKey, addToast]
    );

    const handleToggleAiEnabled = useCallback(() => {
        const next = !aiEnabled;
        setAiEnabledState(next);
        setAiEnabledPreference(next, user?.id);
        addToast(
            next
                ? 'AI is ON — messages will now chat with WesAI'
                : 'Sandbox mode (AI Off) — edit files offline without loading AI',
            next ? 'success' : 'info'
        );
    }, [aiEnabled, user?.id, addToast]);

    const handleOpenBlankSandbox = useCallback(
        (preset: BlankSandboxPreset = 'markdown') => {
            setActiveView('chat');
            ui.closeMobileSidebar();
            const artifact = createBlankSandboxArtifact(preset);
            openArtifact(artifact);
        },
        [openArtifact, ui]
    );

    const handleSandboxSubmit = useCallback(
        async ({
            text,
            attachments,
            sessionId,
            messageId,
            sessionTitle,
        }: {
            text: string;
            attachments: Attachment[];
            sessionId: string;
            messageId: string;
            sessionTitle?: string;
        }) => {
            for (let idx = 0; idx < attachments.length; idx++) {
                const att = attachments[idx];
                try {
                    const converted = await convertAttachmentToArtifact(att, {
                        idPrefix: `msg:${messageId}:${idx}:${att.fileName || 'doc'}:${att.data.length}`,
                        sessionId,
                        sessionTitle,
                        messageId,
                    });
                    if (converted) {
                        openArtifact(converted);
                        addToast(`Opened ${converted.fileName || converted.title} in Sandbox editor (AI off)`, 'info');
                        return;
                    }
                } catch (err) {
                    console.warn('Sandbox attachment conversion failed:', err);
                }
            }

            const extracted = extractSandboxArtifactFromText(text, {
                sessionId,
                sessionTitle,
                messageId,
            });
            if (extracted) {
                openArtifact(extracted);
                addToast(`Opened ${extracted.fileName || extracted.title} in Sandbox editor (AI off)`, 'info');
                return;
            }

            addToast('Saved to sandbox thread (AI off)', 'info');
        },
        [openArtifact, addToast]
    );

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
        onSendStart: handleSendStart
    });

    const artifactContextInfo = useMemo(() => {
        if (!activeArtifact || activeArtifact.kind === 'pdf') return null;
        const errorCount = consoleLogs.filter((l) => l.level === 'error').length;
        return {
            title: activeArtifact.fileName || activeArtifact.title,
            kindLabel: activeArtifact.kind === 'code' ? (activeArtifact.language || 'code') : activeArtifact.kind,
            errorCount,
            logCount: consoleLogs.length,
            enabled: artifactContextEnabled,
            isPanelOpen,
        };
    }, [activeArtifact, consoleLogs, artifactContextEnabled, isPanelOpen]);

    const availableTags = useMemo(() => {
        const memoryContextTags = getCachedMemories(user?.id).map((m) => m.contextTags ?? []);
        return buildUnifiedTagCatalog({
            sessionTags: collectSearchTags(sessions),
            projects,
            memoryContextTags,
        });
    }, [sessions, projects, user?.id, memoryRefreshTick]);

    const handleToggleArtifactContext = useCallback(() => {
        setArtifactContextEnabled(!artifactContextEnabled);
    }, [artifactContextEnabled, setArtifactContextEnabled]);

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
    }, [pendingChatAction, clearPendingChatAction, isLoading, aiEnabled, user?.id, sendMessage, addToast]);

    useEffect(() => {
        clearMemorySuggestions();
    }, [currentSessionId, clearMemorySuggestions]);

    const handleClearThread = useCallback(() => {
        if (!currentSessionId) return;
        const targetSessionId = currentSessionId;
        void confirm({
            title: 'Reset thread context?',
            message: "This clears the messages in this thread and restores the initial greeting. Your other chats and saved memories won't be affected.",
            confirmLabel: 'Reset Thread',
            variant: 'warning',
            onConfirm: async () => {
                const initialMsg = createMessage(Role.MODEL, getInitialGreeting(userName));
                await sessionActions.setSessionMessages(targetSessionId, [initialMsg]);
                addToast('Thread context reset', 'success');
            },
        });
    }, [currentSessionId, confirm, userName, sessionActions, addToast]);

    const handleRequestDeleteMessage = useCallback((msgId: string) => {
        if (isLoading) {
            addToast('Stop generating before deleting messages.', 'info');
            return;
        }
        const targetMessage = currentSession?.messages.find((m) => m.id === msgId);
        const isModelMessage = targetMessage?.role === Role.MODEL;
        const hasReply = !isModelMessage && currentSession
            ? hasPairedModelReply(currentSession.messages, msgId)
            : false;

        void confirm({
            title: isModelMessage
                ? 'Delete AI response?'
                : hasReply
                    ? 'Delete message and reply?'
                    : 'Delete message?',
            message: isModelMessage
                ? 'This removes only this response from the chat. Your prompt and later messages will stay intact.'
                : hasReply
                    ? 'This removes your message and its immediate assistant reply from this chat. Later messages will stay intact.'
                    : 'This permanently removes this message from the current chat. This cannot be undone.',
            confirmLabel: 'Delete',
            variant: 'danger',
            onConfirm: async () => {
                const result = await deleteMessage(msgId);
                if (result.removedCount > 0) {
                    addToast(
                        isModelMessage
                            ? 'AI response deleted'
                            : result.removedReply
                                ? 'Message and reply deleted'
                                : 'Message deleted',
                        'success'
                    );
                }
            },
        });
    }, [isLoading, currentSession, confirm, deleteMessage, addToast]);

    const handleLoadTemplate = useCallback(async (
        template: LoadableTemplate,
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
        const fenceLang = template.language || template.kind || 'text';
        const userMsg = createMessage(
            Role.USER,
            `Load template: **${template.title}** (\`${template.fileName}\`)`
        );
        const modelContent = [
            `Loaded **${template.title}** (\`${template.fileName}\`). ${template.followUpHint}`,
            '',
            `\`\`\`${fenceLang}:${template.fileName}`,
            template.content,
            '```',
        ].join('\n');
        const modelMsg = createMessage(Role.MODEL, modelContent);

        await sessionActions.addMessage(targetSessionId, userMsg, true);
        await sessionActions.addMessage(targetSessionId, modelMsg);

        const isAutoPreview =
            template.kind !== 'code' ||
            isArtifactManifest(template.content, fenceLang, template.fileName) ||
            isReactRunnableCode(template.content, fenceLang, template.fileName);

        const artifactItem: ArtifactItem = {
            id: `template:${template.id}:${Date.now()}`,
            title: template.fileName,
            language: fenceLang,
            kind: template.kind,
            content: template.content,
            fileName: template.fileName,
            initialView: isAutoPreview ? 'preview' : 'code',
            sessionId: targetSessionId,
            messageId: modelMsg.id,
        };
        if (needsNewChatSession) {
            requestAnimationFrame(() => openArtifact(artifactItem));
        } else {
            openArtifact(artifactItem);
        }
        addToast(`Loaded ${template.title}`, 'success');
    }, [currentSessionId, currentMode, userName, sessionActions, ui, isAtBottomRef, addToast]);

    const handleSaveArtifactToLibrary = useCallback(async (
        artifact: ArtifactItem,
        newContent: string,
        options?: {
            newFileName?: string;
            newLanguage?: string;
            newKind?: Exclude<ArtifactItem['kind'], 'pdf'>;
            versionNote?: string;
        }
    ) => {
        let targetSessionId = artifact.sessionId || currentSessionId;
        let session = targetSessionId ? sessionActions.getSession(targetSessionId) : undefined;

        if (!session) {
            const { session: ensured } = await sessionActions.openOrReuseEmptySession(userName, AppMode.CHAT);
            session = ensured;
            targetSessionId = ensured.id;
        }

        if (!targetSessionId || !session) {
            throw new Error('Target chat session could not be found.');
        }

        const nextFileName = options?.newFileName ?? artifact.fileName;
        const nextLanguage = options?.newLanguage ?? artifact.language ?? 'text';
        const nextKind = options?.newKind ?? (artifact.kind === 'pdf' ? 'code' : artifact.kind);
        const versionLabel = options?.versionNote?.trim() || 'Saved to Library';

        const messages = session.messages || [];
        let targetModelIndex = -1;

        if (artifact.messageId) {
            const idx = messages.findIndex((m) => m.id === artifact.messageId);
            if (idx !== -1 && messages[idx].role === Role.MODEL) {
                targetModelIndex = idx;
            }
        }

        if (targetModelIndex === -1 && artifact.content) {
            const cleanArtContent = artifact.content.trim();
            targetModelIndex = messages.findIndex(
                (m) =>
                    m.role === Role.MODEL &&
                    m.content &&
                    (m.content.includes(artifact.content) || m.content.includes(cleanArtContent))
            );
        }

        let savedMessageId: string;

        if (targetModelIndex !== -1) {
            const targetMessage = messages[targetModelIndex];
            const updatedContent = updateArtifactInMessage(
                targetMessage.content,
                artifact.content,
                newContent,
                artifact.language,
                artifact.fileName,
                options?.newFileName,
                options?.newLanguage
            );
            const updatedMessages = [...messages];
            updatedMessages[targetModelIndex] = {
                ...targetMessage,
                content: updatedContent,
            };
            await sessionActions.setSessionMessages(targetSessionId, updatedMessages);
            savedMessageId = targetMessage.id;
        } else {
            // Attachment-sourced or standalone Sandbox artifacts create a clean Role.MODEL artifact message so ArtifactsLibrary indexes them immediately
            const cleanNew = (newContent || '').replace(/\r\n/g, '\n');
            const savedFileName = nextFileName || artifact.fileName || artifact.title || 'artifact.txt';
            const fenceLang = nextLanguage || (nextKind === 'code' ? 'text' : nextKind);
            const modelMsg = createMessage(
                Role.MODEL,
                `Saved **${savedFileName}** to Artifacts Library.\n\n\`\`\`${fenceLang}:${savedFileName}\n${cleanNew}\n\`\`\``
            );
            const updatedSession = await sessionActions.addMessage(targetSessionId, modelMsg, true);
            if (updatedSession) {
                session = updatedSession;
            }
            savedMessageId = modelMsg.id;
        }

        try {
            const artifactKey = artifact.artifactKey || computeArtifactKey({
                id: artifact.id,
                sessionId: artifact.sessionId || targetSessionId,
                fileName: artifact.fileName,
                title: artifact.title,
            });
            let existingVersions = getCachedArtifactVersions(user?.id, artifactKey);
            if (existingVersions.length === 0 && artifact.content !== newContent) {
                const original = await saveArtifactVersion({
                    userId: user?.id,
                    artifactKey,
                    title: artifact.fileName || artifact.title || 'artifact',
                    language: artifact.language || 'text',
                    content: artifact.content,
                    label: 'Original',
                    versionNumber: 1,
                });
                existingVersions = [original];
            }
            const nextVersionNum = getNextVersionNumber(existingVersions);
            await saveArtifactVersion({
                userId: user?.id,
                artifactKey,
                title: nextFileName || artifact.title || 'artifact',
                language: nextLanguage,
                content: newContent,
                label: versionLabel,
                versionNumber: nextVersionNum,
            });
        } catch (verErr) {
            console.warn('Failed to save version snapshot on library save:', verErr);
        }

        updateActiveArtifactContent(newContent);
        updateActiveArtifactMeta({
            title: nextFileName || artifact.title,
            fileName: nextFileName,
            language: nextLanguage,
            kind: nextKind,
            content: newContent,
            sessionId: targetSessionId,
            sessionTitle: session.title,
            messageId: savedMessageId,
        });
        setDiffBaseline({
            content: newContent,
            label: versionLabel,
        });
        clearConsoleLogs();
        bumpRefreshKey();
    }, [
        currentSessionId,
        sessionActions,
        userName,
        user?.id,
        updateActiveArtifactContent,
        updateActiveArtifactMeta,
        setDiffBaseline,
        clearConsoleLogs,
        bumpRefreshKey,
    ]);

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

        if (skill.starterPrompt?.trim()) {
            const starter = skill.starterPrompt.trim();
            setExternalPrefill((prev) => ({ text: starter, seq: (prev?.seq ?? 0) + 1 }));
        } else {
            setFocusSignal((prev) => prev + 1);
        }

        addToast(`Activated skill "${skill.name}"`, 'success');
    }, [currentSessionId, currentMode, userName, sessionActions, ui, addToast]);

    const handleUseAutoSkillInChat = useCallback(async () => {
        setActiveView('chat');
        ui.closeMobileSidebar();

        let targetSessionId = currentSessionId;
        if (!targetSessionId || currentMode === AppMode.LIVE) {
            const { session } = await sessionActions.openOrReuseEmptySession(userName, AppMode.CHAT);
            targetSessionId = session.id;
        }
        if (!targetSessionId) return;

        await sessionActions.updateSessionSkill(targetSessionId, AUTO_SKILL_ID);
        if (currentMode === AppMode.LIVE) {
            sessionActions.updateMode(AppMode.CHAT, userName);
        }
        setFocusSignal((prev) => prev + 1);
        addToast('Auto skill picking enabled — WesAI picks per turn', 'success');
    }, [currentSessionId, currentMode, userName, sessionActions, ui, addToast]);

    const handleToggleWorkspaceRecall = useCallback(() => {
        const next = !workspaceRecallEnabled;
        setWorkspaceRecallEnabledState(next);
        setWorkspaceRecallEnabled(next, user?.id);
        addToast(
            next
                ? 'Cross-chat workspace recall enabled'
                : 'Cross-chat workspace recall paused',
            'info'
        );
    }, [workspaceRecallEnabled, user?.id, addToast]);

    const offerOrApplyProjectPresetTags = useCallback(
        async (sessionId: string, proj: Project | undefined) => {
            if (!proj) return;
            const target = sessionActions.getSession(sessionId);
            const { added, merged } = computeMissingPresetTags(target?.tags, proj.presetTags);
            if (added.length === 0) {
                addToast(`Assigned to project "${proj.name}"`, 'success');
                return;
            }
            if (target && isSessionEmpty(target)) {
                await sessionActions.updateSessionTags(sessionId, merged);
                addToast(
                    `Assigned to "${proj.name}" · Applied ${added.map((t) => `#${t}`).join(' ')}`,
                    'success'
                );
                return;
            }
            addToast(`Assigned to project "${proj.name}"`, 'success', {
                duration: 9000,
                action: {
                    label: `Apply ${added.map((t) => `#${t}`).join(' ')}`,
                    onClick: async () => {
                        await sessionActions.updateSessionTags(sessionId, merged);
                        addToast(`Applied ${added.map((t) => `#${t}`).join(', ')}`, 'success');
                    },
                },
            });
        },
        [sessionActions, addToast]
    );

    const handleStartChatInProject = useCallback(
        async (projectId: string) => {
            setActiveView('chat');
            ui.closeMobileSidebar();
            const proj = projects.find((p) => p.id === projectId);
            await sessionActions.openOrReuseEmptySession(
                userName,
                AppMode.CHAT,
                projectId,
                proj?.presetTags
            );
            requestAnimationFrame(() => {
                document.getElementById('wesai-message-input')?.focus();
            });
            if (proj) {
                const tagCount = proj.presetTags?.length ?? 0;
                addToast(
                    tagCount > 0
                        ? `Started chat in "${proj.name}" with ${tagCount} preset ${tagCount === 1 ? 'tag' : 'tags'}`
                        : `Started chat in "${proj.name}"`,
                    'success'
                );
            }
        },
        [projects, sessionActions, userName, ui, addToast]
    );

    const handleSelectSessionProject = useCallback(
        async (projectId: string | null) => {
            const chosen = projectId ? projects.find((p) => p.id === projectId) : undefined;
            let targetSessionId = currentSessionId;
            if (!targetSessionId) {
                const { session } = await sessionActions.openOrReuseEmptySession(
                    userName,
                    AppMode.CHAT,
                    projectId,
                    chosen?.presetTags
                );
                targetSessionId = session.id;
            }
            if (!targetSessionId) return;
            await sessionActions.updateSessionProject(targetSessionId, projectId);
            if (projectId) {
                if (chosen) {
                    await offerOrApplyProjectPresetTags(targetSessionId, chosen);
                } else {
                    addToast('Assigned to project', 'success');
                }
            } else {
                addToast('Removed from project', 'info');
            }
        },
        [currentSessionId, sessionActions, userName, projects, offerOrApplyProjectPresetTags, addToast]
    );

    const handleAssignSessionToProject = useCallback(
        async (sessionId: string, projectId: string | null): Promise<string> => {
            const result = await sessionActions.updateSessionProject(sessionId, projectId);
            if (projectId) {
                const chosen = projects.find((p) => p.id === projectId);
                await offerOrApplyProjectPresetTags(sessionId, chosen);
            }
            return result;
        },
        [sessionActions, projects, offerOrApplyProjectPresetTags]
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
            const jobProj = jobProjId ? projects.find((p) => p.id === jobProjId) : undefined;
            const needsNewOrMatchingSession =
                !targetSessionId ||
                currentMode === AppMode.LIVE ||
                (Boolean(jobProjId) && currentProjId !== jobProjId);

            if (needsNewOrMatchingSession) {
                const { session } = await sessionActions.openOrReuseEmptySession(
                    userName,
                    AppMode.CHAT,
                    jobProjId || undefined,
                    jobProj?.presetTags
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
            if (isAutoSkillMode(skillId)) {
                addToast('Auto skill picking enabled — WesAI picks per turn', 'success');
            } else if (skillId) {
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
    const [isNinjaGameOpen, setIsNinjaGameOpen] = useState(false);
    const [trackNinjaResponse, setTrackNinjaResponse] = useState(false);

    const handleOpenNinjaGame = useCallback(() => {
        setTrackNinjaResponse(isLoading);
        setIsNinjaGameOpen(true);
    }, [isLoading]);

    const handleCloseNinjaGame = useCallback(() => {
        setIsNinjaGameOpen(false);
    }, []);

    const handleToggleNinjaGame = useCallback(() => {
        setIsNinjaGameOpen((prev) => {
            if (!prev) {
                setTrackNinjaResponse(isLoading);
            }
            return !prev;
        });
    }, [isLoading]);

    const ninjaMessages = currentSession?.messages ?? [];
    const isNinjaAwaitingFirstToken = isLoading && ninjaMessages[ninjaMessages.length - 1]?.role === Role.USER;
    const ninjaAiPhase = getNinjaAiPhase(isLoading, isNinjaAwaitingFirstToken, trackNinjaResponse);
    const ninjaWaitingLabel = isRoutingSkill ? 'Choosing best skill...' : 'Analyzing Codex...';

    const handleExportSession = useCallback(
        (format: 'md' | 'json') => {
            if (!currentSession || currentSession.messages.length === 0) {
                addToast('No messages in the active conversation to export.', 'info');
                return;
            }
            const proj = currentSession.projectId
                ? projects.find((p) => p.id === currentSession.projectId) ?? null
                : null;
            const filename = buildConversationExportFilename(currentSession.title, format);
            if (format === 'md') {
                const md = formatSessionAsMarkdown(currentSession, proj);
                downloadTextFile(filename, md, 'text/markdown;charset=utf-8;');
            } else {
                const json = formatSessionAsJson(currentSession, proj);
                downloadTextFile(filename, json, 'application/json;charset=utf-8;');
            }
            addToast(`Exported conversation as ${format.toUpperCase()}`, 'success');
        },
        [currentSession, projects, addToast]
    );

    useEffect(() => {
        if (isInitializing || typeof window === 'undefined') return;
        const params = new URLSearchParams(window.location.search);
        const forkShareId = params.get('forkShare');
        if (!forkShareId || consumedForkShareRef.current === forkShareId) return;
        consumedForkShareRef.current = forkShareId;
        const action = params.get('action') === 'template' ? 'template' : 'chat';

        window.history.replaceState(null, '', window.location.pathname || '/');

        const consumeFork = async () => {
            let shared: SharedArtifact | null = null;
            try {
                const rawCached = sessionStorage.getItem('wesai_pending_fork_share_v1');
                sessionStorage.removeItem('wesai_pending_fork_share_v1');
                if (rawCached) {
                    const parsed = JSON.parse(rawCached) as SharedArtifact;
                    if (parsed && parsed.id === forkShareId && typeof parsed.content === 'string') {
                        shared = parsed;
                    }
                }
            } catch {
                // Ignore sessionStorage errors and fall back to Firestore fetch
            }

            if (!shared) {
                try {
                    shared = await getSharedArtifact(forkShareId);
                } catch {
                    shared = null;
                }
            }

            if (!shared) {
                addToast('Shared artifact is unavailable or was revoked.', 'error');
                return;
            }

            if (action === 'template') {
                setForkedTemplateModalTarget(shared);
                return;
            }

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
            const displayFileName =
                shared.fileName ||
                `${shared.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'artifact'}.${shared.language || 'txt'}`;
            const fenceLang = shared.language || shared.kind || 'text';
            const userMsg = createMessage(
                Role.USER,
                `Fork shared artifact: **${shared.title}** (\`${displayFileName}\`)`
            );
            const modelMsg = createMessage(
                Role.MODEL,
                `Forked **${shared.title}** (\`${displayFileName}\`) into this conversation.\n\n\`\`\`${fenceLang}:${displayFileName}\n${shared.content}\n\`\`\``
            );

            await sessionActions.addMessage(targetSessionId, userMsg, true);
            await sessionActions.addMessage(targetSessionId, modelMsg);

            const artifactItem: ArtifactItem = {
                id: `fork:${shared.id}:${Date.now()}`,
                title: shared.title || displayFileName,
                language: fenceLang,
                kind: shared.kind,
                content: shared.content,
                fileName: displayFileName,
                initialView: shared.kind === 'code' ? 'code' : 'preview',
                sessionId: targetSessionId,
                messageId: modelMsg.id,
            };
            requestAnimationFrame(() => openArtifact(artifactItem));
            addToast(`Forked "${shared.title}" into chat`, 'success');
        };

        void consumeFork();
    }, [
        isInitializing,
        currentSessionId,
        currentMode,
        sessionActions,
        userName,
        ui,
        isAtBottomRef,
        openArtifact,
        addToast,
    ]);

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
        onFocusInput: () => document.getElementById('wesai-message-input')?.focus(),
        onToggleNinjaGame: handleToggleNinjaGame,
    });

    if (isInitializing) return <LoadingScreen status="Decrypting Codex History..." />;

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
                
                <main id="main" ref={mainRef} tabIndex={-1} className="flex-1 flex flex-col h-full relative min-w-0 transition-all duration-300 outline-none overflow-hidden">
                    <WorkspaceLayoutProvider
                        targetRef={mainRef}
                        onOpenMobileMenu={ui.toggleSidebar}
                        onBackToChat={activeView !== 'chat' ? () => {
                            setActiveView('chat');
                            ui.closeMobileSidebar();
                        } : undefined}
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
                            isLoading={isProjectsLoading}
                            initialProjectId={selectedProjectViewId}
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
                                sessionActions={sessionActions}
                                onJumpToSession={(sessionId) => {
                                    setActiveView('chat');
                                    controller.handleSelectSession(sessionId);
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
                            <LiveInterface 
                                onClose={() => controller.handleModeChange(AppMode.CHAT)}
                            />
                        </Suspense>
                    ) : (
                        <ChatInterface 
                            sessionId={currentSessionId ?? undefined}
                            messages={currentSession?.messages || []}
                            isLoading={isLoading}
                            error={error}
                            userName={userName}
                            /* Fixed: Access userAvatar from ui state */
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
                            activeSkillId={currentSession ? (currentSession.skillId ?? null) : (defaultSkillId ?? null)}
                            lastAutoPickedSkill={currentSessionId ? (lastAutoPickedSkillBySession[currentSessionId] ?? null) : null}
                            isRoutingSkill={isRoutingSkill}
                            autoPickedSkillsByMsgId={autoPickedSkillsByMsgId}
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

                {(activeView === 'library' || activeView === 'projects' || activeView === 'tasks' || (activeView === 'chat' && currentMode !== AppMode.LIVE)) && (
                    <LazyArtifactPanel
                        userId={user.id}
                        reservedSidebarWidth={reservedSidebarWidth}
                        onSaveToLibrary={handleSaveArtifactToLibrary}
                        onTemplatePublished={() => {
                            addToast('Template published!', 'success', {
                                duration: 6000,
                                action: {
                                    label: 'View Templates',
                                    onClick: () => setActiveView('templates'),
                                },
                            });
                        }}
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
