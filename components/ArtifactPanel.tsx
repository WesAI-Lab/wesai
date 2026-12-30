import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import clsx from 'clsx';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  X,
  Copy,
  Check,
  Download,
  RotateCw,
  Maximize2,
  Minimize2,
  WrapText,
  Eye,
  Code2,
  FileCode,
  FileSpreadsheet,
  FileText,
  Globe,
  Shapes,
  Printer,
  Pencil,
  Save,
  History,
  RotateCcw,
  Trash2,
  Share2,
  ExternalLink,
  Link2Off,
  Sparkles,
  GitCompareArrows,
  MoreHorizontal,
  Terminal,
  ChevronUp,
  ChevronDown,
  AlertCircle,
  LayoutTemplate,
} from 'lucide-react';
import { useArtifact, type ArtifactItem } from '../contexts/ArtifactContext';
import { useToast } from '../contexts/ToastContext';
import { useConfirm, useIsConfirmOpen } from '../contexts/ConfirmationContext';
import ArtifactPreview from './ArtifactPreview';
import ArtifactDiffView from './ArtifactDiffView';
import ArtifactSaveModal from './ArtifactSaveModal';
import PublishTemplateModal from './PublishTemplateModal';
import Tooltip from './Tooltip';
import { useClipboard } from '../hooks/useClipboard';
import {
  COMMON_ARTIFACT_EXTENSIONS,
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
import {
  computeArtifactKey,
  deleteArtifactVersion,
  getCachedArtifactVersions,
  getNextVersionNumber,
  loadArtifactVersions,
  saveArtifactVersion,
  type ArtifactVersion,
} from '../services/artifactVersionService';
import { hasVersionContentChanged } from '../utils/artifactVersionUtils';
import {
  getCachedSharePointer,
  publishSharedArtifact,
  revokeSharedArtifact,
  type CachedSharePointer,
} from '../services/sharedArtifactService';
import { buildShareUrl, isShareableArtifactKind } from '../utils/sharedArtifactUtils';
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
  isManifestLanguageOrName,
  parseArtifactManifest,
  serializeArtifactManifest,
  updateManifestFileContent,
} from '../utils/artifactManifestUtils';
import {
  clearArtifactStorage,
  hasArtifactStorageData,
} from '../utils/artifactStorageBridge';
import {
  computeRepairErrorSignature,
  MAX_AUTO_REPAIR_ATTEMPTS,
} from '../utils/artifactRepairUtils';
import { repairArtifactWithAI } from '../services/geminiService';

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
}

