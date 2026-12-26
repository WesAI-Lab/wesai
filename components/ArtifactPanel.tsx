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
} from 'lucide-react';
import { useArtifact } from '../contexts/ArtifactContext';
import ArtifactPreview from './ArtifactPreview';
import Tooltip from './Tooltip';
import { useClipboard } from '../hooks/useClipboard';
import { getFileExtensionForLanguage } from '../utils/fileUtils';
import { parseCSV } from '../utils/textUtils';
import { printHtmlAsPdf } from '../utils/artifactExtractor';

const MIN_WIDTH = 340;
const DEFAULT_WIDTH_RATIO = 0.46;
const MAX_WIDTH_RATIO = 0.72;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const ArtifactPanel: React.FC = () => {
  const { activeArtifact, closeArtifact } = useArtifact();
  const { isCopied, copyToClipboard } = useClipboard();

  const [viewMode, setViewMode] = useState<'preview' | 'code'>('preview');
  const [isWrapped, setIsWrapped] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [panelWidth, setPanelWidth] = useState<number>(() => {
    if (typeof window === 'undefined') return 560;
    return Math.max(MIN_WIDTH, Math.round(window.innerWidth * DEFAULT_WIDTH_RATIO));
  });
  const [isResizing, setIsResizing] = useState(false);
  const [pdfBlobUrl, setPdfBlobUrl] = useState<string | null>(null);

  const codeRef = useRef<HTMLElement>(null);
  const markdownContainerRef = useRef<HTMLDivElement>(null);

  const isPreviewable =
    activeArtifact?.kind === 'html' ||
    activeArtifact?.kind === 'svg' ||
    activeArtifact?.kind === 'csv' ||
    activeArtifact?.kind === 'markdown';

  const canExportPdf =
    activeArtifact?.kind === 'markdown' ||
    activeArtifact?.kind === 'html' ||
    activeArtifact?.kind === 'csv';

  // Reset view mode when opening a new artifact
  useEffect(() => {
    if (!activeArtifact) return;
    setIsMaximized(false);
    if (activeArtifact.kind === 'code') {
      setViewMode('code');
    } else if (activeArtifact.kind === 'pdf') {
      setViewMode('preview');
    } else {
      setViewMode(activeArtifact.initialView || 'preview');
    }
    setRefreshKey((k) => k + 1);
  }, [activeArtifact?.id, activeArtifact?.initialView, activeArtifact?.kind]);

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

  // Close on Escape key
  useEffect(() => {
    if (!activeArtifact) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isMaximized) {
          setIsMaximized(false);
        } else {
          closeArtifact();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeArtifact, closeArtifact, isMaximized]);

  // Drag-to-resize left handle on desktop
  useEffect(() => {
    if (!isResizing) return;
    let animFrame: number | null = null;

    const handleMouseMove = (e: MouseEvent) => {
      if (animFrame) cancelAnimationFrame(animFrame);
      animFrame = requestAnimationFrame(() => {
        const maxWidth = Math.max(MIN_WIDTH, Math.round(window.innerWidth * MAX_WIDTH_RATIO));
        const nextWidth = Math.min(maxWidth, Math.max(MIN_WIDTH, window.innerWidth - e.clientX));
        setPanelWidth(nextWidth);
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
      const headHtml = `<tr>${csvHeaders.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr>`;
      const bodyHtml = csvBody
        .map((row) => `<tr>${row.map((c) => `<td>${escapeHtml(c)}</td>`).join('')}</tr>`)
        .join('');
      printHtmlAsPdf(
        activeArtifact.title,
        `<h1>${escapeHtml(activeArtifact.title)}</h1><table><thead>${headHtml}</thead><tbody>${bodyHtml}</tbody></table>`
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

  return (
    <aside
      className={clsx(
        'flex flex-col bg-white dark:bg-[#0b0b0b] border-l border-zinc-200 dark:border-white/10 shadow-xl z-40 shrink-0',
        'fixed inset-0 md:relative md:inset-auto',
        isMaximized ? 'md:fixed md:inset-0 md:w-full' : 'md:w-[var(--artifact-panel-w)]',
        !isResizing && 'transition-[width] duration-200 ease-out'
      )}
      style={!isMaximized ? ({ '--artifact-panel-w': `${panelWidth}px` } as React.CSSProperties) : undefined}
      aria-label="Artifact Preview Panel"
      aria-keyshortcuts="Escape"
    >
      {/* Resize handle (desktop only, when not maximized) */}
      {!isMaximized && (
        <div
          onMouseDown={() => setIsResizing(true)}
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize preview panel"
          className={clsx(
            'hidden md:block absolute top-0 bottom-0 -left-1 w-2 cursor-col-resize z-50',
            isResizing ? 'bg-[#34d399]/60' : 'hover:bg-[#34d399]/40 transition-colors'
          )}
        />
      )}

      {/* Header */}
      <header className="flex items-center justify-between gap-2 px-3 sm:px-4 h-14 border-b border-zinc-200 dark:border-white/10 bg-zinc-50/80 dark:bg-[#111111] shrink-0 select-none">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className={clsx('p-1.5 rounded-lg shrink-0', kindColor)}>
            <KindIcon size={16} />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate leading-tight">
              {activeArtifact.title}
            </h2>
            <p className="text-[11px] text-zinc-600 dark:text-zinc-400 uppercase tracking-wider font-medium leading-tight">
              {subtitleLabel}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0 overflow-x-auto no-scrollbar max-w-[calc(100vw-180px)] sm:max-w-none py-1">
          {isPreviewable && (
            <div className="flex items-center bg-zinc-200/70 dark:bg-white/5 p-0.5 rounded-lg border border-zinc-200 dark:border-white/10 mr-0.5">
              <button
                type="button"
                onClick={() => setViewMode('preview')}
                className={clsx(
                  'flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all',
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
                  'flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all',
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

          {viewMode === 'preview' &&
            (activeArtifact.kind === 'html' || activeArtifact.kind === 'svg') && (
              <Tooltip content="Reload Preview" side="bottom">
                <button
                  type="button"
                  onClick={() => setRefreshKey((k) => k + 1)}
                  className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors"
                  aria-label="Reload preview"
                >
                  <RotateCw size={15} />
                </button>
              </Tooltip>
            )}

          {viewMode === 'code' && activeArtifact.kind !== 'pdf' && (
            <Tooltip content={isWrapped ? 'Disable Wrapping' : 'Wrap Lines'} side="bottom">
              <button
                type="button"
                onClick={() => setIsWrapped((prev) => !prev)}
                className={clsx(
                  'p-1.5 rounded-lg transition-colors',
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
                className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors"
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
                className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors"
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
              className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors"
              aria-label="Download file"
            >
              <Download size={15} />
            </button>
          </Tooltip>

          <Tooltip content={isMaximized ? 'Restore Split View' : 'Expand Panel'} side="bottom">
            <button
              type="button"
              onClick={() => setIsMaximized((prev) => !prev)}
              className="hidden md:flex p-1.5 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors"
              aria-label={isMaximized ? 'Restore panel size' : 'Maximize panel'}
            >
              {isMaximized ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
            </button>
          </Tooltip>

          <div className="w-px h-4 bg-zinc-200 dark:bg-white/10 mx-0.5" />

          <Tooltip content="Close (Esc)" side="bottom">
            <button
              type="button"
              onClick={closeArtifact}
              className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors shrink-0"
              aria-label="Close preview panel"
            >
              <X size={16} />
            </button>
          </Tooltip>
        </div>
      </header>

      {/* Body */}
      <div className="flex-1 min-h-0 overflow-hidden bg-white dark:bg-[#0d0d0d] relative">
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
          <div className="w-full h-full overflow-auto custom-scrollbar">
            <table className="min-w-full text-left text-sm whitespace-nowrap">
              <thead className="bg-zinc-50 dark:bg-[#161616] sticky top-0 z-10 shadow-sm">
                <tr>
                  {csvHeaders.map((header, i) => (
                    <th
                      key={i}
                      className="px-4 py-2.5 font-semibold text-zinc-900 dark:text-zinc-100 text-xs uppercase tracking-wide border-b border-r border-zinc-200 dark:border-white/10 last:border-r-0"
                    >
                      {header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-white/5 font-mono text-[13px]">
                {csvBody.map((row, i) => (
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
                ))}
              </tbody>
            </table>
          </div>
        ) : viewMode === 'preview' && activeArtifact.kind === 'markdown' ? (
          <div className="w-full h-full overflow-auto custom-scrollbar">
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
                    <ul className="list-disc pl-6 mb-4 space-y-1.5 marker:text-emerald-500">
                      {children}
                    </ul>
                  ),
                  ol: ({ children }) => (
                    <ol className="list-decimal pl-6 mb-4 space-y-1.5 marker:text-emerald-500">
                      {children}
                    </ol>
                  ),
                  li: ({ children }) => <li className="leading-7">{children}</li>,
                  blockquote: ({ children }) => (
                    <blockquote className="border-l-4 border-[#34d399] pl-4 py-1 my-4 italic text-zinc-600 dark:text-zinc-400 bg-zinc-50 dark:bg-white/[0.03] rounded-r-lg">
                      {children}
                    </blockquote>
                  ),
                  hr: () => <hr className="my-7 border-zinc-200 dark:border-white/10" />,
                  a: ({ href, children }) => (
                    <a
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-emerald-600 dark:text-[#34d399] font-medium hover:underline underline-offset-2"
                    >
                      {children}
                    </a>
                  ),
                  table: ({ children }) => (
                    <div className="my-5 overflow-x-auto rounded-lg border border-zinc-200 dark:border-white/10">
                      <table className="min-w-full text-left text-sm border-collapse">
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
                    <th className="px-3.5 py-2 font-semibold text-xs uppercase tracking-wider text-zinc-600 dark:text-zinc-300 border-r border-zinc-200 dark:border-white/10 last:border-r-0">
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
    </aside>
  );
};

export default ArtifactPanel;
