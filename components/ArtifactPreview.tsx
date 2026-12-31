import React, { useMemo, useEffect, useRef, useState } from 'react';
import { buildArtifactSrcDoc } from '../utils/sandboxUtils';
import {
  applyArtifactStorageMutation,
  hasArtifactStorageData,
  isValidStorageBridgeMessage,
  readArtifactStorageSnapshot,
} from '../utils/artifactStorageBridge';

import {
  getPreviewViewportPreset,
  type PreviewViewportMode,
} from '../utils/previewViewportUtils';

export interface ConsoleLogEntry {
  level: 'log' | 'warn' | 'error';
  message: string;
  timestamp: number;
}

interface ArtifactPreviewProps {
  code: string;
  language: string;
  fileName?: string | null;
  fullHeight?: boolean;
  viewportMode?: PreviewViewportMode;
  /** Stable artifact key enabling isolated per-artifact localStorage persistence across edits and reloads. */
  storageKey?: string | null;
  userId?: string | null;
  onStorageChange?: (hasData: boolean) => void;
  onLogEntry?: (entry: ConsoleLogEntry) => void;
}

function useDocumentTheme(): 'light' | 'dark' {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof document === 'undefined') return 'light';
    return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
  });

  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
    const root = document.documentElement;
    const sync = () => setTheme(root.classList.contains('dark') ? 'dark' : 'light');
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  return theme;
}

const ArtifactPreview: React.FC<ArtifactPreviewProps> = ({
  code,
  language,
  fileName,
  fullHeight = false,
  viewportMode = 'desktop',
  storageKey = null,
  userId = null,
  onStorageChange,
  onLogEntry,
}) => {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const theme = useDocumentTheme();
  const viewportPreset = getPreviewViewportPreset(viewportMode);
  const isFramedViewport = viewportPreset.widthPx !== null;

  useEffect(() => {
    if (!onLogEntry && !storageKey) return;
    const handleMessage = (event: MessageEvent) => {
      if (!iframeRef.current || event.source !== iframeRef.current.contentWindow) {
        return;
      }
      if (event.data && event.data.type === 'WESAI_CONSOLE' && onLogEntry) {
        const level =
          event.data.level === 'warn' || event.data.level === 'error'
            ? event.data.level
            : 'log';
        onLogEntry({
          level,
          message: String(event.data.message ?? ''),
          timestamp: typeof event.data.timestamp === 'number' ? event.data.timestamp : Date.now(),
        });
        return;
      }
      if (storageKey && isValidStorageBridgeMessage(event.data)) {
        const changed = applyArtifactStorageMutation(storageKey, event.data, { userId });
        if (changed && onStorageChange) {
          onStorageChange(hasArtifactStorageData(storageKey, { userId }));
        }
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [onLogEntry, storageKey, userId, onStorageChange]);

  const srcDoc = useMemo(() => {
    const storageSeed = storageKey
      ? readArtifactStorageSnapshot(storageKey, { userId })
      : undefined;
    return buildArtifactSrcDoc(code, language, fileName, {
      scriptsEnabled: true,
      theme,
      storageSeed,
      storageBridgeEnabled: Boolean(storageKey),
    });
  }, [code, language, fileName, theme, storageKey, userId]);

  return (
    <div
      className={
        fullHeight
          ? 'w-full h-full bg-zinc-100/90 dark:bg-[#09090c] overflow-hidden relative group'
          : 'w-full h-[400px] bg-zinc-100/90 dark:bg-[#09090c] rounded-b-xl overflow-hidden border-t border-zinc-200 dark:border-white/5 relative group'
      }
    >
      {/* Background Grid Pattern for Transparency visualization */}
      <div
        className="absolute inset-0 z-0 opacity-15 pointer-events-none"
        style={{
          backgroundImage: 'radial-gradient(#888 1px, transparent 1px)',
          backgroundSize: '20px 20px',
        }}
      />

      {isFramedViewport ? (
        <div className="relative z-10 w-full h-full overflow-auto p-3 sm:p-5 flex justify-center items-stretch custom-scrollbar">
          <div
            style={{ width: `${viewportPreset.widthPx}px` }}
            className="shrink-0 h-full min-h-[440px] rounded-xl border border-zinc-300 dark:border-white/15 bg-white dark:bg-[#121212] shadow-lg overflow-hidden"
          >
            <iframe
              ref={iframeRef}
              srcDoc={srcDoc}
              className="w-full h-full border-0"
              sandbox="allow-scripts allow-forms allow-popups allow-modals allow-downloads"
              title={`Artifact Preview (${viewportPreset.label} ${viewportPreset.widthLabel})`}
            />
          </div>
        </div>
      ) : (
        <iframe
          ref={iframeRef}
          srcDoc={srcDoc}
          className="w-full h-full border-0 relative z-10 bg-white dark:bg-[#121212]"
          sandbox="allow-scripts allow-forms allow-popups allow-modals allow-downloads"
          title="Artifact Preview"
        />
      )}
    </div>
  );
};

export default ArtifactPreview;
