import React, { useEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  ArrowLeft,
  Check,
  Code2,
  Copy,
  Download,
  Eye,
  FileCode,
  FileSpreadsheet,
  FileText,
  GitFork,
  Globe,
  LayoutTemplate,
  Link2Off,
  Shapes,
} from 'lucide-react';
import ArtifactPreview from './ArtifactPreview';
import LoadingScreen from './LoadingScreen';
import WesAILogo from './WesAILogo';
import PublicHeader from './PublicHeader';
import PublicFooter from './PublicFooter';
import { MarkdownRenderers } from './MarkdownRenderers';
import { ArtifactProvider } from '../contexts/ArtifactContext';
import { getSharedArtifact, type SharedArtifact } from '../services/sharedArtifactService';
import { getFileExtensionForLanguage } from '../utils/fileUtils';
import { parseCSV } from '../utils/textUtils';
import { useClipboard } from '../hooks/useClipboard';
import { navigateToLocalPath } from '../utils/redirectUtils';

interface SharedArtifactViewProps {
  shareId: string;
}

const SharedArtifactView: React.FC<SharedArtifactViewProps> = ({ shareId }) => {
  const [artifact, setArtifact] = useState<SharedArtifact | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'preview' | 'code'>('preview');
  const { isCopied, copyToClipboard } = useClipboard();
  const codeRef = useRef<HTMLElement>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    getSharedArtifact(shareId)
      .then((docData) => {
        if (cancelled) return;
        setArtifact(docData);
        if (docData) {
          document.title = `${docData.title} — WesAI Shared Artifact`;
          setViewMode(docData.kind === 'code' ? 'code' : 'preview');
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

  useEffect(() => {
    if (artifact && viewMode === 'code' && codeRef.current && (window as any).Prism) {
      (window as any).Prism.highlightElement(codeRef.current);
    }
  }, [artifact, viewMode]);

  const csvRows = useMemo(() => {
    if (artifact?.kind !== 'csv') return [];
    return parseCSV(artifact.content);
  }, [artifact]);

  const csvHeaders = csvRows[0] || [];
  const csvBody = csvRows.slice(1);

  const handleDownload = () => {
    if (!artifact) return;
    const ext = getFileExtensionForLanguage(
      artifact.kind === 'svg' ? 'svg' : artifact.language
    );
    const baseName = artifact.fileName || `${artifact.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.${ext}`;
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

  const handleForkAction = (action: 'chat' | 'template') => {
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

  const isPreviewable = artifact.kind !== 'code';
  const KindIcon =
    artifact.kind === 'html'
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
            <WesAILogo variant="icon" className="w-7 h-7" />
          </a>
          <div className="w-px h-5 bg-zinc-200 dark:bg-white/10 shrink-0" />
          <div className="flex items-center gap-2 min-w-0">
            <KindIcon size={16} className="text-accent-ink shrink-0" />
            <div className="min-w-0">
              <h1 className="text-sm font-semibold truncate leading-tight">
                {artifact.title}
              </h1>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-tight">
                Read-only snapshot · {artifact.kind.toUpperCase()}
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
            onClick={() => copyToClipboard(artifact.content)}
            className="min-h-[44px] min-w-[44px] lg:min-h-0 lg:min-w-0 flex items-center justify-center p-2 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors"
            aria-label={isCopied ? 'Copied content' : 'Copy content'}
          >
            {isCopied ? <Check size={15} className="text-emerald-500" /> : <Copy size={15} />}
          </button>

          <button
            type="button"
            onClick={handleDownload}
            className="min-h-[44px] min-w-[44px] lg:min-h-0 lg:min-w-0 flex items-center justify-center p-2 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors"
            aria-label="Download artifact"
          >
            <Download size={15} />
          </button>

          <button
            type="button"
            onClick={() => handleForkAction('template')}
            title="Save this shared artifact to your Templates Library"
            aria-label="Save as Template"
            className="min-h-[44px] min-w-[44px] lg:min-h-0 lg:min-w-0 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors shrink-0"
          >
            <LayoutTemplate size={14} aria-hidden="true" />
            <span className="hidden md:inline">Save Template</span>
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
            className="hidden lg:inline-flex items-center gap-1.5 ml-0.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors"
          >
            Open WesAI
          </a>
        </div>
      </header>

      <main id="main" tabIndex={-1} className="flex-1 min-h-0 overflow-hidden bg-white dark:bg-[#0d0d0d]">
        {viewMode === 'preview' && (artifact.kind === 'html' || artifact.kind === 'svg') ? (
          <ArtifactPreview
            code={artifact.content}
            language={artifact.kind === 'svg' ? 'svg' : artifact.language}
            fullHeight
          />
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
          <div className="w-full h-full overflow-auto p-4 sm:p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] bg-[#0f1117] text-zinc-100 custom-scrollbar dark-code-surface">
            <pre className="text-xs sm:text-sm font-mono whitespace-pre-wrap break-words">
              <code ref={codeRef} className={`language-${artifact.language || 'markup'}`}>
                {artifact.content}
              </code>
            </pre>
          </div>
        )}
      </main>
      <PublicFooter compact />
    </div>
  );
};

export default SharedArtifactView;
