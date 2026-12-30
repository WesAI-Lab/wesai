import React, { type RefObject } from 'react';
import clsx from 'clsx';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { ArtifactItem } from '../../contexts/ArtifactContext';
import type { ArtifactManifest } from '../../utils/artifactManifestUtils';

interface CsvPreviewProps {
  csvHeaders: string[];
  csvBody: string[][];
}

export const ArtifactCsvPreview: React.FC<CsvPreviewProps> = ({ csvHeaders, csvBody }) => (
  <div
    className="w-full h-full overflow-auto custom-scrollbar"
    role="region"
    aria-label="Scrollable CSV preview"
    tabIndex={0}
  >
    <table className="min-w-full text-left text-sm whitespace-nowrap">
      <caption className="sr-only">CSV artifact preview</caption>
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
      <tbody className="divide-y divide-zinc-100 dark:divide-white/5 font-mono text-[13px]">
        {csvBody.length === 0 ? (
          <tr>
            <td
              colSpan={Math.max(1, csvHeaders.length)}
              className="px-4 py-8 text-center font-sans text-xs text-zinc-500 dark:text-zinc-400"
            >
              No data rows to display.
            </td>
          </tr>
        ) : (
          csvBody.map((row, i) => (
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
          ))
        )}
      </tbody>
    </table>
  </div>
);

interface MarkdownPreviewProps {
  content: string;
  markdownContainerRef: RefObject<HTMLDivElement | null>;
}

export const ArtifactMarkdownPreview: React.FC<MarkdownPreviewProps> = ({
  content,
  markdownContainerRef,
}) => (
  <div
    className="w-full h-full overflow-auto custom-scrollbar"
    role="region"
    aria-label="Scrollable Markdown preview"
    tabIndex={0}
  >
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
            <ul className="list-disc pl-6 mb-4 space-y-1.5 marker:text-primary">{children}</ul>
          ),
          ol: ({ children }) => (
            <ol className="list-decimal pl-6 mb-4 space-y-1.5 marker:text-primary">{children}</ol>
          ),
          li: ({ children }) => <li className="leading-7">{children}</li>,
          blockquote: ({ children }) => (
            <blockquote className="border-l-4 border-primary pl-4 py-1 my-4 italic text-zinc-600 dark:text-zinc-400 bg-zinc-50 dark:bg-white/[0.03] rounded-r-lg">
              {children}
            </blockquote>
          ),
          hr: () => <hr className="my-7 border-zinc-200 dark:border-white/10" />,
          a: ({ href, children }) => (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="text-accent-ink font-medium hover:underline underline-offset-2"
            >
              {children}
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          ),
          table: ({ children }) => (
            <div
              className="my-5 overflow-x-auto rounded-lg border border-zinc-200 dark:border-white/10"
              role="region"
              aria-label="Scrollable Markdown table"
              tabIndex={0}
            >
              <table className="min-w-full text-left text-sm border-collapse">
                <caption className="sr-only">Markdown table</caption>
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
            <th
              scope="col"
              className="px-3.5 py-2 font-semibold text-xs uppercase tracking-wider text-zinc-600 dark:text-zinc-300 border-r border-zinc-200 dark:border-white/10 last:border-r-0"
            >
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
        {content}
      </ReactMarkdown>
    </div>
  </div>
);

interface ManifestTabBarProps {
  parsedManifest: ArtifactManifest | null;
  resolvedManifestPath: string | null;
  isManifestArtifact: boolean;
  onSelectManifestPath: (path: string) => void;
}

const ManifestTabBar: React.FC<ManifestTabBarProps> = ({
  parsedManifest,
  resolvedManifestPath,
  isManifestArtifact,
  onSelectManifestPath,
}) => (
  <div
    role="tablist"
    aria-label="Manifest files"
    className="shrink-0 flex items-center gap-0.5 overflow-x-auto bg-[#1b1b1f] border-b border-white/10 px-2 custom-scrollbar"
  >
    {parsedManifest?.files.map((file) => {
      const isActive = resolvedManifestPath === file.path;
      const isEntry = file.path === parsedManifest.entry;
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
          {isEntry && (
            <span className="w-1.5 h-1.5 rounded-full bg-primary shrink-0" aria-hidden="true" />
          )}
          <span>{file.path}</span>
          {isEntry && <span className="sr-only"> (entry)</span>}
        </button>
      );
    })}
    <button
      type="button"
      role="tab"
      aria-selected={resolvedManifestPath === '__raw__'}
      onClick={() => onSelectManifestPath('__raw__')}
      className={clsx(
        'min-h-[44px] sm:min-h-[36px] px-3 inline-flex items-center gap-1.5 text-xs font-mono whitespace-nowrap shrink-0 border-b-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary',
        resolvedManifestPath === '__raw__'
          ? 'border-primary bg-primary/15 text-white font-medium'
          : 'border-transparent text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05]'
      )}
    >
      Raw JSON
    </button>
    {!parsedManifest && isManifestArtifact && (
      <span className="ml-auto pl-3 pr-1 text-[11px] font-mono text-amber-400 whitespace-nowrap shrink-0">
        Invalid JSON
      </span>
    )}
  </div>
);

