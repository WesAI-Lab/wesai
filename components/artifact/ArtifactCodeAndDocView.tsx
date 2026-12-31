import React, { useEffect, useRef, useState, type RefObject } from 'react';
import clsx from 'clsx';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import { isScriptManifestFile, type ArtifactManifest } from '../../utils/artifactManifestUtils';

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

export type ManifestFileActionResult =
  | { ok: true; path: string }
  | { ok: false; error: string };

interface ManifestTabBarProps {
  parsedManifest: ArtifactManifest | null;
  resolvedManifestPath: string | null;
  isManifestArtifact: boolean;
  canManageFiles?: boolean;
  onSelectManifestPath: (path: string) => void;
  onAddManifestFile?: (rawPath: string) => ManifestFileActionResult;
  onRenameManifestFile?: (oldPath: string, nextRawPath: string) => ManifestFileActionResult;
  onDeleteManifestFile?: (targetPath: string) => void | Promise<void>;
  onSetManifestEntry?: (entryPath: string) => void;
}

const ManifestTabBar: React.FC<ManifestTabBarProps> = ({
  parsedManifest,
  resolvedManifestPath,
  isManifestArtifact,
  canManageFiles = false,
  onSelectManifestPath,
  onAddManifestFile,
  onRenameManifestFile,
  onDeleteManifestFile,
  onSetManifestEntry,
}) => {
  const [isAddingFile, setIsAddingFile] = useState(false);
  const [newFilePath, setNewFilePath] = useState('');
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameDraftPath, setRenameDraftPath] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const addInputRef = useRef<HTMLInputElement>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!parsedManifest || !canManageFiles) {
      setIsAddingFile(false);
      setRenamingPath(null);
      setActionError(null);
    }
  }, [parsedManifest, canManageFiles]);

  useEffect(() => {
    if (isAddingFile) {
      requestAnimationFrame(() => addInputRef.current?.focus());
    }
  }, [isAddingFile]);

  useEffect(() => {
    if (renamingPath) {
      requestAnimationFrame(() => {
        renameInputRef.current?.focus();
        renameInputRef.current?.select();
      });
    }
  }, [renamingPath]);

  const activeFile = useMemoCheck(parsedManifest, resolvedManifestPath);

  const startAdding = () => {
    setRenamingPath(null);
    setActionError(null);
    setNewFilePath('');
    setIsAddingFile(true);
  };

  const startRename = (targetPath: string) => {
    setIsAddingFile(false);
    setActionError(null);
    setRenamingPath(targetPath);
    setRenameDraftPath(targetPath);
  };

  const handleSubmitAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onAddManifestFile) return;
    const res = onAddManifestFile(newFilePath);
    if (!res.ok) {
      setActionError(res.error);
      return;
    }
    setIsAddingFile(false);
    setNewFilePath('');
    setActionError(null);
  };

  const handleSubmitRename = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onRenameManifestFile || !renamingPath) return;
    const res = onRenameManifestFile(renamingPath, renameDraftPath);
    if (!res.ok) {
      setActionError(res.error);
      return;
    }
    setRenamingPath(null);
    setRenameDraftPath('');
    setActionError(null);
  };

  const canSetEntry = Boolean(
    canManageFiles &&
      onSetManifestEntry &&
      parsedManifest &&
      activeFile &&
      activeFile.path !== parsedManifest.entry &&
      isScriptManifestFile(activeFile.path)
  );

  return (
    <div className="shrink-0 flex flex-col bg-[#1b1b1f] border-b border-white/10">
      <div
        role="tablist"
        aria-label="Manifest files"
        className="flex items-center gap-0.5 overflow-x-auto px-2 custom-scrollbar"
      >
        {parsedManifest?.files.map((file) => {
          const isActive = resolvedManifestPath === file.path;
          const isEntry = file.path === parsedManifest.entry;
          return (
            <div
              key={file.path}
              className={clsx(
                'inline-flex items-center border-b-2 transition-colors shrink-0',
                isActive
                  ? 'border-primary bg-primary/15 text-white'
                  : 'border-transparent text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05]'
              )}
            >
              <button
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => {
                  onSelectManifestPath(file.path);
                  if (renamingPath && renamingPath !== file.path) {
                    setRenamingPath(null);
                    setActionError(null);
                  }
                }}
                onDoubleClick={() => {
                  if (canManageFiles && onRenameManifestFile) {
                    startRename(file.path);
                  }
                }}
                title={isEntry ? `${file.path} (entry)` : file.path}
                className={clsx(
                  'min-h-[44px] sm:min-h-[36px] px-2.5 inline-flex items-center gap-1.5 text-xs font-mono whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary',
                  isActive && 'font-medium'
                )}
              >
                <span>{file.path}</span>
                {isEntry && (
                  <span className="text-[10px] font-sans uppercase tracking-wider text-accent-ink">
                    entry
                  </span>
                )}
              </button>

              {canManageFiles && isActive && (onRenameManifestFile || (onDeleteManifestFile && parsedManifest.files.length > 1)) && (
                <div className="inline-flex items-center pr-1.5 gap-0.5">
                  {onRenameManifestFile && (
                    <button
                      type="button"
                      onClick={() => startRename(file.path)}
                      aria-label={`Rename ${file.path}`}
                      title={`Rename ${file.path}`}
                      className="min-h-[32px] min-w-[28px] sm:min-h-[26px] sm:min-w-[26px] flex items-center justify-center rounded text-zinc-400 hover:text-white hover:bg-white/10 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <Pencil size={12} aria-hidden="true" />
                    </button>
                  )}
                  {onDeleteManifestFile && parsedManifest.files.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        void onDeleteManifestFile(file.path);
                      }}
                      aria-label={`Delete ${file.path}`}
                      title={`Delete ${file.path}`}
                      className="min-h-[32px] min-w-[28px] sm:min-h-[26px] sm:min-w-[26px] flex items-center justify-center rounded text-zinc-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <Trash2 size={12} aria-hidden="true" />
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {canManageFiles && onAddManifestFile && parsedManifest && (
          <button
            type="button"
            onClick={startAdding}
            aria-label="Add new file to React app"
            title="Add new file"
            className="min-h-[44px] sm:min-h-[36px] px-2.5 inline-flex items-center gap-1 text-[11px] font-medium text-zinc-300 hover:text-white hover:bg-white/[0.06] whitespace-nowrap shrink-0 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
          >
            <Plus size={12} aria-hidden="true" />
            <span>New file</span>
          </button>
        )}

        <button
          type="button"
          role="tab"
          aria-selected={resolvedManifestPath === '__raw__'}
          onClick={() => {
            setIsAddingFile(false);
            setRenamingPath(null);
            setActionError(null);
            onSelectManifestPath('__raw__');
          }}
          className={clsx(
            'min-h-[44px] sm:min-h-[36px] px-3 inline-flex items-center gap-1.5 text-xs font-mono whitespace-nowrap shrink-0 border-b-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary',
            resolvedManifestPath === '__raw__'
              ? 'border-primary bg-primary/15 text-white font-medium'
              : 'border-transparent text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05]'
          )}
        >
          Raw JSON
        </button>

        {canSetEntry && activeFile && onSetManifestEntry && (
          <button
            type="button"
            onClick={() => onSetManifestEntry(activeFile.path)}
            className="ml-auto pl-3 pr-2 min-h-[36px] text-[11px] font-medium text-accent-ink hover:underline whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            Set as entry
          </button>
        )}

        {!parsedManifest && isManifestArtifact && (
          <span className="ml-auto pl-3 pr-1 text-[11px] font-mono text-amber-400 whitespace-nowrap shrink-0">
            Invalid JSON
          </span>
        )}
      </div>

      {isAddingFile && parsedManifest && (
        <form
          onSubmit={handleSubmitAdd}
          className="px-3 py-2 bg-[#16171b] border-t border-white/[0.08] flex flex-wrap items-center gap-2"
        >
          <label htmlFor="manifest-new-file-path" className="text-[11px] text-zinc-400 whitespace-nowrap shrink-0">
            New file
          </label>
          <input
            ref={addInputRef}
            id="manifest-new-file-path"
            type="text"
            value={newFilePath}
            onChange={(e) => {
              setNewFilePath(e.target.value);
              if (actionError) setActionError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.stopPropagation();
                setIsAddingFile(false);
                setActionError(null);
              }
            }}
            placeholder="components/Widget.tsx"
            className="flex-1 min-w-[180px] px-2.5 py-1 rounded-md border border-white/15 bg-[#0f1014] text-xs font-mono text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-primary"
          />
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="submit"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-accent-solid text-[11px] font-semibold hover:opacity-90 whitespace-nowrap"
            >
              <Check size={12} aria-hidden="true" />
              <span>Create</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setIsAddingFile(false);
                setActionError(null);
              }}
              aria-label="Cancel adding file"
              className="p-1 rounded-md text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
            >
              <X size={13} aria-hidden="true" />
            </button>
          </div>
          {actionError && (
            <p className="w-full text-[11px] text-rose-400" role="alert">
              {actionError}
            </p>
          )}
        </form>
      )}

      {renamingPath && parsedManifest && (
        <form
          onSubmit={handleSubmitRename}
          className="px-3 py-2 bg-[#16171b] border-t border-white/[0.08] flex flex-wrap items-center gap-2"
        >
          <label htmlFor="manifest-rename-file-path" className="text-[11px] text-zinc-400 whitespace-nowrap shrink-0">
            Rename
          </label>
          <input
            ref={renameInputRef}
            id="manifest-rename-file-path"
            type="text"
            value={renameDraftPath}
            onChange={(e) => {
              setRenameDraftPath(e.target.value);
              if (actionError) setActionError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.stopPropagation();
                setRenamingPath(null);
                setActionError(null);
              }
            }}
            placeholder="components/Widget.tsx"
            className="flex-1 min-w-[180px] px-2.5 py-1 rounded-md border border-white/15 bg-[#0f1014] text-xs font-mono text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-primary"
          />
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="submit"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-accent-solid text-[11px] font-semibold hover:opacity-90 whitespace-nowrap"
            >
              <Check size={12} aria-hidden="true" />
              <span>Save</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setRenamingPath(null);
                setActionError(null);
              }}
              aria-label="Cancel renaming file"
              className="p-1 rounded-md text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
            >
              <X size={13} aria-hidden="true" />
            </button>
          </div>
          {actionError && (
            <p className="w-full text-[11px] text-rose-400" role="alert">
              {actionError}
            </p>
          )}
        </form>
      )}
    </div>
  );
};

