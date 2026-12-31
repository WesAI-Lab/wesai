import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { AppMode, Role, type Attachment, type Message, type Session } from '../types';
import type { ArtifactItem } from '../contexts/ArtifactContext';
import type { ArtifactConsoleEntry } from '../utils/artifactContextUtils';
import { createMessage } from '../utils/appUtils';
import { updateArtifactInMessage } from '../utils/artifactExtractor';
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
import {
  createBlankSandboxArtifact,
  extractSandboxArtifactFromText,
  getAiEnabledPreference,
  setAiEnabledPreference,
  type BlankSandboxPreset,
} from '../utils/sandboxModeUtils';
import { convertAttachmentToArtifact } from '../utils/attachmentArtifactUtils';
import { savePrivateArtifact } from '../services/privateArtifactService';

type ToastType = 'success' | 'error' | 'info';

interface SessionActionsForArtifactSync {
  getSession: (id: string) => Session | undefined;
  openOrReuseEmptySession: (
    userName: string,
    mode?: AppMode,
    projectId?: string | null,
    presetTags?: string[]
  ) => Promise<{ session: Session }>;
  setSessionMessages: (sessionId: string, messages: Message[]) => Promise<void>;
  addMessage: (sessionId: string, msg: Message, makeActive?: boolean) => Promise<Session | undefined>;
}

interface UseWorkspaceArtifactSyncParams {
  userId?: string;
  userName: string;
  currentSessionId: string | null;
  sessionActions: SessionActionsForArtifactSync;
  activeArtifact: ArtifactItem | null;
  isPanelOpen: boolean;
  consoleLogs: ArtifactConsoleEntry[];
  artifactContextEnabled: boolean;
  openArtifact: (item: ArtifactItem) => void;
  updateActiveArtifactContent: (content: string) => void;
  updateActiveArtifactMeta: (meta: Partial<ArtifactItem>) => void;
  setArtifactContextEnabled: (enabled: boolean) => void;
  setDiffBaseline: (baseline: { content: string; label: string } | null) => void;
  clearConsoleLogs: () => void;
  bumpRefreshKey: () => void;
  closeMobileSidebar: () => void;
  setActiveViewChat: () => void;
  addToast: (message: string, type?: ToastType) => void;
}