interface ArtifactCodeViewProps {
  isEditing: boolean;
  isEditableArtifact: boolean;
  viewMode: 'preview' | 'code' | 'diff';
  showManifestTabs: boolean;
  parsedManifest: ArtifactManifest | null;
  resolvedManifestPath: string | null;
  isManifestArtifact: boolean;
  activeManifestFile: { path: string } | null;
  activeCodeContent: string;
  activeCodeLanguage: string;
  isWrapped: boolean;
  editorRef: RefObject<HTMLTextAreaElement | null>;
  codeRef: RefObject<HTMLElement | null>;
  onSelectManifestPath: (path: string) => void;
  onActiveCodeChange: (nextValue: string) => void;
}

export const ArtifactCodeView: React.FC<ArtifactCodeViewProps> = ({
  isEditing,
  isEditableArtifact,
  viewMode,
  showManifestTabs,
  parsedManifest,
  resolvedManifestPath,
  isManifestArtifact,
  activeManifestFile,
  activeCodeContent,
  activeCodeLanguage,
  isWrapped,
  editorRef,
  codeRef,
  onSelectManifestPath,
  onActiveCodeChange,
}) => {
  if (isEditableArtifact && isEditing && viewMode === 'code') {
    return (
      <div className="dark-code-surface w-full h-full flex flex-col bg-[#141416] text-zinc-100 overflow-hidden">
        {showManifestTabs && (
          <ManifestTabBar
            parsedManifest={parsedManifest}
            resolvedManifestPath={resolvedManifestPath}
            isManifestArtifact={isManifestArtifact}
            onSelectManifestPath={onSelectManifestPath}
          />
        )}
        <textarea
          ref={editorRef}
          value={activeCodeContent}
          onChange={(e) => onActiveCodeChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Tab') {
              e.preventDefault();
              const el = e.currentTarget;
              const start = el.selectionStart;
              const end = el.selectionEnd;
              const next = `${activeCodeContent.slice(0, start)}  ${activeCodeContent.slice(end)}`;
              onActiveCodeChange(next);
              requestAnimationFrame(() => {
                el.selectionStart = el.selectionEnd = start + 2;
              });
            }
          }}
          spellCheck={false}
          aria-label={
            activeManifestFile
              ? `Editing ${activeManifestFile.path}`
              : resolvedManifestPath === '__raw__' && isManifestArtifact
                ? 'Raw manifest JSON editor'
                : 'Artifact source editor'
          }
          className="flex-1 min-h-0 w-full resize-none bg-[#141416] text-zinc-100 p-4 sm:p-5 font-mono text-[13px] leading-relaxed focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary custom-scrollbar"
        />
      </div>
    );
  }

  return (
    <div className="dark-code-surface w-full h-full flex flex-col overflow-hidden bg-[#141416] text-zinc-100">
      {showManifestTabs && parsedManifest && (
        <ManifestTabBar
          parsedManifest={parsedManifest}
          resolvedManifestPath={resolvedManifestPath}
          isManifestArtifact={isManifestArtifact}
          onSelectManifestPath={onSelectManifestPath}
        />
      )}
      <div className="flex-1 min-h-0 w-full overflow-auto custom-scrollbar">
        <pre
          className={clsx(
            '!bg-transparent !m-0 !p-4 sm:!p-5 min-h-full',
            !isWrapped && 'overflow-x-auto'
          )}
        >
          <code
            ref={codeRef}
            className={clsx(
              `language-${activeCodeLanguage}`,
              '!bg-transparent !text-[13px] leading-relaxed font-mono text-zinc-100',
              isWrapped ? 'whitespace-pre-wrap break-words' : 'whitespace-pre'
            )}
          >
            {activeCodeContent}
          </code>
        </pre>
      </div>
    </div>
  );
};
