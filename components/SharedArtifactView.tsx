import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  ArrowLeft,
  BookmarkPlus,
  Check,
  Code2,
  Copy,
  Download,
  Eye,
  FileArchive,
  FileCode,
  FileSpreadsheet,
  FileText,
  GitFork,
  Globe,
  LayoutTemplate,
  Link2Off,
  Shapes,
} from 'lucide-react';
import ArtifactPreview, { type ConsoleLogEntry } from './ArtifactPreview';
import LoadingScreen from './LoadingScreen';
import PublicHeader from './PublicHeader';
import PublicFooter from './PublicFooter';
import WesAILogo from './WesAILogo';
import PreviewViewportBar from './artifact/PreviewViewportBar';
import ArtifactRuntimeConsole from './artifact/ArtifactRuntimeConsole';
import { MarkdownRenderers } from './MarkdownRenderers';
import { ArtifactProvider } from '../contexts/ArtifactContext';
import { getSharedArtifact, type SharedArtifact } from '../services/sharedArtifactService';
import { getFileExtensionForLanguage } from '../utils/fileUtils';
import { parseCSV } from '../utils/textUtils';
import { useClipboard } from '../hooks/useClipboard';
import { useIsShortViewport } from '../hooks/useIsMobile';
import { navigateToLocalPath } from '../utils/redirectUtils';
import { parseArtifactManifest } from '../utils/artifactManifestUtils';
import { isPreviewableArtifact, isRunnableLanguage } from '../utils/sandboxUtils';
import { downloadMultiFileAppZip } from '../utils/artifactZipUtils';
import type { PreviewViewportMode } from '../utils/previewViewportUtils';
import type { ArtifactConsoleEntry } from '../utils/artifactContextUtils';

interface SharedArtifactViewProps {
  shareId: string;
}

