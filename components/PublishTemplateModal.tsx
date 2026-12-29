import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import clsx from 'clsx';
import { X, LayoutTemplate, Lock, Globe, AlertCircle, FileCode2 } from 'lucide-react';
import {
  COMMON_ARTIFACT_EXTENSIONS,
  buildArtifactFileInfo,
  splitArtifactFileName,
} from '../utils/artifactFileUtils';
import {
  EXTENDED_TEMPLATE_CATEGORIES,
  TEMPLATE_MAX_CONTENT_LEN,
  TEMPLATE_MAX_HINT_LEN,
  TEMPLATE_MAX_SUMMARY_LEN,
  TEMPLATE_MAX_TITLE_LEN,
  publishArtifactTemplate,
  updateUserTemplate,
  type ExtendedTemplateCategory,
  type TemplateArtifactKind,
  type TemplateVisibility,
  type UserTemplateRecord,
} from '../services/templateService';
import { useDialogFocus } from '../hooks/useDialogFocus';

interface PublishTemplateModalProps {
  isOpen: boolean;
  onClose: () => void;
  userId?: string;
  initialTitle: string;
  initialFileName?: string | null;
  initialSummary?: string;
  initialFollowUpHint?: string;
  initialCategory?: ExtendedTemplateCategory;
  kind: TemplateArtifactKind;
  language: string;
  content: string;
  editingTemplate?: UserTemplateRecord | null;
  modeLabel?: string;
  onPublished?: (record: UserTemplateRecord) => void;
  onUpdated?: (record: UserTemplateRecord) => void;
}

function suggestCategory(kind: TemplateArtifactKind): ExtendedTemplateCategory {
  if (kind === 'html') return 'dashboards';
  if (kind === 'csv') return 'data-tools';
  if (kind === 'markdown') return 'documents';
  if (kind === 'code') return 'code';
  return 'other';
}

