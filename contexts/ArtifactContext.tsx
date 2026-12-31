import React, { createContext, useContext, useState, useCallback, useMemo, useRef } from 'react';
import type { ArtifactConsoleEntry } from '../utils/artifactContextUtils';
import { computeArtifactKey } from '../utils/artifactVersionUtils';

export type ArtifactKind = 'html' | 'svg' | 'csv' | 'markdown' | 'pdf' | 'code';

export interface ArtifactItem {
  id: string;
  privateArtifactId?: string;
  publishedTemplateId?: string;
  projectId?: string;
  title: string;
  language: string;
  kind: ArtifactKind;
  content: string;
  fileName?: string | null;
  artifactKey?: string;
  initialView?: 'preview' | 'code';
  initialEdit?: boolean;
  sessionId?: string;
  sessionTitle?: string;
  messageId?: string;
  timestamp?: number;
}

export interface ArtifactDiffBaseline {
  content: string;
  label: string;
}

export type PendingChatAction =
  | { type: 'focus'; seq: number }
  | { type: 'send'; text: string; seq: number };

const LS_AUTO_OPEN_KEY = 'wesai_auto_open_artifacts';
const MAX_STORED_CONSOLE_LOGS = 100;

function readInitialAutoOpen(): boolean {
  if (typeof window === 'undefined') return true;
  const raw = localStorage.getItem(LS_AUTO_OPEN_KEY);
  return raw === null ? true : raw === 'true';
}

interface ArtifactContextValue {
  activeArtifact: ArtifactItem | null;
  isPanelOpen: boolean;
  openArtifact: (item: ArtifactItem) => void;
  minimizeArtifact: () => void;
  reopenArtifact: () => void;
  updateActiveArtifactContent: (content: string) => void;
  updateActiveArtifactMeta: (meta: Partial<Pick<ArtifactItem, 'privateArtifactId' | 'publishedTemplateId' | 'projectId' | 'artifactKey' | 'title' | 'fileName' | 'language' | 'kind' | 'content' | 'sessionId' | 'sessionTitle' | 'messageId'>>) => void;
  closeArtifact: () => void;
  autoOpenArtifacts: boolean;
  setAutoOpenArtifacts: (enabled: boolean) => void;
  consoleLogs: ArtifactConsoleEntry[];
  pushConsoleLog: (entry: ArtifactConsoleEntry) => void;
  clearConsoleLogs: () => void;
  artifactContextEnabled: boolean;
  setArtifactContextEnabled: (enabled: boolean) => void;
  diffBaseline: ArtifactDiffBaseline | null;
  setDiffBaseline: (baseline: ArtifactDiffBaseline | null) => void;
  refreshKey: number;
  bumpRefreshKey: () => void;
  pendingChatAction: PendingChatAction | null;
  requestChatFocus: () => void;
  requestChatSend: (text: string) => void;
  clearPendingChatAction: () => void;
}

const ArtifactContext = createContext<ArtifactContextValue | undefined>(undefined);

