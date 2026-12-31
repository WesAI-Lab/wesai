import { useState, useEffect, useRef, useCallback } from 'react';
import type { ArtifactItem } from '../contexts/ArtifactContext';
import type { ArtifactConsoleEntry } from '../utils/artifactContextUtils';
import { clearArtifactStorage, hasArtifactStorageData } from '../utils/artifactStorageBridge';
import { computeRepairErrorSignature, MAX_AUTO_REPAIR_ATTEMPTS } from '../utils/artifactRepairUtils';
import { repairArtifactWithAI } from '../services/geminiService';

type ToastType = 'success' | 'error' | 'info';

interface UseArtifactAutoRepairParams {
  activeArtifact: ArtifactItem | null;
  artifactKey: string;
  userId?: string | null;
  isRunnablePreviewArtifact: boolean;
  viewMode: 'preview' | 'code' | 'diff';
  isEditing: boolean;
  refreshKey: number;
  consoleLogs: ArtifactConsoleEntry[];
  clearConsoleLogs: () => void;
  setIsConsoleOpen: (open: boolean) => void;
  bumpRefreshKey: () => void;
  setDiffBaseline: (baseline: { content: string; label: string } | null) => void;
  updateActiveArtifactContent: (content: string) => void;
  setDraftContent: (content: string) => void;
  addToast: (message: string, type?: ToastType) => void;
}

export function useArtifactAutoRepair({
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
}: UseArtifactAutoRepairParams) {
  const [hasSavedAppData, setHasSavedAppData] = useState(false);
  const [autoRepairEnabled, setAutoRepairEnabled] = useState(true);
  const [repairStatus, setRepairStatus] = useState<'idle' | 'repairing' | 'repaired' | 'failed'>('idle');
  const [repairAttemptCount, setRepairAttemptCount] = useState(0);
  const [repairNote, setRepairNote] = useState<string | null>(null);
  const repairAttemptsRef = useRef(0);
  const attemptedErrorSigsRef = useRef<Set<string>>(new Set());
  const repairAbortRef = useRef<AbortController | null>(null);

  const resetRepairState = useCallback(() => {
    repairAbortRef.current?.abort();
    repairAbortRef.current = null;
    repairAttemptsRef.current = 0;
    attemptedErrorSigsRef.current.clear();
    setRepairStatus('idle');
    setRepairAttemptCount(0);
    setRepairNote(null);
  }, []);

  const handleReloadPreview = useCallback(() => {
    resetRepairState();
    clearConsoleLogs();
    setIsConsoleOpen(false);
    bumpRefreshKey();
  }, [resetRepairState, clearConsoleLogs, setIsConsoleOpen, bumpRefreshKey]);

  const handleResetAppData = useCallback(() => {
    if (!artifactKey) return;
    clearArtifactStorage(artifactKey, { userId });
    setHasSavedAppData(false);
    bumpRefreshKey();
    addToast('Cleared saved app data for this artifact', 'info');
  }, [artifactKey, userId, bumpRefreshKey, addToast]);

  useEffect(() => {
    setHasSavedAppData(hasArtifactStorageData(artifactKey, { userId }));
  }, [artifactKey, userId, refreshKey]);

  // Abort any in-flight repair when turning auto-repair off or unmounting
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
    setDraftContent,
    clearConsoleLogs,
    setIsConsoleOpen,
    bumpRefreshKey,
    addToast,
  ]);

  return {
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
  };
}
