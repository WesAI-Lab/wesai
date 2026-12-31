import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import clsx from 'clsx';
import {
  X,
  LayoutTemplate,
  Lock,
  Globe,
  AlertCircle,
  FileCode2,
  Sparkles,
  Plus,
  Trash2,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import {
  COMMON_ARTIFACT_EXTENSIONS,
  buildArtifactFileInfo,
  splitArtifactFileName,
} from '../utils/artifactFileUtils';
import {
  addManifestFile,
  isManifestLanguageOrName,
  normalizeManifestPath,
  parseArtifactManifest,
  removeManifestFile,
  serializeArtifactManifest,
  setManifestEntry,
  updateManifestFileContent,
} from '../utils/artifactManifestUtils';
import {
  TEMPLATE_MAX_TAG_LEN,
  TEMPLATE_MAX_TAGS,
  findDuplicateUserTemplates,
  inferTemplatePublishDefaults,
  normalizeTemplateTag,
  normalizeTemplateTags,
} from '../utils/templatePublishUtils';
import {
  EXTENDED_TEMPLATE_CATEGORIES,
  TEMPLATE_MAX_CONTENT_LEN,
  TEMPLATE_MAX_CREATOR_NAME_LEN,
  TEMPLATE_MAX_HINT_LEN,
  TEMPLATE_MAX_SUMMARY_LEN,
  TEMPLATE_MAX_TITLE_LEN,
  USER_TEMPLATES_CHANGE_EVENT,
  getCachedPublicTemplates,
  getCachedUserTemplates,
  loadUserTemplates,
  looksLikeEmail,
  publishArtifactTemplate,
  sanitizePublicCreatorName,
  updateUserTemplate,
  type ExtendedTemplateCategory,
  type TemplateArtifactKind,
  type TemplateVisibility,
  type UserTemplateRecord,
} from '../services/templateService';
import { linkPrivateArtifactToTemplate } from '../services/privateArtifactService';
import { auth } from '../services/firebase';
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
  initialTags?: string[];
  kind: TemplateArtifactKind;
  language: string;
  content: string;
  editingTemplate?: UserTemplateRecord | null;
  editingCreatorName?: string;
  forkedFromId?: string;
  alreadyForked?: boolean;
  sourcePrivateArtifactId?: string;
  linkedTemplate?: UserTemplateRecord | null;
  modeLabel?: string;
  onPublished?: (record: UserTemplateRecord) => void;
  onUpdated?: (record: UserTemplateRecord, nextCreatorName?: string) => void;
  onLinkedTemplateUpdated?: (record: UserTemplateRecord) => void;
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
  initialTags,
  kind,
  language,
  content,
  editingTemplate = null,
  editingCreatorName,
  forkedFromId,
  alreadyForked = false,
  sourcePrivateArtifactId,
  linkedTemplate = null,
  modeLabel,
  onPublished,
  onUpdated,
  onLinkedTemplateUpdated,
}) => {
  const isEditMode = Boolean(editingTemplate);
  const [publishMode, setPublishMode] = useState<'new' | 'update_linked'>('new');
  const [duplicateTargetTemplate, setDuplicateTargetTemplate] = useState<UserTemplateRecord | null>(null);
  const [duplicateBypassed, setDuplicateBypassed] = useState(false);

  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [followUpHint, setFollowUpHint] = useState('');
  const [category, setCategory] = useState<ExtendedTemplateCategory>('other');
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');
  const [baseName, setBaseName] = useState('');
  const [ext, setExt] = useState('');
  const [draftContent, setDraftContent] = useState('');
  const [isCodeExpanded, setIsCodeExpanded] = useState(false);
  const [activeManifestPath, setActiveManifestPath] = useState<string | null>(null);
  const [isAddingManifestFile, setIsAddingManifestFile] = useState(false);
  const [newManifestFilePath, setNewManifestFilePath] = useState('');
  const [manifestFileError, setManifestFileError] = useState<string | null>(null);

  const [visibility, setVisibility] = useState<TemplateVisibility>('private');
  const [showCreator, setShowCreator] = useState(false);
  const [creatorName, setCreatorName] = useState('');
  const [isPublishing, setIsPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [userTemplates, setUserTemplates] = useState<UserTemplateRecord[]>(() =>
    getCachedUserTemplates(userId)
  );

  const dialogRef = useRef<HTMLDivElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);

  // Determine active update target when updating an existing template
  const activeUpdateRecord: UserTemplateRecord | null = editingTemplate
    ? editingTemplate
    : duplicateTargetTemplate
      ? duplicateTargetTemplate
      : publishMode === 'update_linked' && linkedTemplate
        ? linkedTemplate
        : null;

  const isUpdatingExisting = Boolean(activeUpdateRecord);

  // Sync local user templates cache for duplicate detection
  useEffect(() => {
    if (!isOpen) return;
    const cached = getCachedUserTemplates(userId);
    setUserTemplates(cached);
    if (userId && cached.length === 0) {
      void loadUserTemplates(userId)
        .then((loaded) => setUserTemplates(loaded))
        .catch(() => {});
    }
    const handleChanged = () => setUserTemplates(getCachedUserTemplates(userId));
    window.addEventListener(USER_TEMPLATES_CHANGE_EVENT, handleChanged);
    return () => window.removeEventListener(USER_TEMPLATES_CHANGE_EVENT, handleChanged);
  }, [isOpen, userId]);

  useEffect(() => {
    if (!isOpen) return;

    const defaultMode: 'new' | 'update_linked' =
      !editingTemplate && sourcePrivateArtifactId && linkedTemplate ? 'update_linked' : 'new';
    setPublishMode(defaultMode);
    setDuplicateTargetTemplate(null);
    setDuplicateBypassed(false);

    const sourceFileName = editingTemplate ? editingTemplate.fileName : initialFileName;
    const sourceKind = editingTemplate ? editingTemplate.kind : kind;
    const sourceLang = editingTemplate ? editingTemplate.language : language;
    const sourceContent = editingTemplate ? editingTemplate.content : content;

    const parsed = splitArtifactFileName(
      sourceFileName,
      editingTemplate ? editingTemplate.title : initialTitle,
      sourceKind,
      sourceLang
    );
    setBaseName(parsed.baseName);
    setExt(parsed.ext);
    setDraftContent(sourceContent);

    const initialManifest = parseArtifactManifest(sourceContent, sourceLang, sourceFileName);
    setActiveManifestPath(initialManifest ? initialManifest.entry : null);
    setIsCodeExpanded(Boolean(editingTemplate || defaultMode === 'update_linked' || initialManifest));
    setIsAddingManifestFile(false);
    setNewManifestFilePath('');
    setManifestFileError(null);

    if (editingTemplate) {
      setTitle(editingTemplate.title.slice(0, TEMPLATE_MAX_TITLE_LEN));
      setSummary(editingTemplate.summary);
      setFollowUpHint(editingTemplate.followUpHint);
      setCategory(editingTemplate.category);
      setTags(normalizeTemplateTags(editingTemplate.tags));
      setVisibility(editingTemplate.visibility);
      const existingCreator = sanitizePublicCreatorName(editingCreatorName);
      setShowCreator(Boolean(existingCreator));
      setCreatorName(existingCreator);
    } else if (defaultMode === 'update_linked' && linkedTemplate) {
      setTitle(linkedTemplate.title.slice(0, TEMPLATE_MAX_TITLE_LEN));
      setSummary(linkedTemplate.summary);
      setFollowUpHint(linkedTemplate.followUpHint);
      setCategory(linkedTemplate.category);
      setTags(normalizeTemplateTags(linkedTemplate.tags));
      setVisibility(linkedTemplate.visibility);
      const pubCreator = linkedTemplate.publicTemplateId
        ? getCachedPublicTemplates().find((p) => p.id === linkedTemplate.publicTemplateId)?.creatorName
        : undefined;
      const cleanCreator = sanitizePublicCreatorName(pubCreator ?? auth.currentUser?.displayName);
      setShowCreator(Boolean(cleanCreator));
      setCreatorName(cleanCreator);
    } else {
      const inferred = inferTemplatePublishDefaults({
        kind: sourceKind,
        language: sourceLang,
        fileName: sourceFileName || `${parsed.baseName}.${parsed.ext}`,
        content: sourceContent,
        initialTitle,
        initialSummary,
        initialCategory,
        initialFollowUpHint,
        initialTags,
      });
      setTitle(inferred.title.slice(0, TEMPLATE_MAX_TITLE_LEN));
      setSummary(inferred.summary.slice(0, TEMPLATE_MAX_SUMMARY_LEN));
      setFollowUpHint(inferred.followUpHint.slice(0, TEMPLATE_MAX_HINT_LEN));
      setCategory(inferred.category);
      setTags(inferred.tags);
      setVisibility('private');
      const defaultCreator = sanitizePublicCreatorName(auth.currentUser?.displayName);
      setShowCreator(Boolean(defaultCreator));
      setCreatorName(defaultCreator);
    }

    setTagInput('');
    setError(null);
    requestAnimationFrame(() => titleInputRef.current?.focus());
  }, [
    isOpen,
    editingTemplate,
    editingCreatorName,
    sourcePrivateArtifactId,
    linkedTemplate,
    initialFileName,
    initialTitle,
    initialSummary,
    initialFollowUpHint,
    initialCategory,
    initialTags,
    kind,
    language,
    content,
  ]);

  useDialogFocus(isOpen, dialogRef, onClose);

  const fileInfo = buildArtifactFileInfo({
    baseName,
    ext,
    fallbackLanguage: editingTemplate ? editingTemplate.language : language,
    fallbackKind: editingTemplate ? editingTemplate.kind : kind,
  });

  const resolvedFileName = fileInfo.ok ? fileInfo.fileName : (initialFileName || '');
  const resolvedLanguage = fileInfo.ok
    ? fileInfo.language
    : editingTemplate
      ? editingTemplate.language
      : language;
  const resolvedKind = fileInfo.ok
    ? fileInfo.kind
    : editingTemplate
      ? editingTemplate.kind
      : kind;

  const parsedManifest = useMemo(() => {
    if (resolvedKind !== 'code') return null;
    return parseArtifactManifest(draftContent, resolvedLanguage, resolvedFileName);
  }, [resolvedKind, draftContent, resolvedLanguage, resolvedFileName]);

  const isManifestTemplate = Boolean(
    resolvedKind === 'code' &&
      (parsedManifest || isManifestLanguageOrName(resolvedLanguage, resolvedFileName))
  );

  const effectiveManifestPath = useMemo(() => {
    if (!parsedManifest) return activeManifestPath === '__raw__' ? '__raw__' : null;
    if (activeManifestPath === '__raw__') return '__raw__';
    if (activeManifestPath && parsedManifest.files.some((f) => f.path === activeManifestPath)) {
      return activeManifestPath;
    }
    return parsedManifest.entry;
  }, [parsedManifest, activeManifestPath]);

  const activeManifestFile = useMemo(() => {
    if (!parsedManifest || !effectiveManifestPath || effectiveManifestPath === '__raw__') {
      return null;
    }
    return parsedManifest.files.find((f) => f.path === effectiveManifestPath) || null;
  }, [parsedManifest, effectiveManifestPath]);

  const hasInvalidManifestJson = isManifestTemplate && !parsedManifest;

  const duplicateMatch = useMemo(() => {
    if (isUpdatingExisting || forkedFromId) return null;
    const match = findDuplicateUserTemplates(
      {
        title: title.trim() || resolvedFileName,
        fileName: resolvedFileName,
        content: draftContent,
      },
      userTemplates
    );
    return match.exactContentMatch || match.nameOrFileMatch ? match : null;
  }, [isUpdatingExisting, forkedFromId, title, resolvedFileName, draftContent, userTemplates]);

  useEffect(() => {
    setDuplicateBypassed(false);
  }, [title, resolvedFileName, draftContent]);

  if (!isOpen) return null;

  const handleApplyAutoFill = () => {
    const inferred = inferTemplatePublishDefaults({
      kind: resolvedKind,
      language: resolvedLanguage,
      fileName: resolvedFileName,
      content: draftContent,
      initialTitle: '',
    });
    setTitle(inferred.title.slice(0, TEMPLATE_MAX_TITLE_LEN));
    setSummary(inferred.summary.slice(0, TEMPLATE_MAX_SUMMARY_LEN));
    setCategory(inferred.category);
    setTags(inferred.tags);
    setFollowUpHint(inferred.followUpHint.slice(0, TEMPLATE_MAX_HINT_LEN));
    setError(null);
  };

  const handleSwitchPublishMode = (nextMode: 'new' | 'update_linked') => {
    setPublishMode(nextMode);
    setDuplicateTargetTemplate(null);
    setDuplicateBypassed(false);
    setError(null);
    if (nextMode === 'update_linked' && linkedTemplate) {
      setTitle(linkedTemplate.title.slice(0, TEMPLATE_MAX_TITLE_LEN));
      setSummary(linkedTemplate.summary);
      setFollowUpHint(linkedTemplate.followUpHint);
      setCategory(linkedTemplate.category);
      setTags(normalizeTemplateTags(linkedTemplate.tags));
      setVisibility(linkedTemplate.visibility);
      const pubCreator = linkedTemplate.publicTemplateId
        ? getCachedPublicTemplates().find((p) => p.id === linkedTemplate.publicTemplateId)?.creatorName
        : undefined;
      const cleanCreator = sanitizePublicCreatorName(pubCreator ?? auth.currentUser?.displayName);
      setShowCreator(Boolean(cleanCreator));
      setCreatorName(cleanCreator);
    } else if (nextMode === 'new') {
      const inferred = inferTemplatePublishDefaults({
        kind: resolvedKind,
        language: resolvedLanguage,
        fileName: resolvedFileName,
        content: draftContent,
        initialTitle,
        initialSummary,
        initialCategory,
        initialFollowUpHint,
        initialTags,
      });
      setTitle(inferred.title.slice(0, TEMPLATE_MAX_TITLE_LEN));
      setSummary(inferred.summary.slice(0, TEMPLATE_MAX_SUMMARY_LEN));
      setFollowUpHint(inferred.followUpHint.slice(0, TEMPLATE_MAX_HINT_LEN));
      setCategory(inferred.category);
      setTags(inferred.tags);
      setVisibility('private');
    }
  };

  const handleSwitchToUpdateDuplicate = (target: UserTemplateRecord) => {
    setDuplicateTargetTemplate(target);
    setDuplicateBypassed(false);
    setTitle(target.title.slice(0, TEMPLATE_MAX_TITLE_LEN));
    setSummary(target.summary);
    setFollowUpHint(target.followUpHint);
    setCategory(target.category);
    setTags(normalizeTemplateTags(target.tags));
    setVisibility(target.visibility);
    const pubCreator = target.publicTemplateId
      ? getCachedPublicTemplates().find((p) => p.id === target.publicTemplateId)?.creatorName
      : undefined;
    const cleanCreator = sanitizePublicCreatorName(pubCreator ?? auth.currentUser?.displayName);
    setShowCreator(Boolean(cleanCreator));
    setCreatorName(cleanCreator);
    setError(null);
  };

  const handleCommitTagInput = (raw: string) => {
    const parts = raw
      .split(',')
      .map((part) => normalizeTemplateTag(part))
      .filter(Boolean);
    if (parts.length === 0) {
      setTagInput('');
      return;
    }
    setTags((prev) => normalizeTemplateTags([...prev, ...parts]));
    setTagInput('');
  };

  const handleRemoveTag = (tagToRemove: string) => {
    setTags((prev) => prev.filter((t) => t !== tagToRemove));
  };

  const handleManifestFileContentChange = (nextFileContent: string) => {
    if (!parsedManifest || !activeManifestFile) return;
    setDraftContent(
      serializeArtifactManifest(
        updateManifestFileContent(parsedManifest, activeManifestFile.path, nextFileContent)
      )
    );
    if (error) setError(null);
  };

  const handleSetManifestEntry = (entryPath: string) => {
    if (!parsedManifest) return;
    setDraftContent(serializeArtifactManifest(setManifestEntry(parsedManifest, entryPath)));
    if (error) setError(null);
  };

  const handleAddManifestFileSubmit = () => {
    if (!parsedManifest) return;
    const normalized = normalizeManifestPath(newManifestFilePath);
    if (!normalized) {
      setManifestFileError('Enter a valid path like components/StatsCard.tsx');
      return;
    }
    const starter =
      normalized.endsWith('.css')
        ? '/* Custom styles */\n'
        : normalized.endsWith('.tsx') || normalized.endsWith('.jsx')
          ? `import React from 'react';\n\nexport default function Component() {\n  return null;\n}\n`
          : '';
    const result = addManifestFile(parsedManifest, normalized, starter);
    if (!result) {
      setManifestFileError(`"${normalized}" already exists in this app.`);
      return;
    }
    setDraftContent(serializeArtifactManifest(result.manifest));
    setActiveManifestPath(result.addedPath);
    setNewManifestFilePath('');
    setIsAddingManifestFile(false);
    setManifestFileError(null);
  };

  const handleRemoveManifestFile = (targetPath: string) => {
    if (!parsedManifest) return;
    const next = removeManifestFile(parsedManifest, targetPath);
    if (!next) return;
    setDraftContent(serializeArtifactManifest(next));
    if (effectiveManifestPath === targetPath) {
      setActiveManifestPath(next.entry);
    }
  };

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
    if (!draftContent.trim()) {
      setError(isUpdatingExisting ? 'Template content cannot be empty.' : 'Cannot publish an empty artifact.');
      return;
    }
    if (hasInvalidManifestJson) {
      setError('App manifest JSON is invalid. Switch to Raw JSON and fix syntax errors before saving.');
      return;
    }
    if (duplicateMatch && !duplicateBypassed && !isUpdatingExisting) {
      setError('A matching template already exists. Update it or choose "Publish as new copy anyway".');
      return;
    }

    const effectiveVisibility: TemplateVisibility = activeUpdateRecord
      ? activeUpdateRecord.visibility
      : visibility;
    const isPublicTarget = effectiveVisibility === 'public';
    const trimmedCreator = showCreator ? creatorName.trim() : '';
    if (isPublicTarget && trimmedCreator && looksLikeEmail(trimmedCreator)) {
      setError('Use a display name or handle instead of an email address.');
      return;
    }
    const nextCreatorName = isPublicTarget ? trimmedCreator : '';
    const finalTags = normalizeTemplateTags(
      tagInput.trim() ? [...tags, normalizeTemplateTag(tagInput)] : tags
    );

    setError(null);
    setIsPublishing(true);
    try {
      if (activeUpdateRecord) {
        const updated = await updateUserTemplate(activeUpdateRecord, {
          title: cleanTitle,
          summary: summary.trim() || `Reusable ${fileInfo.language} template (${fileInfo.fileName}).`,
          followUpHint: followUpHint.trim(),
          category,
          kind: fileInfo.kind,
          language: fileInfo.language,
          fileName: fileInfo.fileName,
          content: draftContent,
          tags: finalTags,
          ...(isPublicTarget ? { creatorName: nextCreatorName } : {}),
        });
        if (sourcePrivateArtifactId) {
          await linkPrivateArtifactToTemplate(userId, sourcePrivateArtifactId, updated.id).catch(
            () => {}
          );
        }
        if (editingTemplate) {
          onUpdated?.(updated, isPublicTarget ? nextCreatorName : undefined);
        } else {
          onLinkedTemplateUpdated?.(updated);
          if (!onLinkedTemplateUpdated) {
            onUpdated?.(updated, isPublicTarget ? nextCreatorName : undefined);
          }
        }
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
          content: draftContent,
          tags: finalTags,
          visibility,
          creatorName: nextCreatorName,
          ...(forkedFromId ? { forkedFromId, alreadyForked } : {}),
        });
        if (sourcePrivateArtifactId) {
          await linkPrivateArtifactToTemplate(userId, sourcePrivateArtifactId, record.id).catch(
            () => {}
          );
        }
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
  const modalHeading =
    modeLabel ||
    (isEditMode
      ? 'Edit Template'
      : duplicateTargetTemplate
        ? 'Update Existing Template'
        : publishMode === 'update_linked' && linkedTemplate
          ? 'Update Linked Template'
          : 'Publish as Template');

  const isPublicSectionVisible =
    activeUpdateRecord ? activeUpdateRecord.visibility === 'public' : visibility === 'public';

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
        className="relative z-10 w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#141418] shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150"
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
                {isUpdatingExisting
                  ? 'Update details, tags, or source files — public listings stay synchronized'
                  : 'Metadata & tags are auto-suggested from your artifact and stay editable'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleApplyAutoFill}
              title="Re-infer title, summary, category, and tags from source"
              className="inline-flex items-center gap-1.5 min-h-[34px] px-2.5 py-1 rounded-lg text-[11px] font-medium border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors"
            >
              <Sparkles size={12} className="text-accent-ink" aria-hidden="true" />
              <span>Auto-fill</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close publish template dialog"
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4 custom-scrollbar">
          {/* Linked Private Artifact Update Toggle */}
          {!isEditMode && !duplicateTargetTemplate && sourcePrivateArtifactId && linkedTemplate && (
            <div className="rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50/70 dark:bg-white/[0.02] p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-zinc-800 dark:text-zinc-200">
                  Linked template found
                </span>
                <span className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                  {linkedTemplate.visibility === 'public' ? 'Public' : 'Private'} · {linkedTemplate.title}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleSwitchPublishMode('update_linked')}
                  className={clsx(
                    'flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium transition-colors',
                    publishMode === 'update_linked'
                      ? 'border-primary/50 bg-primary/10 text-zinc-900 dark:text-white'
                      : 'border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.04]'
                  )}
                >
                  <RefreshCw size={12} aria-hidden="true" />
                  <span>Update linked template</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchPublishMode('new')}
                  className={clsx(
                    'flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium transition-colors',
                    publishMode === 'new'
                      ? 'border-primary/50 bg-primary/10 text-zinc-900 dark:text-white'
                      : 'border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.04]'
                  )}
                >
                  <Plus size={12} aria-hidden="true" />
                  <span>Publish as new copy</span>
                </button>
              </div>
            </div>
          )}

          {/* Switched from Duplicate Guard banner */}
          {duplicateTargetTemplate && !isEditMode && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/10 px-3.5 py-2.5 text-xs">
              <span className="text-zinc-800 dark:text-zinc-200 min-w-0 truncate">
                Updating existing template: <strong className="font-semibold">{duplicateTargetTemplate.title}</strong>
              </span>
              <button
                type="button"
                onClick={() => {
                  setDuplicateTargetTemplate(null);
                  setVisibility('private');
                }}
                className="text-[11px] font-medium text-accent-ink hover:underline shrink-0"
              >
                Switch back to New
              </button>
            </div>
          )}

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
              <span className="ml-auto text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 shrink-0 tabular-nums">
                {parsedManifest
                  ? `React Mini-App · ${parsedManifest.files.length} files`
                  : `${fileInfo.kind} · ${fileInfo.language}`}
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="tpl-tag-input" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Tags
                </label>
                <span className="text-[10px] font-mono tabular-nums text-zinc-400">
                  {tags.length} / {TEMPLATE_MAX_TAGS}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  id="tpl-tag-input"
                  type="text"
                  value={tagInput}
                  disabled={tags.length >= TEMPLATE_MAX_TAGS}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val.includes(',')) {
                      handleCommitTagInput(val);
                    } else {
                      setTagInput(val);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ',') {
                      e.preventDefault();
                      handleCommitTagInput(tagInput);
                    }
                  }}
                  placeholder={tags.length >= TEMPLATE_MAX_TAGS ? 'Max 5 tags' : 'react, dashboard…'}
                  maxLength={TEMPLATE_MAX_TAG_LEN}
                  className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0d0d0f] text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-primary disabled:opacity-50"
                />
                <button
                  type="button"
                  disabled={tags.length >= TEMPLATE_MAX_TAGS || !normalizeTemplateTag(tagInput)}
                  onClick={() => handleCommitTagInput(tagInput)}
                  aria-label="Add tag"
                  className="min-h-[38px] px-2.5 rounded-xl border border-zinc-200 dark:border-white/10 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10 disabled:opacity-40 transition-colors"
                >
                  <Plus size={14} aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>

          {tags.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {tags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => handleRemoveTag(tag)}
                  aria-label={`Remove tag ${tag}`}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-white/[0.03] text-xs font-mono text-zinc-700 dark:text-zinc-300 hover:border-red-400/50 hover:text-red-600 dark:hover:text-red-400 transition-colors"
                >
                  <span>#{tag}</span>
                  <X size={11} aria-hidden="true" />
                </button>
              ))}
            </div>
          )}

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

          {/* Source & Multi-File React Editor */}
          <div className="rounded-xl border border-zinc-200 dark:border-white/10 overflow-hidden">
            <button
              type="button"
              onClick={() => setIsCodeExpanded((prev) => !prev)}
              className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 bg-zinc-50 dark:bg-white/[0.03] text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors"
            >
              <span>
                {parsedManifest
                  ? `React Mini-App Files (${parsedManifest.files.length})`
                  : 'Template source code'}
              </span>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-mono tabular-nums text-zinc-400">
                  {draftContent.length.toLocaleString()} / {TEMPLATE_MAX_CONTENT_LEN.toLocaleString()}
                </span>
                {isCodeExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </div>
            </button>

            {isCodeExpanded && (
              <div className="p-3 space-y-2.5 bg-white dark:bg-[#0d0d0f] border-t border-zinc-200 dark:border-white/10">
                {isManifestTemplate && (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {parsedManifest?.files.map((file) => {
                        const isSelected = effectiveManifestPath === file.path;
                        const isEntry = parsedManifest.entry === file.path;
                        return (
                          <div
                            key={file.path}
                            className={clsx(
                              'inline-flex items-center rounded-lg border text-xs transition-colors',
                              isSelected
                                ? 'border-primary/50 bg-primary/10 text-zinc-900 dark:text-white'
                                : 'border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.05]'
                            )}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setActiveManifestPath(file.path);
                                setManifestFileError(null);
                              }}
                              className="px-2.5 py-1 font-mono text-[11px] flex items-center gap-1.5"
                            >
                              <span>{file.path}</span>
                              {isEntry && (
                                <span className="text-[10px] font-sans font-semibold text-accent-ink">
                                  entry
                                </span>
                              )}
                            </button>
                            {parsedManifest.files.length > 1 && (
                              <button
                                type="button"
                                onClick={() => handleRemoveManifestFile(file.path)}
                                aria-label={`Remove file ${file.path}`}
                                className="pr-2 pl-0.5 py-1 text-zinc-400 hover:text-red-500 transition-colors"
                              >
                                <Trash2 size={11} aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        );
                      })}

                      <button
                        type="button"
                        onClick={() => {
                          setActiveManifestPath('__raw__');
                          setManifestFileError(null);
                        }}
                        className={clsx(
                          'px-2.5 py-1 rounded-lg border text-[11px] font-mono transition-colors',
                          effectiveManifestPath === '__raw__'
                            ? 'border-primary/50 bg-primary/10 text-zinc-900 dark:text-white'
                            : 'border-zinc-200 dark:border-white/10 text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                        )}
                      >
                        Raw JSON
                      </button>

                      {parsedManifest && (
                        <button
                          type="button"
                          onClick={() => {
                            setIsAddingManifestFile((prev) => !prev);
                            setManifestFileError(null);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-dashed border-zinc-300 dark:border-white/15 text-[11px] font-medium text-zinc-600 dark:text-zinc-300 hover:border-primary/50 hover:text-accent-ink transition-colors"
                        >
                          <Plus size={11} aria-hidden="true" />
                          <span>Add file</span>
                        </button>
                      )}
                    </div>

                    {isAddingManifestFile && parsedManifest && (
                      <div className="flex flex-col gap-1.5 p-2.5 rounded-lg bg-zinc-50 dark:bg-white/[0.03] border border-zinc-200 dark:border-white/10">
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={newManifestFilePath}
                            onChange={(e) => {
                              setNewManifestFilePath(e.target.value);
                              if (manifestFileError) setManifestFileError(null);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleAddManifestFileSubmit();
                              }
                            }}
                            placeholder="components/Header.tsx"
                            className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#0d0d0f] text-xs font-mono text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-primary"
                          />
                          <button
                            type="button"
                            onClick={handleAddManifestFileSubmit}
                            className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-accent-solid hover:opacity-90"
                          >
                            Create
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setIsAddingManifestFile(false);
                              setNewManifestFilePath('');
                              setManifestFileError(null);
                            }}
                            className="px-2 py-1.5 rounded-lg text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-white"
                          >
                            Cancel
                          </button>
                        </div>
                        {manifestFileError && (
                          <p className="text-[11px] text-red-600 dark:text-red-400">{manifestFileError}</p>
                        )}
                      </div>
                    )}

                    {parsedManifest &&
                      activeManifestFile &&
                      parsedManifest.entry !== activeManifestFile.path &&
                      /\.(tsx|jsx|ts|js|mjs)$/i.test(activeManifestFile.path) && (
                        <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
                          <span className="font-mono">{activeManifestFile.path}</span>
                          <button
                            type="button"
                            onClick={() => handleSetManifestEntry(activeManifestFile.path)}
                            className="font-sans font-medium text-accent-ink hover:underline"
                          >
                            Set as entry file
                          </button>
                        </div>
                      )}

                    {hasInvalidManifestJson && (
                      <p className="text-[11px] text-red-600 dark:text-red-400">
                        Invalid manifest JSON structure. Ensure `"files"` is a non-empty array with `"path"` and `"content"`.
                      </p>
                    )}
                  </div>
                )}

                <textarea
                  id="tpl-content"
                  aria-label="Template content editor"
                  rows={8}
                  value={activeManifestFile ? activeManifestFile.content : draftContent}
                  onChange={(e) => {
                    if (activeManifestFile) {
                      handleManifestFileContentChange(e.target.value);
                    } else {
                      setDraftContent(e.target.value);
                      if (error) setError(null);
                    }
                  }}
                  maxLength={TEMPLATE_MAX_CONTENT_LEN}
                  className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#111114] text-xs font-mono leading-relaxed text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-primary resize-y custom-scrollbar"
                />
              </div>
            )}
          </div>

          {!isUpdatingExisting && (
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

          {isPublicSectionVisible && (
            <div className="rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50/70 dark:bg-white/[0.02] p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-medium text-zinc-800 dark:text-zinc-200">
                    Show my display name
                  </div>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Optional public credit — email addresses are never shown
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={showCreator}
                  aria-label="Show my display name on this public template"
                  onClick={() => {
                    const next = !showCreator;
                    setShowCreator(next);
                    if (next && !creatorName.trim()) {
                      setCreatorName(sanitizePublicCreatorName(auth.currentUser?.displayName));
                    }
                    if (error) setError(null);
                  }}
                  className={clsx(
                    'relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                    showCreator
                      ? 'bg-accent-solid border-transparent'
                      : 'bg-zinc-200 dark:bg-white/10 border-zinc-300 dark:border-white/15'
                  )}
                >
                  <span
                    className={clsx(
                      'inline-block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform',
                      showCreator ? 'translate-x-4' : 'translate-x-0.5'
                    )}
                  />
                </button>
              </div>
              {showCreator && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label htmlFor="tpl-creator-name" className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                      Public display name
                    </label>
                    <span className="text-[10px] font-mono tabular-nums text-zinc-400">
                      {creatorName.length} / {TEMPLATE_MAX_CREATOR_NAME_LEN}
                    </span>
                  </div>
                  <input
                    id="tpl-creator-name"
                    type="text"
                    value={creatorName}
                    onChange={(e) => {
                      setCreatorName(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="e.g. Alex Rivera"
                    maxLength={TEMPLATE_MAX_CREATOR_NAME_LEN}
                    className="w-full px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#0d0d0f] text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-primary"
                  />
                  {looksLikeEmail(creatorName) && (
                    <p className="mt-1 text-[11px] text-red-600 dark:text-red-400">
                      Use a display name or handle, not an email address.
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Duplicate Publish Guard Warning */}
          {duplicateMatch && !isUpdatingExisting && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 space-y-2">
              <div className="flex items-start gap-2 text-xs text-amber-800 dark:text-amber-300">
                <AlertTriangle size={14} className="shrink-0 mt-0.5" aria-hidden="true" />
                <div className="min-w-0 space-y-0.5">
                  <p className="font-semibold">
                    {duplicateMatch.exactContentMatch
                      ? `Identical template already exists: "${duplicateMatch.exactContentMatch.title}"`
                      : `Similar template name or file exists: "${duplicateMatch.nameOrFileMatch?.title}"`}
                  </p>
                  <p className="text-[11px] opacity-90">
                    Update your existing template to keep changes together, or confirm creating a separate copy.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() =>
                    handleSwitchToUpdateDuplicate(
                      (duplicateMatch.exactContentMatch || duplicateMatch.nameOrFileMatch)!
                    )
                  }
                  className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-amber-600 text-white hover:bg-amber-700 transition-colors"
                >
                  Update existing template instead
                </button>
                <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-amber-900 dark:text-amber-200 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={duplicateBypassed}
                    onChange={(e) => {
                      setDuplicateBypassed(e.target.checked);
                      if (error) setError(null);
                    }}
                    className="rounded border-amber-500/50 text-amber-600 focus:ring-amber-500"
                  />
                  <span>Publish as new copy anyway</span>
                </label>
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
            disabled={
              isPublishing ||
              !title.trim() ||
              !fileInfo.ok ||
              hasInvalidManifestJson ||
              (Boolean(duplicateMatch) && !duplicateBypassed && !isUpdatingExisting)
            }
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-accent-solid hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-opacity"
          >
            <LayoutTemplate size={13} aria-hidden="true" />
            <span>
              {isPublishing
                ? isUpdatingExisting ? 'Saving…' : 'Publishing…'
                : isUpdatingExisting
                  ? isEditMode
                    ? 'Save Changes'
                    : 'Update Linked Template'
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
