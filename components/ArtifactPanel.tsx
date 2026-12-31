import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import clsx from 'clsx';
import { useArtifact, type ArtifactItem } from '../contexts/ArtifactContext';
import { useToast } from '../contexts/ToastContext';
import { useConfirm, useIsConfirmOpen } from '../contexts/ConfirmationContext';
import ArtifactPreview from './ArtifactPreview';
import ArtifactDiffView from './ArtifactDiffView';
import ArtifactSaveModal from './ArtifactSaveModal';
import PublishTemplateModal from './PublishTemplateModal';
import ArtifactHeader from './artifact/ArtifactHeader';
import ArtifactOverflowModal from './artifact/ArtifactOverflowModal';
import ArtifactShareDrawer from './artifact/ArtifactShareDrawer';
import ArtifactVersionsDrawer from './artifact/ArtifactVersionsDrawer';
import ArtifactVersionBar from './artifact/ArtifactVersionBar';
import ArtifactRuntimeConsole from './artifact/ArtifactRuntimeConsole';
import PreviewViewportBar from './artifact/PreviewViewportBar';
import {
  ArtifactCodeView,
  ArtifactCsvPreview,
  ArtifactMarkdownPreview,
  type ManifestFileActionResult,
} from './artifact/ArtifactCodeAndDocView';
import { useClipboard } from '../hooks/useClipboard';
import {
  buildArtifactFileInfo,
  defaultExtensionForArtifact,
  getExtensionMeta,
  splitArtifactFileName,
  type ResolvedArtifactFileInfo,
} from '../utils/artifactFileUtils';
import { parseCSV } from '../utils/textUtils';
import { printHtmlAsPdf } from '../utils/artifactExtractor';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { useIsArtifactOverlay, useIsShortViewport } from '../hooks/useIsMobile';
import { computeArtifactKey, getCachedArtifactVersions } from '../services/artifactVersionService';
import { hasVersionContentChanged } from '../utils/artifactVersionUtils';
import {
  ARTIFACT_MIN_WIDTH_PX,
  clampArtifactSplitWidth,
  getArtifactHeaderTier,
  getArtifactWidthBounds,
} from '../utils/responsiveLayout';
import { isAiEditableArtifactKind } from '../utils/artifactEditUtils';
import { buildFixErrorChatPrompt } from '../utils/artifactContextUtils';
import { isScriptRunnableLanguage } from '../utils/sandboxUtils';
import {
  addManifestFile,
  createManifestStarterContent,
  isManifestLanguageOrName,
  normalizeManifestPath,
  parseArtifactManifest,
  removeManifestFile,
  renameManifestFile,
  serializeArtifactManifest,
  setManifestEntry,
  updateManifestFileContent,
  type ArtifactManifest,
} from '../utils/artifactManifestUtils';
import type { PreviewViewportMode } from '../utils/previewViewportUtils';
import { useArtifactAutoRepair } from '../hooks/useArtifactAutoRepair';
import { useArtifactShareAndVersions } from '../hooks/useArtifactShareAndVersions';
import {
  USER_TEMPLATES_CHANGE_EVENT,
  getCachedUserTemplates,
  loadUserTemplates,
  type UserTemplateRecord,
} from '../services/templateService';
import { getCachedPrivateArtifacts } from '../services/privateArtifactService';
import { downloadMultiFileAppZip, isMultiFileManifestArtifact } from '../utils/artifactZipUtils';
import type { Project } from '../types';

const MIN_WIDTH = ARTIFACT_MIN_WIDTH_PX;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

interface ArtifactPanelProps {
  userId?: string;
  reservedSidebarWidth?: number;
  projects?: Project[];
  currentProjectId?: string | null;
  onSaveToLibrary?: (
    artifact: ArtifactItem,
    newContent: string,
    options?: {
      newFileName?: string;
      newLanguage?: string;
      newKind?: Exclude<ArtifactItem['kind'], 'pdf'>;
      versionNote?: string;
      projectId?: string | null;
    }
  ) => Promise<void>;
  onTemplatePublished?: () => void;
}