const PublishTemplateModal: React.FC<PublishTemplateModalProps> = ({
  isOpen,
  onClose,
  userId,
  initialTitle,
  initialFileName,
  initialSummary,
  initialFollowUpHint,
  initialCategory,
  kind,
  language,
  content,
  editingTemplate = null,
  modeLabel,
  onPublished,
  onUpdated,
}) => {
  const isEditMode = Boolean(editingTemplate);
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [followUpHint, setFollowUpHint] = useState('');
  const [category, setCategory] = useState<ExtendedTemplateCategory>('other');
  const [baseName, setBaseName] = useState('');
  const [ext, setExt] = useState('');
  const [draftContent, setDraftContent] = useState('');
  const [visibility, setVisibility] = useState<TemplateVisibility>('private');
  const [isPublishing, setIsPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dialogRef = useRef<HTMLDivElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const sourceFileName = editingTemplate ? editingTemplate.fileName : initialFileName;
    const sourceTitle = editingTemplate ? editingTemplate.title : initialTitle;
    const sourceKind = editingTemplate ? editingTemplate.kind : kind;
    const sourceLang = editingTemplate ? editingTemplate.language : language;
    const parsed = splitArtifactFileName(sourceFileName, sourceTitle, sourceKind, sourceLang);
    setBaseName(parsed.baseName);
    setExt(parsed.ext);
    setTitle((sourceTitle || parsed.baseName).replace(/\.[a-zA-Z0-9]{1,16}$/, '').slice(0, TEMPLATE_MAX_TITLE_LEN));
    setSummary(editingTemplate ? editingTemplate.summary : (initialSummary || ''));
    setFollowUpHint(
      editingTemplate
        ? editingTemplate.followUpHint
        : (initialFollowUpHint || 'Ask me to adapt this template to your own data or requirements.')
    );
    setCategory(editingTemplate ? editingTemplate.category : (initialCategory || suggestCategory(sourceKind)));
    setDraftContent(editingTemplate ? editingTemplate.content : content);
    setVisibility(editingTemplate ? editingTemplate.visibility : 'private');
    setError(null);
    requestAnimationFrame(() => titleInputRef.current?.focus());
  }, [
    isOpen,
    editingTemplate,
    initialFileName,
    initialTitle,
    initialSummary,
    initialFollowUpHint,
    initialCategory,
    kind,
    language,
    content,
  ]);

  useDialogFocus(isOpen, dialogRef, onClose);

  if (!isOpen) return null;

  const fileInfo = buildArtifactFileInfo({
    baseName,
    ext,
    fallbackLanguage: editingTemplate ? editingTemplate.language : language,
    fallbackKind: editingTemplate ? editingTemplate.kind : kind,
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError('Enter a template title.');
      return;
    }
    if (!fileInfo.ok) {
      setError(fileInfo.error);
      return;
    }
    const contentToSave = isEditMode ? draftContent : content;
    if (!contentToSave.trim()) {
      setError(isEditMode ? 'Template content cannot be empty.' : 'Cannot publish an empty artifact.');
      return;
    }

    setError(null);
    setIsPublishing(true);
    try {
      if (editingTemplate) {
        const updated = await updateUserTemplate(editingTemplate, {
          title: cleanTitle,
          summary: summary.trim() || `Reusable ${fileInfo.language} template (${fileInfo.fileName}).`,
          followUpHint: followUpHint.trim(),
          category,
          kind: fileInfo.kind,
          language: fileInfo.language,
          fileName: fileInfo.fileName,
          content: contentToSave,
        });
        onUpdated?.(updated);
      } else {
        const record = await publishArtifactTemplate({
          userId,
          title: cleanTitle,
          summary: summary.trim() || `Reusable ${fileInfo.language} template (${fileInfo.fileName}).`,
          followUpHint: followUpHint.trim(),
          category,
          kind: fileInfo.kind,
          language: fileInfo.language,
          fileName: fileInfo.fileName,
          content: contentToSave,
          visibility,
        });
        onPublished?.(record);
      }
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Could not save template right now.');
    } finally {
      setIsPublishing(false);
    }
  };

  const selectableCategories = EXTENDED_TEMPLATE_CATEGORIES.filter((c) => c.id !== 'all');
  const modalHeading = modeLabel || (isEditMode ? 'Edit Template' : 'Publish as Template');

  return createPortal(
    <div
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-labelledby="publish-template-modal-title"
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 outline-none"
    >
      <div
        className="fixed inset-0 bg-black/50 backdrop-blur-xs transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />
      <form
        onSubmit={handleSubmit}
        className="relative z-10 w-full max-w-lg max-h-[90vh] flex flex-col rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#141418] shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150"
      >
        <div className="shrink-0 flex items-center justify-between gap-3 px-5 py-4 border-b border-zinc-200 dark:border-white/10">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-1.5 rounded-lg bg-primary/10 text-accent-ink shrink-0">
              <LayoutTemplate size={16} aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h3 id="publish-template-modal-title" className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                {modalHeading}
              </h3>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                {isEditMode
                  ? 'Update details or content — public copies stay in sync'
                  : 'Reuse this output from your Template Library anytime'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close publish template dialog"
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4 custom-scrollbar">
          <div>
            <label htmlFor="tpl-title" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
              Template title
            </label>
            <input
              ref={titleInputRef}
              id="tpl-title"
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (error) setError(null);
              }}
              placeholder="e.g. Q4 Product Launch Brief"
              maxLength={TEMPLATE_MAX_TITLE_LEN}
              className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0d0d0f] text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-primary"
            />
          </div>

          <div className="grid grid-cols-[1fr_110px] gap-2.5">
            <div>
              <label htmlFor="tpl-filename" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                File name
              </label>
              <input
                id="tpl-filename"
                type="text"
                value={baseName}
                onChange={(e) => {
                  setBaseName(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="template-name"
                maxLength={140}
                className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0d0d0f] text-sm font-mono text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-primary"
              />
            </div>
            <div>
              <label htmlFor="tpl-ext" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                Extension
              </label>
              <div className="relative flex items-center">
                <span className="absolute left-2.5 text-sm font-mono text-zinc-400 pointer-events-none">.</span>
                <input
                  id="tpl-ext"
                  type="text"
                  list="tpl-ext-options"
                  value={ext}
                  onChange={(e) => {
                    setExt(e.target.value.replace(/^\.+/, ''));
                    if (error) setError(null);
                  }}
                  placeholder="html"
                  maxLength={16}
                  className="w-full pl-5 pr-2.5 py-2 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0d0d0f] text-sm font-mono text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-primary"
                />
                <datalist id="tpl-ext-options">
                  {COMMON_ARTIFACT_EXTENSIONS.map((item) => (
                    <option key={item.ext} value={item.ext}>
                      {item.label}
                    </option>
                  ))}
                </datalist>
              </div>
            </div>
          </div>

          {fileInfo.ok && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-zinc-100/80 dark:bg-white/[0.04] border border-zinc-200/70 dark:border-white/[0.06] text-xs">
              <FileCode2 size={14} className="text-accent-ink shrink-0" aria-hidden="true" />
              <span className="font-mono text-zinc-800 dark:text-zinc-200 truncate">{fileInfo.fileName}</span>
              <span className="ml-auto text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 shrink-0">
                {fileInfo.kind} · {fileInfo.language}
              </span>
            </div>
          )}

          <div>
            <label htmlFor="tpl-category" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
              Category
            </label>
            <select
              id="tpl-category"
              value={category}
              onChange={(e) => setCategory(e.target.value as ExtendedTemplateCategory)}
              className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0d0d0f] text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-primary"
            >
              {selectableCategories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="tpl-summary" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
              Summary
            </label>
            <textarea
              id="tpl-summary"
              rows={2}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Briefly describe what this template helps create..."
              maxLength={TEMPLATE_MAX_SUMMARY_LEN}
              className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0d0d0f] text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-primary resize-none"
            />
          </div>

          <div>
            <label htmlFor="tpl-hint" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
              Starter prompt hint <span className="font-normal text-zinc-400">(optional)</span>
            </label>
            <input
              id="tpl-hint"
              type="text"
              value={followUpHint}
              onChange={(e) => setFollowUpHint(e.target.value)}
              maxLength={TEMPLATE_MAX_HINT_LEN}
              className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0d0d0f] text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-primary"
            />
          </div>

          {isEditMode ? (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="tpl-content" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Template content
                </label>
                <span className="text-[10px] font-mono tabular-nums text-zinc-400">
                  {draftContent.length.toLocaleString()} / {TEMPLATE_MAX_CONTENT_LEN.toLocaleString()}
                </span>
              </div>
              <textarea
                id="tpl-content"
                rows={8}
                value={draftContent}
                onChange={(e) => {
                  setDraftContent(e.target.value);
                  if (error) setError(null);
                }}
                maxLength={TEMPLATE_MAX_CONTENT_LEN}
                className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0d0d0f] text-xs font-mono leading-relaxed text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-primary resize-y custom-scrollbar"
              />
            </div>
          ) : (
            <div>
              <span className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                Visibility
              </span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setVisibility('private')}
                  className={clsx(
                    'flex items-start gap-2.5 p-3 rounded-xl border text-left transition-colors',
                    visibility === 'private'
                      ? 'border-primary/50 bg-primary/10 text-zinc-900 dark:text-white'
                      : 'border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-white/[0.04]'
                  )}
                >
                  <Lock size={15} className="mt-0.5 shrink-0 text-accent-ink" aria-hidden="true" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold">Private</div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-snug">
                      Only visible in your account
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setVisibility('public')}
                  className={clsx(
                    'flex items-start gap-2.5 p-3 rounded-xl border text-left transition-colors',
                    visibility === 'public'
                      ? 'border-primary/50 bg-primary/10 text-zinc-900 dark:text-white'
                      : 'border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-white/[0.04]'
                  )}
                >
                  <Globe size={15} className="mt-0.5 shrink-0 text-accent-ink" aria-hidden="true" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold">Public</div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-snug">
                      Shared to Community (no email/PII)
                    </div>
                  </div>
                </button>
              </div>
            </div>
          )}

          {error && (
            <div className="flex items-center gap-2 text-xs text-red-600 dark:text-red-400" role="alert">
              <AlertCircle size={14} className="shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}
        </div>

        <div className="shrink-0 flex items-center justify-end gap-2 px-5 py-3.5 border-t border-zinc-200 dark:border-white/10 bg-zinc-50/70 dark:bg-[#111114]">
          <button
            type="button"
            onClick={onClose}
            disabled={isPublishing}
            className="px-3.5 py-2 rounded-xl text-xs font-medium text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isPublishing || !title.trim() || !fileInfo.ok}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-accent-solid hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-opacity"
          >
            <LayoutTemplate size={13} aria-hidden="true" />
            <span>
              {isPublishing
                ? isEditMode ? 'Saving…' : 'Publishing…'
                : isEditMode
                  ? 'Save Changes'
                  : visibility === 'public'
                    ? 'Publish Public Template'
                    : 'Save Private Template'}
            </span>
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
};

export default PublishTemplateModal;