export const ArtifactProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeArtifact, setActiveArtifact] = useState<ArtifactItem | null>(null);
  const [isPanelOpen, setIsPanelOpen] = useState(false);
  const [autoOpenArtifacts, setAutoOpenState] = useState<boolean>(readInitialAutoOpen);
  const [consoleLogs, setConsoleLogs] = useState<ArtifactConsoleEntry[]>([]);
  const [artifactContextEnabled, setArtifactContextEnabled] = useState(true);
  const [diffBaseline, setDiffBaseline] = useState<ArtifactDiffBaseline | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [pendingChatAction, setPendingChatAction] = useState<PendingChatAction | null>(null);

  const activeArtifactIdRef = useRef<string | null>(null);
  const chatActionSeqRef = useRef(0);

  const openArtifact = useCallback((item: ArtifactItem) => {
    const isDifferent = activeArtifactIdRef.current !== item.id;
    activeArtifactIdRef.current = item.id;
    const stableKey =
      item.artifactKey ||
      computeArtifactKey({
        id: item.id,
        sessionId: item.sessionId,
        fileName: item.fileName,
        title: item.title,
        messageId: item.messageId,
      });
    setActiveArtifact({ ...item, artifactKey: stableKey });
    setIsPanelOpen(true);
    setArtifactContextEnabled(true);
    if (isDifferent) {
      setConsoleLogs([]);
      setDiffBaseline(null);
      setRefreshKey((k) => k + 1);
    }
  }, []);

  const minimizeArtifact = useCallback(() => {
    setIsPanelOpen(false);
  }, []);

  const reopenArtifact = useCallback(() => {
    if (activeArtifactIdRef.current) {
      setIsPanelOpen(true);
    }
  }, []);

  const updateActiveArtifactContent = useCallback((content: string) => {
    setActiveArtifact((prev) => (prev ? { ...prev, content } : prev));
  }, []);

  const updateActiveArtifactMeta = useCallback(
    (meta: Partial<Pick<ArtifactItem, 'privateArtifactId' | 'publishedTemplateId' | 'projectId' | 'artifactKey' | 'title' | 'fileName' | 'language' | 'kind' | 'content' | 'sessionId' | 'sessionTitle' | 'messageId'>>) => {
      setActiveArtifact((prev) => (prev ? { ...prev, ...meta } : prev));
    },
    []
  );

  const closeArtifact = useCallback(() => {
    activeArtifactIdRef.current = null;
    setActiveArtifact(null);
    setIsPanelOpen(false);
    setConsoleLogs([]);
    setDiffBaseline(null);
    setArtifactContextEnabled(true);
  }, []);

  const setAutoOpenArtifacts = useCallback((enabled: boolean) => {
    setAutoOpenState(enabled);
    if (typeof window !== 'undefined') {
      localStorage.setItem(LS_AUTO_OPEN_KEY, String(enabled));
    }
  }, []);

  const pushConsoleLog = useCallback((entry: ArtifactConsoleEntry) => {
    setConsoleLogs((prev) => [...prev.slice(-(MAX_STORED_CONSOLE_LOGS - 1)), entry]);
  }, []);

  const clearConsoleLogs = useCallback(() => {
    setConsoleLogs([]);
  }, []);

  const bumpRefreshKey = useCallback(() => {
    setRefreshKey((k) => k + 1);
  }, []);

  const requestChatFocus = useCallback(() => {
    chatActionSeqRef.current += 1;
    setPendingChatAction({ type: 'focus', seq: chatActionSeqRef.current });
  }, []);

  const requestChatSend = useCallback((text: string) => {
    chatActionSeqRef.current += 1;
    setPendingChatAction({ type: 'send', text, seq: chatActionSeqRef.current });
  }, []);

  const clearPendingChatAction = useCallback(() => {
    setPendingChatAction(null);
  }, []);

  const value = useMemo(
    () => ({
      activeArtifact,
      isPanelOpen,
      openArtifact,
      minimizeArtifact,
      reopenArtifact,
      updateActiveArtifactContent,
      updateActiveArtifactMeta,
      closeArtifact,
      autoOpenArtifacts,
      setAutoOpenArtifacts,
      consoleLogs,
      pushConsoleLog,
      clearConsoleLogs,
      artifactContextEnabled,
      setArtifactContextEnabled,
      diffBaseline,
      setDiffBaseline,
      refreshKey,
      bumpRefreshKey,
      pendingChatAction,
      requestChatFocus,
      requestChatSend,
      clearPendingChatAction,
    }),
    [
      activeArtifact,
      isPanelOpen,
      openArtifact,
      minimizeArtifact,
      reopenArtifact,
      updateActiveArtifactContent,
      updateActiveArtifactMeta,
      closeArtifact,
      autoOpenArtifacts,
      setAutoOpenArtifacts,
      consoleLogs,
      pushConsoleLog,
      clearConsoleLogs,
      artifactContextEnabled,
      diffBaseline,
      refreshKey,
      bumpRefreshKey,
      pendingChatAction,
      requestChatFocus,
      requestChatSend,
      clearPendingChatAction,
    ]
  );

  return <ArtifactContext.Provider value={value}>{children}</ArtifactContext.Provider>;
};

export const useArtifact = () => {
  const ctx = useContext(ArtifactContext);
  if (!ctx) {
    throw new Error('useArtifact must be used within an ArtifactProvider');
  }
  return ctx;
};

