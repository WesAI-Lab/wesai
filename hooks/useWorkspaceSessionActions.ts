import { useCallback, useEffect, useRef, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import { AppMode, Role, type Message, type Project, type Session, type Skill } from '../types';
import type { ArtifactItem } from '../contexts/ArtifactContext';
import type { ConfirmFn } from '../contexts/ConfirmationContext';
import type { LoadableTemplate } from '../components/TemplateLibraryView';
import type { BackgroundJobRecord } from '../services/backgroundJobService';
import { createMessage } from '../utils/appUtils';
import { getInitialGreeting } from '../utils/promptUtils';
import { hasPairedModelReply } from '../utils/messageUtils';
import { isArtifactManifest, isPreviewableArtifact, isReactRunnableCode } from '../utils/sandboxUtils';
import { AUTO_SKILL_ID, isAutoSkillMode, resolveSkillById } from '../utils/skillUtils';
import { setWorkspaceRecallEnabled } from '../utils/workspaceRecallUtils';
import { computeMissingPresetTags } from '../utils/projectUtils';
import { isSessionEmpty } from '../utils/sessionUtils';
import { getSharedArtifact, type SharedArtifact } from '../services/sharedArtifactService';
import { savePrivateArtifact } from '../services/privateArtifactService';
import {
  buildConversationExportFilename,
  downloadTextFile,
  formatSessionAsJson,
  formatSessionAsMarkdown,
} from '../utils/conversationExport';

type ToastType = 'success' | 'error' | 'info';

interface ToastOptions {
  duration?: number;
  action?: {
    label: string;
    onClick: () => void | Promise<void>;
  };
}

interface SessionActionsForWorkspace {
  getSession: (id: string) => Session | undefined;
  openOrReuseEmptySession: (
    userName: string,
    mode?: AppMode,
    projectId?: string | null,
    presetTags?: string[]
  ) => Promise<{ session: Session }>;
  setSessionMessages: (sessionId: string, messages: Message[]) => Promise<void>;
  addMessage: (sessionId: string, msg: Message, makeActive?: boolean) => Promise<Session | undefined>;
  updateMode: (mode: AppMode, userName: string) => void;
  updateSessionSkill: (sessionId: string, skillId: string | null) => Promise<string | void>;
  updateSessionProject: (sessionId: string, projectId: string | null) => Promise<string>;
  updateSessionTags: (sessionId: string, tags: string[]) => Promise<string[]>;
}

interface UseWorkspaceSessionActionsParams {
  userId?: string;
  userName: string;
  isInitializing: boolean;
  isLoading: boolean;
  currentSessionId: string | null;
  currentSession: Session | undefined;
  currentMode: AppMode;
  projects: Project[];
  customSkills: Skill[];
  builtInSkills: Skill[];
  workspaceRecallEnabled: boolean;
  setWorkspaceRecallEnabledState: Dispatch<SetStateAction<boolean>>;
  sessionActions: SessionActionsForWorkspace;
  deleteMessage: (msgId: string) => Promise<{ removedCount: number; removedReply: boolean }>;
  isAtBottomRef: MutableRefObject<boolean>;
  openArtifact: (item: ArtifactItem) => void;
  setActiveViewChat: () => void;
  setActiveViewArtifacts: () => void;
  setActiveViewTasks: () => void;
  setTaskInitialProjectId: Dispatch<SetStateAction<string | null>>;
  setExternalPrefill: Dispatch<SetStateAction<{ text: string; seq: number } | null>>;
  setFocusSignal: Dispatch<SetStateAction<number>>;
  setForkedTemplateModalTarget: Dispatch<SetStateAction<SharedArtifact | null>>;
  closeMobileSidebar: () => void;
  confirm: ConfirmFn;
  addToast: (message: string, type?: ToastType, opts?: ToastOptions) => void;
}

export function useWorkspaceSessionActions({
  userId,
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
  closeMobileSidebar,
  confirm,
  addToast,
}: UseWorkspaceSessionActionsParams) {
  const consumedForkShareRef = useRef<string | null>(null);

  const handleClearThread = useCallback(() => {
    if (!currentSessionId) return;
    const targetSessionId = currentSessionId;
    void confirm({
      title: 'Reset thread context?',
      message:
        "This clears the messages in this thread and restores the initial greeting. Your other chats and saved memories won't be affected.",
      confirmLabel: 'Reset Thread',
      variant: 'warning',
      onConfirm: async () => {
        const initialMsg = createMessage(Role.MODEL, getInitialGreeting(userName));
        await sessionActions.setSessionMessages(targetSessionId, [initialMsg]);
        addToast('Thread context reset', 'success');
      },
    });
  }, [currentSessionId, confirm, userName, sessionActions, addToast]);

  const handleRequestDeleteMessage = useCallback(
    (msgId: string) => {
      if (isLoading) {
        addToast('Stop generating before deleting messages.', 'info');
        return;
      }
      const targetMessage = currentSession?.messages.find((m) => m.id === msgId);
      const isModelMessage = targetMessage?.role === Role.MODEL;
      const hasReply =
        !isModelMessage && currentSession ? hasPairedModelReply(currentSession.messages, msgId) : false;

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
    },
    [isLoading, currentSession, confirm, deleteMessage, addToast]
  );

  const handleLoadTemplate = useCallback(
    async (
      template: LoadableTemplate,
      openPanelArtifact: (item: ArtifactItem) => void,
      options?: { projectId?: string | null; toastMessage?: string }
    ) => {
      setActiveViewChat();
      closeMobileSidebar();

      const targetProj = options?.projectId
        ? projects.find((p) => p.id === options.projectId)
        : undefined;
      const targetProjId = targetProj?.id || '';
      const currentProjId = currentSession?.projectId || '';

      let targetSessionId = currentSessionId;
      const needsNewChatSession =
        !targetSessionId ||
        currentMode === AppMode.LIVE ||
        (Boolean(targetProjId) && currentProjId !== targetProjId);
      if (needsNewChatSession) {
        const { session } = await sessionActions.openOrReuseEmptySession(
          userName,
          AppMode.CHAT,
          targetProjId || undefined,
          targetProj?.presetTags
        );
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
        ...(targetProjId ? { projectId: targetProjId } : {}),
      };
      if (needsNewChatSession) {
        requestAnimationFrame(() => openPanelArtifact(artifactItem));
      } else {
        openPanelArtifact(artifactItem);
      }
      addToast(
        options?.toastMessage ||
          (targetProj ? `Loaded ${template.title} in "${targetProj.name}"` : `Loaded ${template.title}`),
        'success'
      );
    },
    [
      currentSessionId,
      currentSession?.projectId,
      currentMode,
      projects,
      userName,
      sessionActions,
      closeMobileSidebar,
      setActiveViewChat,
      isAtBottomRef,
      addToast,
    ]
  );

  const handleInsertDecisionSummary = useCallback(
    async (summaryMarkdown: string) => {
      setActiveViewChat();
      closeMobileSidebar();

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
    },
    [currentSessionId, currentMode, userName, sessionActions, closeMobileSidebar, setActiveViewChat, isAtBottomRef, addToast]
  );

  const handleUseSkillInChat = useCallback(
    async (skill: Skill) => {
      setActiveViewChat();
      closeMobileSidebar();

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
    },
    [currentSessionId, currentMode, userName, sessionActions, closeMobileSidebar, setActiveViewChat, setExternalPrefill, setFocusSignal, addToast]
  );

  const handleUseAutoSkillInChat = useCallback(async () => {
    setActiveViewChat();
    closeMobileSidebar();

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
  }, [currentSessionId, currentMode, userName, sessionActions, closeMobileSidebar, setActiveViewChat, setFocusSignal, addToast]);

  const handleToggleWorkspaceRecall = useCallback(() => {
    const next = !workspaceRecallEnabled;
    setWorkspaceRecallEnabledState(next);
    setWorkspaceRecallEnabled(next, userId);
    addToast(
      next ? 'Cross-chat workspace recall enabled' : 'Cross-chat workspace recall paused',
      'info'
    );
  }, [workspaceRecallEnabled, setWorkspaceRecallEnabledState, userId, addToast]);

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
      setActiveViewChat();
      closeMobileSidebar();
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
    [projects, sessionActions, userName, closeMobileSidebar, setActiveViewChat, addToast]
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
      setActiveViewTasks();
      closeMobileSidebar();
    },
    [setTaskInitialProjectId, setActiveViewTasks, closeMobileSidebar]
  );

  const handleInsertBackgroundJobIntoChat = useCallback(
    async (job: BackgroundJobRecord) => {
      if (!job.result) return;
      setActiveViewChat();
      closeMobileSidebar();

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
      projects,
      sessionActions,
      userName,
      closeMobileSidebar,
      setActiveViewChat,
      isAtBottomRef,
      addToast,
    ]
  );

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
        addToast(chosen ? `Skill loaded: "${chosen.name}"` : 'Skill loaded', 'success');
      } else {
        addToast('Skill cleared (standard chat)', 'info');
      }
    },
    [currentSessionId, sessionActions, userName, customSkills, builtInSkills, addToast]
  );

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
    const rawAction = params.get('action');
    const action =
      rawAction === 'template'
        ? 'template'
        : rawAction === 'artifact'
          ? 'artifact'
          : 'chat';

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

      if (action === 'artifact') {
        try {
          const fallbackFileName =
            shared.fileName ||
            `${shared.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'artifact'}.${shared.language || 'txt'}`;
          const saved = await savePrivateArtifact({
            userId,
            artifactKey: `shared_${shared.id}`,
            title: shared.title,
            fileName: fallbackFileName,
            kind: shared.kind,
            language: shared.language || shared.kind,
            content: shared.content,
            note: 'Saved from shared link',
          });
          setActiveViewArtifacts();
          closeMobileSidebar();
          addToast(`Saved "${saved.title}" to Private Artifacts`, 'success');
        } catch (err) {
          addToast(
            err instanceof Error ? err.message : 'Sign in to save artifacts to Private Artifacts.',
            'error'
          );
        }
        return;
      }

      setActiveViewChat();
      closeMobileSidebar();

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
        initialView: isPreviewableArtifact(shared.content, fenceLang, displayFileName, shared.kind)
          ? 'preview'
          : 'code',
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
    closeMobileSidebar,
    setActiveViewChat,
    setActiveViewArtifacts,
    setForkedTemplateModalTarget,
    isAtBottomRef,
    openArtifact,
    addToast,
  ]);

  return {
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
  };
}
