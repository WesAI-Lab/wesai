import { useState, useEffect, useRef, useMemo, useCallback, type MutableRefObject } from 'react';
import type { ArtifactItem } from '../contexts/ArtifactContext';
import type { ConfirmFn } from '../contexts/ConfirmationContext';
import {
  deleteArtifactVersion,
  getCachedArtifactVersions,
  getNextVersionNumber,
  loadArtifactVersions,
  saveArtifactVersion,
  type ArtifactVersion,
} from '../services/artifactVersionService';
import { hasVersionContentChanged, selectMatchedArtifactVersions } from '../utils/artifactVersionUtils';
import {
  SHARED_ARTIFACTS_CHANGE_EVENT,
  getCachedSharePointer,
  publishSharedArtifact,
  revokeSharedArtifact,
  type CachedSharePointer,
} from '../services/sharedArtifactService';
import { buildShareUrl, isShareableArtifactKind } from '../utils/sharedArtifactUtils';

type ToastType = 'success' | 'error' | 'info';

interface UseArtifactShareAndVersionsParams {
  activeArtifact: ArtifactItem | null;
  artifactKey: string;
  isEditableArtifact: boolean;
  isEditing: boolean;
  draftContent: string;
  originalContentRef: MutableRefObject<string>;
  diffBaseline: { content: string; label: string } | null;
  userId?: string;
  setDraftContent: (content: string) => void;
  updateActiveArtifactContent: (content: string) => void;
  bumpRefreshKey: () => void;
  setIsVersionsOpen: (open: boolean) => void;
  setIsShareOpen: (open: boolean) => void;
  confirm: ConfirmFn;
  addToast: (message: string, type?: ToastType) => void;
}

export function useArtifactShareAndVersions({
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
}: UseArtifactShareAndVersionsParams) {
  const [versionNote, setVersionNote] = useState('');
  const [versions, setVersions] = useState<ArtifactVersion[]>([]);
  const [activeVersionId, setActiveVersionId] = useState<string | null>(null);
  const [isSavingVersion, setIsSavingVersion] = useState(false);
  const [selectedDiffVersionId, setSelectedDiffVersionId] = useState<string | null>(null);
  const [sharePointer, setSharePointer] = useState<CachedSharePointer | null>(null);
  const [isPublishingShare, setIsPublishingShare] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const hydratedArtifactKeyRef = useRef<string | null>(null);

  const latestSavedContent = useMemo(() => {
    if (versions.length > 0) return versions[0].content;
    return originalContentRef.current || activeArtifact?.content || '';
  }, [versions, activeArtifact?.content, originalContentRef]);

  const activeVersion = useMemo(
    () => versions.find((v) => v.id === activeVersionId) || null,
    [versions, activeVersionId]
  );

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

  // Refresh local version badge list whenever a chat update sets a new diff baseline
  useEffect(() => {
    if (!activeArtifact || !isEditableArtifact || !artifactKey || !diffBaseline) return;
    const baselineSource = activeArtifact.content || originalContentRef.current;
    const matched = selectMatchedArtifactVersions(
      getCachedArtifactVersions(userId, artifactKey),
      baselineSource
    );
    if (matched.length > 0) {
      setVersions(matched);
      setActiveVersionId(matched[0].id);
    }
  }, [activeArtifact, isEditableArtifact, artifactKey, diffBaseline, originalContentRef, userId]);

  const canShareArtifact = Boolean(activeArtifact && isShareableArtifactKind(activeArtifact.kind));

  useEffect(() => {
    if (!activeArtifact || !artifactKey || !canShareArtifact) {
      setSharePointer(null);
      return;
    }
    const syncPointer = () => setSharePointer(getCachedSharePointer(userId, artifactKey));
    syncPointer();
    if (typeof window === 'undefined') return;
    window.addEventListener(SHARED_ARTIFACTS_CHANGE_EVENT, syncPointer);
    return () => window.removeEventListener(SHARED_ARTIFACTS_CHANGE_EVENT, syncPointer);
  }, [activeArtifact?.id, artifactKey, canShareArtifact, userId]);

  const shareUrl = useMemo(() => {
    if (!sharePointer || typeof window === 'undefined') return '';
    try {
      return buildShareUrl(window.location.origin, sharePointer.shareId);
    } catch {
      return '';
    }
  }, [sharePointer]);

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

    const openedSourceContent = activeArtifact.content;
    const cached = selectMatchedArtifactVersions(
      getCachedArtifactVersions(userId, artifactKey),
      openedSourceContent
    );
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
    loadArtifactVersions(userId, artifactKey)
      .then((remote) => {
        if (cancelled) return;
        const matchedRemote = selectMatchedArtifactVersions(remote, openedSourceContent);
        setVersions(matchedRemote);
        if (matchedRemote.length > 0) {
          const latest = matchedRemote[0];
          setActiveVersionId(latest.id);
          setDraftContent(latest.content);
          updateActiveArtifactContent(latest.content);
          bumpRefreshKey();
        } else {
          setActiveVersionId(null);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [activeArtifact?.id, artifactKey, isEditableArtifact, userId, setDraftContent, updateActiveArtifactContent, bumpRefreshKey]);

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
  }, [sharePointer, artifactKey, confirm, userId, setIsShareOpen, addToast]);

  const handleSaveVersion = useCallback(async () => {
    if (!activeArtifact || !isEditableArtifact || !artifactKey || isSavingVersion) return;
    const nextContent = isEditing ? draftContent : activeArtifact.content;
    const baseline =
      versions.length > 0 ? versions[0].content : (originalContentRef.current || activeArtifact.content);
    if (!hasVersionContentChanged(nextContent, baseline)) {
      addToast('No changes to save', 'info');
      return;
    }

    setIsSavingVersion(true);
    try {
      let currentVersions = [...versions];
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
  }, [
    activeArtifact,
    isEditableArtifact,
    artifactKey,
    isSavingVersion,
    isEditing,
    draftContent,
    versions,
    originalContentRef,
    userId,
    versionNote,
    updateActiveArtifactContent,
    setDraftContent,
    bumpRefreshKey,
    addToast,
  ]);

  const handleRestoreVersion = useCallback(
    (ver: ArtifactVersion) => {
      setActiveVersionId(ver.id);
      setDraftContent(ver.content);
      updateActiveArtifactContent(ver.content);
      bumpRefreshKey();
      setIsVersionsOpen(false);
      addToast(`Restored v${ver.versionNumber}${ver.label ? ` · ${ver.label}` : ''}`, 'info');
    },
    [setDraftContent, updateActiveArtifactContent, bumpRefreshKey, setIsVersionsOpen, addToast]
  );

  const handleRequestDeleteVersion = useCallback(
    (ver: ArtifactVersion) => {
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
    },
    [artifactKey, confirm, userId, activeVersionId, versions, addToast]
  );

  return {
    versionNote,
    setVersionNote,
    versions,
    setVersions,
    activeVersionId,
    setActiveVersionId,
    activeVersion,
    isSavingVersion,
    selectedDiffVersionId,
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
  };
}
