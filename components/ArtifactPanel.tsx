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
  Undo2,
  ArrowUp,
  Loader2,
  Square,
  MoreHorizontal,
} from 'lucide-react';
import { useArtifact } from '../contexts/ArtifactContext';
import { useToast } from '../contexts/ToastContext';
import ArtifactPreview from './ArtifactPreview';
import ConfirmationModal from './ConfirmationModal';
import Tooltip from './Tooltip';
import { useClipboard } from '../hooks/useClipboard';
import { getFileExtensionForLanguage } from '../utils/fileUtils';
import { parseCSV } from '../utils/textUtils';
import { printHtmlAsPdf } from '../utils/artifactExtractor';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { useIsCompactNav } from '../hooks/useIsMobile';
import {
  computeArtifactKey,
  deleteArtifactVersion,
  getCachedArtifactVersions,
  getNextVersionNumber,
  loadArtifactVersions,
  saveArtifactVersion,
  type ArtifactVersion,
} from '../services/artifactVersionService';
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
  getArtifactWidthBounds,
} from '../utils/responsiveLayout';
import { editArtifactWithAI } from '../services/geminiService';
import {
  formatAiEditVersionLabel,
  isAiEditableArtifactKind,
  MAX_ARTIFACT_EDIT_INSTRUCTION_LEN,
} from '../utils/artifactEditUtils';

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
}