const ArtifactPanel: React.FC<ArtifactPanelProps> = ({
  userId,
  reservedSidebarWidth = 0,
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
  const [versionNote, setVersionNote] = useState('');
  const [versions, setVersions] = useState<ArtifactVersion[]>([]);
  const [activeVersionId, setActiveVersionId] = useState<string | null>(null);
  const [isVersionsOpen, setIsVersionsOpen] = useState(false);
  const [isSavingVersion, setIsSavingVersion] = useState(false);
  const [isShareOpen, setIsShareOpen] = useState(false);
  const [sharePointer, setSharePointer] = useState<CachedSharePointer | null>(null);
  const [isPublishingShare, setIsPublishingShare] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [isWrapped, setIsWrapped] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);
  const [panelWidth, setPanelWidth] = useState<number>(() => {
    if (typeof window === 'undefined') return 560;
    return clampArtifactSplitWidth(window.innerWidth, undefined, reservedSidebarWidth);
  });
  const [isResizing, setIsResizing] = useState(false);
  const [pdfBlobUrl, setPdfBlobUrl] = useState<string | null>(null);
  const [isConsoleOpen, setIsConsoleOpen] = useState(false);
  const renameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setIsConsoleOpen(false);
  }, [activeArtifact?.id]);

  const handleConsoleLogEntry = useCallback(
    (entry: { level: 'log' | 'warn' | 'error'; message: string; timestamp: number }) => {
      pushConsoleLog(entry);
      if (entry.level === 'error') {
        setIsConsoleOpen(true);
      }
    },
    [pushConsoleLog]
  );

  const [hasSavedAppData, setHasSavedAppData] = useState(false);
  const [autoRepairEnabled, setAutoRepairEnabled] = useState(true);
  const [repairStatus, setRepairStatus] = useState<'idle' | 'repairing' | 'repaired' | 'failed'>('idle');
  const [repairAttemptCount, setRepairAttemptCount] = useState(0);
  const [repairNote, setRepairNote] = useState<string | null>(null);
  const repairAttemptsRef = useRef(0);
  const attemptedErrorSigsRef = useRef<Set<string>>(new Set());
  const repairAbortRef = useRef<AbortController | null>(null);

  const errorCount = useMemo(() => consoleLogs.filter((l) => l.level === 'error').length, [consoleLogs]);

  const handleReloadPreview = useCallback(() => {
    repairAbortRef.current?.abort();
    repairAbortRef.current = null;
    repairAttemptsRef.current = 0;
    attemptedErrorSigsRef.current.clear();
    setRepairStatus('idle');
    setRepairAttemptCount(0);
    setRepairNote(null);
    clearConsoleLogs();
    setIsConsoleOpen(false);
    bumpRefreshKey();
  }, [clearConsoleLogs, bumpRefreshKey]);

  const [isMobileActionsOpen, setIsMobileActionsOpen] = useState(false);
  const mobileActionsButtonRef = useRef<HTMLButtonElement>(null);
  const mobileActionsDialogRef = useRef<HTMLDivElement>(null);

  const codeRef = useRef<HTMLElement>(null);
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const originalContentRef = useRef<string>('');
  const markdownContainerRef = useRef<HTMLDivElement>(null);
  const hydratedArtifactKeyRef = useRef<string | null>(null);
  const panelRef = useRef<HTMLElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);
  const isOverlayViewport = useIsArtifactOverlay(reservedSidebarWidth);
  const isShortViewport = useIsShortViewport();
  const isVisible = Boolean(activeArtifact && isPanelOpen);
  const isModalOverlay = isVisible && (isOverlayViewport || isMaximized);
  const [measuredPanelWidth, setMeasuredPanelWidth] = useState<number>(() => panelWidth);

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

  // Remember the triggering element when opening on desktop and restore focus on close (KB-019)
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
  }, [activeArtifact?.artifactKey, activeArtifact?.id, activeArtifact?.sessionId, activeArtifact?.fileName, activeArtifact?.title, activeArtifact?.messageId]);

  const latestSavedContent = useMemo(() => {
    if (versions.length > 0) return versions[0].content;
    return originalContentRef.current || activeArtifact?.content || '';
  }, [versions, activeArtifact?.content]);

  const currentEditableContent = isEditing ? draftContent : (activeArtifact?.content ?? '');
  const hasUnsavedChanges = hasVersionContentChanged(
    currentEditableContent,
    originalContentRef.current || activeArtifact?.content || ''
  );
  const hasUnsavedVersionChanges =
    isEditableArtifact && hasVersionContentChanged(currentEditableContent, latestSavedContent);
  const isDirty = isEditing && (hasUnsavedVersionChanges || hasUnsavedChanges);

  const activeVersion = useMemo(
    () => versions.find((v) => v.id === activeVersionId) || null,
    [versions, activeVersionId]
  );

  const [activeManifestPath, setActiveManifestPath] = useState<string | null>(null);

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

  const [selectedDiffVersionId, setSelectedDiffVersionId] = useState<string | null>(null);

  useEffect(() => {
    setSelectedDiffVersionId(null);
  }, [activeArtifact?.id, diffBaseline?.content]);

  const diffVersionOptions = useMemo(() => {
    if (!activeArtifact || activeArtifact.kind === 'pdf') return [];
    const current = isEditing ? draftContent : activeArtifact.content;
    const options: Array<{ id: string; label: string; content: string }> = [];

    if (isEditing && hasVersionContentChanged(draftContent, latestSavedContent)) {
      options.push({
        id: '__latest_saved__',
        label: versions.length > 0 ? `v${versions[0].versionNumber} (saved)` : 'Saved',
        content: latestSavedContent,
      });
    }

    if (diffBaseline && hasVersionContentChanged(current, diffBaseline.content)) {
      const matchesVersion = versions.some(
        (v) => !hasVersionContentChanged(v.content, diffBaseline.content)
      );
      if (!matchesVersion) {
        options.push({
          id: '__diff_baseline__',
          label: diffBaseline.label,
          content: diffBaseline.content,
        });
      }
    }

    if (isEditableArtifact && versions.length > 0) {
      for (const ver of versions) {
        // When not editing, skip the currently active version if identical to displayed content
        if (!isEditing && activeVersionId === ver.id && !hasVersionContentChanged(current, ver.content)) {
          continue;
        }
        options.push({
          id: ver.id,
          label: ver.label ? `v${ver.versionNumber} · ${ver.label}` : `v${ver.versionNumber}`,
          content: ver.content,
        });
      }
    }

    return options;
  }, [
    activeArtifact,
    isEditing,
    draftContent,
    latestSavedContent,
    diffBaseline,
    isEditableArtifact,
    versions,
    activeVersionId,
  ]);

  const effectiveDiffBaseline = useMemo(() => {
    if (diffVersionOptions.length === 0) return null;
    if (selectedDiffVersionId) {
      const picked = diffVersionOptions.find((opt) => opt.id === selectedDiffVersionId);
      if (picked) return picked;
    }
    return diffVersionOptions[0];
  }, [diffVersionOptions, selectedDiffVersionId]);

  const canShowDiff = Boolean(effectiveDiffBaseline);

  // Sync draftContent when activeArtifact updates externally (e.g. from chat auto-sync)
  useEffect(() => {
    if (activeArtifact && !isEditing) {
      setDraftContent(activeArtifact.content);
    }
  }, [activeArtifact?.content, isEditing]);

  // Refresh local version badge list whenever a chat update sets a new diff baseline
  useEffect(() => {
    if (!activeArtifact || !isEditableArtifact || !artifactKey || !diffBaseline) return;
    const cached = getCachedArtifactVersions(userId, artifactKey);
    if (cached.length > 0) {
      setVersions(cached);
      setActiveVersionId(cached[0].id);
    }
  }, [activeArtifact, isEditableArtifact, artifactKey, diffBaseline, userId]);

  // Leave diff view if no comparison baseline remains
  useEffect(() => {
    if (viewMode === 'diff' && !effectiveDiffBaseline) {
      setViewMode(isPreviewable ? 'preview' : 'code');
    }
  }, [viewMode, effectiveDiffBaseline, isPreviewable]);

  // Reset view mode & load saved versions when opening a new artifact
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
    setDraftContent(activeArtifact.content);
    originalContentRef.current = activeArtifact.content;
    repairAbortRef.current?.abort();
    repairAbortRef.current = null;
    repairAttemptsRef.current = 0;
    attemptedErrorSigsRef.current.clear();
    setRepairStatus('idle');
    setRepairAttemptCount(0);
    setRepairNote(null);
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
    } else if (activeArtifact.kind === 'code' && !isScriptRunnableLanguage(activeArtifact.language, activeArtifact.fileName)) {
      setViewMode('code');
    } else if (activeArtifact.kind === 'pdf') {
      setViewMode('preview');
    } else if (activeArtifact.kind === 'code') {
      setViewMode(activeArtifact.initialView || 'code');
    } else {
      setViewMode(activeArtifact.initialView || 'preview');
    }
    bumpRefreshKey();
  }, [activeArtifact?.id, activeArtifact?.initialView, activeArtifact?.initialEdit, activeArtifact?.kind, bumpRefreshKey]);

  const canShareArtifact = Boolean(activeArtifact && isShareableArtifactKind(activeArtifact.kind));

  useEffect(() => {
    if (!activeArtifact || !artifactKey || !canShareArtifact) {
      setSharePointer(null);
      return;
    }
    setSharePointer(getCachedSharePointer(userId, artifactKey));
  }, [activeArtifact?.id, artifactKey, canShareArtifact, userId]);

  const shareUrl = useMemo(() => {
    if (!sharePointer || typeof window === 'undefined') return '';
    try {
      return buildShareUrl(window.location.origin, sharePointer.shareId);
    } catch {
      return '';
    }
  }, [sharePointer]);

  const handlePublishShare = useCallback(async () => {
    if (!activeArtifact || !artifactKey || !canShareArtifact || isPublishingShare) return;
    setIsPublishingShare(true);
    try {
      const contentToShare = isEditing ? draftContent : activeArtifact.content;
      const published = await publishSharedArtifact({
        userId,
        artifactKey,
        existingShareId: sharePointer?.shareId || null,
        title: activeArtifact.title,
        kind: activeArtifact.kind,
        language: activeArtifact.language,
        fileName: activeArtifact.fileName ?? undefined,
        content: contentToShare,
      });
      setSharePointer({ shareId: published.id, updatedAt: published.updatedAt });
      const url = buildShareUrl(window.location.origin, published.id);
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url).catch(() => {});
        setShareCopied(true);
        setTimeout(() => setShareCopied(false), 2000);
      }
      addToast(
        sharePointer ? 'Shared snapshot updated & link copied.' : 'Shareable read-only link created & copied.',
        'success'
      );
    } catch (err: any) {
      addToast(err?.message || 'Could not publish share link.', 'error');
    } finally {
      setIsPublishingShare(false);
    }
  }, [
    activeArtifact,
    artifactKey,
    canShareArtifact,
    isPublishingShare,
    isEditing,
    draftContent,
    userId,
    sharePointer,
    addToast,
  ]);

  const handleCopyShareUrl = useCallback(async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 2000);
      addToast('Share link copied to clipboard.', 'success');
    } catch {
      addToast('Could not copy link automatically.', 'error');
    }
  }, [shareUrl, addToast]);

  const handleRequestRevokeShare = useCallback(() => {
    if (!sharePointer || !artifactKey) return;
    const targetPointer = sharePointer;
    const targetKey = artifactKey;
    void confirm({
      title: 'Revoke shared link?',
      message: 'Anyone using this link will no longer be able to view the artifact snapshot.',
      confirmLabel: 'Revoke Link',
      variant: 'danger',
      onConfirm: async () => {
        try {
          await revokeSharedArtifact(userId, targetKey, targetPointer.shareId);
          setSharePointer(null);
          setIsShareOpen(false);
          addToast('Share link revoked.', 'info');
        } catch (err: any) {
          addToast(err?.message || 'Could not revoke share link.', 'error');
          throw err;
        }
      },
    });
  }, [sharePointer, artifactKey, confirm, userId, addToast]);

  // Hydrate saved artifact versions for all editable kinds from local cache + Firestore
  useEffect(() => {
    if (!activeArtifact || !isEditableArtifact || !artifactKey) {
      setVersions([]);
      setActiveVersionId(null);
      hydratedArtifactKeyRef.current = null;
      return;
    }

    if (hydratedArtifactKeyRef.current === artifactKey) return;
    hydratedArtifactKeyRef.current = artifactKey;

    const cached = getCachedArtifactVersions(userId, artifactKey);
    if (cached.length > 0) {
      setVersions(cached);
      const latest = cached[0];
      setActiveVersionId(latest.id);
      setDraftContent(latest.content);
      updateActiveArtifactContent(latest.content);
    } else {
      setVersions([]);
      setActiveVersionId(null);
    }

    let cancelled = false;
    loadArtifactVersions(userId, artifactKey).then((remote) => {
      if (cancelled) return;
      setVersions(remote);
      if (remote.length > 0) {
        const latest = remote[0];
        setActiveVersionId(latest.id);
        setDraftContent(latest.content);
        updateActiveArtifactContent(latest.content);
        bumpRefreshKey();
      }
    }).catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [activeArtifact?.id, artifactKey, isEditableArtifact, userId, updateActiveArtifactContent, bumpRefreshKey]);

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

  const handleSaveVersion = useCallback(async () => {
    if (!activeArtifact || !isEditableArtifact || !artifactKey || isSavingVersion) return;
    const nextContent = isEditing ? draftContent : activeArtifact.content;
    const baseline = versions.length > 0 ? versions[0].content : (originalContentRef.current || activeArtifact.content);
    if (!hasVersionContentChanged(nextContent, baseline)) {
      addToast('No changes to save', 'info');
      return;
    }

    setIsSavingVersion(true);
    try {
      let currentVersions = [...versions];
      // Snapshot the original content as v1 before saving the first edit
      if (currentVersions.length === 0) {
        const original = await saveArtifactVersion({
          userId,
          artifactKey,
          title: activeArtifact.fileName || activeArtifact.title,
          language: activeArtifact.language || activeArtifact.kind,
          content: originalContentRef.current || activeArtifact.content,
          label: 'Original',
          versionNumber: 1,
        });
        currentVersions = [original];
      }

      const nextNum = getNextVersionNumber(currentVersions);
      const saved = await saveArtifactVersion({
        userId,
        artifactKey,
        title: activeArtifact.fileName || activeArtifact.title,
        language: activeArtifact.language || activeArtifact.kind,
        content: nextContent,
        label: versionNote.trim() || `Saved edit v${nextNum}`,
        versionNumber: nextNum,
      });

      const updatedList = [saved, ...currentVersions].sort((a, b) => b.versionNumber - a.versionNumber);
      setVersions(updatedList);
      setActiveVersionId(saved.id);
      updateActiveArtifactContent(saved.content);
      setDraftContent(saved.content);
      setVersionNote('');
      bumpRefreshKey();
      addToast(`Saved version v${saved.versionNumber}`, 'success');
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Failed to save version', 'error');
    } finally {
      setIsSavingVersion(false);
    }
  }, [activeArtifact, isEditableArtifact, artifactKey, isSavingVersion, isEditing, draftContent, versions, userId, versionNote, updateActiveArtifactContent, bumpRefreshKey, addToast]);

  const handleRestoreVersion = useCallback((ver: ArtifactVersion) => {
    setActiveVersionId(ver.id);
    setDraftContent(ver.content);
    updateActiveArtifactContent(ver.content);
    bumpRefreshKey();
    setIsVersionsOpen(false);
    addToast(`Restored v${ver.versionNumber}${ver.label ? ` · ${ver.label}` : ''}`, 'info');
  }, [updateActiveArtifactContent, bumpRefreshKey, addToast]);

  const handleRequestDeleteVersion = useCallback((ver: ArtifactVersion) => {
    if (!artifactKey) return;
    const targetKey = artifactKey;
    void confirm({
      title: `Delete Version v${ver.versionNumber}?`,
      message: 'This saved snapshot will be permanently removed from your version history.',
      confirmLabel: 'Delete Version',
      variant: 'danger',
      onConfirm: async () => {
        try {
          await deleteArtifactVersion(userId, targetKey, ver.id);
          setVersions((prev) => prev.filter((v) => v.id !== ver.id));
          if (activeVersionId === ver.id) {
            const remaining = versions.filter((v) => v.id !== ver.id);
            setActiveVersionId(remaining[0]?.id ?? null);
          }
          addToast(`Deleted v${ver.versionNumber}`, 'success');
        } catch (err) {
          addToast('Failed to delete version', 'error');
          throw err;
        }
      },
    });
  }, [artifactKey, confirm, userId, activeVersionId, versions, addToast]);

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
  }, [activeArtifact, isEditableArtifact, isEditing]);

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

  const handleConfirmInlineRename = useCallback((e?: React.FormEvent) => {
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
  }, [activeArtifact, renameBaseName, renameExt, updateActiveArtifactMeta, addToast]);

  const handleOpenSaveModal = useCallback(() => {
    if (!activeArtifact || !isEditableArtifact || isSavingToLibrary) return;
    setIsVersionsOpen(false);
    setIsShareOpen(false);
    setIsMobileActionsOpen(false);
    setIsSaveModalOpen(true);
  }, [activeArtifact, isEditableArtifact, isSavingToLibrary]);

  const handleConfirmSaveToLibrary = useCallback(async (info: ResolvedArtifactFileInfo, note: string) => {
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
        });
      }
      originalContentRef.current = contentToSave;
      updateActiveArtifactMeta({
        title: info.title,
        fileName: info.fileName,
        language: info.language,
        kind: info.kind,
        content: contentToSave,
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
      addToast(`Saved "${info.fileName}" to Library`, 'success');
    } catch (err: any) {
      addToast(err?.message || 'Failed to save artifact to library', 'error');
    } finally {
      setIsSavingToLibrary(false);
    }
  }, [
    activeArtifact,
    isEditableArtifact,
    isSavingToLibrary,
    isEditing,
    draftContent,
    onSaveToLibrary,
    updateActiveArtifactMeta,
    artifactKey,
    userId,
    bumpRefreshKey,
    addToast,
  ]);

  const handleAskWesAIInChat = useCallback(() => {
    if (!activeArtifact || !canAskAiEdit) return;
    setIsVersionsOpen(false);
    setIsShareOpen(false);
    setIsMobileActionsOpen(false);
    setArtifactContextEnabled(true);
    if (isMaximized) {
      setIsMaximized(false);
    }
    if (isOverlayViewport) {
      minimizeArtifact();
    }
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

  const handleResetAppData = useCallback(() => {
    if (!artifactKey) return;
    clearArtifactStorage(artifactKey);
    setHasSavedAppData(false);
    bumpRefreshKey();
    addToast('Cleared saved app data for this artifact', 'info');
  }, [artifactKey, bumpRefreshKey, addToast]);

  useEffect(() => {
    setHasSavedAppData(hasArtifactStorageData(artifactKey));
  }, [artifactKey, refreshKey]);

  // Abort any in-flight repair when unmounting or turning auto-repair off
  useEffect(() => {
    if (!autoRepairEnabled && repairAbortRef.current) {
      repairAbortRef.current.abort();
      repairAbortRef.current = null;
      setRepairStatus('idle');
    }
  }, [autoRepairEnabled]);

  useEffect(() => {
    return () => {
      repairAbortRef.current?.abort();
      repairAbortRef.current = null;
    };
  }, []);

  // Automatic self-repair loop: catches compile/runtime errors, patches with AI (max 2 retries), and reloads
  useEffect(() => {
    if (
      !activeArtifact ||
      !isRunnablePreviewArtifact ||
      viewMode !== 'preview' ||
      !autoRepairEnabled ||
      isEditing ||
      repairStatus === 'repairing'
    ) {
      return;
    }

    const errors = consoleLogs.filter((l) => l.level === 'error').map((l) => l.message);
    if (errors.length === 0) return;

    const currentCode = activeArtifact.content;
    const sig = computeRepairErrorSignature(currentCode, errors);
    if (attemptedErrorSigsRef.current.has(sig)) return;
    if (repairAttemptsRef.current >= MAX_AUTO_REPAIR_ATTEMPTS) {
      setRepairStatus('failed');
      setRepairNote('Max auto-repair attempts reached.');
      return;
    }

    const timer = window.setTimeout(() => {
      if (attemptedErrorSigsRef.current.has(sig)) return;
      if (repairAttemptsRef.current >= MAX_AUTO_REPAIR_ATTEMPTS) return;

      attemptedErrorSigsRef.current.add(sig);
      const nextAttempt = repairAttemptsRef.current + 1;
      repairAttemptsRef.current = nextAttempt;
      setRepairAttemptCount(nextAttempt);
      setRepairStatus('repairing');
      setRepairNote(null);

      const controller = new AbortController();
      repairAbortRef.current = controller;

      void repairArtifactWithAI({
        code: currentCode,
        language: activeArtifact.kind === 'svg' ? 'svg' : activeArtifact.language,
        fileName: activeArtifact.fileName,
        errors,
        attempt: nextAttempt,
        signal: controller.signal,
      })
        .then((result) => {
          if (controller.signal.aborted) return;
          setDiffBaseline({
            content: currentCode,
            label: `Before auto-repair (${nextAttempt}/${MAX_AUTO_REPAIR_ATTEMPTS})`,
          });
          updateActiveArtifactContent(result.content);
          setDraftContent(result.content);
          clearConsoleLogs();
          setIsConsoleOpen(false);
          setRepairStatus('repaired');
          setRepairNote(result.summary);
          bumpRefreshKey();
          addToast(`Auto-repaired (${nextAttempt}/${MAX_AUTO_REPAIR_ATTEMPTS}): ${result.summary}`, 'success');
        })
        .catch((err) => {
          if (controller.signal.aborted) return;
          const msg = err instanceof Error ? err.message : 'Auto-repair failed.';
          setRepairStatus('failed');
          setRepairNote(msg);
          setIsConsoleOpen(true);
        })
        .finally(() => {
          if (repairAbortRef.current === controller) {
            repairAbortRef.current = null;
          }
        });
    }, 650);

    return () => window.clearTimeout(timer);
  }, [
    activeArtifact,
    isRunnablePreviewArtifact,
    viewMode,
    autoRepairEnabled,
    isEditing,
    repairStatus,
    consoleLogs,
    setDiffBaseline,
    updateActiveArtifactContent,
    clearConsoleLogs,
    bumpRefreshKey,
    addToast,
  ]);

  const handleFixWithWesAI = useCallback(() => {
    if (!activeArtifact) return;
    const errors = consoleLogs.filter((l) => l.level === 'error');
    if (errors.length === 0) return;
    const label = activeArtifact.fileName || activeArtifact.title;
    const prompt = buildFixErrorChatPrompt(label, consoleLogs);
    setArtifactContextEnabled(true);
    if (isMaximized) {
      setIsMaximized(false);
    }
    if (isOverlayViewport) {
      minimizeArtifact();
    }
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
    if (matchedVersion) {
      setActiveVersionId(matchedVersion.id);
    }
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
    updateActiveArtifactContent,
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
  }, [closeArtifact, isMaximized, isMobileActionsOpen, isPublishModalOpen, isRenaming, isSaveModalOpen, isShareOpen, isVersionsOpen]);

  useDialogFocus(isModalOverlay && !isConfirmOpen && !isMobileActionsOpen && !isSaveModalOpen && !isPublishModalOpen, panelRef, handleDialogEscape);
  useDialogFocus(isMobileActionsOpen, mobileActionsDialogRef, () => setIsMobileActionsOpen(false), mobileActionsButtonRef);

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
  }, [activeArtifact, handleDialogEscape, isEditing, isEditableArtifact, isModalOverlay, isConfirmOpen, isSaveModalOpen, isPublishModalOpen, handleOpenSaveModal]);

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

    const handleMouseUp = () => {
      setIsResizing(false);
    };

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
      const bodyHtml = csvBody.length === 0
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
      const blob = new Blob([activeArtifact.content], { type: mimeType });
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
  }, [activeArtifact, pdfBlobUrl]);

  if (!activeArtifact || !isPanelOpen) return null;

  const KindIcon =
    activeArtifact.kind === 'html'
      ? Globe
      : activeArtifact.kind === 'svg'
        ? Shapes
        : activeArtifact.kind === 'csv'
          ? FileSpreadsheet
          : activeArtifact.kind === 'markdown' || activeArtifact.kind === 'pdf'
            ? FileText
            : FileCode;

  const kindColor =
    activeArtifact.kind === 'csv'
      ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
      : activeArtifact.kind === 'svg' || activeArtifact.kind === 'markdown'
        ? 'bg-cyan-500/10 text-cyan-600 dark:text-cyan-400'
        : activeArtifact.kind === 'pdf'
          ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
          : 'bg-zinc-200/70 dark:bg-white/10 text-zinc-700 dark:text-zinc-200';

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

      {/* Header */}
      <header
        className={clsx(
          'flex items-center justify-between gap-2 px-3 sm:px-4 border-b border-zinc-200 dark:border-white/10 bg-zinc-50/80 dark:bg-[#111111] shrink-0 select-none',
          isShortViewport ? 'min-h-[48px]' : 'min-h-[56px]'
        )}
      >
        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1">
          <div className={clsx('p-1.5 rounded-lg shrink-0', kindColor)}>
            <KindIcon size={16} />
          </div>
          {isRenaming && isEditableArtifact ? (
            <form onSubmit={handleConfirmInlineRename} className="flex flex-col min-w-0 flex-1 max-w-sm">
              <div className="flex items-center gap-1 min-w-0">
                <input
                  ref={renameInputRef}
                  type="text"
                  value={renameBaseName}
                  onChange={(e) => {
                    setRenameBaseName(e.target.value);
                    if (renameError) setRenameError(null);
                  }}
                  aria-label="Artifact base filename"
                  placeholder="filename"
                  maxLength={140}
                  className="min-w-0 flex-1 px-2 py-1 rounded-md border border-primary/50 bg-white dark:bg-[#0d0d0f] text-xs font-mono text-zinc-900 dark:text-zinc-100 focus:outline-none"
                />
                <span className="text-xs font-mono text-zinc-400 shrink-0">.</span>
                <input
                  type="text"
                  list="header-rename-ext-options"
                  value={renameExt}
                  onChange={(e) => {
                    setRenameExt(e.target.value.replace(/^\.+/, ''));
                    if (renameError) setRenameError(null);
                  }}
                  aria-label="Artifact file extension"
                  placeholder="ext"
                  maxLength={16}
                  className="w-16 shrink-0 px-1.5 py-1 rounded-md border border-primary/50 bg-white dark:bg-[#0d0d0f] text-xs font-mono text-zinc-900 dark:text-zinc-100 focus:outline-none"
                />
                <datalist id="header-rename-ext-options">
                  {COMMON_ARTIFACT_EXTENSIONS.map((item) => (
                    <option key={item.ext} value={item.ext} />
                  ))}
                </datalist>
                <button
                  type="submit"
                  aria-label="Apply rename"
                  className="p-1 rounded-md bg-accent-solid hover:opacity-90 shrink-0"
                >
                  <Check size={12} />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsRenaming(false);
                    setRenameError(null);
                  }}
                  aria-label="Cancel rename"
                  className="p-1 rounded-md text-zinc-500 hover:bg-zinc-200/70 dark:hover:bg-white/10 shrink-0"
                >
                  <X size={12} />
                </button>
              </div>
              {renameError && (
                <span className="text-[10px] text-red-500 mt-0.5 truncate" role="alert">
                  {renameError}
                </span>
              )}
            </form>
          ) : (
            <div className="min-w-0 group/rename">
              <div className="flex items-center gap-1 min-w-0">
                {isEditableArtifact ? (
                  <button
                    type="button"
                    onClick={handleStartRename}
                    title="Click to rename file & extension"
                    className="flex items-center gap-1 min-w-0 text-left rounded px-0.5 -mx-0.5 hover:bg-zinc-200/60 dark:hover:bg-white/10 transition-colors"
                  >
                    <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate leading-tight">
                      {activeArtifact.fileName || activeArtifact.title}
                    </h2>
                    <Pencil
                      size={11}
                      aria-hidden="true"
                      className="text-zinc-400 opacity-0 group-hover/rename:opacity-100 transition-opacity shrink-0"
                    />
                  </button>
                ) : (
                  <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate leading-tight">
                    {activeArtifact.title}
                  </h2>
                )}
              </div>
              <p className="text-[11px] text-zinc-600 dark:text-zinc-400 uppercase tracking-wider font-medium leading-tight truncate">
                {subtitleLabel}
              </p>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0 min-w-0">
          {/* View Mode Toggle (Preview | Code | Diff) — hidden during inline rename in compact mode */}
          {(isPreviewable || canShowDiff) && !(isCompactHeader && isRenaming) && (
            <div className="flex items-center bg-zinc-200/70 dark:bg-white/5 p-0.5 rounded-lg border border-zinc-200 dark:border-white/10 mr-0.5 shrink-0">
              {isPreviewable && (
                <Tooltip content={!isFullHeader ? 'Preview' : ''} side="bottom">
                  <button
                    type="button"
                    onClick={() => setViewMode('preview')}
                    aria-label="Preview mode"
                    aria-pressed={viewMode === 'preview'}
                    className={clsx(
                      'flex items-center justify-center gap-1 rounded-md text-[11px] font-semibold transition-all whitespace-nowrap',
                      isFullHeader
                        ? 'px-2.5 py-1'
                        : isCompactHeader
                          ? 'px-2 min-h-[34px] min-w-[34px]'
                          : 'px-2 py-1',
                      viewMode === 'preview'
                        ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm'
                        : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                    )}
                  >
                    <Eye size={isCompactHeader ? 14 : 12} aria-hidden="true" />
                    {isFullHeader && <span>Preview</span>}
                  </button>
                </Tooltip>
              )}
              <Tooltip content={!isFullHeader ? 'Code' : ''} side="bottom">
                <button
                  type="button"
                  onClick={() => setViewMode('code')}
                  aria-label="Code mode"
                  aria-pressed={viewMode === 'code'}
                  className={clsx(
                    'flex items-center justify-center gap-1 rounded-md text-[11px] font-semibold transition-all whitespace-nowrap',
                    isFullHeader
                      ? 'px-2.5 py-1'
                      : isCompactHeader
                        ? 'px-2 min-h-[34px] min-w-[34px]'
                        : 'px-2 py-1',
                    viewMode === 'code'
                      ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                  )}
                >
                  <Code2 size={isCompactHeader ? 14 : 12} aria-hidden="true" />
                  {isFullHeader && <span>Code</span>}
                </button>
              </Tooltip>
              {canShowDiff && (
                <Tooltip content={!isFullHeader ? 'Diff' : ''} side="bottom">
                  <button
                    type="button"
                    onClick={() => setViewMode('diff')}
                    aria-label="Compare changes diff"
                    aria-pressed={viewMode === 'diff'}
                    className={clsx(
                      'flex items-center justify-center gap-1 rounded-md text-[11px] font-semibold transition-all whitespace-nowrap',
                      isFullHeader
                        ? 'px-2.5 py-1'
                        : isCompactHeader
                          ? 'px-2 min-h-[34px] min-w-[34px]'
                          : 'px-2 py-1',
                      viewMode === 'diff'
                        ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm'
                        : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                    )}
                  >
                    <GitCompareArrows size={isCompactHeader ? 14 : 12} aria-hidden="true" />
                    {isFullHeader && <span>Diff</span>}
                  </button>
                </Tooltip>
              )}
            </div>
          )}

          {/* Primary Quick Actions (Balanced 500-779px & Full >=780px) */}
          {showQuickToolbarActions && (
            <div className="flex items-center gap-1 shrink-0 py-0.5">
              {isFullHeader && canAskAiEdit && (
                <Tooltip content="Ask WesAI in main chat (artifact attached)" side="bottom">
                  <button
                    type="button"
                    onClick={handleAskWesAIInChat}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/70 dark:hover:bg-white/10 whitespace-nowrap shrink-0"
                    aria-label="Ask WesAI in chat about this artifact"
                  >
                    <Sparkles size={12} />
                    <span>Ask WesAI</span>
                  </button>
                </Tooltip>
              )}

              {isEditableArtifact && (
                <Tooltip content={isEditing ? 'Exit Editor' : 'Edit Source'} side="bottom">
                  <button
                    type="button"
                    onClick={handleToggleEdit}
                    className={clsx(
                      'flex items-center justify-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors border whitespace-nowrap shrink-0',
                      isEditing
                        ? 'bg-primary/15 border-primary/30 text-accent-ink'
                        : 'border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-white/10'
                    )}
                    aria-label={isEditing ? 'Exit source editor' : 'Edit artifact source'}
                    aria-pressed={isEditing}
                  >
                    <Pencil size={12} />
                    {(isFullHeader || effectivePanelWidth >= 600) && (
                      <span>{isEditing ? 'Editing' : 'Edit'}</span>
                    )}
                  </button>
                </Tooltip>
              )}

              {isFullHeader && isEditableArtifact && (
                <Tooltip content="Version History" side="bottom">
                  <button
                    type="button"
                    onClick={() => {
                      setIsShareOpen(false);
                      setIsVersionsOpen((prev) => !prev);
                    }}
                    className={clsx(
                      'flex items-center justify-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors border tabular-nums whitespace-nowrap shrink-0',
                      isVersionsOpen
                        ? 'bg-zinc-900 dark:bg-white text-white dark:text-[#020202] border-transparent'
                        : 'border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-white/10'
                    )}
                    aria-label="Toggle version history"
                    aria-expanded={isVersionsOpen}
                  >
                    <History size={12} />
                    <span>{activeVersion ? `v${activeVersion.versionNumber}` : versions.length > 0 ? `v${versions[0].versionNumber}` : 'History'}</span>
                  </button>
                </Tooltip>
              )}

              {isFullHeader && isEditableArtifact && (
                <Tooltip content="Publish as Template" side="bottom">
                  <button
                    type="button"
                    onClick={() => {
                      setIsVersionsOpen(false);
                      setIsShareOpen(false);
                      setIsPublishModalOpen(true);
                    }}
                    className="flex items-center justify-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors border border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-white/10 whitespace-nowrap shrink-0"
                    aria-label="Publish artifact as template"
                  >
                    <LayoutTemplate size={12} />
                    <span className="hidden xl:inline">Template</span>
                  </button>
                </Tooltip>
              )}

              {isFullHeader && canShareArtifact && (
                <Tooltip content={sharePointer ? 'Manage Shared Link' : 'Share Read-Only Link'} side="bottom">
                  <button
                    type="button"
                    onClick={() => {
                      setIsVersionsOpen(false);
                      setIsShareOpen((prev) => !prev);
                    }}
                    className={clsx(
                      'flex items-center justify-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors border whitespace-nowrap shrink-0',
                      isShareOpen
                        ? 'bg-zinc-900 dark:bg-white text-white dark:text-[#020202] border-transparent'
                        : sharePointer
                        ? 'bg-primary/15 border-primary/30 text-accent-ink'
                        : 'border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-white/10'
                    )}
                    aria-label="Share artifact"
                    aria-expanded={isShareOpen}
                  >
                    <Share2 size={12} />
                    <span>{sharePointer ? 'Shared' : 'Share'}</span>
                  </button>
                </Tooltip>
              )}

              {/* Save to Library Button */}
              {isEditableArtifact && (
                <Tooltip content="Save to Library (rename, extension & version)" side="bottom">
                  <button
                    type="button"
                    onClick={handleOpenSaveModal}
                    disabled={isSavingToLibrary}
                    className={clsx(
                      'flex items-center justify-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors border whitespace-nowrap shrink-0',
                      hasUnsavedChanges
                        ? 'bg-primary/20 text-accent-ink border-primary/35 hover:bg-primary/30'
                        : 'border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-white/10'
                    )}
                    aria-label="Save artifact to library"
                  >
                    <Save size={12} />
                    {(isFullHeader || effectivePanelWidth >= 600) && (
                      <span>{isSavingToLibrary ? 'Saving…' : 'Save'}</span>
                    )}
                  </button>
                </Tooltip>
              )}

              {isFullHeader && viewMode === 'preview' && isRunnablePreviewArtifact && (
                <Tooltip content="Reload Preview" side="bottom">
                  <button
                    type="button"
                    onClick={handleReloadPreview}
                    className="p-1.5 flex items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors shrink-0"
                    aria-label="Reload preview"
                  >
                    <RotateCw size={15} />
                  </button>
                </Tooltip>
              )}

              {isFullHeader && viewMode === 'code' && !isEditing && activeArtifact.kind !== 'pdf' && (
                <Tooltip content={isWrapped ? 'Disable Wrapping' : 'Wrap Lines'} side="bottom">
                  <button
                    type="button"
                    onClick={() => setIsWrapped((prev) => !prev)}
                    className={clsx(
                      'p-1.5 flex items-center justify-center rounded-lg transition-colors shrink-0',
                      isWrapped
                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                        : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10'
                    )}
                    aria-label="Toggle line wrap"
                  >
                    <WrapText size={15} />
                  </button>
                </Tooltip>
              )}

              {isFullHeader && canExportPdf && (
                <Tooltip content="Save / Print as PDF" side="bottom">
                  <button
                    type="button"
                    onClick={handleExportPdf}
                    className="p-1.5 flex items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors shrink-0"
                    aria-label="Export as PDF"
                  >
                    <Printer size={15} />
                  </button>
                </Tooltip>
              )}

              {activeArtifact.kind !== 'pdf' && (
                <Tooltip content={isCopied ? 'Copied' : 'Copy'} side="bottom">
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="p-1.5 flex items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors shrink-0"
                    aria-label="Copy content"
                  >
                    {isCopied ? <Check size={15} className="text-emerald-500" /> : <Copy size={15} />}
                  </button>
                </Tooltip>
              )}

              <Tooltip content="Download" side="bottom">
                <button
                  type="button"
                  onClick={handleDownload}
                  className="p-1.5 flex items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors shrink-0"
                  aria-label="Download file"
                >
                  <Download size={15} />
                </button>
              </Tooltip>

              {!isOverlayViewport && (
                <Tooltip content={isMaximized ? 'Restore Split View' : 'Expand Panel'} side="bottom">
                  <button
                    type="button"
                    onClick={() => setIsMaximized((prev) => !prev)}
                    className="flex p-1.5 items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors shrink-0"
                    aria-label={isMaximized ? 'Restore panel size' : 'Maximize panel'}
                  >
                    {isMaximized ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
                  </button>
                </Tooltip>
              )}
            </div>
          )}

          {/* Compact Header 1-Tap Edit Button */}
          {isCompactHeader && isEditableArtifact && !isRenaming && (
            <Tooltip content={isEditing ? 'Exit Editor' : 'Edit Source'} side="bottom">
              <button
                type="button"
                onClick={handleToggleEdit}
                aria-label={isEditing ? 'Exit source editor' : 'Edit artifact source'}
                aria-pressed={isEditing}
                className={clsx(
                  'min-h-[38px] min-w-[38px] p-1.5 flex items-center justify-center rounded-lg border transition-colors shrink-0',
                  isEditing
                    ? 'bg-primary/15 border-primary/30 text-accent-ink'
                    : 'border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/70 dark:hover:bg-white/10'
                )}
              >
                <Pencil size={14} aria-hidden="true" />
              </button>
            </Tooltip>
          )}

          {/* Overflow Actions Trigger Button (compact overlay/narrow split OR balanced 500-779px split) */}
          {!isFullHeader && (
            <Tooltip content={isCompactHeader ? 'Artifact actions' : 'More actions'} side="bottom">
              <button
                ref={mobileActionsButtonRef}
                type="button"
                onClick={() => setIsMobileActionsOpen((prev) => !prev)}
                aria-label="More artifact actions"
                aria-haspopup="dialog"
                aria-expanded={isMobileActionsOpen}
                className={clsx(
                  'flex items-center justify-center rounded-lg border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors shrink-0',
                  isCompactHeader ? 'min-h-[38px] min-w-[38px] p-1.5' : 'p-1.5'
                )}
              >
                <MoreHorizontal size={15} aria-hidden="true" />
              </button>
            </Tooltip>
          )}

          <div className="w-px h-4 bg-zinc-200 dark:bg-white/10 mx-0.5 shrink-0" />

          {/* Close button (kept visible across all tiers) */}
          <Tooltip content="Close (Esc)" side="bottom">
            <button
              type="button"
              onClick={closeArtifact}
              className={clsx(
                'p-1.5 flex items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                isCompactHeader && 'min-h-[40px] min-w-[40px]'
              )}
              aria-label="Close preview panel"
            >
              <X size={16} />
            </button>
          </Tooltip>
        </div>
      </header>

      {/* Centered Artifact Actions Modal (Compact & Balanced Overflow) */}
      {isMobileActionsOpen && (
        <div
          ref={mobileActionsDialogRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-labelledby="mobile-artifact-actions-title"
          className="fixed inset-0 z-[95] flex items-center justify-center p-4 outline-none"
        >
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs transition-opacity"
            onClick={() => setIsMobileActionsOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-sm max-h-[88dvh] flex flex-col rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#141418] shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="shrink-0 flex items-center justify-between gap-3 px-4 py-3 border-b border-zinc-200 dark:border-white/10">
              <div className="min-w-0">
                <h3 id="mobile-artifact-actions-title" className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                  Artifact Actions
                </h3>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                  {activeArtifact.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsMobileActionsOpen(false)}
                aria-label="Close actions menu"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors"
              >
                <X size={16} />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-2 space-y-1 custom-scrollbar">
              {/* Ask WesAI in main chat */}
              {canAskAiEdit && (
                <button
                  type="button"
                  onClick={handleAskWesAIInChat}
                  className="w-full min-h-[44px] flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium text-left text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/5 active:bg-zinc-200 dark:active:bg-white/10 transition-colors"
                >
                  <div className="p-2 rounded-lg bg-primary/10 text-accent-ink shrink-0">
                    <Sparkles size={16} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-zinc-900 dark:text-white truncate">
                      Ask WesAI in Chat
                    </div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                      Focus main chat with this file and console attached
                    </div>
                  </div>
                </button>
              )}

              {/* Edit Source (All Editable Artifacts) */}
              {isEditableArtifact && (
                <button
                  type="button"
                  onClick={() => {
                    setIsMobileActionsOpen(false);
                    handleToggleEdit();
                  }}
                  className={clsx(
                    'w-full min-h-[44px] flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium text-left transition-colors',
                    isEditing
                      ? 'bg-primary/15 text-accent-ink font-semibold'
                      : 'text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/5 active:bg-zinc-200 dark:active:bg-white/10'
                  )}
                >
                  <div className="p-2 rounded-lg bg-zinc-100 dark:bg-white/5 text-zinc-600 dark:text-zinc-300 shrink-0">
                    <Pencil size={16} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-zinc-900 dark:text-white truncate">
                      {isEditing ? 'Exit Source Editor' : 'Edit Source'}
                    </div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                      Manually edit code or document content
                    </div>
                  </div>
                </button>
              )}

              {/* Rename File & Extension */}
              {isEditableArtifact && (
                <button
                  type="button"
                  onClick={() => {
                    setIsMobileActionsOpen(false);
                    handleStartRename();
                  }}
                  className="w-full min-h-[44px] flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium text-left text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/5 active:bg-zinc-200 dark:active:bg-white/10 transition-colors"
                >
                  <div className="p-2 rounded-lg bg-zinc-100 dark:bg-white/5 text-zinc-600 dark:text-zinc-300 shrink-0">
                    <FileCode size={16} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-zinc-900 dark:text-white truncate">
                      Rename File & Extension
                    </div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                      Change name or file type (.md, .py, .html, etc.)
                    </div>
                  </div>
                </button>
              )}

              {/* Version History (All Editable Artifacts) */}
              {isEditableArtifact && (
                <button
                  type="button"
                  onClick={() => {
                    setIsMobileActionsOpen(false);
                    setIsShareOpen(false);
                    setIsVersionsOpen(true);
                  }}
                  className="w-full min-h-[44px] flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium text-left text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/5 active:bg-zinc-200 dark:active:bg-white/10 transition-colors"
                >
                  <div className="p-2 rounded-lg bg-zinc-100 dark:bg-white/5 text-zinc-600 dark:text-zinc-300 shrink-0">
                    <History size={16} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-zinc-900 dark:text-white truncate">
                      Version History ({activeVersion ? `v${activeVersion.versionNumber}` : versions.length > 0 ? `v${versions[0].versionNumber}` : 'History'})
                    </div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                      Browse, diff, or restore saved snapshots
                    </div>
                  </div>
                </button>
              )}

              {/* Publish as Template */}
              {isEditableArtifact && (
                <button
                  type="button"
                  onClick={() => {
                    setIsMobileActionsOpen(false);
                    setIsVersionsOpen(false);
                    setIsShareOpen(false);
                    setIsPublishModalOpen(true);
                  }}
                  className="w-full min-h-[44px] flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium text-left text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/5 active:bg-zinc-200 dark:active:bg-white/10 transition-colors"
                >
                  <div className="p-2 rounded-lg bg-zinc-100 dark:bg-white/5 text-zinc-600 dark:text-zinc-300 shrink-0">
                    <LayoutTemplate size={16} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-zinc-900 dark:text-white truncate">
                      Publish as Template
                    </div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                      Save privately or share to Community gallery
                    </div>
                  </div>
                </button>
              )}

              {/* Share Read-Only Link */}
              {canShareArtifact && (
                <button
                  type="button"
                  onClick={() => {
                    setIsMobileActionsOpen(false);
                    setIsVersionsOpen(false);
                    setIsShareOpen(true);
                  }}
                  className="w-full min-h-[44px] flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium text-left text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/5 active:bg-zinc-200 dark:active:bg-white/10 transition-colors"
                >
                  <div className="p-2 rounded-lg bg-zinc-100 dark:bg-white/5 text-zinc-600 dark:text-zinc-300 shrink-0">
                    <Share2 size={16} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-zinc-900 dark:text-white truncate">
                      {sharePointer ? 'Manage Shared Link' : 'Share Read-Only Link'}
                    </div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                      Create a public snapshot link
                    </div>
                  </div>
                </button>
              )}

              {/* Save to Library on Mobile */}
              {isEditableArtifact && (
                <button
                  type="button"
                  onClick={handleOpenSaveModal}
                  disabled={isSavingToLibrary}
                  className="w-full min-h-[44px] flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium text-left text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/5 active:bg-zinc-200 dark:active:bg-white/10 transition-colors"
                >
                  <div className="p-2 rounded-lg bg-primary/10 text-accent-ink shrink-0">
                    <Save size={16} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-zinc-900 dark:text-white truncate">
                      {isSavingToLibrary ? 'Saving to Library…' : 'Save to Library'}
                    </div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                      Edit name, extension, and save version
                    </div>
                  </div>
                </button>
              )}

              {/* Reload Preview */}
              {viewMode === 'preview' && isRunnablePreviewArtifact && (
                <button
                  type="button"
                  onClick={() => {
                    setIsMobileActionsOpen(false);
                    handleReloadPreview();
                  }}
                  className="w-full min-h-[44px] flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium text-left text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/5 active:bg-zinc-200 dark:active:bg-white/10 transition-colors"
                >
                  <div className="p-2 rounded-lg bg-zinc-100 dark:bg-white/5 text-zinc-600 dark:text-zinc-300 shrink-0">
                    <RotateCw size={16} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-zinc-900 dark:text-white truncate">
                      Reload Preview
                    </div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                      Rerun preview and clear console logs
                    </div>
                  </div>
                </button>
              )}

              {/* Wrap Lines */}
              {viewMode === 'code' && !isEditing && activeArtifact.kind !== 'pdf' && (
                <button
                  type="button"
                  onClick={() => {
                    setIsWrapped((prev) => !prev);
                  }}
                  className="w-full min-h-[44px] flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium text-left text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/5 active:bg-zinc-200 dark:active:bg-white/10 transition-colors"
                >
                  <div className={clsx(
                    'p-2 rounded-lg shrink-0',
                    isWrapped ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' : 'bg-zinc-100 dark:bg-white/5 text-zinc-600 dark:text-zinc-300'
                  )}>
                    <WrapText size={16} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-zinc-900 dark:text-white truncate">
                      {isWrapped ? 'Disable Line Wrapping' : 'Wrap Lines'}
                    </div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                      Toggle horizontal scrolling or wrapping
                    </div>
                  </div>
                </button>
              )}

              {/* Export as PDF */}
              {canExportPdf && (
                <button
                  type="button"
                  onClick={() => {
                    setIsMobileActionsOpen(false);
                    handleExportPdf();
                  }}
                  className="w-full min-h-[44px] flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium text-left text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/5 active:bg-zinc-200 dark:active:bg-white/10 transition-colors"
                >
                  <div className="p-2 rounded-lg bg-zinc-100 dark:bg-white/5 text-zinc-600 dark:text-zinc-300 shrink-0">
                    <Printer size={16} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-zinc-900 dark:text-white truncate">
                      Save / Print as PDF
                    </div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                      Generate print-ready document
                    </div>
                  </div>
                </button>
              )}

              {/* Copy Content */}
              {activeArtifact.kind !== 'pdf' && (
                <button
                  type="button"
                  onClick={() => {
                    handleCopy();
                  }}
                  className="w-full min-h-[44px] flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium text-left text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/5 active:bg-zinc-200 dark:active:bg-white/10 transition-colors"
                >
                  <div className="p-2 rounded-lg bg-zinc-100 dark:bg-white/5 text-zinc-600 dark:text-zinc-300 shrink-0">
                    {isCopied ? <Check size={16} className="text-emerald-500" /> : <Copy size={16} />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-zinc-900 dark:text-white truncate">
                      {isCopied ? 'Copied to Clipboard!' : 'Copy Content'}
                    </div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                      Copy markdown or code to clipboard
                    </div>
                  </div>
                </button>
              )}

              {/* Download */}
              <button
                type="button"
                onClick={() => {
                  setIsMobileActionsOpen(false);
                  handleDownload();
                }}
                className="w-full min-h-[44px] flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium text-left text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/5 active:bg-zinc-200 dark:active:bg-white/10 transition-colors"
              >
                <div className="p-2 rounded-lg bg-zinc-100 dark:bg-white/5 text-zinc-600 dark:text-zinc-300 shrink-0">
                  <Download size={16} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-zinc-900 dark:text-white truncate">
                    Download File
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                    Save to your local device
                  </div>
                </div>
              </button>

              {/* Expand / Restore Panel (desktop splits only) */}
              {!isOverlayViewport && (
                <button
                  type="button"
                  onClick={() => {
                    setIsMobileActionsOpen(false);
                    setIsMaximized((prev) => !prev);
                  }}
                  className="w-full min-h-[44px] flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium text-left text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/5 active:bg-zinc-200 dark:active:bg-white/10 transition-colors"
                >
                  <div className="p-2 rounded-lg bg-zinc-100 dark:bg-white/5 text-zinc-600 dark:text-zinc-300 shrink-0">
                    {isMaximized ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-zinc-900 dark:text-white truncate">
                      {isMaximized ? 'Restore Split View' : 'Expand Panel'}
                    </div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                      {isMaximized ? 'Return to side-by-side split view' : 'Open full-screen preview with full toolbar'}
                    </div>
                  </div>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Save Version Bar (visible while editing any editable artifact) */}
      {isEditableArtifact && isEditing && (
        <div className="px-3 sm:px-4 py-2 border-b border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#141416] flex flex-wrap items-center gap-2 shrink-0">
          <input
            type="text"
            value={versionNote}
            onChange={(e) => setVersionNote(e.target.value)}
            placeholder="Optional version note (e.g. Updated header layout)"
            maxLength={120}
            aria-label="Version note"
            className="flex-1 min-w-[160px] px-2.5 py-1 rounded-md border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#0d0d0d] text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-primary"
          />
          {isDirty && (
            <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400 whitespace-nowrap">
              Unsaved changes
            </span>
          )}
          {isPreviewable && (
            <button
              type="button"
              onClick={() => {
                updateActiveArtifactContent(draftContent);
                setViewMode('preview');
                bumpRefreshKey();
              }}
              className="px-2.5 py-1 rounded-md text-xs font-medium border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200/60 dark:hover:bg-white/10 transition-colors whitespace-nowrap"
            >
              Preview
            </button>
          )}
          <button
            type="button"
            onClick={handleSaveVersion}
            disabled={isSavingVersion || !hasUnsavedVersionChanges}
            title={!hasUnsavedVersionChanges ? 'No changes to save' : undefined}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold bg-accent-solid hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-opacity whitespace-nowrap"
          >
            <History size={12} />
            <span>{isSavingVersion ? 'Saving…' : 'Save Version'}</span>
          </button>
          <button
            type="button"
            onClick={handleOpenSaveModal}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border border-primary/35 bg-primary/15 text-accent-ink hover:bg-primary/25 transition-colors whitespace-nowrap"
          >
            <Save size={12} />
            <span>Save As…</span>
          </button>
        </div>
      )}

      {/* Body */}
      <div className="flex-1 min-h-0 overflow-hidden bg-white dark:bg-[#0d0d0d] relative">
        {/* Share Read-Only Link Popover Drawer */}
        {canShareArtifact && isShareOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 lg:absolute lg:inset-auto lg:right-3 lg:top-3 lg:z-30 lg:p-0">
            <div
              className="fixed inset-0 bg-black/50 backdrop-blur-xs lg:hidden"
              onClick={() => setIsShareOpen(false)}
              aria-hidden="true"
            />
            <div className="relative z-10 w-full max-w-sm lg:w-80 rounded-2xl lg:rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#141418] shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
              <div className="px-4 py-3 border-b border-zinc-200 dark:border-white/10 flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    Share Read-Only Link
                  </h3>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Snapshot only · no email or account info included
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsShareOpen(false)}
                  aria-label="Close share panel"
                  className="min-h-[44px] min-w-[44px] lg:min-h-0 lg:min-w-0 flex items-center justify-center p-1 rounded text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                >
                  <X size={16} />
                </button>
              </div>

            <div className="p-4 space-y-3">
              {sharePointer && shareUrl ? (
                <>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      readOnly
                      value={shareUrl}
                      aria-label="Shareable artifact URL"
                      onFocus={(e) => e.currentTarget.select()}
                      className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0d0d0d] text-xs font-mono text-zinc-700 dark:text-zinc-200 focus:outline-none focus:border-primary"
                    />
                    <button
                      type="button"
                      onClick={handleCopyShareUrl}
                      aria-label="Copy share link"
                      className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors shrink-0"
                    >
                      {shareCopied ? <Check size={14} className="text-emerald-500" /> : <Copy size={14} />}
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handlePublishShare}
                      disabled={isPublishingShare}
                      className="flex-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-accent-solid hover:opacity-90 disabled:opacity-50 transition-opacity"
                    >
                      {isPublishingShare ? 'Updating…' : 'Update Snapshot'}
                    </button>
                    <a
                      href={shareUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="Open shared artifact in a new tab"
                      className="p-1.5 rounded-lg border border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors"
                    >
                      <ExternalLink size={14} aria-hidden="true" />
                      <span className="sr-only"> (opens in a new tab)</span>
                    </a>
                    <button
                      type="button"
                      onClick={handleRequestRevokeShare}
                      aria-label="Revoke shared link"
                      className="p-1.5 rounded-lg border border-red-500/20 text-red-600 dark:text-red-400 hover:bg-red-500/10 transition-colors"
                    >
                      <Link2Off size={14} />
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                    Anyone with the generated link can view and download this snapshot without signing in.
                  </p>
                  <button
                    type="button"
                    onClick={handlePublishShare}
                    disabled={isPublishingShare}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-accent-solid hover:opacity-90 disabled:opacity-50 transition-opacity"
                  >
                    <Share2 size={13} />
                    <span>{isPublishingShare ? 'Publishing…' : 'Publish Read-Only Link'}</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

        {/* Version History Overlay Drawer */}
        {isEditableArtifact && isVersionsOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 lg:absolute lg:inset-auto lg:right-3 lg:top-3 lg:z-30 lg:p-0">
            <div
              className="fixed inset-0 bg-black/50 backdrop-blur-xs lg:hidden"
              onClick={() => setIsVersionsOpen(false)}
              aria-hidden="true"
            />
            <div className="relative z-10 w-full max-w-sm max-h-[85vh] lg:w-80 lg:max-h-[calc(100%-1.5rem)] flex flex-col rounded-2xl lg:rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#141418] shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
              <div className="px-4 py-3 border-b border-zinc-200 dark:border-white/10 flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    Version History
                  </h3>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Synced to Firestore with local cache
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsVersionsOpen(false)}
                  aria-label="Close version history"
                  className="min-h-[44px] min-w-[44px] lg:min-h-0 lg:min-w-0 flex items-center justify-center p-1 rounded text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                >
                  <X size={16} />
                </button>
              </div>

            <div className="overflow-y-auto divide-y divide-zinc-200/70 dark:divide-white/[0.06] custom-scrollbar">
              {versions.length === 0 ? (
                <div className="px-4 py-8 text-center text-xs text-zinc-500 dark:text-zinc-400">
                  No saved versions yet. Click <strong>Edit</strong> and save changes to create a snapshot.
                </div>
              ) : (
                versions.map((ver) => {
                  const isCurrent = activeVersionId === ver.id;
                  return (
                    <div
                      key={ver.id}
                      className={clsx(
                        'px-4 py-3 space-y-1.5',
                        isCurrent && 'bg-primary/10'
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-mono text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                            v{ver.versionNumber}
                          </span>
                          {ver.label && (
                            <span className="text-xs text-zinc-600 dark:text-zinc-300 truncate">
                              {ver.label}
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] font-mono tabular-nums text-zinc-400 shrink-0">
                          {(ver.content.length / 1000).toFixed(1)}k
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-zinc-400">
                          {new Date(ver.createdAt).toLocaleString()}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleRestoreVersion(ver)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium text-accent-ink hover:bg-primary/10 transition-colors"
                          >
                            <RotateCcw size={11} />
                            <span>{isCurrent ? 'Active' : 'Restore'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRequestDeleteVersion(ver)}
                            aria-label={`Delete version v${ver.versionNumber}`}
                            className="p-1 rounded text-zinc-400 hover:text-red-500 hover:bg-red-500/10 transition-colors"
                          >
                            <Trash2 size={11} />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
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
            <div className="flex-1 min-h-0">
              <ArtifactPreview
                key={refreshKey}
                code={isEditing ? draftContent : activeArtifact.content}
                language={activeArtifact.kind === 'svg' ? 'svg' : activeArtifact.language}
                fileName={activeArtifact.fileName}
                storageKey={artifactKey}
                onStorageChange={setHasSavedAppData}
                fullHeight
                onLogEntry={handleConsoleLogEntry}
              />
            </div>

            {/* Docked Collapsible Runtime Console Bar */}
            <section
              aria-label="Runtime Console"
              className="shrink-0 bg-zinc-50 dark:bg-[#141418] border-t border-zinc-200 dark:border-white/10 text-zinc-800 dark:text-zinc-200 flex flex-col"
            >
              <div className="flex items-center justify-between gap-2 px-3 min-h-[44px] lg:min-h-[38px] bg-zinc-100/80 dark:bg-[#18181d] border-b border-zinc-200/70 dark:border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => setIsConsoleOpen((prev) => !prev)}
                  aria-expanded={isConsoleOpen}
                  aria-controls="artifact-runtime-console-log"
                  className="flex-1 min-w-0 flex items-center gap-2 py-2 text-left text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded"
                >
                  <Terminal
                    size={14}
                    aria-hidden="true"
                    className={clsx(
                      'shrink-0',
                      errorCount > 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'
                    )}
                  />
                  <span className="font-semibold text-zinc-900 dark:text-zinc-100 whitespace-nowrap">
                    Runtime Console
                  </span>
                  <span className="text-zinc-400 dark:text-zinc-600 select-none" aria-hidden="true">·</span>
                  {errorCount > 0 ? (
                    <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[11px] font-medium text-red-600 dark:text-red-400 whitespace-nowrap">
                      <AlertCircle size={12} aria-hidden="true" />
                      {errorCount} {errorCount === 1 ? 'error' : 'errors'}
                    </span>
                  ) : consoleLogs.length > 0 ? (
                    <span className="font-mono tabular-nums text-[11px] text-zinc-600 dark:text-zinc-400 whitespace-nowrap">
                      {consoleLogs.length} {consoleLogs.length === 1 ? 'log' : 'logs'}
                    </span>
                  ) : (
                    <span className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                      No logs
                    </span>
                  )}
                </button>

                <div className="flex items-center gap-1.5 shrink-0">
                  {repairStatus === 'repairing' ? (
                    <span
                      role="status"
                      className="inline-flex items-center gap-1.5 px-2 min-h-[28px] text-[11px] font-medium text-accent-ink whitespace-nowrap"
                    >
                      <RotateCw size={12} className="animate-spin shrink-0" aria-hidden="true" />
                      <span>Repairing {repairAttemptCount}/{MAX_AUTO_REPAIR_ATTEMPTS}</span>
                    </span>
                  ) : repairStatus === 'repaired' && errorCount === 0 ? (
                    <span
                      title={repairNote || 'Auto-repaired successfully'}
                      className="inline-flex items-center gap-1 px-2 min-h-[28px] text-[11px] font-medium text-emerald-600 dark:text-emerald-400 whitespace-nowrap"
                    >
                      <Check size={12} aria-hidden="true" />
                      <span className="hidden sm:inline">Auto-repaired</span>
                    </span>
                  ) : null}

                  <button
                    type="button"
                    onClick={() => setAutoRepairEnabled((prev) => !prev)}
                    aria-pressed={autoRepairEnabled}
                    title={autoRepairEnabled ? 'Auto-repair is on (max 2 retries)' : 'Auto-repair is off'}
                    className={clsx(
                      'hidden sm:inline-flex items-center gap-1 px-2 min-h-[28px] rounded-md text-[11px] font-medium transition-colors whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                      autoRepairEnabled
                        ? 'text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/70 dark:hover:bg-white/10'
                        : 'text-zinc-400 dark:text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300'
                    )}
                  >
                    <span>Auto-repair {autoRepairEnabled ? 'on' : 'off'}</span>
                  </button>

                  {hasSavedAppData && (
                    <button
                      type="button"
                      onClick={handleResetAppData}
                      className="inline-flex items-center gap-1 px-2 min-h-[32px] lg:min-h-[28px] rounded-md text-[11px] font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      title="Clear saved local app data for this artifact"
                    >
                      <RotateCcw size={12} aria-hidden="true" />
                      <span className="hidden sm:inline">Reset data</span>
                    </button>
                  )}

                  {errorCount > 0 && repairStatus !== 'repairing' && (
                    <button
                      type="button"
                      onClick={handleFixWithWesAI}
                      className="inline-flex items-center gap-1.5 px-2.5 min-h-[32px] lg:min-h-[28px] rounded-md bg-accent-solid text-[11px] font-semibold hover:opacity-90 transition-opacity whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      aria-label="Fix runtime error with WesAI in main chat"
                    >
                      <Sparkles size={12} aria-hidden="true" />
                      <span>Fix with WesAI</span>
                    </button>
                  )}

                  {consoleLogs.length > 0 && (
                    <button
                      type="button"
                      onClick={clearConsoleLogs}
                      className="min-h-[32px] min-w-[32px] lg:min-h-[28px] lg:min-w-[28px] flex items-center justify-center rounded-md text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      title="Clear console"
                      aria-label="Clear console logs"
                    >
                      <Trash2 size={13} aria-hidden="true" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setIsConsoleOpen((prev) => !prev)}
                    aria-expanded={isConsoleOpen}
                    aria-controls="artifact-runtime-console-log"
                    aria-label={isConsoleOpen ? 'Collapse runtime console' : 'Expand runtime console'}
                    className="min-h-[32px] min-w-[32px] lg:min-h-[28px] lg:min-w-[28px] flex items-center justify-center rounded-md text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    {isConsoleOpen ? (
                      <ChevronDown size={14} aria-hidden="true" />
                    ) : (
                      <ChevronUp size={14} aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              {isConsoleOpen && (
                <div
                  id="artifact-runtime-console-log"
                  role="log"
                  aria-live="polite"
                  aria-relevant="additions text"
                  className={clsx(
                    'overflow-y-auto p-3 space-y-1.5 custom-scrollbar font-mono text-[11px] bg-white dark:bg-[#0d0d0f]',
                    isShortViewport ? 'max-h-32' : 'max-h-48'
                  )}
                >
                  {consoleLogs.length === 0 ? (
                    <div className="text-zinc-500 dark:text-zinc-400 font-sans py-3 text-center">
                      Console output and runtime errors will appear here when running the artifact.
                    </div>
                  ) : (
                    consoleLogs.map((log, i) => (
                      <div
                        key={i}
                        className={clsx(
                          'px-2.5 py-1.5 rounded-md border break-words leading-relaxed flex items-start gap-2.5',
                          log.level === 'error'
                            ? 'bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/30 text-red-800 dark:text-red-300'
                            : log.level === 'warn'
                              ? 'bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-300'
                              : 'bg-zinc-50 dark:bg-white/[0.03] border-zinc-200/80 dark:border-white/[0.07] text-zinc-800 dark:text-zinc-200'
                        )}
                      >
                        <span className="text-[10px] tabular-nums text-zinc-500 dark:text-zinc-400 shrink-0 select-none pt-0.5">
                          {new Date(log.timestamp).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                            second: '2-digit',
                          })}
                        </span>
                        <span className="flex-1 min-w-0 whitespace-pre-wrap">{log.message}</span>
                      </div>
                    ))
                  )}
                </div>
              )}
            </section>
          </div>
        ) : viewMode === 'preview' && activeArtifact.kind === 'csv' ? (
          <div className="w-full h-full overflow-auto custom-scrollbar" role="region" aria-label="Scrollable CSV preview" tabIndex={0}>
            <table className="min-w-full text-left text-sm whitespace-nowrap">
              <caption className="sr-only">CSV artifact preview</caption>
              <thead className="bg-zinc-50 dark:bg-[#161616] sticky top-0 z-10 shadow-sm">
                <tr>
                  {csvHeaders.map((header, i) => (
                    <th
                      key={i}
                      scope="col"
                      className="px-4 py-2.5 font-semibold text-zinc-900 dark:text-zinc-100 text-xs uppercase tracking-wide border-b border-r border-zinc-200 dark:border-white/10 last:border-r-0"
                    >
                      {header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-white/5 font-mono text-[13px]">
                {csvBody.length === 0 ? (
                  <tr>
                    <td
                      colSpan={Math.max(1, csvHeaders.length)}
                      className="px-4 py-8 text-center font-sans text-xs text-zinc-500 dark:text-zinc-400"
                    >
                      No data rows to display.
                    </td>
                  </tr>
                ) : (
                  csvBody.map((row, i) => (
                    <tr key={i} className="hover:bg-zinc-50 dark:hover:bg-white/5 transition-colors">
                      {row.map((cell, j) => (
                        <td
                          key={j}
                          className="px-4 py-2 text-zinc-700 dark:text-zinc-300 border-r border-zinc-100 dark:border-white/5 last:border-r-0"
                        >
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : viewMode === 'preview' && activeArtifact.kind === 'markdown' ? (
          <div className="w-full h-full overflow-auto custom-scrollbar" role="region" aria-label="Scrollable Markdown preview" tabIndex={0}>
            <div
              ref={markdownContainerRef}
              className="max-w-3xl mx-auto px-6 sm:px-8 py-7 text-zinc-800 dark:text-zinc-200 text-[15px] leading-7"
            >
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                components={{
                  h1: ({ children }) => (
                    <h1 className="text-2xl font-bold tracking-tight text-zinc-950 dark:text-white border-b border-zinc-200 dark:border-white/10 pb-2.5 mb-5 mt-2">
                      {children}
                    </h1>
                  ),
                  h2: ({ children }) => (
                    <h2 className="text-xl font-semibold tracking-tight text-zinc-900 dark:text-white border-b border-zinc-100 dark:border-white/5 pb-1.5 mt-7 mb-3">
                      {children}
                    </h2>
                  ),
                  h3: ({ children }) => (
                    <h3 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100 mt-6 mb-2">
                      {children}
                    </h3>
                  ),
                  h4: ({ children }) => (
                    <h4 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 mt-4 mb-1.5">
                      {children}
                    </h4>
                  ),
                  p: ({ children }) => <p className="mb-4 last:mb-0">{children}</p>,
                  ul: ({ children }) => (
                    <ul className="list-disc pl-6 mb-4 space-y-1.5 marker:text-primary">
                      {children}
                    </ul>
                  ),
                  ol: ({ children }) => (
                    <ol className="list-decimal pl-6 mb-4 space-y-1.5 marker:text-primary">
                      {children}
                    </ol>
                  ),
                  li: ({ children }) => <li className="leading-7">{children}</li>,
                  blockquote: ({ children }) => (
                    <blockquote className="border-l-4 border-primary pl-4 py-1 my-4 italic text-zinc-600 dark:text-zinc-400 bg-zinc-50 dark:bg-white/[0.03] rounded-r-lg">
                      {children}
                    </blockquote>
                  ),
                  hr: () => <hr className="my-7 border-zinc-200 dark:border-white/10" />,
                  a: ({ href, children }) => (
                    <a
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-accent-ink font-medium hover:underline underline-offset-2"
                    >
                      {children}
                      <span className="sr-only"> (opens in a new tab)</span>
                    </a>
                  ),
                  table: ({ children }) => (
                    <div
                      className="my-5 overflow-x-auto rounded-lg border border-zinc-200 dark:border-white/10"
                      role="region"
                      aria-label="Scrollable Markdown table"
                      tabIndex={0}
                    >
                      <table className="min-w-full text-left text-sm border-collapse">
                        <caption className="sr-only">Markdown table</caption>
                        {children}
                      </table>
                    </div>
                  ),
                  thead: ({ children }) => (
                    <thead className="bg-zinc-50 dark:bg-white/5 border-b border-zinc-200 dark:border-white/10">
                      {children}
                    </thead>
                  ),
                  th: ({ children }) => (
                    <th scope="col" className="px-3.5 py-2 font-semibold text-xs uppercase tracking-wider text-zinc-600 dark:text-zinc-300 border-r border-zinc-200 dark:border-white/10 last:border-r-0">
                      {children}
                    </th>
                  ),
                  td: ({ children }) => (
                    <td className="px-3.5 py-2 border-b border-r border-zinc-100 dark:border-white/5 last:border-r-0">
                      {children}
                    </td>
                  ),
                  pre: ({ children }) => (
                    <pre className="dark-code-surface my-4 p-4 rounded-xl bg-[#141416] text-zinc-100 border border-zinc-200/80 dark:border-white/10 overflow-x-auto font-mono text-[13px] leading-relaxed [&_code]:bg-transparent [&_code]:text-zinc-100 [&_code]:p-0 [&_code]:rounded-none">
                      {children}
                    </pre>
                  ),
                  code: ({ className, children }) => (
                    <code
                      className={clsx(
                        className,
                        'font-mono text-[0.88em] bg-zinc-200/70 dark:bg-white/10 text-zinc-900 dark:text-zinc-100 px-1.5 py-0.5 rounded-[5px]'
                      )}
                    >
                      {children}
                    </code>
                  ),
                }}
              >
                {activeArtifact.content}
              </ReactMarkdown>
            </div>
          </div>
        ) : isEditableArtifact && isEditing && viewMode === 'code' ? (
          <div className="dark-code-surface w-full h-full flex flex-col bg-[#141416] text-zinc-100 overflow-hidden">
            {showManifestTabs && (
              <div
                role="tablist"
                aria-label="Manifest files"
                className="shrink-0 flex items-center gap-0.5 overflow-x-auto bg-[#1b1b1f] border-b border-white/10 px-2 custom-scrollbar"
              >
                {parsedManifest?.files.map((file) => {
                  const isActive = resolvedManifestPath === file.path;
                  const isEntry = file.path === parsedManifest.entry;
                  return (
                    <button
                      key={file.path}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => setActiveManifestPath(file.path)}
                      title={isEntry ? `${file.path} (entry)` : file.path}
                      className={clsx(
                        'min-h-[44px] sm:min-h-[36px] px-3 inline-flex items-center gap-1.5 text-xs font-mono whitespace-nowrap shrink-0 border-b-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary',
                        isActive
                          ? 'border-primary bg-primary/15 text-white font-medium'
                          : 'border-transparent text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05]'
                      )}
                    >
                      {isEntry && (
                        <span
                          className="w-1.5 h-1.5 rounded-full bg-primary shrink-0"
                          aria-hidden="true"
                        />
                      )}
                      <span>{file.path}</span>
                      {isEntry && <span className="sr-only"> (entry)</span>}
                    </button>
                  );
                })}
                <button
                  type="button"
                  role="tab"
                  aria-selected={resolvedManifestPath === '__raw__'}
                  onClick={() => setActiveManifestPath('__raw__')}
                  className={clsx(
                    'min-h-[44px] sm:min-h-[36px] px-3 inline-flex items-center gap-1.5 text-xs font-mono whitespace-nowrap shrink-0 border-b-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary',
                    resolvedManifestPath === '__raw__'
                      ? 'border-primary bg-primary/15 text-white font-medium'
                      : 'border-transparent text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05]'
                  )}
                >
                  Raw JSON
                </button>
                {!parsedManifest && isManifestArtifact && (
                  <span className="ml-auto pl-3 pr-1 text-[11px] font-mono text-amber-400 whitespace-nowrap shrink-0">
                    Invalid JSON
                  </span>
                )}
              </div>
            )}
            <textarea
              ref={editorRef}
              value={activeCodeContent}
              onChange={(e) => handleActiveCodeChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Tab') {
                  e.preventDefault();
                  const el = e.currentTarget;
                  const start = el.selectionStart;
                  const end = el.selectionEnd;
                  const next = `${activeCodeContent.slice(0, start)}  ${activeCodeContent.slice(end)}`;
                  handleActiveCodeChange(next);
                  requestAnimationFrame(() => {
                    el.selectionStart = el.selectionEnd = start + 2;
                  });
                }
              }}
              spellCheck={false}
              aria-label={
                activeManifestFile
                  ? `Editing ${activeManifestFile.path}`
                  : resolvedManifestPath === '__raw__' && isManifestArtifact
                    ? 'Raw manifest JSON editor'
                    : 'Artifact source editor'
              }
              className="flex-1 min-h-0 w-full resize-none bg-[#141416] text-zinc-100 p-4 sm:p-5 font-mono text-[13px] leading-relaxed focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary custom-scrollbar"
            />
          </div>
        ) : (
          <div className="dark-code-surface w-full h-full flex flex-col overflow-hidden bg-[#141416] text-zinc-100">
            {showManifestTabs && parsedManifest && (
              <div
                role="tablist"
                aria-label="Manifest files"
                className="shrink-0 flex items-center gap-0.5 overflow-x-auto bg-[#1b1b1f] border-b border-white/10 px-2 custom-scrollbar"
              >
                {parsedManifest.files.map((file) => {
                  const isActive = resolvedManifestPath === file.path;
                  const isEntry = file.path === parsedManifest.entry;
                  return (
                    <button
                      key={file.path}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => setActiveManifestPath(file.path)}
                      title={isEntry ? `${file.path} (entry)` : file.path}
                      className={clsx(
                        'min-h-[44px] sm:min-h-[36px] px-3 inline-flex items-center gap-1.5 text-xs font-mono whitespace-nowrap shrink-0 border-b-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary',
                        isActive
                          ? 'border-primary bg-primary/15 text-white font-medium'
                          : 'border-transparent text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05]'
                      )}
                    >
                      {isEntry && (
                        <span
                          className="w-1.5 h-1.5 rounded-full bg-primary shrink-0"
                          aria-hidden="true"
                        />
                      )}
                      <span>{file.path}</span>
                      {isEntry && <span className="sr-only"> (entry)</span>}
                    </button>
                  );
                })}
                <button
                  type="button"
                  role="tab"
                  aria-selected={resolvedManifestPath === '__raw__'}
                  onClick={() => setActiveManifestPath('__raw__')}
                  className={clsx(
                    'min-h-[44px] sm:min-h-[36px] px-3 inline-flex items-center gap-1.5 text-xs font-mono whitespace-nowrap shrink-0 border-b-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary',
                    resolvedManifestPath === '__raw__'
                      ? 'border-primary bg-primary/15 text-white font-medium'
                      : 'border-transparent text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05]'
                  )}
                >
                  Raw JSON
                </button>
              </div>
            )}
            <div className="flex-1 min-h-0 w-full overflow-auto custom-scrollbar">
              <pre
                className={clsx(
                  '!bg-transparent !m-0 !p-4 sm:!p-5 min-h-full',
                  !isWrapped && 'overflow-x-auto'
                )}
              >
                <code
                  ref={codeRef}
                  className={clsx(
                    `language-${activeCodeLanguage}`,
                    '!bg-transparent !text-[13px] leading-relaxed font-mono text-zinc-100',
                    isWrapped ? 'whitespace-pre-wrap break-words' : 'whitespace-pre'
                  )}
                >
                  {activeCodeContent}
                </code>
              </pre>
            </div>
          </div>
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
            isSaving={isSavingToLibrary}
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
            onPublished={(tpl) => {
              addToast(
                tpl.visibility === 'public'
                  ? `Published "${tpl.title}" to Community & My Templates`
                  : `Saved "${tpl.title}" to My Templates`,
                'success'
              );
              onTemplatePublished?.();
            }}
          />
        </>
      )}
    </aside>
  );
};

export default ArtifactPanel;
