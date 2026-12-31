import React, { useEffect, useMemo, useRef } from 'react';
import clsx from 'clsx';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { parseCSV } from '../../utils/textUtils';
import { parseArtifactManifest } from '../../utils/artifactManifestUtils';
import {
  isTemplatePreviewable,
  isTemplateRunnablePreview,
} from '../../utils/templateFormatUtils';
import type { LoadableTemplate } from '../../utils/templateItemUtils';
import ArtifactPreview from '../ArtifactPreview';
import { MarkdownRenderers } from '../MarkdownRenderers';

interface TemplatePreviewBodyProps {
  template: LoadableTemplate;
  previewMode: 'preview' | 'code';
  activeManifestPath: string | null;
  onSelectManifestPath: (path: string) => void;
}

/**
 * Heavy template renderer body (ArtifactPreview, Markdown/GFM, CSV table, Prism manifest viewer).
 * Loaded lazily on demand when a template is opened for preview.
 */
const TemplatePreviewBody: React.FC<TemplatePreviewBodyProps> = ({
  template,
  previewMode,
  activeManifestPath,
  onSelectManifestPath,
}) => {
  const codeRef = useRef<HTMLElement>(null);

  const manifest = useMemo(
    () => parseArtifactManifest(template.content, template.language, template.fileName),
    [template.content, template.language, template.fileName]
  );

  const activePath = useMemo(() => {
    if (!manifest) return null;
    if (activeManifestPath === '__raw__') return '__raw__';
    if (activeManifestPath && manifest.files.some((f) => f.path === activeManifestPath)) {
      return activeManifestPath;
    }
    return manifest.entry;
  }, [manifest, activeManifestPath]);

  const activeFile = useMemo(() => {
    if (!manifest || !activePath || activePath === '__raw__') return null;
    return manifest.files.find((f) => f.path === activePath) || null;
  }, [manifest, activePath]);

  const showCode = previewMode === 'code' || !isTemplatePreviewable(template);

  useEffect(() => {
    if (showCode && codeRef.current && (window as unknown as { Prism?: { highlightElement: (el: HTMLElement) => void } }).Prism) {
      (window as unknown as { Prism: { highlightElement: (el: HTMLElement) => void } }).Prism.highlightElement(codeRef.current);
    }
  }, [showCode, template, activePath, activeFile]);

  if (!showCode && isTemplateRunnablePreview(template)) {
    return (
      <ArtifactPreview
        code={template.content}
        language={template.language || (template.kind === 'svg' ? 'svg' : 'html')}
        fileName={template.fileName}
        fullHeight
      />
    );
  }

  if (!showCode && template.kind === 'markdown') {
    return (
      <div
        className="h-full overflow-y-auto custom-scrollbar"
        role="region"
        aria-label="Scrollable Markdown template preview"
        tabIndex={0}
      >
        <article className="max-w-3xl mx-auto px-6 sm:px-8 py-7 text-[15px] leading-7 text-zinc-800 dark:text-zinc-200 [&>*:first-child]:mt-0">
          <ReactMarkdown remarkPlugins={[remarkGfm]} components={MarkdownRenderers}>
            {template.content}
          </ReactMarkdown>
        </article>
      </div>
    );
  }

  if (!showCode && template.kind === 'csv') {
    const rows = parseCSV(template.content);
    const headers = rows.length > 0 ? rows[0] : [];
    const body = rows.length > 1 ? rows.slice(1) : [];
    return (
      <div
        className="h-full overflow-auto custom-scrollbar"
        role="region"
        aria-label="Template CSV preview"
        tabIndex={0}
      >
        <table className="min-w-full text-left text-sm whitespace-nowrap">
          <thead className="bg-zinc-50 dark:bg-white/5 sticky top-0 z-10">
            <tr>
              {headers.map((header, i) => (
                <th
                  key={i}
                  scope="col"
                  className="px-4 py-2 font-semibold text-zinc-900 dark:text-zinc-100 text-xs uppercase tracking-wide border-b border-zinc-200 dark:border-white/10"
                >
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-white/5 font-mono text-[13px]">
            {body.map((row, rIdx) => (
              <tr key={rIdx} className="hover:bg-zinc-50/50 dark:hover:bg-white/5">
                {row.map((cell, cIdx) => (
                  <td
                    key={cIdx}
                    className="px-4 py-2 text-zinc-600 dark:text-zinc-300 border-r border-zinc-100 dark:border-white/5 last:border-0"
                  >
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  const codeText = activeFile ? activeFile.content : template.content;
  const codeLang = activeFile
    ? activeFile.language
    : activePath === '__raw__'
      ? 'json'
      : template.language || 'text';

  return (
    <div className="h-full flex flex-col dark-code-surface bg-[#111114] text-zinc-100 overflow-hidden">
      {manifest && (
        <div
          role="tablist"
          aria-label="Template manifest files"
          className="shrink-0 flex items-center gap-0.5 overflow-x-auto bg-[#1b1b1f] border-b border-white/10 px-2 custom-scrollbar"
        >
          {manifest.files.map((file) => {
            const isActive = activePath === file.path;
            const isEntry = file.path === manifest.entry;
            return (
              <button
                key={file.path}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => onSelectManifestPath(file.path)}
                title={isEntry ? `${file.path} (entry)` : file.path}
                className={clsx(
                  'min-h-[44px] sm:min-h-[36px] px-3 inline-flex items-center gap-1.5 text-xs font-mono whitespace-nowrap shrink-0 border-b-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary',
                  isActive
                    ? 'border-primary bg-primary/15 text-white font-medium'
                    : 'border-transparent text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05]'
                )}
              >
                <span>{file.path}</span>
                {isEntry && <span className="sr-only"> (entry)</span>}
              </button>
            );
          })}
          <button
            type="button"
            role="tab"
            aria-selected={activePath === '__raw__'}
            onClick={() => onSelectManifestPath('__raw__')}
            className={clsx(
              'min-h-[44px] sm:min-h-[36px] px-3 inline-flex items-center gap-1.5 text-xs font-mono whitespace-nowrap shrink-0 border-b-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary',
              activePath === '__raw__'
                ? 'border-primary bg-primary/15 text-white font-medium'
                : 'border-transparent text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05]'
            )}
          >
            Raw JSON
          </button>
        </div>
      )}
      <div className="flex-1 min-h-0 overflow-auto custom-scrollbar p-5 sm:p-6">
        <pre className="!bg-transparent !m-0 font-mono text-xs sm:text-[13px] leading-relaxed whitespace-pre-wrap break-words">
          <code ref={codeRef} className={`language-${codeLang}`}>
            {codeText}
          </code>
        </pre>
      </div>
    </div>
  );
};

export default TemplatePreviewBody;