export function useWorkspaceArtifactSync({
  userId,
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
  closeMobileSidebar,
  setActiveViewChat,
  addToast,
}: UseWorkspaceArtifactSyncParams) {
  const [aiEnabled, setAiEnabledState] = useState<boolean>(() => getAiEnabledPreference(userId));
  const activeArtifactRef = useRef(activeArtifact);
  const consoleLogsRef = useRef(consoleLogs);
  const artifactContextEnabledRef = useRef(artifactContextEnabled);
  const lastSentWithArtifactRef = useRef<string | null>(null);

  useEffect(() => {
    activeArtifactRef.current = activeArtifact;
  }, [activeArtifact]);

  useEffect(() => {
    consoleLogsRef.current = consoleLogs;
  }, [consoleLogs]);

  useEffect(() => {
    artifactContextEnabledRef.current = artifactContextEnabled;
  }, [artifactContextEnabled]);

  useEffect(() => {
    setAiEnabledState(getAiEnabledPreference(userId));
  }, [userId]);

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
      const artifactKey =
        artifact.artifactKey ||
        computeArtifactKey({
          id: artifact.id,
          sessionId: artifact.sessionId,
          messageId: artifact.messageId,
          fileName: artifact.fileName,
          title: artifact.title,
        });
      let previousLabel = 'Previous';
      let savedVersionNum: number | null = null;

      if (artifact.kind !== 'pdf' && artifactKey) {
        try {
          let currentVersions = getCachedArtifactVersions(userId, artifactKey);
          if (currentVersions.length === 0) {
            const original = await saveArtifactVersion({
              userId,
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
              userId,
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
        savedVersionNum ? `Updated ${label} · saved v${savedVersionNum}` : `Updated ${label}`,
        'success'
      );
    },
    [userId, setDiffBaseline, updateActiveArtifactContent, clearConsoleLogs, bumpRefreshKey, addToast]
  );

  const handleToggleAiEnabled = useCallback(() => {
    const next = !aiEnabled;
    setAiEnabledState(next);
    setAiEnabledPreference(next, userId);
    addToast(
      next
        ? 'AI is ON — messages will now chat with WesAI'
        : 'Sandbox mode (AI Off) — edit files offline without loading AI',
      next ? 'success' : 'info'
    );
  }, [aiEnabled, userId, addToast]);

  const handleOpenBlankSandbox = useCallback(
    (preset: BlankSandboxPreset = 'markdown') => {
      setActiveViewChat();
      closeMobileSidebar();
      const artifact = createBlankSandboxArtifact(preset);
      openArtifact(artifact);
    },
    [openArtifact, closeMobileSidebar, setActiveViewChat]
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

  const handleSaveArtifactToLibrary = useCallback(
    async (
      artifact: ArtifactItem,
      newContent: string,
      options?: {
        newFileName?: string;
        newLanguage?: string;
        newKind?: Exclude<ArtifactItem['kind'], 'pdf'>;
        versionNote?: string;
        projectId?: string | null;
      }
    ) => {
      const nextFileName = options?.newFileName ?? artifact.fileName;
      const nextLanguage = options?.newLanguage ?? artifact.language ?? 'text';
      const nextKind = options?.newKind ?? (artifact.kind === 'pdf' ? 'code' : artifact.kind);
      const versionLabel = options?.versionNote?.trim() || 'Saved to Library';

      let targetSessionId = artifact.sessionId || (!artifact.privateArtifactId ? currentSessionId : undefined);
      let session = targetSessionId ? sessionActions.getSession(targetSessionId) : undefined;
      let savedMessageId = artifact.messageId;

      if (!artifact.privateArtifactId && !session) {
        const { session: ensured } = await sessionActions.openOrReuseEmptySession(userName, AppMode.CHAT);
        session = ensured;
        targetSessionId = ensured.id;
      }

      if (targetSessionId && session) {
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
        } else if (!artifact.privateArtifactId) {
          const cleanNew = (newContent || '').replace(/\r\n/g, '\n');
          const savedFileName = nextFileName || artifact.fileName || artifact.title || 'artifact.txt';
          const fenceLang = nextLanguage || (nextKind === 'code' ? 'text' : nextKind);
          const modelMsg = createMessage(
            Role.MODEL,
            `Saved **${savedFileName}** to Private Artifacts.\n\n\`\`\`${fenceLang}:${savedFileName}\n${cleanNew}\n\`\`\``
          );
          const updatedSession = await sessionActions.addMessage(targetSessionId, modelMsg, true);
          if (updatedSession) {
            session = updatedSession;
          }
          savedMessageId = modelMsg.id;
        }
      }

      const stableArtifactKey =
        artifact.artifactKey ||
        computeArtifactKey({
          id: artifact.id,
          sessionId: artifact.sessionId || targetSessionId || undefined,
          messageId: artifact.messageId,
          fileName: artifact.fileName,
          title: artifact.title,
        });

      const resolvedProjectId =
        options?.projectId !== undefined
          ? options.projectId
          : artifact.projectId !== undefined
            ? artifact.projectId
            : (session?.projectId ?? null);

      const savedPrivate = await savePrivateArtifact({
        userId,
        existingId: artifact.privateArtifactId,
        artifactKey: stableArtifactKey,
        title: nextFileName || artifact.title || 'Saved Artifact',
        fileName: nextFileName || artifact.fileName || artifact.title || 'artifact.txt',
        kind: nextKind,
        language: nextLanguage,
        content: newContent,
        note: options?.versionNote?.trim(),
        sourceSessionId: session?.id || artifact.sessionId,
        sourceSessionTitle: session?.title || artifact.sessionTitle,
        projectId: resolvedProjectId,
      });

      try {
        const versionArtifactKey = savedPrivate.artifactKey || stableArtifactKey;
        let existingVersions = getCachedArtifactVersions(userId, versionArtifactKey);
        if (existingVersions.length === 0 && artifact.content !== newContent) {
          const original = await saveArtifactVersion({
            userId,
            artifactKey: versionArtifactKey,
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
          userId,
          artifactKey: versionArtifactKey,
          title: savedPrivate.fileName,
          language: savedPrivate.language,
          content: newContent,
          label: versionLabel,
          versionNumber: nextVersionNum,
        });
      } catch (verErr) {
        console.warn('Failed to save version snapshot on library save:', verErr);
      }

      updateActiveArtifactContent(newContent);
      updateActiveArtifactMeta({
        privateArtifactId: savedPrivate.id,
        publishedTemplateId: savedPrivate.publishedTemplateId,
        projectId: savedPrivate.projectId,
        artifactKey: savedPrivate.artifactKey,
        title: savedPrivate.title,
        fileName: savedPrivate.fileName,
        language: savedPrivate.language,
        kind: savedPrivate.kind,
        content: newContent,
        ...(session ? { sessionId: session.id, sessionTitle: session.title } : {}),
        ...(savedMessageId ? { messageId: savedMessageId } : {}),
      });
      setDiffBaseline({
        content: newContent,
        label: versionLabel,
      });
      clearConsoleLogs();
      bumpRefreshKey();
    },
    [
      currentSessionId,
      sessionActions,
      userName,
      userId,
      updateActiveArtifactContent,
      updateActiveArtifactMeta,
      setDiffBaseline,
      clearConsoleLogs,
      bumpRefreshKey,
    ]
  );

  const artifactContextInfo = useMemo(() => {
    if (!activeArtifact || activeArtifact.kind === 'pdf') return null;
    const errorCount = consoleLogs.filter((l) => l.level === 'error').length;
    return {
      title: activeArtifact.fileName || activeArtifact.title,
      kindLabel:
        activeArtifact.kind === 'code' ? (activeArtifact.language || 'code') : activeArtifact.kind,
      errorCount,
      logCount: consoleLogs.length,
      enabled: artifactContextEnabled,
      isPanelOpen,
    };
  }, [activeArtifact, consoleLogs, artifactContextEnabled, isPanelOpen]);

  const handleToggleArtifactContext = useCallback(() => {
    setArtifactContextEnabled(!artifactContextEnabled);
  }, [artifactContextEnabled, setArtifactContextEnabled]);

  return {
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
  };
}
