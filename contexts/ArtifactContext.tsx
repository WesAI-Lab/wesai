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

interface ArtifactContextValue {
  activeArtifact: ArtifactItem | null;
  openArtifact: (item: ArtifactItem) => void;
  closeArtifact: () => void;
}

const ArtifactContext = createContext<ArtifactContextValue | undefined>(undefined);

export const ArtifactProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeArtifact, setActiveArtifact] = useState<ArtifactItem | null>(null);

  const openArtifact = useCallback((item: ArtifactItem) => {
    setActiveArtifact(item);
  }, []);

  const closeArtifact = useCallback(() => {
    setActiveArtifact(null);
  }, []);

  const value = useMemo(
    () => ({ activeArtifact, openArtifact, closeArtifact }),
    [activeArtifact, openArtifact, closeArtifact]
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