const ArtifactPanel: React.FC<ArtifactPanelProps> = ({
  userId,
  reservedSidebarWidth = 0,
  projects = [],
  currentProjectId = null,
  onSaveToLibrary,
  onTemplatePublished,
}) => {
  const {
    activeArtifact,
    isPanelOpen,
    closeArtifact,
    minimizeArtifact,
    updateActiveArtifactContent,
    updateActiveArtifactMeta,
    consoleLogs,
    pushConsoleLog,
    clearConsoleLogs,
    setArtifactContextEnabled,
    diffBaseline,
    setDiffBaseline,
    refreshKey,
    bumpRefreshKey,
    requestChatFocus,
    requestChatSend,
  } = useArtifact();
  const { isCopied, copyToClipboard } = useClipboard();
  const { addToast } = useToast();
  const confirm = useConfirm();
  const isConfirmOpen = useIsConfirmOpen();

  const [viewMode, setViewMode] = useState<'preview' | 'code' | 'diff'>('preview');
  const [isEditing, setIsEditing] = useState(false);
  const [draftContent, setDraftContent] = useState('');
  const [isSavingToLibrary, setIsSavingToLibrary] = useState(false);
  const [isSaveModalOpen, setIsSaveModalOpen] = useState(false);
  const [isPublishModalOpen, setIsPublishModalOpen] = useState(false);
  const [isRenaming, setIsRenaming] = useState(false);
  const [renameBaseName, setRenameBaseName] = useState('');
  const [renameExt, setRenameExt] = useState('');
  const [renameError, setRenameError] = useState<string | null>(null);
  const [isVersionsOpen, setIsVersionsOpen] = useState(false);
  const [isShareOpen, setIsShareOpen] = useState(false);
  const [isWrapped, setIsWrapped] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);
  const [panelWidth, setPanelWidth] = useState<number>(() => {
    if (typeof window === 'undefined') return 560;
    return clampArtifactSplitWidth(window.innerWidth, undefined, reservedSidebarWidth);
  });
  const [isResizing, setIsResizing] = useState(false);
  const [pdfBlobUrl, setPdfBlobUrl] = useState<string | null>(null);
  const [isConsoleOpen, setIsConsoleOpen] = useState(false);
  const [isMobileActionsOpen, setIsMobileActionsOpen] = useState(false);
  const [activeManifestPath, setActiveManifestPath] = useState<string | null>(null);
  const [previewViewport, setPreviewViewport] = useState<PreviewViewportMode>('desktop');
  const [userTemplates, setUserTemplates] = useState<UserTemplateRecord[]>(() =>
    getCachedUserTemplates(userId)
  );

  const renameInputRef = useRef<HTMLInputElement>(null);
  const mobileActionsButtonRef = useRef<HTMLButtonElement>(null);
  const mobileActionsDialogRef = useRef<HTMLDivElement>(null);
  const codeRef = useRef<HTMLElement>(null);
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const originalContentRef = useRef<string>('');
  const markdownContainerRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);

  const isOverlayViewport = useIsArtifactOverlay(reservedSidebarWidth);
  const isShortViewport = useIsShortViewport();
  const isVisible = Boolean(activeArtifact && isPanelOpen);
  const isModalOverlay = isVisible && (isOverlayViewport || isMaximized);
  const [measuredPanelWidth, setMeasuredPanelWidth] = useState<number>(() => panelWidth);

  useEffect(() => {
    setIsConsoleOpen(false);
  }, [activeArtifact?.id]);

  useEffect(() => {
    setUserTemplates(getCachedUserTemplates(userId));
    const handleChanged = () => setUserTemplates(getCachedUserTemplates(userId));
    window.addEventListener(USER_TEMPLATES_CHANGE_EVENT, handleChanged);
    return () => window.removeEventListener(USER_TEMPLATES_CHANGE_EVENT, handleChanged);
  }, [userId]);

  useEffect(() => {
    if (!userId || !isPublishModalOpen) return;
    if (getCachedUserTemplates(userId).length === 0) {
      void loadUserTemplates(userId)
        .then((loaded) => setUserTemplates(loaded))
        .catch(() => {});
    }
  }, [userId, isPublishModalOpen]);

  const linkedTemplateId = useMemo(() => {
    if (!activeArtifact?.privateArtifactId) return undefined;
    if (activeArtifact.publishedTemplateId) return activeArtifact.publishedTemplateId;
    return getCachedPrivateArtifacts(userId).find(
      (record) => record.id === activeArtifact.privateArtifactId
    )?.publishedTemplateId;
  }, [activeArtifact?.privateArtifactId, activeArtifact?.publishedTemplateId, userId]);

  const linkedTemplate = useMemo(
    () => (linkedTemplateId ? userTemplates.find((t) => t.id === linkedTemplateId) ?? null : null),
    [linkedTemplateId, userTemplates]
  );

  const handleConsoleLogEntry = useCallback(
    (entry: { level: 'log' | 'warn' | 'error'; message: string; timestamp: number }) => {
      pushConsoleLog(entry);
      if (entry.level === 'error') {
        setIsConsoleOpen(true);
      }
    },
    [pushConsoleLog]
  );

  const errorCount = useMemo(() => consoleLogs.filter((l) => l.level === 'error').length, [consoleLogs]);

  useEffect(() => {
    if (!isVisible) return;
    const el = panelRef.current;
    if (!el) return;

    const syncWidth = () => {
      const w = el.getBoundingClientRect().width;
      if (w > 0) setMeasuredPanelWidth(w);
    };
    syncWidth();

    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(syncWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, [isVisible, isMaximized, isOverlayViewport]);

  const effectivePanelWidth = isMaximized
    ? measuredPanelWidth
    : measuredPanelWidth > 0 && !isResizing
      ? measuredPanelWidth
      : panelWidth;
  const headerTier = getArtifactHeaderTier(effectivePanelWidth, isOverlayViewport);
  const isCompactHeader = headerTier === 'compact';
  const isFullHeader = headerTier === 'full';
  const showQuickToolbarActions = headerTier === 'balanced' || headerTier === 'full';

  useEffect(() => {
    if (isFullHeader && isMobileActionsOpen) {
      setIsMobileActionsOpen(false);
    }
  }, [isFullHeader, isMobileActionsOpen]);

  // Remember the triggering element when opening and restore focus on close
  useEffect(() => {
    if (isVisible && !wasOpenRef.current) {
      triggerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    } else if (!isVisible && wasOpenRef.current) {
      const target = triggerRef.current;
      triggerRef.current = null;
      if (target && target.isConnected) {
        requestAnimationFrame(() => target.focus());
      }
    }
    wasOpenRef.current = isVisible;
  }, [isVisible]);

  const isEditableArtifact = Boolean(activeArtifact && activeArtifact.kind !== 'pdf');
  const artifactKey = useMemo(() => {
    if (!activeArtifact) return '';
    if (activeArtifact.artifactKey) return activeArtifact.artifactKey;
    return computeArtifactKey({
      id: activeArtifact.id,
      sessionId: activeArtifact.sessionId,
      fileName: activeArtifact.fileName,
      title: activeArtifact.title,
      messageId: activeArtifact.messageId,
    });
  }, [
    activeArtifact?.artifactKey,
    activeArtifact?.id,
    activeArtifact?.sessionId,
    activeArtifact?.fileName,
    activeArtifact?.title,
    activeArtifact?.messageId,
  ]);

  const {
    versionNote,
    setVersionNote,
    versions,
    setVersions,
    setActiveVersionId,
    activeVersion,
    isSavingVersion,
    setSelectedDiffVersionId,
    diffVersionOptions,
    effectiveDiffBaseline,
    latestSavedContent,
    canShareArtifact,
    sharePointer,
    shareUrl,
    isPublishingShare,
    shareCopied,
    setShareCopied,
    handlePublishShare,
    handleCopyShareUrl,
    handleRequestRevokeShare,
    handleSaveVersion,
    handleRestoreVersion,
    handleRequestDeleteVersion,
  } = useArtifactShareAndVersions({
    activeArtifact,
    artifactKey,
    isEditableArtifact,
    isEditing,
    draftContent,
    originalContentRef,
    diffBaseline,
    userId,
    setDraftContent,
    updateActiveArtifactContent,
    bumpRefreshKey,
    setIsVersionsOpen,
    setIsShareOpen,
    confirm,
    addToast,
  });

  const currentEditableContent = isEditing ? draftContent : (activeArtifact?.content ?? '');
  const hasUnsavedChanges = hasVersionContentChanged(
    currentEditableContent,
    originalContentRef.current || activeArtifact?.content || ''
  );
  const hasUnsavedVersionChanges =
    isEditableArtifact && hasVersionContentChanged(currentEditableContent, latestSavedContent);
  const isDirty = isEditing && (hasUnsavedVersionChanges || hasUnsavedChanges);

  const savedManifest = useMemo(() => {
    if (!activeArtifact || activeArtifact.kind !== 'code') return null;
    return parseArtifactManifest(
      activeArtifact.content,
      activeArtifact.language,
      activeArtifact.fileName
    );
  }, [activeArtifact?.kind, activeArtifact?.content, activeArtifact?.language, activeArtifact?.fileName]);

  const parsedManifest = useMemo(() => {
    if (!activeArtifact || activeArtifact.kind !== 'code') return null;
    return parseArtifactManifest(
      currentEditableContent,
      activeArtifact.language,
      activeArtifact.fileName
    );
  }, [activeArtifact?.kind, currentEditableContent, activeArtifact?.language, activeArtifact?.fileName]);

  const isManifestArtifact = Boolean(
    activeArtifact?.kind === 'code' &&
      (parsedManifest ||
        savedManifest ||
        isManifestLanguageOrName(activeArtifact.language, activeArtifact.fileName))
  );

  const isMultiFileApp = Boolean(
    activeArtifact &&
      activeArtifact.kind !== 'pdf' &&
      isMultiFileManifestArtifact(currentEditableContent, activeArtifact.language, activeArtifact.fileName)
  );

  const showManifestTabs = Boolean(
    parsedManifest || (isEditing && isManifestArtifact && activeManifestPath === '__raw__')
  );

  const resolvedManifestPath = useMemo(() => {
    if (!parsedManifest) return activeManifestPath === '__raw__' ? '__raw__' : null;
    if (activeManifestPath === '__raw__') return '__raw__';
    if (activeManifestPath && parsedManifest.files.some((f) => f.path === activeManifestPath)) {
      return activeManifestPath;
    }
    return parsedManifest.entry;
  }, [parsedManifest, activeManifestPath]);

  const activeManifestFile = useMemo(() => {
    if (!parsedManifest || !resolvedManifestPath || resolvedManifestPath === '__raw__') return null;
    return parsedManifest.files.find((f) => f.path === resolvedManifestPath) || null;
  }, [parsedManifest, resolvedManifestPath]);

  const activeCodeContent = activeManifestFile
    ? activeManifestFile.content
    : currentEditableContent;

  const activeCodeLanguage = activeManifestFile
    ? activeManifestFile.language
    : resolvedManifestPath === '__raw__' && isManifestArtifact
      ? 'json'
      : activeArtifact?.language || 'text';

  const handleActiveCodeChange = useCallback(
    (nextValue: string) => {
      if (parsedManifest && activeManifestFile) {
        setDraftContent(
          serializeArtifactManifest(
            updateManifestFileContent(parsedManifest, activeManifestFile.path, nextValue)
          )
        );
      } else {
        setDraftContent(nextValue);
      }
    },
    [parsedManifest, activeManifestFile]
  );

  const applyManifestMutation = useCallback(
    (nextManifest: ArtifactManifest, options?: { selectPath?: string; enterEdit?: boolean }) => {
      const serialized = serializeArtifactManifest(nextManifest);
      setDraftContent(serialized);
      if (!isEditing) {
        updateActiveArtifactContent(serialized);
      }
      if (options?.selectPath) {
        setActiveManifestPath(options.selectPath);
      }
      if (options?.enterEdit && !isEditing && isEditableArtifact) {
        setIsEditing(true);
        requestAnimationFrame(() => editorRef.current?.focus());
      }
      bumpRefreshKey();
    },
    [isEditing, isEditableArtifact, updateActiveArtifactContent, bumpRefreshKey]
  );

  const handleAddManifestFile = useCallback(
    (rawPath: string): ManifestFileActionResult => {
      if (!parsedManifest) {
        return { ok: false, error: 'Fix manifest JSON errors before adding a file.' };
      }
      const normalized = normalizeManifestPath(rawPath);
      if (!normalized) {
        return { ok: false, error: 'Enter a relative file path like components/Widget.tsx' };
      }
      const starter = createManifestStarterContent(normalized);
      const res = addManifestFile(parsedManifest, normalized, starter);
      if (!res) {
        return { ok: false, error: `"${normalized}" already exists in this app.` };
      }
      applyManifestMutation(res.manifest, { selectPath: res.addedPath, enterEdit: true });
      addToast(`Created ${res.addedPath}`, 'success');
      return { ok: true, path: res.addedPath };
    },
    [parsedManifest, applyManifestMutation, addToast]
  );

  const handleRenameManifestFile = useCallback(
    (oldPath: string, nextRawPath: string): ManifestFileActionResult => {
      if (!parsedManifest) {
        return { ok: false, error: 'Fix manifest JSON errors before renaming.' };
      }
      const normalizedNext = normalizeManifestPath(nextRawPath);
      if (!normalizedNext) {
        return { ok: false, error: 'Enter a valid relative path without ".."' };
      }
      if (normalizedNext === oldPath) {
        return { ok: true, path: oldPath };
      }
      const res = renameManifestFile(parsedManifest, oldPath, normalizedNext);
      if (!res) {
        return { ok: false, error: `"${normalizedNext}" already exists in this app.` };
      }
      const nextActive = resolvedManifestPath === oldPath ? res.renamedPath : undefined;
      applyManifestMutation(res.manifest, { selectPath: nextActive });
      addToast(`Renamed ${oldPath} → ${res.renamedPath}`, 'success');
      return { ok: true, path: res.renamedPath };
    },
    [parsedManifest, resolvedManifestPath, applyManifestMutation, addToast]
  );

  const handleDeleteManifestFile = useCallback(
    async (targetPath: string) => {
      if (!parsedManifest || parsedManifest.files.length <= 1) return;
      const targetFile = parsedManifest.files.find((f) => f.path === targetPath);
      if (!targetFile) return;
      if (targetFile.content.trim().length > 0) {
        const confirmed = await confirm({
          title: 'Delete file?',
          message: `Remove "${targetPath}" from this React app?`,
          confirmLabel: 'Delete file',
          variant: 'danger',
        });
        if (!confirmed) return;
      }
      const next = removeManifestFile(parsedManifest, targetPath);
      if (!next) return;
      const nextSelected = resolvedManifestPath === targetPath ? next.entry : undefined;
      applyManifestMutation(next, { selectPath: nextSelected });
      addToast(`Removed ${targetPath}`, 'info');
    },
    [parsedManifest, confirm, resolvedManifestPath, applyManifestMutation, addToast]
  );

  const handleSetManifestEntry = useCallback(
    (entryPath: string) => {
      if (!parsedManifest) return;
      const next = setManifestEntry(parsedManifest, entryPath);
      if (next.entry === parsedManifest.entry) return;
      applyManifestMutation(next);
      addToast(`Entry file set to ${next.entry}`, 'success');
    },
    [parsedManifest, applyManifestMutation, addToast]
  );

  const isRunnableScriptArtifact =
    activeArtifact?.kind === 'code' &&
    isScriptRunnableLanguage(activeArtifact.language, activeArtifact.fileName);

  const isRunnablePreviewArtifact =
    activeArtifact?.kind === 'html' ||
    activeArtifact?.kind === 'svg' ||
    isRunnableScriptArtifact ||
    Boolean(parsedManifest);

  const isPreviewable =
    activeArtifact?.kind === 'html' ||
    activeArtifact?.kind === 'svg' ||
    activeArtifact?.kind === 'csv' ||
    activeArtifact?.kind === 'markdown' ||
    isRunnableScriptArtifact ||
    Boolean(parsedManifest);

  const canExportPdf =
    activeArtifact?.kind === 'markdown' ||
    activeArtifact?.kind === 'html' ||
    activeArtifact?.kind === 'csv';

  const canAskAiEdit = isAiEditableArtifactKind(activeArtifact?.kind);
  const canShowDiff = Boolean(effectiveDiffBaseline);

  const {
    hasSavedAppData,
    setHasSavedAppData,
    autoRepairEnabled,
    setAutoRepairEnabled,
    repairStatus,
    repairAttemptCount,
    repairNote,
    handleReloadPreview,
    handleResetAppData,
    resetRepairState,
  } = useArtifactAutoRepair({
    activeArtifact,
    artifactKey,
    userId,
    isRunnablePreviewArtifact,
    viewMode,
    isEditing,
    refreshKey,
    consoleLogs,
    clearConsoleLogs,
    setIsConsoleOpen,
    bumpRefreshKey,
    setDiffBaseline,
    updateActiveArtifactContent,
    setDraftContent,
    addToast,
  });

  // Sync draftContent when activeArtifact updates externally (e.g. from chat auto-sync)
  useEffect(() => {
    if (activeArtifact && !isEditing) {
      setDraftContent(activeArtifact.content);
    }
  }, [activeArtifact?.content, isEditing]);

  // Leave diff view if no comparison baseline remains
  useEffect(() => {
    if (viewMode === 'diff' && !effectiveDiffBaseline) {
      setViewMode(isPreviewable ? 'preview' : 'code');
    }
  }, [viewMode, effectiveDiffBaseline, isPreviewable]);

  // Reset view mode when opening a new artifact
  useEffect(() => {
    if (!activeArtifact) return;
    const startEditing = Boolean(activeArtifact.initialEdit && activeArtifact.kind !== 'pdf');
    setIsMaximized(false);
    setIsEditing(startEditing);
    setIsRenaming(false);
    setRenameError(null);
    setIsSaveModalOpen(false);
    setIsPublishModalOpen(false);
    setIsVersionsOpen(false);
    setIsShareOpen(false);
    setShareCopied(false);
    setVersionNote('');
    setPreviewViewport('desktop');
    setDraftContent(activeArtifact.content);
    originalContentRef.current = activeArtifact.content;
    resetRepairState();

    const openingManifest =
      activeArtifact.kind === 'code'
        ? parseArtifactManifest(
            activeArtifact.content,
            activeArtifact.language,
            activeArtifact.fileName
          )
        : null;
    setActiveManifestPath(openingManifest ? openingManifest.entry : null);

    if (startEditing) {
      setViewMode('code');
    } else if (openingManifest) {
      setViewMode(activeArtifact.initialView || 'preview');
    } else if (
      activeArtifact.kind === 'code' &&
      !isScriptRunnableLanguage(activeArtifact.language, activeArtifact.fileName)
    ) {
      setViewMode('code');
    } else if (activeArtifact.kind === 'pdf') {
      setViewMode('preview');
    } else if (activeArtifact.kind === 'code') {
      setViewMode(activeArtifact.initialView || 'code');
    } else {
      setViewMode(activeArtifact.initialView || 'preview');
    }
    bumpRefreshKey();
  }, [
    activeArtifact?.id,
    activeArtifact?.initialView,
    activeArtifact?.initialEdit,
    activeArtifact?.kind,
    bumpRefreshKey,
    resetRepairState,
    setShareCopied,
    setVersionNote,
  ]);

  // Convert base64 PDF data URLs to Blob URLs for reliable embedded browser viewing
  useEffect(() => {
    if (activeArtifact?.kind !== 'pdf') {
      setPdfBlobUrl(null);
      return;
    }

    const src = activeArtifact.content;
    if (!src.startsWith('data:')) {
      setPdfBlobUrl(src);
      return;
    }

    let revoked = false;
    let url: string | null = null;
    try {
      const base64Part = src.split(',')[1] || '';
      const binary = atob(base64Part);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: 'application/pdf' });
      url = URL.createObjectURL(blob);
      setPdfBlobUrl(url);
    } catch (err) {
      console.error('Failed to decode PDF blob:', err);
      setPdfBlobUrl(src);
    }

    return () => {
      if (url && !revoked) {
        revoked = true;
        URL.revokeObjectURL(url);
      }
    };
  }, [activeArtifact]);

  // Apply Prism syntax highlighting when showing code
  useEffect(() => {
    if (
      activeArtifact &&
      activeArtifact.kind !== 'pdf' &&
      viewMode === 'code' &&
      codeRef.current &&
      (window as any).Prism
    ) {
      (window as any).Prism.highlightElement(codeRef.current);
    }
  }, [activeArtifact, viewMode, resolvedManifestPath, activeCodeLanguage, activeCodeContent]);

  const handleToggleEdit = useCallback(() => {
    if (!activeArtifact || !isEditableArtifact) return;
    if (!isEditing) {
      setDraftContent(activeArtifact.content);
      setIsEditing(true);
      setViewMode('code');
      requestAnimationFrame(() => editorRef.current?.focus());
    } else {
      setIsEditing(false);
      setDraftContent(activeArtifact.content);
      setVersionNote('');
    }
  }, [activeArtifact, isEditableArtifact, isEditing, setVersionNote]);

  const handleStartRename = useCallback(() => {
    if (!activeArtifact || !isEditableArtifact) return;
    const parsed = splitArtifactFileName(
      activeArtifact.fileName,
      activeArtifact.title,
      activeArtifact.kind,
      activeArtifact.language
    );
    setRenameBaseName(parsed.baseName);
    setRenameExt(parsed.ext);
    setRenameError(null);
    setIsRenaming(true);
    requestAnimationFrame(() => {
      renameInputRef.current?.focus();
      renameInputRef.current?.select();
    });
  }, [activeArtifact, isEditableArtifact]);

  const handleConfirmInlineRename = useCallback(
    (e?: React.FormEvent) => {
      if (e) e.preventDefault();
      if (!activeArtifact || activeArtifact.kind === 'pdf') return;
      const result = buildArtifactFileInfo({
        baseName: renameBaseName,
        ext: renameExt,
        fallbackLanguage: activeArtifact.language,
        fallbackKind: activeArtifact.kind,
      });
      if (!result.ok) {
        setRenameError(result.error);
        return;
      }
      updateActiveArtifactMeta({
        title: result.title,
        fileName: result.fileName,
        language: result.language,
        kind: result.kind,
      });
      setIsRenaming(false);
      setRenameError(null);
      addToast(`Renamed to ${result.fileName}`, 'success');
    },
    [activeArtifact, renameBaseName, renameExt, updateActiveArtifactMeta, addToast]
  );

  const handleOpenSaveModal = useCallback(() => {
    if (!activeArtifact || !isEditableArtifact || isSavingToLibrary) return;
    setIsVersionsOpen(false);
    setIsShareOpen(false);
    setIsMobileActionsOpen(false);
    setIsSaveModalOpen(true);
  }, [activeArtifact, isEditableArtifact, isSavingToLibrary]);

  const handleConfirmSaveToLibrary = useCallback(
    async (info: ResolvedArtifactFileInfo, note: string, projectId: string | null) => {
      if (!activeArtifact || !isEditableArtifact || isSavingToLibrary) return;
      const contentToSave = isEditing ? draftContent : activeArtifact.content;

      setIsSavingToLibrary(true);
      try {
        if (onSaveToLibrary) {
          await onSaveToLibrary(activeArtifact, contentToSave, {
            newFileName: info.fileName,
            newLanguage: info.language,
            newKind: info.kind,
            versionNote: note || undefined,
            projectId,
          });
        }
        originalContentRef.current = contentToSave;
        updateActiveArtifactMeta({
          title: info.title,
          fileName: info.fileName,
          language: info.language,
          kind: info.kind,
          content: contentToSave,
          projectId: projectId || undefined,
        });
        setDraftContent(contentToSave);
        setVersionNote('');
        setIsEditing(false);
        setIsSaveModalOpen(false);

        if (artifactKey) {
          const refreshed = getCachedArtifactVersions(userId, artifactKey);
          if (refreshed.length > 0) {
            setVersions(refreshed);
            setActiveVersionId(refreshed[0].id);
          }
        }

        bumpRefreshKey();
        addToast(
          activeArtifact.privateArtifactId
            ? `Updated private artifact "${info.fileName}"`
            : `Saved "${info.fileName}" to Private Artifacts`,
          'success'
        );
      } catch (err: any) {
        addToast(err?.message || 'Failed to save artifact to library', 'error');
      } finally {
        setIsSavingToLibrary(false);
      }
    },
    [
      activeArtifact,
      isEditableArtifact,
      isSavingToLibrary,
      isEditing,
      draftContent,
      onSaveToLibrary,
      updateActiveArtifactMeta,
      setVersionNote,
      artifactKey,
      userId,
      setVersions,
      setActiveVersionId,
      bumpRefreshKey,
      addToast,
    ]
  );

  const handleAskWesAIInChat = useCallback(() => {
    if (!activeArtifact || !canAskAiEdit) return;
    setIsVersionsOpen(false);
    setIsShareOpen(false);
    setIsMobileActionsOpen(false);
    setArtifactContextEnabled(true);
    if (isMaximized) setIsMaximized(false);
    if (isOverlayViewport) minimizeArtifact();
    requestChatFocus();
  }, [
    activeArtifact,
    canAskAiEdit,
    isMaximized,
    isOverlayViewport,
    minimizeArtifact,
    requestChatFocus,
    setArtifactContextEnabled,
  ]);

  const handleFixWithWesAI = useCallback(() => {
    if (!activeArtifact) return;
    const errors = consoleLogs.filter((l) => l.level === 'error');
    if (errors.length === 0) return;
    const label = activeArtifact.fileName || activeArtifact.title;
    const prompt = buildFixErrorChatPrompt(label, consoleLogs);
    setArtifactContextEnabled(true);
    if (isMaximized) setIsMaximized(false);
    if (isOverlayViewport) minimizeArtifact();
    requestChatSend(prompt);
  }, [
    activeArtifact,
    consoleLogs,
    isMaximized,
    isOverlayViewport,
    minimizeArtifact,
    requestChatSend,
    setArtifactContextEnabled,
  ]);

  const handleRevertDiff = useCallback(() => {
    if (!activeArtifact || !effectiveDiffBaseline) return;
    const prevContent = effectiveDiffBaseline.content;
    const prevLabel = effectiveDiffBaseline.label;
    const matchedVersion =
      versions.find((v) => v.id === effectiveDiffBaseline.id) ||
      versions.find((v) => !hasVersionContentChanged(v.content, prevContent)) ||
      null;
    setIsEditing(false);
    setVersionNote('');
    updateActiveArtifactContent(prevContent);
    setDraftContent(prevContent);
    if (matchedVersion) setActiveVersionId(matchedVersion.id);
    setSelectedDiffVersionId(null);
    clearConsoleLogs();
    setIsConsoleOpen(false);
    bumpRefreshKey();
    setDiffBaseline(null);
    setViewMode(isPreviewable ? 'preview' : 'code');
    addToast(`Reverted to ${prevLabel}`, 'info');
  }, [
    activeArtifact,
    effectiveDiffBaseline,
    versions,
    setVersionNote,
    updateActiveArtifactContent,
    setActiveVersionId,
    setSelectedDiffVersionId,
    clearConsoleLogs,
    bumpRefreshKey,
    setDiffBaseline,
    isPreviewable,
    addToast,
  ]);

  const handleDialogEscape = useCallback(() => {
    if (isRenaming) {
      setIsRenaming(false);
      setRenameError(null);
    } else if (isPublishModalOpen) {
      setIsPublishModalOpen(false);
    } else if (isSaveModalOpen) {
      setIsSaveModalOpen(false);
    } else if (isMobileActionsOpen) {
      setIsMobileActionsOpen(false);
    } else if (isShareOpen) {
      setIsShareOpen(false);
    } else if (isVersionsOpen) {
      setIsVersionsOpen(false);
    } else if (isMaximized) {
      setIsMaximized(false);
    } else {
      closeArtifact();
    }
  }, [
    closeArtifact,
    isMaximized,
    isMobileActionsOpen,
    isPublishModalOpen,
    isRenaming,
    isSaveModalOpen,
    isShareOpen,
    isVersionsOpen,
  ]);

  useDialogFocus(
    isModalOverlay && !isConfirmOpen && !isMobileActionsOpen && !isSaveModalOpen && !isPublishModalOpen,
    panelRef,
    handleDialogEscape
  );
  useDialogFocus(
    isMobileActionsOpen,
    mobileActionsDialogRef,
    () => setIsMobileActionsOpen(false),
    mobileActionsButtonRef
  );

  // Close on Escape key & Open Save modal on Cmd/Ctrl+S while editing
  useEffect(() => {
    if (!activeArtifact) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's' && isEditing && isEditableArtifact) {
        e.preventDefault();
        handleOpenSaveModal();
        return;
      }
      if (e.key === 'Escape' && !isModalOverlay && !isConfirmOpen && !isSaveModalOpen && !isPublishModalOpen) {
        handleDialogEscape();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    activeArtifact,
    handleDialogEscape,
    isEditing,
    isEditableArtifact,
    isModalOverlay,
    isConfirmOpen,
    isSaveModalOpen,
    isPublishModalOpen,
    handleOpenSaveModal,
  ]);

  // Keep split width balanced when rotating, resizing, or toggling desktop sidebar
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncWidth = () => {
      setPanelWidth((prev) => clampArtifactSplitWidth(window.innerWidth, prev, reservedSidebarWidth));
    };
    syncWidth();
    window.addEventListener('resize', syncWidth);
    return () => window.removeEventListener('resize', syncWidth);
  }, [reservedSidebarWidth]);

  // Drag-to-resize left handle on docked desktop split (>=1180px)
  useEffect(() => {
    if (!isResizing) return;
    let animFrame: number | null = null;

    const handleMouseMove = (e: MouseEvent) => {
      if (animFrame) cancelAnimationFrame(animFrame);
      animFrame = requestAnimationFrame(() => {
        setPanelWidth(
          clampArtifactSplitWidth(window.innerWidth, window.innerWidth - e.clientX, reservedSidebarWidth)
        );
      });
    };
    const handleMouseUp = () => setIsResizing(false);

    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'col-resize';
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    window.addEventListener('pointerup', handleMouseUp);
    window.addEventListener('blur', handleMouseUp);

    return () => {
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      if (animFrame) cancelAnimationFrame(animFrame);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      window.removeEventListener('pointerup', handleMouseUp);
      window.removeEventListener('blur', handleMouseUp);
    };
  }, [isResizing, reservedSidebarWidth]);

  const csvData = useMemo(() => {
    if (activeArtifact?.kind !== 'csv') return [];
    return parseCSV(activeArtifact.content);
  }, [activeArtifact]);

  const csvHeaders = csvData.length > 0 ? csvData[0] : [];
  const csvBody = csvData.length > 1 ? csvData.slice(1) : [];

  const handleCopy = useCallback(() => {
    if (!activeArtifact || activeArtifact.kind === 'pdf') return;
    copyToClipboard(activeArtifact.content);
  }, [activeArtifact, copyToClipboard]);

  const handleExportPdf = useCallback(() => {
    if (!activeArtifact) return;
    if (activeArtifact.kind === 'html') {
      const trimmed = activeArtifact.content.trim().toLowerCase();
      const isFull = trimmed.startsWith('<!doctype') || trimmed.startsWith('<html');
      printHtmlAsPdf(activeArtifact.title, activeArtifact.content, isFull);
      return;
    }

    if (activeArtifact.kind === 'csv') {
      const headHtml = `<tr>${csvHeaders.map((h) => `<th scope="col">${escapeHtml(h)}</th>`).join('')}</tr>`;
      const bodyHtml =
        csvBody.length === 0
          ? `<tr><td colspan="${Math.max(1, csvHeaders.length)}">No data rows to display.</td></tr>`
          : csvBody
              .map((row) => `<tr>${row.map((c) => `<td>${escapeHtml(c)}</td>`).join('')}</tr>`)
              .join('');
      printHtmlAsPdf(
        activeArtifact.title,
        `<h1>${escapeHtml(activeArtifact.title)}</h1><table><caption>${escapeHtml(activeArtifact.title)}</caption><thead>${headHtml}</thead><tbody>${bodyHtml}</tbody></table>`
      );
      return;
    }

    if (activeArtifact.kind === 'markdown') {
      const renderedHtml = markdownContainerRef.current?.innerHTML;
      if (renderedHtml) {
        printHtmlAsPdf(activeArtifact.title, renderedHtml);
      } else {
        printHtmlAsPdf(activeArtifact.title, `<pre>${escapeHtml(activeArtifact.content)}</pre>`);
      }
    }
  }, [activeArtifact, csvBody, csvHeaders]);

  const handleDownload = useCallback(() => {
    if (!activeArtifact) return;
    try {
      if (activeArtifact.kind === 'pdf') {
        const a = document.createElement('a');
        a.href = pdfBlobUrl || activeArtifact.content;
        a.download = activeArtifact.fileName || `wesai_document_${Date.now()}.pdf`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        return;
      }

      if (isMultiFileApp) {
        const exported = downloadMultiFileAppZip({
          title: activeArtifact.title,
          content: currentEditableContent,
          language: activeArtifact.language,
          fileName: activeArtifact.fileName,
        });
        if (exported) {
          addToast(
            `Downloaded ${exported.zipFileName} (${exported.fileCount} files)`,
            'success'
          );
          return;
        }
      }

      const fallbackExt = defaultExtensionForArtifact(activeArtifact.kind, activeArtifact.language);
      const parsed = splitArtifactFileName(
        activeArtifact.fileName,
        activeArtifact.title,
        activeArtifact.kind,
        activeArtifact.language
      );
      const meta = getExtensionMeta(parsed.ext || fallbackExt);
      const mimeType =
        meta?.mimeType ||
        (activeArtifact.kind === 'csv'
          ? 'text/csv;charset=utf-8;'
          : activeArtifact.kind === 'html'
            ? 'text/html;charset=utf-8;'
            : activeArtifact.kind === 'svg'
              ? 'image/svg+xml;charset=utf-8;'
              : activeArtifact.kind === 'markdown'
                ? 'text/markdown;charset=utf-8;'
                : 'text/plain;charset=utf-8;');
      const blob = new Blob([currentEditableContent], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = activeArtifact.fileName || `${parsed.baseName}.${parsed.ext || fallbackExt}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Failed to download artifact:', err);
    }
  }, [activeArtifact, pdfBlobUrl, isMultiFileApp, currentEditableContent, addToast]);

  if (!activeArtifact || !isPanelOpen) return null;

  const subtitleLabel =
    activeArtifact.kind === 'csv'
      ? `CSV · ${Math.max(0, csvData.length - 1)} rows`
      : activeArtifact.kind === 'pdf'
        ? 'PDF Document'
        : activeArtifact.kind === 'markdown'
          ? 'Markdown'
          : activeArtifact.language || 'text';

  const activeBounds =
    typeof window === 'undefined'
      ? { minWidth: MIN_WIDTH, maxWidth: 960 }
      : getArtifactWidthBounds(window.innerWidth, reservedSidebarWidth);

  return (
    <aside
      ref={panelRef}
      tabIndex={isModalOverlay ? -1 : undefined}
      role={isModalOverlay ? 'dialog' : undefined}
      aria-modal={isModalOverlay ? 'true' : undefined}
      className={clsx(
        'flex flex-col bg-white dark:bg-[#0b0b0b] border-zinc-200 dark:border-white/10 shadow-xl z-40 shrink-0 outline-none',
        isOverlayViewport || isMaximized
          ? 'fixed inset-0 w-full h-[100dvh] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]'
          : 'relative h-full border-l w-[var(--artifact-panel-w)]',
        !isResizing && 'transition-[width] duration-200 ease-out'
      )}
      style={!isOverlayViewport && !isMaximized ? ({ '--artifact-panel-w': `${panelWidth}px` } as React.CSSProperties) : undefined}
      aria-label="Artifact Preview Panel"
      aria-keyshortcuts="Escape"
    >
      {/* Resize handle (docked desktop split >=1180px, when not maximized) */}
      {!isOverlayViewport && !isMaximized && (
        <div
          onMouseDown={() => setIsResizing(true)}
          role="separator"
          tabIndex={0}
          aria-orientation="vertical"
          aria-label="Resize preview panel"
          aria-valuemin={activeBounds.minWidth}
          aria-valuemax={activeBounds.maxWidth}
          aria-valuenow={Math.round(panelWidth)}
          onKeyDown={(e) => {
            const bounds = getArtifactWidthBounds(window.innerWidth, reservedSidebarWidth);
            const step = e.shiftKey ? 64 : 24;
            if (e.key === 'ArrowLeft') {
              e.preventDefault();
              setPanelWidth((prev) => Math.min(bounds.maxWidth, prev + step));
            } else if (e.key === 'ArrowRight') {
              e.preventDefault();
              setPanelWidth((prev) => Math.max(bounds.minWidth, prev - step));
            } else if (e.key === 'Home') {
              e.preventDefault();
              setPanelWidth(bounds.minWidth);
            } else if (e.key === 'End') {
              e.preventDefault();
              setPanelWidth(bounds.maxWidth);
            }
          }}
          className={clsx(
            'absolute top-0 bottom-0 -left-1 w-2 cursor-col-resize z-50 focus:outline-none focus-visible:bg-primary',
            isResizing ? 'bg-primary/60' : 'hover:bg-primary/40 transition-colors'
          )}
        />
      )}

      <ArtifactHeader
        activeArtifact={activeArtifact}
        subtitleLabel={subtitleLabel}
        isShortViewport={isShortViewport}
        isCompactHeader={isCompactHeader}
        isFullHeader={isFullHeader}
        showQuickToolbarActions={showQuickToolbarActions}
        effectivePanelWidth={effectivePanelWidth}
        isOverlayViewport={isOverlayViewport}
        isEditableArtifact={isEditableArtifact}
        isPreviewable={isPreviewable}
        isRunnablePreviewArtifact={isRunnablePreviewArtifact}
        canShowDiff={canShowDiff}
        canAskAiEdit={canAskAiEdit}
        canShareArtifact={canShareArtifact}
        canExportPdf={canExportPdf}
        viewMode={viewMode}
        setViewMode={setViewMode}
        isEditing={isEditing}
        isRenaming={isRenaming}
        renameBaseName={renameBaseName}
        setRenameBaseName={setRenameBaseName}
        renameExt={renameExt}
        setRenameExt={setRenameExt}
        renameError={renameError}
        setRenameError={setRenameError}
        renameInputRef={renameInputRef}
        onStartRename={handleStartRename}
        onConfirmInlineRename={handleConfirmInlineRename}
        onCancelRename={() => {
          setIsRenaming(false);
          setRenameError(null);
        }}
        onAskWesAIInChat={handleAskWesAIInChat}
        onToggleEdit={handleToggleEdit}
        isVersionsOpen={isVersionsOpen}
        onToggleVersions={() => {
          setIsShareOpen(false);
          setIsVersionsOpen((prev) => !prev);
        }}
        activeVersion={activeVersion}
        versionsCount={versions.length}
        latestVersionNumber={versions[0]?.versionNumber}
        onOpenPublishModal={() => {
          setIsVersionsOpen(false);
          setIsShareOpen(false);
          setIsPublishModalOpen(true);
        }}
        isShareOpen={isShareOpen}
        onToggleShare={() => {
          setIsVersionsOpen(false);
          setIsShareOpen((prev) => !prev);
        }}
        sharePointer={sharePointer}
        onOpenSaveModal={handleOpenSaveModal}
        isSavingToLibrary={isSavingToLibrary}
        hasUnsavedChanges={hasUnsavedChanges}
        onReloadPreview={handleReloadPreview}
        isWrapped={isWrapped}
        onToggleWrap={() => setIsWrapped((prev) => !prev)}
        onExportPdf={handleExportPdf}
        isCopied={isCopied}
        onCopy={handleCopy}
        onDownload={handleDownload}
        isMultiFileApp={isMultiFileApp}
        isMaximized={isMaximized}
        onToggleMaximize={() => setIsMaximized((prev) => !prev)}
        isMobileActionsOpen={isMobileActionsOpen}
        onToggleMobileActions={() => setIsMobileActionsOpen((prev) => !prev)}
        mobileActionsButtonRef={mobileActionsButtonRef}
        onClosePanel={closeArtifact}
      />

      {isMobileActionsOpen && (
        <ArtifactOverflowModal
          ref={mobileActionsDialogRef}
          activeArtifact={activeArtifact}
          canAskAiEdit={canAskAiEdit}
          isEditableArtifact={isEditableArtifact}
          isEditing={isEditing}
          activeVersion={activeVersion}
          versionsCount={versions.length}
          latestVersionNumber={versions[0]?.versionNumber}
          canShareArtifact={canShareArtifact}
          sharePointer={sharePointer}
          isSavingToLibrary={isSavingToLibrary}
          viewMode={viewMode}
          isRunnablePreviewArtifact={isRunnablePreviewArtifact}
          isWrapped={isWrapped}
          canExportPdf={canExportPdf}
          isCopied={isCopied}
          isMultiFileApp={isMultiFileApp}
          isOverlayViewport={isOverlayViewport}
          isMaximized={isMaximized}
          onClose={() => setIsMobileActionsOpen(false)}
          onAskWesAIInChat={handleAskWesAIInChat}
          onToggleEdit={handleToggleEdit}
          onStartRename={handleStartRename}
          onOpenVersions={() => {
            setIsMobileActionsOpen(false);
            setIsShareOpen(false);
            setIsVersionsOpen(true);
          }}
          onOpenPublishModal={() => {
            setIsMobileActionsOpen(false);
            setIsVersionsOpen(false);
            setIsShareOpen(false);
            setIsPublishModalOpen(true);
          }}
          onOpenShare={() => {
            setIsMobileActionsOpen(false);
            setIsVersionsOpen(false);
            setIsShareOpen(true);
          }}
          onOpenSaveModal={handleOpenSaveModal}
          onReloadPreview={handleReloadPreview}
          onToggleWrap={() => setIsWrapped((prev) => !prev)}
          onExportPdf={handleExportPdf}
          onCopy={handleCopy}
          onDownload={handleDownload}
          onToggleMaximize={() => setIsMaximized((prev) => !prev)}
        />
      )}

      {/* Save Version Bar (visible while editing any editable artifact) */}
      {isEditableArtifact && isEditing && (
        <ArtifactVersionBar
          versionNote={versionNote}
          isDirty={isDirty}
          isPreviewable={isPreviewable}
          isSavingVersion={isSavingVersion}
          hasUnsavedVersionChanges={hasUnsavedVersionChanges}
          onVersionNoteChange={setVersionNote}
          onPreviewDraft={() => {
            updateActiveArtifactContent(draftContent);
            setViewMode('preview');
            bumpRefreshKey();
          }}
          onSaveVersion={handleSaveVersion}
          onOpenSaveModal={handleOpenSaveModal}
        />
      )}

      {/* Body */}
      <div className="flex-1 min-h-0 overflow-hidden bg-white dark:bg-[#0d0d0d] relative">
        {canShareArtifact && isShareOpen && (
          <ArtifactShareDrawer
            sharePointer={sharePointer}
            shareUrl={shareUrl}
            shareCopied={shareCopied}
            isPublishingShare={isPublishingShare}
            onClose={() => setIsShareOpen(false)}
            onCopyShareUrl={handleCopyShareUrl}
            onPublishShare={handlePublishShare}
            onRequestRevokeShare={handleRequestRevokeShare}
          />
        )}

        {isEditableArtifact && isVersionsOpen && (
          <ArtifactVersionsDrawer
            versions={versions}
            activeVersionId={activeVersion?.id ?? null}
            onClose={() => setIsVersionsOpen(false)}
            onRestoreVersion={handleRestoreVersion}
            onRequestDeleteVersion={handleRequestDeleteVersion}
          />
        )}

        {activeArtifact.kind === 'pdf' ? (
          pdfBlobUrl ? (
            <iframe
              src={pdfBlobUrl}
              title={activeArtifact.title}
              className="w-full h-full border-0 bg-zinc-100 dark:bg-zinc-900"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-sm text-zinc-500">
              Loading PDF preview...
            </div>
          )
        ) : viewMode === 'diff' && effectiveDiffBaseline ? (
          <ArtifactDiffView
            originalContent={effectiveDiffBaseline.content}
            modifiedContent={isEditing ? draftContent : activeArtifact.content}
            originalLabel={effectiveDiffBaseline.label}
            modifiedLabel={isEditing ? 'Draft' : 'Current'}
            onRestoreOriginal={handleRevertDiff}
            language={activeArtifact.language || 'text'}
            versionOptions={diffVersionOptions}
            selectedVersionId={effectiveDiffBaseline.id}
            onSelectVersionId={setSelectedDiffVersionId}
          />
        ) : viewMode === 'preview' && isRunnablePreviewArtifact ? (
          <div className="w-full h-full flex flex-col overflow-hidden">
            <PreviewViewportBar
              viewportMode={previewViewport}
              onChangeViewportMode={setPreviewViewport}
              onReload={!isFullHeader ? handleReloadPreview : undefined}
            />
            <div className="flex-1 min-h-0">
              <ArtifactPreview
                key={refreshKey}
                code={isEditing ? draftContent : activeArtifact.content}
                language={activeArtifact.kind === 'svg' ? 'svg' : activeArtifact.language}
                fileName={activeArtifact.fileName}
                viewportMode={previewViewport}
                storageKey={artifactKey}
                userId={userId}
                onStorageChange={setHasSavedAppData}
                fullHeight
                onLogEntry={handleConsoleLogEntry}
              />
            </div>

            <ArtifactRuntimeConsole
              consoleLogs={consoleLogs}
              errorCount={errorCount}
              isConsoleOpen={isConsoleOpen}
              isShortViewport={isShortViewport}
              repairStatus={repairStatus}
              repairAttemptCount={repairAttemptCount}
              repairNote={repairNote}
              autoRepairEnabled={autoRepairEnabled}
              hasSavedAppData={hasSavedAppData}
              onToggleConsole={() => setIsConsoleOpen((prev) => !prev)}
              onToggleAutoRepair={() => setAutoRepairEnabled((prev) => !prev)}
              onResetAppData={handleResetAppData}
              onFixWithWesAI={handleFixWithWesAI}
              onClearConsoleLogs={clearConsoleLogs}
            />
          </div>
        ) : viewMode === 'preview' && activeArtifact.kind === 'csv' ? (
          <ArtifactCsvPreview csvHeaders={csvHeaders} csvBody={csvBody} />
        ) : viewMode === 'preview' && activeArtifact.kind === 'markdown' ? (
          <ArtifactMarkdownPreview
            content={activeArtifact.content}
            markdownContainerRef={markdownContainerRef}
          />
        ) : (
          <ArtifactCodeView
            isEditing={isEditing}
            isEditableArtifact={isEditableArtifact}
            viewMode={viewMode}
            showManifestTabs={showManifestTabs}
            parsedManifest={parsedManifest}
            resolvedManifestPath={resolvedManifestPath}
            isManifestArtifact={isManifestArtifact}
            activeManifestFile={activeManifestFile}
            activeCodeContent={activeCodeContent}
            activeCodeLanguage={activeCodeLanguage}
            isWrapped={isWrapped}
            editorRef={editorRef}
            codeRef={codeRef}
            onSelectManifestPath={setActiveManifestPath}
            onActiveCodeChange={handleActiveCodeChange}
            onAddManifestFile={handleAddManifestFile}
            onRenameManifestFile={handleRenameManifestFile}
            onDeleteManifestFile={handleDeleteManifestFile}
            onSetManifestEntry={handleSetManifestEntry}
          />
        )}
      </div>

      {isEditableArtifact && activeArtifact.kind !== 'pdf' && (
        <>
          <ArtifactSaveModal
            isOpen={isSaveModalOpen}
            onClose={() => setIsSaveModalOpen(false)}
            initialFileName={activeArtifact.fileName}
            initialTitle={activeArtifact.title}
            kind={activeArtifact.kind}
            language={activeArtifact.language || 'text'}
            initialVersionNote={versionNote}
            projects={projects}
            initialProjectId={
              activeArtifact.projectId ??
              (activeArtifact.privateArtifactId ? null : currentProjectId)
            }
            isSaving={isSavingToLibrary}
            isUpdatingPrivate={Boolean(activeArtifact.privateArtifactId)}
            onConfirmSave={handleConfirmSaveToLibrary}
          />
          <PublishTemplateModal
            isOpen={isPublishModalOpen}
            onClose={() => setIsPublishModalOpen(false)}
            userId={userId}
            initialTitle={activeArtifact.title}
            initialFileName={activeArtifact.fileName}
            kind={activeArtifact.kind}
            language={activeArtifact.language || 'text'}
            content={isEditing ? draftContent : activeArtifact.content}
            sourcePrivateArtifactId={activeArtifact.privateArtifactId}
            linkedTemplate={linkedTemplate}
            onPublished={(tpl) => {
              if (activeArtifact.privateArtifactId) {
                updateActiveArtifactMeta({ publishedTemplateId: tpl.id });
              }
              addToast(
                tpl.visibility === 'public'
                  ? `Published "${tpl.title}" to Community & My Templates`
                  : `Saved "${tpl.title}" to My Templates`,
                'success',
                onTemplatePublished
                  ? {
                      duration: 6000,
                      action: {
                        label: 'View Templates',
                        onClick: onTemplatePublished,
                      },
                    }
                  : undefined
              );
            }}
            onLinkedTemplateUpdated={(updated) => {
              if (activeArtifact.privateArtifactId) {
                updateActiveArtifactMeta({ publishedTemplateId: updated.id });
              }
              addToast(
                `Updated linked template "${updated.title}"`,
                'success',
                onTemplatePublished
                  ? {
                      duration: 6000,
                      action: {
                        label: 'View Templates',
                        onClick: onTemplatePublished,
                      },
                    }
                  : undefined
              );
            }}
          />
        </>
      )}
    </aside>
  );
};

export default ArtifactPanel;