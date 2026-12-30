import React, { useEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Eye, Image as ImageIcon, FileCode2 } from 'lucide-react';
import { buildArtifactSrcDoc } from '../utils/sandboxUtils';
import { parseArtifactManifest } from '../utils/artifactManifestUtils';
import { parseCSV } from '../utils/textUtils';

export type CardPreviewKind = 'html' | 'svg' | 'markdown' | 'csv' | 'code' | 'image';

interface ArtifactCardPreviewProps {
  kind: CardPreviewKind;
  content: string;
  language?: string;
  fileName?: string | null;
  title: string;
  className?: string;
  showHoverHint?: boolean;
}

const HTML_VIRTUAL_WIDTH = 960;
const HTML_VIRTUAL_HEIGHT = 480;
const CSV_MAX_COLS = 4;
const CSV_MAX_ROWS = 5;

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

const ArtifactCardPreview: React.FC<ArtifactCardPreviewProps> = ({
  kind,
  content,
  language = '',
  fileName,
  title,
  className,
  showHoverHint = true,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isVisible, setIsVisible] = useState(() => typeof IntersectionObserver === 'undefined');
  const [containerWidth, setContainerWidth] = useState(320);
  const [imgFailed, setImgFailed] = useState(false);
  const theme = useDocumentTheme();

  useEffect(() => {
    setImgFailed(false);
  }, [content]);

  // Lazy-mount card previews only when near or inside the viewport
  useEffect(() => {
    if (isVisible) return;
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setIsVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setIsVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '200px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [isVisible]);

  // Measure card width for crisp proportional scaling of virtual desktop HTML canvas
  useEffect(() => {
    if (!isVisible || kind !== 'html') return;
    const el = containerRef.current;
    if (!el) return;

    const updateWidth = () => {
      const nextWidth = el.clientWidth;
      if (nextWidth > 0) setContainerWidth(nextWidth);
    };
    updateWidth();

    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, [isVisible, kind]);

  const staticSrcDoc = useMemo(() => {
    if (!isVisible || (kind !== 'html' && kind !== 'svg')) return '';
    return buildArtifactSrcDoc(content, language || kind, fileName, {
      scriptsEnabled: false,
      theme,
    });
  }, [isVisible, kind, content, language, fileName, theme]);

  const csvData = useMemo(() => {
    if (!isVisible || kind !== 'csv') return null;
    const rows = parseCSV(content);
    if (rows.length === 0) return { headers: [] as string[], body: [] as string[][], extraCols: 0, extraRows: 0 };
    const rawHeaders = rows[0] || [];
    const rawBody = rows.slice(1);
    return {
      headers: rawHeaders.slice(0, CSV_MAX_COLS),
      body: rawBody.slice(0, CSV_MAX_ROWS).map((r) => r.slice(0, CSV_MAX_COLS)),
      extraCols: Math.max(0, rawHeaders.length - CSV_MAX_COLS),
      extraRows: Math.max(0, rawBody.length - CSV_MAX_ROWS),
    };
  }, [isVisible, kind, content]);

  const manifestPreview = useMemo(() => {
    if (kind !== 'code') return null;
    const parsed = parseArtifactManifest(content, language, fileName);
    if (!parsed) return null;
    const entryFile = parsed.files.find((f) => f.path === parsed.entry) || parsed.files[0];
    const snippet = entryFile
      ? entryFile.content.replace(/\r\n/g, '\n').trim().split('\n').slice(0, 7).join('\n')
      : '';
    return {
      entry: parsed.entry,
      files: parsed.files.slice(0, 5).map((f) => f.path),
      extraCount: Math.max(0, parsed.files.length - 5),
      snippet,
    };
  }, [kind, content, language, fileName]);

  const codeSnippet = useMemo(() => {
    if (kind !== 'code' || manifestPreview) return '';
    const lines = content.replace(/\r\n/g, '\n').trim().split('\n');
    return lines.slice(0, 12).join('\n');
  }, [kind, content, manifestPreview]);

  const markdownSnippet = useMemo(() => {
    if (kind !== 'markdown') return '';
    return content.trim().slice(0, 1200);
  }, [kind, content]);

  const hasContent = content.trim().length > 0;
  const htmlScale = containerWidth / HTML_VIRTUAL_WIDTH;

  const renderInner = () => {
    if (!hasContent) {
      return (
        <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 text-zinc-400 dark:text-zinc-500">
          <FileCode2 size={18} aria-hidden="true" />
          <span className="text-[11px]">No preview content</span>
        </div>
      );
    }

    if (!isVisible) {
      return (
        <div
          aria-hidden="true"
          className="w-full h-full bg-zinc-100/70 dark:bg-white/[0.03] animate-pulse"
        />
      );
    }

    if (kind === 'image') {
      if (imgFailed) {
        return (
          <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 px-4 text-center bg-zinc-100/80 dark:bg-white/[0.03] text-zinc-500 dark:text-zinc-400">
            <ImageIcon size={20} aria-hidden="true" />
            <span className="text-[11px] truncate max-w-full">{title}</span>
          </div>
        );
      }
      return (
        <img
          src={content}
          alt={title}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
        />
      );
    }

    if (kind === 'html') {
      return (
        <div
          aria-hidden="true"
          className="absolute inset-0 overflow-hidden pointer-events-none select-none bg-zinc-50 dark:bg-[#0d0d10]"
        >
          <iframe
            srcDoc={staticSrcDoc}
            sandbox=""
            tabIndex={-1}
            title={`Preview of ${title}`}
            style={{
              width: `${HTML_VIRTUAL_WIDTH}px`,
              height: `${HTML_VIRTUAL_HEIGHT}px`,
              transform: `scale(${htmlScale})`,
              transformOrigin: 'top left',
            }}
            className="border-0 block bg-white dark:bg-[#0b0c0f]"
          />
          <div className="absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-white/90 dark:from-[#111114]/90 to-transparent" />
        </div>
      );
    }

    if (kind === 'svg') {
      return (
        <div
          aria-hidden="true"
          className="absolute inset-0 overflow-hidden pointer-events-none select-none bg-white dark:bg-[#111114]"
        >
          <div
            className="absolute inset-0 opacity-[0.14]"
            style={{
              backgroundImage: 'radial-gradient(#71717a 1px, transparent 1px)',
              backgroundSize: '14px 14px',
            }}
          />
          <iframe
            srcDoc={staticSrcDoc}
            sandbox=""
            tabIndex={-1}
            title={`SVG preview of ${title}`}
            className="relative z-10 w-full h-full border-0 block bg-transparent"
          />
        </div>
      );
    }

    if (kind === 'csv' && csvData) {
      return (
        <div
          aria-hidden="true"
          className="w-full h-full overflow-hidden pointer-events-none select-none bg-white dark:bg-[#111114] relative"
        >
          <table className="w-full text-left border-collapse table-fixed">
            <thead>
              <tr className="bg-zinc-50 dark:bg-white/[0.04] border-b border-zinc-200 dark:border-white/10">
                {csvData.headers.map((header, idx) => (
                  <th
                    key={idx}
                    className="px-2.5 py-1.5 text-[10px] font-semibold text-zinc-700 dark:text-zinc-300 truncate"
                  >
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-white/[0.06] font-mono tabular-nums text-[10px]">
              {csvData.body.map((row, rIdx) => (
                <tr key={rIdx}>
                  {csvData.headers.map((_, cIdx) => (
                    <td
                      key={cIdx}
                      className="px-2.5 py-1.5 text-zinc-600 dark:text-zinc-400 truncate"
                    >
                      {row[cIdx] ?? ''}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <div className="absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-white dark:from-[#111114] via-white/80 dark:via-[#111114]/80 to-transparent flex items-end justify-end px-2.5 pb-1.5">
            {(csvData.extraRows > 0 || csvData.extraCols > 0) && (
              <span className="text-[10px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                {[
                  csvData.extraRows > 0 ? `+${csvData.extraRows} rows` : '',
                  csvData.extraCols > 0 ? `+${csvData.extraCols} cols` : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            )}
          </div>
        </div>
      );
    }

    if (kind === 'markdown') {
      return (
        <div
          aria-hidden="true"
          className="w-full h-full overflow-hidden pointer-events-none select-none px-3.5 py-3 bg-white dark:bg-[#111114] relative"
        >
          <div className="text-[10px] leading-relaxed text-zinc-700 dark:text-zinc-300 [&_h1]:text-[13px] [&_h1]:font-semibold [&_h1]:text-zinc-950 dark:[&_h1]:text-zinc-100 [&_h1]:mb-1 [&_h2]:text-[11px] [&_h2]:font-semibold [&_h2]:text-zinc-900 dark:[&_h2]:text-zinc-100 [&_h2]:mt-1.5 [&_h2]:mb-0.5 [&_h3]:text-[10.5px] [&_h3]:font-semibold [&_p]:mb-1 [&_ul]:list-disc [&_ul]:pl-3.5 [&_ul]:space-y-0.5 [&_ol]:list-decimal [&_ol]:pl-3.5 [&_blockquote]:border-l-2 [&_blockquote]:border-primary [&_blockquote]:pl-2 [&_blockquote]:my-1 [&_blockquote]:italic [&_blockquote]:text-zinc-500 [&_code]:font-mono [&_code]:text-[9.5px] [&_code]:bg-zinc-100 dark:[&_code]:bg-white/10 [&_code]:px-1 [&_code]:rounded [&_pre]:bg-[#141416] [&_pre]:text-zinc-100 [&_pre]:rounded-md [&_pre]:p-1.5 [&_pre]:my-1 [&_pre]:overflow-hidden [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_pre_code]:text-[8.5px] [&_pre_code]:text-inherit [&_table]:w-full [&_table]:text-[9px] [&_th]:text-left [&_th]:border-b [&_th]:border-zinc-200 dark:[&_th]:border-white/10 [&_td]:py-0.5">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{markdownSnippet}</ReactMarkdown>
          </div>
          <div className="absolute inset-x-0 bottom-0 h-9 bg-gradient-to-t from-white dark:from-[#111114] via-white/80 dark:via-[#111114]/80 to-transparent" />
        </div>
      );
    }

    if (manifestPreview) {
      return (
        <div
          aria-hidden="true"
          className="w-full h-full overflow-hidden pointer-events-none select-none flex bg-zinc-50 dark:bg-[#0d0d10] relative"
        >
          <div className="w-[42%] max-w-[140px] shrink-0 border-r border-zinc-200/80 dark:border-white/[0.07] bg-white/70 dark:bg-white/[0.02] px-2.5 py-2.5 flex flex-col gap-1 overflow-hidden">
            <span className="text-[9.5px] font-medium text-zinc-400 dark:text-zinc-500 mb-0.5 truncate">
              Manifest files
            </span>
            {manifestPreview.files.map((fp) => {
              const isEntry = fp === manifestPreview.entry;
              const shortName = fp.split('/').pop() || fp;
              return (
                <div
                  key={fp}
                  className={clsx(
                    'text-[10px] font-mono truncate px-1.5 py-0.5 rounded',
                    isEntry
                      ? 'bg-primary/12 text-accent-ink font-medium'
                      : 'text-zinc-600 dark:text-zinc-400'
                  )}
                >
                  {shortName}
                </div>
              );
            })}
            {manifestPreview.extraCount > 0 && (
              <span className="text-[9.5px] font-mono tabular-nums text-zinc-400 dark:text-zinc-500 px-1.5">
                +{manifestPreview.extraCount} more
              </span>
            )}
          </div>
          <div className="flex-1 min-w-0 px-2.5 py-2.5 overflow-hidden">
            <div className="text-[9.5px] font-mono text-zinc-400 dark:text-zinc-500 mb-1 truncate">
              {manifestPreview.entry}
            </div>
            <pre className="font-mono text-[9.5px] leading-relaxed text-zinc-700 dark:text-zinc-300 whitespace-pre overflow-hidden">
              <code>{manifestPreview.snippet}</code>
            </pre>
          </div>
          <div className="absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-zinc-50 dark:from-[#0d0d10] via-zinc-50/75 dark:via-[#0d0d10]/75 to-transparent" />
        </div>
      );
    }

    return (
      <div
        aria-hidden="true"
        className="w-full h-full overflow-hidden pointer-events-none select-none px-3.5 py-3 bg-zinc-50 dark:bg-[#0d0d10] relative"
      >
        <pre className="font-mono text-[10.5px] leading-relaxed text-zinc-700 dark:text-zinc-300 whitespace-pre overflow-hidden">
          <code>{codeSnippet}</code>
        </pre>
        <div className="absolute inset-x-0 bottom-0 h-9 bg-gradient-to-t from-zinc-50 dark:from-[#0d0d10] via-zinc-50/80 dark:via-[#0d0d10]/80 to-transparent" />
      </div>
    );
  };

  return (
    <div
      ref={containerRef}
      className={clsx(
        'relative h-40 w-full overflow-hidden bg-zinc-50 dark:bg-[#111114] border-b border-zinc-200/80 dark:border-white/[0.07]',
        className
      )}
    >
      <div className={clsx('w-full h-full transition-opacity duration-200', isVisible ? 'opacity-100' : 'opacity-80')}>
        {renderInner()}
      </div>

      {showHoverHint && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex items-center justify-center bg-zinc-950/0 group-hover:bg-zinc-950/35 transition-colors duration-200"
        >
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-950/85 text-white text-xs font-medium opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-200">
            <Eye size={13} aria-hidden="true" />
            <span>Preview</span>
          </span>
        </div>
      )}
    </div>
  );
};

export default React.memo(ArtifactCardPreview);