const SharedArtifactView: React.FC<SharedArtifactViewProps> = ({ shareId }) => {
  const [artifact, setArtifact] = useState<SharedArtifact | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'preview' | 'code'>('preview');
  const [activeManifestPath, setActiveManifestPath] = useState<string | null>(null);
  const [viewportMode, setViewportMode] = useState<PreviewViewportMode>('desktop');
  const [refreshKey, setRefreshKey] = useState(0);
  const [consoleLogs, setConsoleLogs] = useState<ArtifactConsoleEntry[]>([]);
  const [isConsoleOpen, setIsConsoleOpen] = useState(false);
  const { isCopied, copyToClipboard } = useClipboard();
  const isShortViewport = useIsShortViewport();
  const codeRef = useRef<HTMLElement>(null);

  const handleConsoleLogEntry = useCallback((entry: ConsoleLogEntry) => {
    setConsoleLogs((prev) => [...prev.slice(-199), entry]);
    if (entry.level === 'error') {
      setIsConsoleOpen(true);
    }
  }, []);

  const handleReloadPreview = useCallback(() => {
    setConsoleLogs([]);
    setRefreshKey((prev) => prev + 1);
  }, []);

  const errorCount = useMemo(
    () => consoleLogs.filter((entry) => entry.level === 'error').length,
    [consoleLogs]
  );

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setViewportMode('desktop');
    setConsoleLogs([]);
    setIsConsoleOpen(false);
    setRefreshKey(0);

    getSharedArtifact(shareId)
      .then((docData) => {
        if (cancelled) return;
        setArtifact(docData);
        if (docData) {
          document.title = `${docData.title} — WesAI Shared Artifact`;
          const previewable = isPreviewableArtifact(
            docData.content,
            docData.language,
            docData.fileName,
            docData.kind
          );
          setViewMode(previewable ? 'preview' : 'code');
          const parsedManifest = parseArtifactManifest(
            docData.content,
            docData.language,
            docData.fileName
          );
          setActiveManifestPath(parsedManifest ? parsedManifest.entry : null);
        } else {
          document.title = 'Artifact Not Found — WesAI';
        }
      })
      .catch(() => {
        if (cancelled) return;
        setError('Unable to load this shared artifact right now.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [shareId]);

  const manifest = useMemo(() => {
    if (!artifact) return null;
    return parseArtifactManifest(artifact.content, artifact.language, artifact.fileName);
  }, [artifact]);

  const resolvedManifestPath = useMemo(() => {
    if (!manifest) return null;
    if (activeManifestPath === '__raw__') return '__raw__';
    if (activeManifestPath && manifest.files.some((f) => f.path === activeManifestPath)) {
      return activeManifestPath;
    }
    return manifest.entry;
  }, [manifest, activeManifestPath]);

  const activeManifestFile = useMemo(() => {
    if (!manifest || !resolvedManifestPath || resolvedManifestPath === '__raw__') return null;
    return manifest.files.find((f) => f.path === resolvedManifestPath) || null;
  }, [manifest, resolvedManifestPath]);

  const activeCodeText = activeManifestFile
    ? activeManifestFile.content
    : artifact?.content ?? '';
  const activeCodeLanguage = activeManifestFile
    ? activeManifestFile.language
    : resolvedManifestPath === '__raw__'
      ? 'json'
      : artifact?.language || 'markup';

  useEffect(() => {
    if (artifact && viewMode === 'code' && codeRef.current && (window as any).Prism) {
      (window as any).Prism.highlightElement(codeRef.current);
    }
  }, [artifact, viewMode, resolvedManifestPath, activeCodeLanguage, activeCodeText]);

  const csvRows = useMemo(() => {
    if (artifact?.kind !== 'csv') return [];
    return parseCSV(artifact.content);
  }, [artifact]);

  const csvHeaders = csvRows[0] || [];
  const csvBody = csvRows.slice(1);

  const handleDownload = () => {
    if (!artifact) return;
    if (manifest) {
      const exported = downloadMultiFileAppZip({
        title: artifact.title,
        content: artifact.content,
        language: artifact.language,
        fileName: artifact.fileName,
      });
      if (exported) return;
    }
    const ext = getFileExtensionForLanguage(
      artifact.kind === 'svg' ? 'svg' : artifact.language
    );
    const baseName =
      artifact.fileName ||
      `${artifact.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.${ext}`;
    const blob = new Blob([artifact.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = baseName;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  };

  const handleForkAction = (action: 'chat' | 'template' | 'artifact') => {
    if (!artifact) return;
    try {
      sessionStorage.setItem('wesai_pending_fork_share_v1', JSON.stringify(artifact));
    } catch {
      // Fall back to ?forkShare= fetch in Workspace if sessionStorage is unavailable
    }
    navigateToLocalPath(
      `/?forkShare=${encodeURIComponent(artifact.id)}&action=${action}`
    );
  };

  if (loading) {
    return <LoadingScreen status="Loading shared artifact..." />;
  }

  if (error || !artifact) {
    return (
      <div className="min-h-[100dvh] overflow-x-hidden flex flex-col bg-[#f4f5f8] dark:bg-[#020202] text-zinc-900 dark:text-[#f3f4f7]">
        <PublicHeader activeRoute="share" />
        <main
          id="main"
          tabIndex={-1}
          className="flex-1 flex flex-col items-center justify-center p-6"
        >
          <div className="max-w-md w-full rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111113] p-8 text-center shadow-sm">
            <div className="w-12 h-12 mx-auto mb-4 rounded-xl bg-zinc-100 dark:bg-white/5 flex items-center justify-center text-zinc-500">
              <Link2Off size={22} />
            </div>
            <h1 className="text-xl font-semibold mb-2">
              {error ? 'Could not load artifact' : 'Link unavailable'}
            </h1>
            <p className="text-sm text-zinc-500 dark:text-zinc-400 mb-6">
              {error || 'This shared artifact link may have been revoked or does not exist.'}
            </p>
            <a
              href="/"
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                e.preventDefault();
                navigateToLocalPath('/');
              }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-accent-solid hover:opacity-90 transition-opacity"
            >
              <ArrowLeft size={15} />
              <span>Open WesAI</span>
            </a>
          </div>
        </main>
        <PublicFooter compact />
      </div>
    );
  }

  const isPreviewable = isPreviewableArtifact(
    artifact.content,
    artifact.language,
    artifact.fileName,
    artifact.kind
  );
  const isRunnable =
    artifact.kind === 'html' ||
    artifact.kind === 'svg' ||
    Boolean(manifest) ||
    isRunnableLanguage(artifact.language, artifact.fileName);

  const formatLabel = manifest
    ? `REACT MINI-APP · ${manifest.files.length} FILES`
    : artifact.kind.toUpperCase();

  const KindIcon =
    artifact.kind === 'html' || manifest
      ? Globe
      : artifact.kind === 'svg'
      ? Shapes
      : artifact.kind === 'csv'
      ? FileSpreadsheet
      : artifact.kind === 'markdown'
      ? FileText
      : FileCode;

  return (
    <div className="h-[100dvh] w-full overflow-x-hidden flex flex-col bg-[#f4f5f8] dark:bg-[#020202] text-zinc-900 dark:text-[#f3f4f7]">
      <header className="min-h-16 h-auto py-2 pt-[calc(0.5rem+env(safe-area-inset-top))] shrink-0 border-b border-zinc-200/80 dark:border-white/10 bg-white/90 dark:bg-[#0a0a0c]/90 backdrop-blur-md px-3 sm:px-6 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <a
            href="/"
            aria-label="Go to WesAI home"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              navigateToLocalPath('/');
            }}
            className="min-h-[44px] min-w-[44px] lg:min-h-0 lg:min-w-0 flex items-center justify-center shrink-0 opacity-90 hover:opacity-100 transition-opacity"
          >
            <WesAILogo variant="icon" size="small" />
          </a>
          <div className="w-px h-5 bg-zinc-200 dark:bg-white/10 shrink-0" />
          <div className="flex items-center gap-2 min-w-0">
            <KindIcon size={16} className="text-accent-ink shrink-0" />
            <div className="min-w-0">
              <h1 className="text-sm font-semibold truncate leading-tight">
                {artifact.title}
              </h1>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-tight tabular-nums truncate">
                Read-only snapshot · {formatLabel}
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isPreviewable && (
            <div className="flex items-center bg-zinc-200/70 dark:bg-white/5 p-0.5 rounded-lg border border-zinc-200 dark:border-white/10">
              <button
                type="button"
                onClick={() => setViewMode('preview')}
                className={clsx(
                  'min-h-[44px] lg:min-h-0 flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all',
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
                  'min-h-[44px] lg:min-h-0 flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all',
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

          <button
            type="button"
            onClick={() => copyToClipboard(activeCodeText)}
            className="min-h-[44px] min-w-[44px] lg:min-h-0 lg:min-w-0 flex items-center justify-center p-2 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors"
            aria-label={isCopied ? 'Copied content' : 'Copy content'}
            title={manifest && activeManifestFile ? `Copy ${activeManifestFile.path}` : 'Copy source'}
          >
            {isCopied ? <Check size={15} className="text-emerald-500" /> : <Copy size={15} />}
          </button>

          <button
            type="button"
            onClick={handleDownload}
            className="min-h-[44px] min-w-[44px] lg:min-h-0 lg:min-w-0 inline-flex items-center justify-center gap-1.5 px-2 py-2 lg:py-1.5 rounded-lg text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors"
            aria-label={manifest ? 'Download multi-file ZIP' : 'Download artifact'}
            title={manifest ? 'Download project as ZIP' : 'Download file'}
          >
            {manifest ? <FileArchive size={15} /> : <Download size={15} />}
            {manifest && <span className="hidden xl:inline">ZIP</span>}
          </button>

          <button
            type="button"
            onClick={() => handleForkAction('artifact')}
            title="Save directly to your Private Artifacts"
            aria-label="Save to Private Artifacts"
            className="min-h-[44px] min-w-[44px] lg:min-h-0 lg:min-w-0 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors shrink-0"
          >
            <BookmarkPlus size={14} aria-hidden="true" />
            <span className="hidden md:inline">Save Artifact</span>
          </button>

          <button
            type="button"
            onClick={() => handleForkAction('template')}
            title="Save this shared artifact to your Templates Library"
            aria-label="Save as Template"
            className="min-h-[44px] min-w-[44px] lg:min-h-0 lg:min-w-0 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors shrink-0"
          >
            <LayoutTemplate size={14} aria-hidden="true" />
            <span className="hidden xl:inline">Save Template</span>
          </button>

          <button
            type="button"
            onClick={() => handleForkAction('chat')}
            title="Fork this artifact into a WesAI chat session"
            aria-label="Fork into Chat"
            className="min-h-[44px] min-w-[44px] lg:min-h-0 lg:min-w-0 inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold bg-accent-solid hover:opacity-90 transition-opacity shrink-0"
          >
            <GitFork size={14} aria-hidden="true" />
            <span className="hidden sm:inline">Fork into Chat</span>
          </button>

          <a
            href="/"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              navigateToLocalPath('/');
            }}
            className="hidden xl:inline-flex items-center gap-1.5 ml-0.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors"
          >
            Open WesAI
          </a>
        </div>
      </header>

      <main id="main" tabIndex={-1} className="flex-1 min-h-0 overflow-hidden bg-white dark:bg-[#0d0d0d]">
        {viewMode === 'preview' && isRunnable ? (
          <div className="w-full h-full flex flex-col overflow-hidden">
            <PreviewViewportBar
              viewportMode={viewportMode}
              onChangeViewportMode={setViewportMode}
              onReload={handleReloadPreview}
            />
            <div className="flex-1 min-h-0">
              <ArtifactPreview
                key={`${artifact.id}-${refreshKey}`}
                code={artifact.content}
                language={artifact.kind === 'svg' ? 'svg' : artifact.language}
                fileName={artifact.fileName}
                viewportMode={viewportMode}
                fullHeight
                onLogEntry={handleConsoleLogEntry}
              />
            </div>
            <ArtifactRuntimeConsole
              consoleLogs={consoleLogs}
              errorCount={errorCount}
              isConsoleOpen={isConsoleOpen}
              isShortViewport={isShortViewport}
              repairStatus="idle"
              repairAttemptCount={0}
              repairNote={null}
              autoRepairEnabled={false}
              hasSavedAppData={false}
              showAutoRepair={false}
              showFixWithWesAI={false}
              onToggleConsole={() => setIsConsoleOpen((prev) => !prev)}
              onToggleAutoRepair={() => {}}
              onResetAppData={() => {}}
              onFixWithWesAI={() => {}}
              onClearConsoleLogs={() => setConsoleLogs([])}
            />
          </div>
        ) : viewMode === 'preview' && artifact.kind === 'csv' ? (
          <div className="w-full h-full overflow-auto custom-scrollbar" role="region" aria-label="Shared CSV table" tabIndex={0}>
            <table className="min-w-full text-left text-sm whitespace-nowrap">
              <caption className="sr-only">{artifact.title}</caption>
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
              <tbody className="divide-y divide-zinc-200 dark:divide-white/5">
                {csvBody.map((row, ri) => (
                  <tr key={ri} className="hover:bg-zinc-50 dark:hover:bg-white/[0.02]">
                    {csvHeaders.map((_, ci) => (
                      <td
                        key={ci}
                        className="px-4 py-2 text-zinc-700 dark:text-zinc-300 border-r border-zinc-200/60 dark:border-white/5 last:border-r-0"
                      >
                        {row[ci] ?? ''}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : viewMode === 'preview' && artifact.kind === 'markdown' ? (
          <ArtifactProvider>
            <div className="w-full h-full overflow-auto px-4 py-5 sm:px-6 sm:py-8 pb-[calc(1.25rem+env(safe-area-inset-bottom))] custom-scrollbar">
              <article className="max-w-3xl mx-auto text-[15px] leading-7 text-zinc-800 dark:text-zinc-200 [&>*:first-child]:mt-0">
                <ReactMarkdown remarkPlugins={[remarkGfm]} components={MarkdownRenderers}>
                  {artifact.content}
                </ReactMarkdown>
              </article>
            </div>
          </ArtifactProvider>
        ) : (
          <div className="w-full h-full flex flex-col bg-[#0f1117] text-zinc-100 overflow-hidden dark-code-surface">
            {manifest && (
              <div
                role="tablist"
                aria-label="Shared mini-app manifest files"
                className="shrink-0 flex items-center gap-0.5 overflow-x-auto bg-[#171923] border-b border-white/10 px-2 custom-scrollbar"
              >
                {manifest.files.map((file) => {
                  const isActive = resolvedManifestPath === file.path;
                  const isEntry = file.path === manifest.entry;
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
                      <span>{file.path}</span>
                      {isEntry && (
                        <span className="text-[10px] uppercase tracking-wider text-zinc-400">
                          entry
                        </span>
                      )}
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
            <div className="flex-1 min-h-0 overflow-auto p-4 sm:p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] custom-scrollbar">
              <pre className="!bg-transparent !m-0 text-xs sm:text-sm font-mono whitespace-pre-wrap break-words">
                <code ref={codeRef} className={`language-${activeCodeLanguage}`}>
                  {activeCodeText}
                </code>
              </pre>
            </div>
          </div>
        )}
      </main>
      <PublicFooter compact />
    </div>
  );
};

export default SharedArtifactView;
