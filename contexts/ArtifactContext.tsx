import React, { createContext, useContext, useState, useCallback, useMemo } from 'react';

export type ArtifactKind = 'html' | 'svg' | 'csv' | 'markdown' | 'pdf' | 'code';

export interface ArtifactItem {
  id: string;
  title: string;
  language: string;
  kind: ArtifactKind;
  content: string;
  fileName?: string | null;
  initialView?: 'preview' | 'code';
  sessionId?: string;
  sessionTitle?: string;
  timestamp?: number;
}

const LS_AUTO_OPEN_KEY = 'wesai_auto_open_artifacts';

function readInitialAutoOpen(): boolean {
  if (typeof window === 'undefined') return true;
  const raw = localStorage.getItem(LS_AUTO_OPEN_KEY);
  return raw === null ? true : raw === 'true';
}

interface ArtifactContextValue {
  activeArtifact: ArtifactItem | null;
  openArtifact: (item: ArtifactItem) => void;
  updateActiveArtifactContent: (content: string) => void;
  closeArtifact: () => void;
  autoOpenArtifacts: boolean;
  setAutoOpenArtifacts: (enabled: boolean) => void;
}

const ArtifactContext = createContext<ArtifactContextValue | undefined>(undefined);

export const ArtifactProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeArtifact, setActiveArtifact] = useState<ArtifactItem | null>(null);
  const [autoOpenArtifacts, setAutoOpenState] = useState<boolean>(readInitialAutoOpen);

  const openArtifact = useCallback((item: ArtifactItem) => {
    setActiveArtifact(item);
  }, []);

  const updateActiveArtifactContent = useCallback((content: string) => {
    setActiveArtifact((prev) => (prev ? { ...prev, content } : prev));
  }, []);

  const closeArtifact = useCallback(() => {
    setActiveArtifact(null);
  }, []);

  const setAutoOpenArtifacts = useCallback((enabled: boolean) => {
    setAutoOpenState(enabled);
    if (typeof window !== 'undefined') {
      localStorage.setItem(LS_AUTO_OPEN_KEY, String(enabled));
    }
  }, []);

  const value = useMemo(
    () => ({
      activeArtifact,
      openArtifact,
      updateActiveArtifactContent,
      closeArtifact,
      autoOpenArtifacts,
      setAutoOpenArtifacts,
    }),
    [activeArtifact, openArtifact, updateActiveArtifactContent, closeArtifact, autoOpenArtifacts, setAutoOpenArtifacts]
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