function useMemoCheck(
  parsedManifest: ArtifactManifest | null,
  resolvedManifestPath: string | null
) {
  if (!parsedManifest || !resolvedManifestPath || resolvedManifestPath === '__raw__') {
    return null;
  }
  return parsedManifest.files.find((f) => f.path === resolvedManifestPath) || null;
}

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
  onAddManifestFile?: (rawPath: string) => ManifestFileActionResult;
  onRenameManifestFile?: (oldPath: string, nextRawPath: string) => ManifestFileActionResult;
  onDeleteManifestFile?: (targetPath: string) => void | Promise<void>;
  onSetManifestEntry?: (entryPath: string) => void;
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
  onAddManifestFile,
  onRenameManifestFile,
  onDeleteManifestFile,
  onSetManifestEntry,
}) => {
  if (isEditableArtifact && isEditing && viewMode === 'code') {
    return (
      <div className="dark-code-surface w-full h-full flex flex-col bg-[#141416] text-zinc-100 overflow-hidden">
        {showManifestTabs && (
          <ManifestTabBar
            parsedManifest={parsedManifest}
            resolvedManifestPath={resolvedManifestPath}
            isManifestArtifact={isManifestArtifact}
            canManageFiles={isEditableArtifact}
            onSelectManifestPath={onSelectManifestPath}
            onAddManifestFile={onAddManifestFile}
            onRenameManifestFile={onRenameManifestFile}
            onDeleteManifestFile={onDeleteManifestFile}
            onSetManifestEntry={onSetManifestEntry}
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
          canManageFiles={isEditableArtifact}
          onSelectManifestPath={onSelectManifestPath}
          onAddManifestFile={onAddManifestFile}
          onRenameManifestFile={onRenameManifestFile}
          onDeleteManifestFile={onDeleteManifestFile}
          onSetManifestEntry={onSetManifestEntry}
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
