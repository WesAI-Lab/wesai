import React, { useEffect, useRef, useState } from 'react';
import { X, Save, FileCode2, AlertCircle, FolderKanban } from 'lucide-react';
import {
  COMMON_ARTIFACT_EXTENSIONS,
  buildArtifactFileInfo,
  splitArtifactFileName,
  type ResolvedArtifactFileInfo,
} from '../utils/artifactFileUtils';
import type { ArtifactKind } from '../contexts/ArtifactContext';
import type { Project } from '../types';
import { useDialogFocus } from '../hooks/useDialogFocus';

interface ArtifactSaveModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialFileName?: string | null;
  initialTitle: string;
  kind: Exclude<ArtifactKind, 'pdf'>;
  language: string;
  initialVersionNote?: string;
  projects?: Project[];
  initialProjectId?: string | null;
  isSaving?: boolean;
  isUpdatingPrivate?: boolean;
  onConfirmSave: (
    info: ResolvedArtifactFileInfo,
    versionNote: string,
    projectId: string | null
  ) => Promise<void>;
}

const ArtifactSaveModal: React.FC<ArtifactSaveModalProps> = ({
  isOpen,
  onClose,
  initialFileName,
  initialTitle,
  kind,
  language,
  initialVersionNote = '',
  projects = [],
  initialProjectId = null,
  isSaving = false,
  isUpdatingPrivate = false,
  onConfirmSave,
}) => {
  const [baseName, setBaseName] = useState('');
  const [ext, setExt] = useState('');
  const [versionNote, setVersionNote] = useState('');
  const [projectId, setProjectId] = useState<string>('');
  const [error, setError] = useState<string | null>(null);

  const dialogRef = useRef<HTMLDivElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const parsed = splitArtifactFileName(initialFileName, initialTitle, kind, language);
    setBaseName(parsed.baseName);
    setExt(parsed.ext);
    setVersionNote(initialVersionNote);
    const validInitialProject =
      initialProjectId && projects.some((p) => p.id === initialProjectId) ? initialProjectId : '';
    setProjectId(validInitialProject);
    setError(null);
    requestAnimationFrame(() => {
      nameInputRef.current?.focus();
      nameInputRef.current?.select();
    });
  }, [isOpen, initialFileName, initialTitle, kind, language, initialVersionNote, initialProjectId, projects]);

  useDialogFocus(isOpen, dialogRef, onClose);

  if (!isOpen) return null;

  const preview = buildArtifactFileInfo({
    baseName,
    ext,
    fallbackLanguage: language,
    fallbackKind: kind,
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!preview.ok) {
      setError(preview.error);
      return;
    }
    setError(null);
    await onConfirmSave(preview, versionNote.trim(), projectId || null);
  };

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-labelledby="save-artifact-modal-title"
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 outline-none"
    >
      <div
        className="fixed inset-0 bg-black/50 backdrop-blur-xs transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />
      <form
        onSubmit={handleSubmit}
        className="relative z-10 w-full max-w-md rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#141418] shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150"
      >
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-zinc-200 dark:border-white/10">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-1.5 rounded-lg bg-primary/10 text-accent-ink shrink-0">
              <Save size={16} aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h3 id="save-artifact-modal-title" className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                {isUpdatingPrivate ? 'Update Private Artifact' : 'Save to Private Artifacts'}
              </h3>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Stored in your dedicated library so deleting the chat never removes it
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close save dialog"
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-[1fr_110px] gap-2.5">
            <div>
              <label
                htmlFor="artifact-save-name"
                className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
              >
                Document name
              </label>
              <input
                ref={nameInputRef}
                id="artifact-save-name"
                type="text"
                value={baseName}
                onChange={(e) => {
                  setBaseName(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="my-document"
                maxLength={140}
                className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0d0d0f] text-sm font-mono text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-primary"
              />
            </div>

            <div>
              <label
                htmlFor="artifact-save-ext"
                className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
              >
                Extension
              </label>
              <div className="relative flex items-center">
                <span className="absolute left-2.5 text-sm font-mono text-zinc-400 pointer-events-none">.</span>
                <input
                  id="artifact-save-ext"
                  type="text"
                  list="artifact-save-ext-options"
                  value={ext}
                  onChange={(e) => {
                    setExt(e.target.value.replace(/^\.+/, ''));
                    if (error) setError(null);
                  }}
                  placeholder="md"
                  maxLength={16}
                  className="w-full pl-5 pr-2.5 py-2 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0d0d0f] text-sm font-mono text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-primary"
                />
                <datalist id="artifact-save-ext-options">
                  {COMMON_ARTIFACT_EXTENSIONS.map((item) => (
                    <option key={item.ext} value={item.ext}>
                      {item.label}
                    </option>
                  ))}
                </datalist>
              </div>
            </div>
          </div>

          {preview.ok && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-zinc-100/80 dark:bg-white/[0.04] border border-zinc-200/70 dark:border-white/[0.06] text-xs">
              <FileCode2 size={14} className="text-accent-ink shrink-0" aria-hidden="true" />
              <span className="font-mono text-zinc-800 dark:text-zinc-200 truncate">{preview.fileName}</span>
              <span className="ml-auto text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 shrink-0">
                {preview.language}
              </span>
            </div>
          )}

          <div>
            <label
              htmlFor="artifact-save-note"
              className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
            >
              Version note <span className="font-normal text-zinc-400">(optional)</span>
            </label>
            <input
              id="artifact-save-note"
              type="text"
              value={versionNote}
              onChange={(e) => setVersionNote(e.target.value)}
              placeholder="e.g. Finalized copy and fixed formatting"
              maxLength={120}
              className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0d0d0f] text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-primary"
            />
          </div>

          {projects.length > 0 && (
            <div>
              <label
                htmlFor="artifact-save-project"
                className="flex items-center gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
              >
                <FolderKanban size={13} className="text-accent-ink" aria-hidden="true" />
                <span>Project folder</span>
                <span className="font-normal text-zinc-400">(optional)</span>
              </label>
              <select
                id="artifact-save-project"
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0d0d0f] text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-primary"
              >
                <option value="">No project (Private Library only)</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {error && (
            <div className="flex items-center gap-2 text-xs text-red-600 dark:text-red-400" role="alert">
              <AlertCircle size={14} className="shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-zinc-200 dark:border-white/10 bg-zinc-50/70 dark:bg-[#111114]">
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="px-3.5 py-2 rounded-xl text-xs font-medium text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSaving || !preview.ok}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-accent-solid hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-opacity"
          >
            <Save size={13} aria-hidden="true" />
            <span>
              {isSaving
                ? 'Saving…'
                : isUpdatingPrivate
                  ? 'Save New Version'
                  : 'Save Private Copy'}
            </span>
          </button>
        </div>
      </form>
    </div>
  );
};

export default ArtifactSaveModal;