const ArtifactPanel: React.FC<ArtifactPanelProps> = ({ userId }) => {
  const { activeArtifact, closeArtifact, updateActiveArtifactContent } = useArtifact();
  const { isCopied, copyToClipboard } = useClipboard();
  const { addToast } = useToast();

  const [viewMode, setViewMode] = useState<'preview' | 'code'>('preview');
  const [isEditing, setIsEditing] = useState(false);
  const [draftContent, setDraftContent] = useState('');
  const [versionNote, setVersionNote] = useState('');
  const [versions, setVersions] = useState<ArtifactVersion[]>([]);
  const [activeVersionId, setActiveVersionId] = useState<string | null>(null);
  const [isVersionsOpen, setIsVersionsOpen] = useState(false);
  const [isSavingVersion, setIsSavingVersion] = useState(false);
  const [versionToDelete, setVersionToDelete] = useState<ArtifactVersion | null>(null);
  const [isShareOpen, setIsShareOpen] = useState(false);
  const [sharePointer, setSharePointer] = useState<CachedSharePointer | null>(null);
  const [isPublishingShare, setIsPublishingShare] = useState(false);
  const [isRevokeShareModalOpen, setIsRevokeShareModalOpen] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [isWrapped, setIsWrapped] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [panelWidth, setPanelWidth] = useState<number>(() => {
    if (typeof window === 'undefined') return 560;
    return clampArtifactSplitWidth(window.innerWidth);
  });
  const [isResizing, setIsResizing] = useState(false);
  const [pdfBlobUrl, setPdfBlobUrl] = useState<string | null>(null);
  const [isAskAiOpen, setIsAskAiOpen] = useState(false);
  const [aiPrompt, setAiPrompt] = useState('');
  const [isAiEditing, setIsAiEditing] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiUndoStack, setAiUndoStack] = useState<Array<{ content: string; label: string }>>([]);

  const [isMobileActionsOpen, setIsMobileActionsOpen] = useState(false);
  const mobileActionsButtonRef = useRef<HTMLButtonElement>(null);
  const mobileActionsDialogRef = useRef<HTMLDivElement>(null);

  const codeRef = useRef<HTMLElement>(null);
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const aiInputRef = useRef<HTMLInputElement>(null);
  const aiAbortRef = useRef<AbortController | null>(null);
  const originalContentRef = useRef<string>('');
  const markdownContainerRef = useRef<HTMLDivElement>(null);
  const hydratedArtifactKeyRef = useRef<string | null>(null);
  const panelRef = useRef<HTMLElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);
  const isOverlayViewport = useIsCompactNav();
  const isModalOverlay = Boolean(activeArtifact) && (isOverlayViewport || isMaximized);

  // Remember the triggering element when opening on desktop and restore focus on close (KB-019)
  useEffect(() => {
    const isOpen = Boolean(activeArtifact);
    if (isOpen && !wasOpenRef.current) {
      triggerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    } else if (!isOpen && wasOpenRef.current) {
      const target = triggerRef.current;
      triggerRef.current = null;
      if (target && target.isConnected) {
        requestAnimationFrame(() => target.focus());
      }
    }
    wasOpenRef.current = isOpen;
  }, [activeArtifact]);

  const isHtmlArtifact = activeArtifact?.kind === 'html';
  const artifactKey = useMemo(() => {
    if (!activeArtifact) return '';
    return computeArtifactKey({
      id: activeArtifact.id,
      sessionId: activeArtifact.sessionId,
      fileName: activeArtifact.fileName,
      title: activeArtifact.title,
    });
  }, [activeArtifact?.id, activeArtifact?.sessionId, activeArtifact?.fileName, activeArtifact?.title]);

  const isDirty = isEditing && draftContent !== (activeArtifact?.content ?? '');
  const activeVersion = useMemo(
    () => versions.find((v) => v.id === activeVersionId) || null,
    [versions, activeVersionId]
  );

  const isPreviewable =
    activeArtifact?.kind === 'html' ||
    activeArtifact?.kind === 'svg' ||
    activeArtifact?.kind === 'csv' ||
    activeArtifact?.kind === 'markdown';

  const canExportPdf =
    activeArtifact?.kind === 'markdown' ||
    activeArtifact?.kind === 'html' ||
    activeArtifact?.kind === 'csv';

  const canAskAiEdit = isAiEditableArtifactKind(activeArtifact?.kind);

  // Reset view mode & load saved versions when opening a new artifact
  useEffect(() => {
    aiAbortRef.current?.abort();
    aiAbortRef.current = null;
    setIsAiEditing(false);
    setAiError(null);
    setAiPrompt('');
    setIsAskAiOpen(false);
    setAiUndoStack([]);
    if (!activeArtifact) return;
    setIsMaximized(false);
    setIsEditing(false);
    setIsVersionsOpen(false);
    setIsShareOpen(false);
    setShareCopied(false);
    setVersionNote('');
    setDraftContent(activeArtifact.content);
    originalContentRef.current = activeArtifact.content;
    if (activeArtifact.kind === 'code') {
      setViewMode('code');
    } else if (activeArtifact.kind === 'pdf') {
      setViewMode('preview');
    } else {
      setViewMode(activeArtifact.initialView || 'preview');
    }
    setRefreshKey((k) => k + 1);
    return () => {
      aiAbortRef.current?.abort();
      aiAbortRef.current = null;
    };
  }, [activeArtifact?.id, activeArtifact?.initialView, activeArtifact?.kind]);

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
        fileName: activeArtifact.fileName,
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

  const handleConfirmRevokeShare = useCallback(async () => {
    if (!sharePointer || !artifactKey) return;
    try {
      await revokeSharedArtifact(userId, artifactKey, sharePointer.shareId);
      setSharePointer(null);
      setIsRevokeShareModalOpen(false);
      setIsShareOpen(false);
      addToast('Share link revoked.', 'info');
    } catch (err: any) {
      addToast(err?.message || 'Could not revoke share link.', 'error');
    }
  }, [sharePointer, artifactKey, userId, addToast]);

  // Hydrate saved HTML artifact versions from local cache + Firestore
  useEffect(() => {
    if (!activeArtifact || !isHtmlArtifact || !artifactKey) {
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
        setRefreshKey((k) => k + 1);
      }
    }).catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [activeArtifact?.id, artifactKey, isHtmlArtifact, userId, updateActiveArtifactContent]);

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
  }, [activeArtifact, viewMode]);

  const handleSaveVersion = useCallback(async () => {
    if (!activeArtifact || !isHtmlArtifact || !artifactKey || isSavingVersion) return;
    const nextContent = isEditing ? draftContent : activeArtifact.content;
    setIsSavingVersion(true);
    try {
      let currentVersions = [...versions];
      // Snapshot the original HTML as v1 before saving the first edit
      if (currentVersions.length === 0) {
        const original = await saveArtifactVersion({
          userId,
          artifactKey,
          title: activeArtifact.title,
          language: activeArtifact.language || 'html',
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
        title: activeArtifact.title,
        language: activeArtifact.language || 'html',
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
      setRefreshKey((k) => k + 1);
      addToast(`Saved version v${saved.versionNumber}`, 'success');
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Failed to save version', 'error');
    } finally {
      setIsSavingVersion(false);
    }
  }, [activeArtifact, isHtmlArtifact, artifactKey, isSavingVersion, isEditing, draftContent, versions, userId, versionNote, updateActiveArtifactContent, addToast]);

  const handleRestoreVersion = useCallback((ver: ArtifactVersion) => {
    setActiveVersionId(ver.id);
    setDraftContent(ver.content);
    updateActiveArtifactContent(ver.content);
    setRefreshKey((k) => k + 1);
    setIsVersionsOpen(false);
    addToast(`Restored v${ver.versionNumber}${ver.label ? ` · ${ver.label}` : ''}`, 'info');
  }, [updateActiveArtifactContent, addToast]);

  const handleConfirmDeleteVersion = useCallback(async () => {
    if (!versionToDelete || !artifactKey) return;
    const target = versionToDelete;
    setVersionToDelete(null);
    try {
      await deleteArtifactVersion(userId, artifactKey, target.id);
      setVersions((prev) => prev.filter((v) => v.id !== target.id));
      if (activeVersionId === target.id) {
        const remaining = versions.filter((v) => v.id !== target.id);
        setActiveVersionId(remaining[0]?.id ?? null);
      }
      addToast(`Deleted v${target.versionNumber}`, 'success');
    } catch {
      addToast('Failed to delete version', 'error');
    }
  }, [versionToDelete, artifactKey, userId, activeVersionId, versions, addToast]);

  const handleToggleEdit = useCallback(() => {
    if (!activeArtifact || !isHtmlArtifact) return;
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
  }, [activeArtifact, isHtmlArtifact, isEditing]);

  const handleToggleAskAi = useCallback(() => {
    if (!activeArtifact || !canAskAiEdit) return;
    setIsVersionsOpen(false);
    setIsShareOpen(false);
    setAiError(null);
    setIsAskAiOpen((prev) => {
      const next = !prev;
      if (next) {
        requestAnimationFrame(() => aiInputRef.current?.focus());
      }
      return next;
    });
  }, [activeArtifact, canAskAiEdit]);

  const handleCancelAiEdit = useCallback(() => {
    aiAbortRef.current?.abort();
    aiAbortRef.current = null;
    setIsAiEditing(false);
  }, []);

  const handleUndoAiEdit = useCallback(() => {
    if (isAiEditing || aiUndoStack.length === 0) return;
    const previous = aiUndoStack[aiUndoStack.length - 1];
    setAiUndoStack((prev) => prev.slice(0, -1));
    updateActiveArtifactContent(previous.content);
    setDraftContent(previous.content);
    setRefreshKey((k) => k + 1);
    setAiError(null);
    addToast('Reverted last AI edit', 'info');
  }, [isAiEditing, aiUndoStack, updateActiveArtifactContent, addToast]);

  const handleSubmitAiEdit = useCallback(
    async (e?: React.FormEvent) => {
      e?.preventDefault();
      if (!activeArtifact || !canAskAiEdit || isAiEditing) return;

      const instruction = aiPrompt.trim();
      if (!instruction) {
        setAiError('Describe what you want WesAI to change.');
        return;
      }

      const currentContent = isEditing ? draftContent : activeArtifact.content;
      const controller = new AbortController();
      aiAbortRef.current?.abort();
      aiAbortRef.current = controller;

      setIsAiEditing(true);
      setAiError(null);

      try {
        const res = await editArtifactWithAI({
          instruction,
          content: currentContent,
          kind: activeArtifact.kind,
          language: activeArtifact.language,
          title: activeArtifact.title,
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        if (res.content === currentContent) {
          setAiPrompt('');
          addToast('No changes were needed.', 'info');
          return;
        }

        const label = formatAiEditVersionLabel(instruction);
        setAiUndoStack((prev) => [...prev.slice(-9), { content: currentContent, label }]);
        updateActiveArtifactContent(res.content);
        setDraftContent(res.content);
        setRefreshKey((k) => k + 1);
        setAiPrompt('');

        if (isHtmlArtifact && artifactKey) {
          try {
            let currentVersions = [...versions];
            if (currentVersions.length === 0) {
              const original = await saveArtifactVersion({
                userId,
                artifactKey,
                title: activeArtifact.title,
                language: activeArtifact.language || 'html',
                content: originalContentRef.current || currentContent,
                label: 'Original',
                versionNumber: 1,
              });
              currentVersions = [original];
            }
            const nextNum = getNextVersionNumber(currentVersions);
            const saved = await saveArtifactVersion({
              userId,
              artifactKey,
              title: activeArtifact.title,
              language: activeArtifact.language || 'html',
              content: res.content,
              label,
              versionNumber: nextNum,
            });
            const updatedList = [saved, ...currentVersions].sort(
              (a, b) => b.versionNumber - a.versionNumber
            );
            setVersions(updatedList);
            setActiveVersionId(saved.id);
            addToast(`Updated · saved v${saved.versionNumber}`, 'success');
          } catch {
            addToast('Artifact updated.', 'success');
          }
        } else {
          addToast('Artifact updated.', 'success');
        }
      } catch (err: any) {
        if (controller.signal.aborted || err?.name === 'AbortError') {
          return;
        }
        setAiError(err?.message || 'Could not apply AI edit right now.');
      } finally {
        if (aiAbortRef.current === controller) {
          aiAbortRef.current = null;
        }
        setIsAiEditing(false);
      }
    },
    [
      activeArtifact,
      canAskAiEdit,
      isAiEditing,
      aiPrompt,
      isEditing,
      draftContent,
      addToast,
      updateActiveArtifactContent,
      isHtmlArtifact,
      artifactKey,
      versions,
      userId,
    ]
  );

  const handleDialogEscape = useCallback(() => {
    if (isMobileActionsOpen) {
      setIsMobileActionsOpen(false);
    } else if (isShareOpen) {
      setIsShareOpen(false);
    } else if (isVersionsOpen) {
      setIsVersionsOpen(false);
    } else if (isAskAiOpen) {
      setIsAskAiOpen(false);
      setAiError(null);
    } else if (isMaximized) {
      setIsMaximized(false);
    } else {
      closeArtifact();
    }
  }, [closeArtifact, isAskAiOpen, isMaximized, isMobileActionsOpen, isShareOpen, isVersionsOpen]);

  useDialogFocus(isModalOverlay && !versionToDelete && !isRevokeShareModalOpen && !isMobileActionsOpen, panelRef, handleDialogEscape);
  useDialogFocus(isMobileActionsOpen, mobileActionsDialogRef, () => setIsMobileActionsOpen(false), mobileActionsButtonRef);

  // Close on Escape key & Save version on Cmd/Ctrl+S while editing
  useEffect(() => {
    if (!activeArtifact) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's' && isEditing && isHtmlArtifact) {
        e.preventDefault();
        handleSaveVersion();
        return;
      }
      if (e.key === 'Escape' && !isModalOverlay && !versionToDelete && !isRevokeShareModalOpen) {
        handleDialogEscape();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeArtifact, handleDialogEscape, isEditing, isHtmlArtifact, isModalOverlay, isRevokeShareModalOpen, versionToDelete, handleSaveVersion]);

  // Keep split width balanced when rotating or resizing between desktop and tablet
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncWidth = () => {
      setPanelWidth((prev) => clampArtifactSplitWidth(window.innerWidth, prev));
    };
    window.addEventListener('resize', syncWidth);
    return () => window.removeEventListener('resize', syncWidth);
  }, []);

  // Drag-to-resize left handle on tablet & desktop
  useEffect(() => {
    if (!isResizing) return;
    let animFrame: number | null = null;

    const handleMouseMove = (e: MouseEvent) => {
      if (animFrame) cancelAnimationFrame(animFrame);
      animFrame = requestAnimationFrame(() => {
        setPanelWidth(clampArtifactSplitWidth(window.innerWidth, window.innerWidth - e.clientX));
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
  }, [isResizing]);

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

      const mimeType =
        activeArtifact.kind === 'csv'
          ? 'text/csv;charset=utf-8;'
          : activeArtifact.kind === 'html'
            ? 'text/html;charset=utf-8;'
            : activeArtifact.kind === 'svg'
              ? 'image/svg+xml;charset=utf-8;'
              : activeArtifact.kind === 'markdown'
                ? 'text/markdown;charset=utf-8;'
                : 'text/plain;charset=utf-8;';
      const blob = new Blob([activeArtifact.content], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const ext =
        activeArtifact.kind === 'csv'
          ? 'csv'
          : activeArtifact.kind === 'markdown'
            ? 'md'
            : getFileExtensionForLanguage(activeArtifact.language);
      a.href = url;
      a.download = activeArtifact.fileName || `wesai_artifact_${Date.now()}.${ext}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Failed to download artifact:', err);
    }
  }, [activeArtifact, pdfBlobUrl]);

  if (!activeArtifact) return null;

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
      : getArtifactWidthBounds(window.innerWidth);

  return (
    <aside
      ref={panelRef}
      tabIndex={isModalOverlay ? -1 : undefined}
      role={isModalOverlay ? 'dialog' : undefined}
      aria-modal={isModalOverlay ? 'true' : undefined}
      className={clsx(
        'flex flex-col bg-white dark:bg-[#0b0b0b] lg:border-l border-zinc-200 dark:border-white/10 shadow-xl z-40 shrink-0 outline-none',
        'fixed inset-0 h-[100dvh] lg:h-full lg:relative lg:inset-auto pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] lg:pt-0 lg:pb-0',
        isMaximized ? 'lg:fixed lg:inset-0 lg:w-full lg:h-[100dvh]' : 'lg:w-[var(--artifact-panel-w)]',
        !isResizing && 'transition-[width] duration-200 ease-out'
      )}
      style={!isMaximized ? ({ '--artifact-panel-w': `${panelWidth}px` } as React.CSSProperties) : undefined}
      aria-label="Artifact Preview Panel"
      aria-keyshortcuts="Escape"
    >
      {/* Resize handle (tablet landscape & desktop >=1024px, when not maximized) */}
      {!isMaximized && (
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
            const bounds = getArtifactWidthBounds(window.innerWidth);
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
            'hidden lg:block absolute top-0 bottom-0 -left-1 w-2 cursor-col-resize z-50 focus:outline-none focus-visible:bg-primary',
            isResizing ? 'bg-primary/60' : 'hover:bg-primary/40 transition-colors'
          )}
        />
      )}

      {/* Header */}
      <header className="flex items-center justify-between gap-2 px-3 sm:px-4 min-h-[56px] border-b border-zinc-200 dark:border-white/10 bg-zinc-50/80 dark:bg-[#111111] shrink-0 select-none">
        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1">
          <div className={clsx('p-1.5 rounded-lg shrink-0', kindColor)}>
            <KindIcon size={16} />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate leading-tight">
              {activeArtifact.title}
            </h2>
            <p className="text-[11px] text-zinc-600 dark:text-zinc-400 uppercase tracking-wider font-medium leading-tight truncate">
              {subtitleLabel}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0 min-w-0">
          {/* View Mode Toggle (kept visible on mobile and desktop) */}
          {isPreviewable && (
            <div className="flex items-center bg-zinc-200/70 dark:bg-white/5 p-0.5 rounded-lg border border-zinc-200 dark:border-white/10 mr-0.5 shrink-0">
              <button
                type="button"
                onClick={() => setViewMode('preview')}
                className={clsx(
                  'flex items-center gap-1 px-2.5 min-h-[36px] lg:min-h-0 lg:py-1 rounded-md text-[11px] font-semibold transition-all whitespace-nowrap',
                  viewMode === 'preview'
                    ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                )}
              >
                <Eye size={12} />
                <span className="hidden sm:inline">Preview</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('code')}
                className={clsx(
                  'flex items-center gap-1 px-2.5 min-h-[36px] lg:min-h-0 lg:py-1 rounded-md text-[11px] font-semibold transition-all whitespace-nowrap',
                  viewMode === 'code'
                    ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                )}
              >
                <Code2 size={12} />
                <span className="hidden sm:inline">Code</span>
              </button>
            </div>
          )}

          {/* Mobile More Actions Trigger Button */}
          <Tooltip content="More actions" side="bottom">
            <button
              ref={mobileActionsButtonRef}
              type="button"
              onClick={() => setIsMobileActionsOpen((prev) => !prev)}
              aria-label="More artifact actions"
              aria-haspopup="dialog"
              aria-expanded={isMobileActionsOpen}
              className="lg:hidden min-h-[40px] min-w-[40px] p-2 flex items-center justify-center rounded-lg border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors shrink-0"
            >
              <MoreHorizontal size={16} />
            </button>
          </Tooltip>

          {/* Desktop Toolbar: Hidden on mobile, full strip on desktop (>=1024px) */}
          <div className="hidden lg:flex items-center gap-1 shrink-0 py-1">
          {canAskAiEdit && (
            <Tooltip content={isAskAiOpen ? 'Hide Ask WesAI' : 'Ask WesAI to edit'} side="bottom">
              <button
                type="button"
                onClick={handleToggleAskAi}
                className={clsx(
                  'flex items-center gap-1 px-2.5 min-h-[40px] lg:min-h-0 lg:py-1 rounded-lg text-[11px] font-semibold transition-colors border whitespace-nowrap shrink-0',
                  isAskAiOpen || isAiEditing
                    ? 'bg-primary/15 border-primary/30 text-accent-ink'
                    : 'border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/70 dark:hover:bg-white/10'
                )}
                aria-label="Ask WesAI to edit this artifact"
                aria-expanded={isAskAiOpen}
              >
                {isAiEditing ? (
                  <Loader2 size={12} className="animate-spin" />
                ) : (
                  <Sparkles size={12} />
                )}
                <span>{isAiEditing ? 'Editing…' : 'Ask WesAI'}</span>
              </button>
            </Tooltip>
          )}

          {isHtmlArtifact && (
            <>
              <Tooltip content={isEditing ? 'Exit Editor' : 'Edit HTML'} side="bottom">
                <button
                  type="button"
                  onClick={handleToggleEdit}
                  className={clsx(
                    'flex items-center justify-center gap-1 px-2.5 lg:px-2 min-h-[40px] min-w-[40px] lg:min-h-0 lg:min-w-0 lg:py-1 rounded-lg text-[11px] font-semibold transition-colors border shrink-0',
                    isEditing
                      ? 'bg-primary/15 border-primary/30 text-accent-ink'
                      : 'border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-white/10'
                  )}
                  aria-label={isEditing ? 'Exit HTML editor' : 'Edit HTML artifact'}
                  aria-pressed={isEditing}
                >
                  <Pencil size={12} />
                  <span className="hidden sm:inline">{isEditing ? 'Editing' : 'Edit'}</span>
                </button>
              </Tooltip>

              <Tooltip content="Version History" side="bottom">
                <button
                  type="button"
                  onClick={() => {
                    setIsShareOpen(false);
                    setIsVersionsOpen((prev) => !prev);
                  }}
                  className={clsx(
                    'flex items-center justify-center gap-1 px-2.5 lg:px-2 min-h-[40px] lg:min-h-0 lg:py-1 rounded-lg text-[11px] font-semibold transition-colors border tabular-nums whitespace-nowrap shrink-0',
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
            </>
          )}

          {canShareArtifact && (
            <Tooltip content={sharePointer ? 'Manage Shared Link' : 'Share Read-Only Link'} side="bottom">
              <button
                type="button"
                onClick={() => {
                  setIsVersionsOpen(false);
                  setIsShareOpen((prev) => !prev);
                }}
                className={clsx(
                  'flex items-center justify-center gap-1 px-2.5 lg:px-2 min-h-[40px] min-w-[40px] lg:min-h-0 lg:min-w-0 lg:py-1 rounded-lg text-[11px] font-semibold transition-colors border shrink-0',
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
                <span className="hidden sm:inline">{sharePointer ? 'Shared' : 'Share'}</span>
              </button>
            </Tooltip>
          )}

          {viewMode === 'preview' &&
            (activeArtifact.kind === 'html' || activeArtifact.kind === 'svg') && (
              <Tooltip content="Reload Preview" side="bottom">
                <button
                  type="button"
                  onClick={() => setRefreshKey((k) => k + 1)}
                  className="min-h-[40px] min-w-[40px] lg:min-h-0 lg:min-w-0 p-2 lg:p-1.5 flex items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors shrink-0"
                  aria-label="Reload preview"
                >
                  <RotateCw size={15} />
                </button>
              </Tooltip>
            )}

          {viewMode === 'code' && !isEditing && activeArtifact.kind !== 'pdf' && (
            <Tooltip content={isWrapped ? 'Disable Wrapping' : 'Wrap Lines'} side="bottom">
              <button
                type="button"
                onClick={() => setIsWrapped((prev) => !prev)}
                className={clsx(
                  'min-h-[40px] min-w-[40px] lg:min-h-0 lg:min-w-0 p-2 lg:p-1.5 flex items-center justify-center rounded-lg transition-colors shrink-0',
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

          {canExportPdf && (
            <Tooltip content="Save / Print as PDF" side="bottom">
              <button
                type="button"
                onClick={handleExportPdf}
                className="min-h-[40px] min-w-[40px] lg:min-h-0 lg:min-w-0 p-2 lg:p-1.5 flex items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors shrink-0"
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
                className="min-h-[40px] min-w-[40px] lg:min-h-0 lg:min-w-0 p-2 lg:p-1.5 flex items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors shrink-0"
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
              className="min-h-[40px] min-w-[40px] lg:min-h-0 lg:min-w-0 p-2 lg:p-1.5 flex items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors shrink-0"
              aria-label="Download file"
            >
              <Download size={15} />
            </button>
          </Tooltip>

          <Tooltip content={isMaximized ? 'Restore Split View' : 'Expand Panel'} side="bottom">
            <button
              type="button"
              onClick={() => setIsMaximized((prev) => !prev)}
              className="hidden lg:flex p-1.5 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors shrink-0"
              aria-label={isMaximized ? 'Restore panel size' : 'Maximize panel'}
            >
              {isMaximized ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
            </button>
          </Tooltip>
          </div>

          <div className="w-px h-4 bg-zinc-200 dark:bg-white/10 mx-0.5 shrink-0" />

          {/* Close button (kept visible on mobile and desktop) */}
          <Tooltip content="Close (Esc)" side="bottom">
            <button
              type="button"
              onClick={closeArtifact}
              className="min-h-[44px] min-w-[44px] lg:min-h-0 lg:min-w-0 p-1.5 flex items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              aria-label="Close preview panel"
            >
              <X size={16} />
            </button>
          </Tooltip>
        </div>
      </header>

      {/* Centered Artifact Actions Modal (Mobile) */}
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
          <div className="relative z-10 w-full max-w-sm max-h-[85vh] flex flex-col rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#141418] shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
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
              {/* Ask WesAI */}
              {canAskAiEdit && (
                <button
                  type="button"
                  onClick={() => {
                    setIsMobileActionsOpen(false);
                    handleToggleAskAi();
                  }}
                  className={clsx(
                    'w-full min-h-[44px] flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium text-left transition-colors',
                    isAskAiOpen || isAiEditing
                      ? 'bg-primary/15 text-accent-ink font-semibold'
                      : 'text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/5 active:bg-zinc-200 dark:active:bg-white/10'
                  )}
                >
                  <div className="p-2 rounded-lg bg-primary/10 text-accent-ink shrink-0">
                    {isAiEditing ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-zinc-900 dark:text-white truncate">
                      {isAiEditing ? 'Editing Artifact…' : isAskAiOpen ? 'Hide Ask WesAI Editor' : 'Ask WesAI'}
                    </div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                      Request AI edits, additions, or redesigns
                    </div>
                  </div>
                </button>
              )}

              {/* Edit HTML Artifact */}
              {isHtmlArtifact && (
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
                      {isEditing ? 'Exit HTML Editor' : 'Edit HTML Source'}
                    </div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                      Directly edit and save HTML markup
                    </div>
                  </div>
                </button>
              )}

              {/* Version History */}
              {isHtmlArtifact && (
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
                      Browse or restore previous saves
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

              {/* Reload Preview */}
              {viewMode === 'preview' && (activeArtifact.kind === 'html' || activeArtifact.kind === 'svg') && (
                <button
                  type="button"
                  onClick={() => {
                    setIsMobileActionsOpen(false);
                    setRefreshKey((k) => k + 1);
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
                      Rerender current view frame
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
            </div>
          </div>
        </div>
      )}

      {/* Ask WesAI Inline Editor Bar */}
      {canAskAiEdit && isAskAiOpen && (
        <div className="px-3 sm:px-4 py-2.5 border-b border-zinc-200 dark:border-white/10 bg-zinc-50/95 dark:bg-[#141416] shrink-0 space-y-2">
          <form onSubmit={handleSubmitAiEdit} className="flex flex-wrap sm:flex-nowrap items-center gap-2">
            <div className="relative flex-1 min-w-[180px] flex items-center">
              <Sparkles
                size={13}
                className="absolute left-2.5 text-accent-ink pointer-events-none"
                aria-hidden="true"
              />
              <input
                ref={aiInputRef}
                type="text"
                value={aiPrompt}
                onChange={(e) => {
                  setAiPrompt(e.target.value);
                  if (aiError) setAiError(null);
                }}
                disabled={isAiEditing}
                maxLength={MAX_ARTIFACT_EDIT_INSTRUCTION_LEN}
                placeholder={`Ask WesAI to edit this ${activeArtifact.kind === 'code' ? activeArtifact.language || 'code' : activeArtifact.kind}...`}
                aria-label="Describe changes for WesAI"
                className="w-full pl-8 pr-3 py-1.5 min-h-[44px] sm:min-h-[38px] rounded-lg border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#0d0d0d] text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-primary disabled:opacity-60"
              />
            </div>

            <div className="flex items-center gap-1.5 ml-auto shrink-0">
              {aiUndoStack.length > 0 && !isAiEditing && (
                <Tooltip content="Revert last AI edit" side="bottom">
                  <button
                    type="button"
                    onClick={handleUndoAiEdit}
                    aria-label="Revert last AI edit"
                    className="inline-flex items-center gap-1 px-2.5 min-h-[44px] sm:min-h-[38px] rounded-lg border border-zinc-200 dark:border-white/10 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors"
                  >
                    <Undo2 size={12} />
                    <span>Undo</span>
                  </button>
                </Tooltip>
              )}

              {isAiEditing ? (
                <button
                  type="button"
                  onClick={handleCancelAiEdit}
                  className="inline-flex items-center gap-1.5 px-3 min-h-[36px] rounded-lg border border-zinc-300 dark:border-white/15 bg-white dark:bg-[#0d0d0d] text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors"
                >
                  <Square size={11} className="fill-current" />
                  <span>Stop</span>
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!aiPrompt.trim()}
                  className="inline-flex items-center gap-1.5 px-3 min-h-[36px] rounded-lg text-xs font-semibold bg-accent-solid hover:opacity-90 disabled:opacity-45 transition-opacity whitespace-nowrap"
                >
                  <ArrowUp size={13} />
                  <span>Apply</span>
                </button>
              )}
            </div>
          </form>

          {aiError && (
            <p
              role="alert"
              className="text-[11px] font-medium text-red-600 dark:text-red-400 leading-snug"
            >
              {aiError}
            </p>
          )}
        </div>
      )}

      {/* Save Version Bar (visible while editing HTML) */}
      {isHtmlArtifact && isEditing && (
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
          <button
            type="button"
            onClick={() => {
              updateActiveArtifactContent(draftContent);
              setViewMode('preview');
              setRefreshKey((k) => k + 1);
            }}
            className="px-2.5 py-1 rounded-md text-xs font-medium border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200/60 dark:hover:bg-white/10 transition-colors whitespace-nowrap"
          >
            Run Preview
          </button>
          <button
            type="button"
            onClick={handleSaveVersion}
            disabled={isSavingVersion}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold bg-accent-solid hover:opacity-90 disabled:opacity-50 transition-opacity whitespace-nowrap"
          >
            <Save size={12} />
            <span>{isSavingVersion ? 'Saving…' : 'Save Version'}</span>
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
                      onClick={() => setIsRevokeShareModalOpen(true)}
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
        {isHtmlArtifact && isVersionsOpen && (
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
                            onClick={() => setVersionToDelete(ver)}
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
        ) : viewMode === 'preview' &&
          (activeArtifact.kind === 'html' || activeArtifact.kind === 'svg') ? (
          <ArtifactPreview
            key={refreshKey}
            code={activeArtifact.content}
            language={activeArtifact.kind === 'svg' ? 'svg' : activeArtifact.language}
            fullHeight
          />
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
        ) : isHtmlArtifact && isEditing && viewMode === 'code' ? (
          <textarea
            ref={editorRef}
            value={draftContent}
            onChange={(e) => setDraftContent(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Tab') {
                e.preventDefault();
                const el = e.currentTarget;
                const start = el.selectionStart;
                const end = el.selectionEnd;
                const next = `${draftContent.slice(0, start)}  ${draftContent.slice(end)}`;
                setDraftContent(next);
                requestAnimationFrame(() => {
                  el.selectionStart = el.selectionEnd = start + 2;
                });
              }
            }}
            spellCheck={false}
            aria-label="HTML artifact source editor"
            className="dark-code-surface w-full h-full resize-none bg-[#141416] text-zinc-100 p-4 sm:p-5 font-mono text-[13px] leading-relaxed focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary custom-scrollbar"
          />
        ) : (
          <div className="dark-code-surface w-full h-full overflow-auto custom-scrollbar bg-[#141416] text-zinc-100">
            <pre
              className={clsx(
                '!bg-transparent !m-0 !p-4 sm:!p-5 min-h-full',
                !isWrapped && 'overflow-x-auto'
              )}
            >
              <code
                ref={codeRef}
                className={clsx(
                  `language-${activeArtifact.language || 'text'}`,
                  '!bg-transparent !text-[13px] leading-relaxed font-mono text-zinc-100',
                  isWrapped ? 'whitespace-pre-wrap break-words' : 'whitespace-pre'
                )}
              >
                {activeArtifact.content}
              </code>
            </pre>
          </div>
        )}
      </div>

      <ConfirmationModal
        isOpen={Boolean(versionToDelete)}
        onClose={() => setVersionToDelete(null)}
        onConfirm={handleConfirmDeleteVersion}
        title={versionToDelete ? `Delete Version v${versionToDelete.versionNumber}?` : 'Delete Version?'}
        message="This saved snapshot will be permanently removed from your version history."
        confirmLabel="Delete Version"
        variant="danger"
      />

      <ConfirmationModal
        isOpen={isRevokeShareModalOpen}
        onClose={() => setIsRevokeShareModalOpen(false)}
        onConfirm={handleConfirmRevokeShare}
        title="Revoke shared link?"
        message="Anyone using this link will no longer be able to view the artifact snapshot."
        confirmLabel="Revoke Link"
        variant="danger"
      />
    </aside>
  );
};

export default ArtifactPanel;
