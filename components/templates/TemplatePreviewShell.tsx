import React, { Suspense, lazy } from 'react';
import clsx from 'clsx';
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  Code2,
  Copy,
  CopyPlus,
  Download,
  Eye,
  FileArchive,
  GitFork,
  Globe,
  Loader2,
  Lock,
  Pencil,
  Star,
  Trash2,
} from 'lucide-react';
import type { UserTemplateRecord } from '../../services/templateService';
import {
  getTemplateFormatLabel,
  isTemplatePreviewable,
} from '../../utils/templateFormatUtils';
import type { LoadableTemplate } from '../../utils/templateItemUtils';
import { isMultiFileManifestArtifact } from '../../utils/artifactZipUtils';
import Tooltip from '../Tooltip';
import WorkspaceViewShell from '../WorkspaceViewShell';

const LazyTemplatePreviewBody = lazy(() => import('./TemplatePreviewBody'));

interface TemplatePreviewShellProps {
  template: LoadableTemplate;
  previewMode: 'preview' | 'code';
  activeManifestPath: string | null;
  isSidebarCollapsed: boolean;
  isCompact: boolean;
  isWide: boolean;
  isMobile: boolean;
  isShortViewport: boolean;
  isCopied: boolean;
  isStarred: boolean;
  isStarring: boolean;
  isBusy: boolean;
  onBack: () => void;
  onLoad: (template: LoadableTemplate) => void;
  onPreviewModeChange: (mode: 'preview' | 'code') => void;
  onSelectManifestPath: (path: string) => void;
  onCopy: (content: string) => void;
  onDownload: (template: LoadableTemplate) => void;
  onToggleStar: (template: LoadableTemplate) => void;
  onEdit: (record: UserTemplateRecord) => void;
  onFork: (template: LoadableTemplate) => void;
  onToggleVisibility: (template: LoadableTemplate) => void;
  onDelete: (template: LoadableTemplate) => void;
  onSelectTag?: (tag: string) => void;
  onSelectCreator?: (template: LoadableTemplate) => void;
}

const TemplatePreviewShell: React.FC<TemplatePreviewShellProps> = ({
  template,
  previewMode,
  activeManifestPath,
  isSidebarCollapsed,
  isCompact,
  isWide,
  isMobile,
  isShortViewport,
  isCopied,
  isStarred,
  isStarring,
  isBusy,
  onBack,
  onLoad,
  onPreviewModeChange,
  onSelectManifestPath,
  onCopy,
  onDownload,
  onToggleStar,
  onEdit,
  onFork,
  onToggleVisibility,
  onDelete,
  onSelectTag,
  onSelectCreator,
}) => {
  const canManage = Boolean(template.isOwnedByCurrentUser && template.userTemplateRecord);
  const isPublic = template.visibility === 'public';
  const isPublicListing = Boolean(template.publicTemplateId);
  const starCount = template.starCount ?? 0;
  const forkCount = template.forkCount ?? 0;
  const hasPreviewTab = isTemplatePreviewable(template);
  const formatLabel = getTemplateFormatLabel(template);
  const isMultiFileApp = isMultiFileManifestArtifact(
    template.content,
    template.language,
    template.fileName
  );
  const visibleTags = (template.tags ?? []).slice(0, 5);

  const subtitleNode = (
    <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5 tabular-nums">
      <span>{template.categoryLabel}</span>
      <span aria-hidden="true">·</span>
      <span>{formatLabel}</span>
      <span aria-hidden="true">·</span>
      <span>{template.fileName}</span>
      {isPublicListing && template.creatorName && (
        <>
          <span aria-hidden="true">·</span>
          {onSelectCreator ? (
            <button
              type="button"
              onClick={() => onSelectCreator(template)}
              className="text-zinc-700 dark:text-zinc-200 hover:underline focus:outline-none focus-visible:underline"
            >
              by {template.creatorName}
            </button>
          ) : (
            <span>by {template.creatorName}</span>
          )}
        </>
      )}
      {canManage && isPublicListing && (
        <>
          <span aria-hidden="true">·</span>
          <span>
            {forkCount.toLocaleString()} {forkCount === 1 ? 'fork' : 'forks'}
          </span>
        </>
      )}
      {visibleTags.length > 0 && (
        <>
          <span aria-hidden="true">·</span>
          {visibleTags.map((tag, idx) => (
            <React.Fragment key={tag}>
              {idx > 0 && <span aria-hidden="true">·</span>}
              {onSelectTag ? (
                <button
                  type="button"
                  onClick={() => onSelectTag(tag)}
                  className="hover:text-zinc-950 dark:hover:text-white hover:underline focus:outline-none focus-visible:underline"
                >
                  #{tag}
                </button>
              ) : (
                <span>#{tag}</span>
              )}
            </React.Fragment>
          ))}
        </>
      )}
    </span>
  );

  return (
    <WorkspaceViewShell
      title={template.title}
      subtitle={subtitleNode}
      isSidebarCollapsed={isSidebarCollapsed}
      fullBleedBody
      fixedHeightBodyOnMobile
      mobileActions={[
        {
          id: 'tpl-back',
          label: 'All templates',
          icon: ArrowLeft,
          onSelect: onBack,
        },
        {
          id: 'tpl-load',
          label: 'Load into chat',
          icon: ArrowUpRight,
          onSelect: () => onLoad(template),
        },
        ...(hasPreviewTab
          ? [
              {
                id: 'tpl-view-preview',
                label: 'Preview',
                icon: Eye,
                checked: previewMode === 'preview',
                dividerBefore: true,
                sectionLabel: 'View Mode',
                onSelect: () => onPreviewModeChange('preview'),
              },
              {
                id: 'tpl-view-code',
                label: 'Code',
                icon: Code2,
                checked: previewMode === 'code',
                onSelect: () => onPreviewModeChange('code'),
              },
            ]
          : []),
        {
          id: 'tpl-copy',
          label: isCopied ? 'Copied' : 'Copy source',
          icon: isCopied ? Check : Copy,
          dividerBefore: true,
          onSelect: () => onCopy(template.content),
        },
        {
          id: 'tpl-download',
          label: isMultiFileApp ? 'Download project ZIP' : 'Download file',
          icon: isMultiFileApp ? FileArchive : Download,
          onSelect: () => onDownload(template),
        },
        {
          id: 'tpl-fav',
          label: isPublicListing
            ? `${isStarred ? 'Unstar' : 'Star'} (${starCount})`
            : isStarred
              ? 'Remove favorite'
              : 'Favorite template',
          icon: Star,
          checked: isStarred,
          disabled: isStarring,
          onSelect: () => onToggleStar(template),
        },
        ...(canManage
          ? [
              {
                id: 'tpl-edit',
                label: 'Edit template',
                icon: Pencil,
                dividerBefore: true,
                onSelect: () => onEdit(template.userTemplateRecord!),
              },
              {
                id: 'tpl-visibility',
                label: isPublic ? 'Make private' : 'Share publicly',
                icon: isPublic ? Lock : Globe,
                disabled: isBusy,
                onSelect: () => void onToggleVisibility(template),
              },
              {
                id: 'tpl-delete',
                label: 'Delete template',
                icon: Trash2,
                destructive: true,
                disabled: isBusy,
                onSelect: () => onDelete(template),
              },
            ]
          : [
              {
                id: 'tpl-duplicate',
                label: isPublicListing
                  ? `Fork to My Templates (${forkCount})`
                  : 'Duplicate to My Templates',
                icon: isPublicListing ? GitFork : CopyPlus,
                dividerBefore: true,
                onSelect: () => onFork(template),
              },
            ]),
      ]}
      headerSubBar={
        isMobile ? undefined : (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center p-0.5 rounded-lg bg-zinc-100 dark:bg-white/[0.06] border border-zinc-200/80 dark:border-white/10">
              {hasPreviewTab && (
                <button
                  type="button"
                  onClick={() => onPreviewModeChange('preview')}
                  className={clsx(
                    'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors',
                    previewMode === 'preview'
                      ? 'bg-white dark:bg-[#27272c] text-zinc-950 dark:text-white shadow-sm'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                  )}
                >
                  <Eye size={13} aria-hidden="true" />
                  <span>Preview</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onPreviewModeChange('code')}
                className={clsx(
                  'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors',
                  previewMode === 'code' || !hasPreviewTab
                    ? 'bg-white dark:bg-[#27272c] text-zinc-950 dark:text-white shadow-sm'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                )}
              >
                <Code2 size={13} aria-hidden="true" />
                <span>Code</span>
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <Tooltip content={isCopied ? 'Copied' : 'Copy source'} side="bottom">
                <button
                  type="button"
                  onClick={() => onCopy(template.content)}
                  aria-label="Copy template source"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors"
                >
                  {isCopied ? <Check size={13} className="text-emerald-500" /> : <Copy size={13} />}
                  {!isCompact && <span>{isCopied ? 'Copied' : 'Copy'}</span>}
                </button>
              </Tooltip>
              <Tooltip content={isMultiFileApp ? 'Download project ZIP' : 'Download file'} side="bottom">
                <button
                  type="button"
                  onClick={() => onDownload(template)}
                  aria-label={isMultiFileApp ? 'Download project ZIP' : 'Download template'}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors"
                >
                  {isMultiFileApp ? <FileArchive size={13} /> : <Download size={13} />}
                  {!isCompact && <span>{isMultiFileApp ? 'Download ZIP' : 'Download'}</span>}
                </button>
              </Tooltip>
            </div>
          </div>
        )
      }
      headerActions={
        <>
          <Tooltip content="All templates" side="bottom">
            <button
              type="button"
              onClick={onBack}
              aria-label="All templates"
              className={clsx(
                'inline-flex items-center justify-center gap-1.5 min-w-[44px] min-h-[44px] rounded-lg text-xs font-medium text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0',
                isCompact ? 'px-2.5 py-1.5' : 'lg:min-w-0 lg:min-h-0 px-2.5 sm:px-3 py-1.5'
              )}
            >
              <ArrowLeft size={14} aria-hidden="true" />
              {!isCompact && <span>{isWide ? 'All templates' : 'Back'}</span>}
            </button>
          </Tooltip>
          <Tooltip
            content={
              isPublicListing
                ? isStarred
                  ? 'Unstar template'
                  : 'Star template'
                : isStarred
                  ? 'Remove favorite'
                  : 'Favorite template'
            }
            side="bottom"
          >
            <button
              type="button"
              disabled={isStarring}
              onClick={() => onToggleStar(template)}
              aria-label={
                isPublicListing
                  ? `${isStarred ? 'Unstar' : 'Star'} template, ${starCount} ${starCount === 1 ? 'star' : 'stars'}`
                  : isStarred
                    ? 'Remove template from favorites'
                    : 'Add template to favorites'
              }
              aria-pressed={isStarred}
              className={clsx(
                'inline-flex items-center justify-center gap-1.5 min-w-[44px] min-h-[44px] px-2.5 py-1.5 rounded-lg border text-xs font-medium tabular-nums transition-colors whitespace-nowrap shrink-0 disabled:opacity-60',
                !isCompact && 'lg:min-w-0 lg:min-h-0',
                isStarred
                  ? 'border-amber-400/40 bg-amber-500/10 text-amber-600 dark:text-amber-400'
                  : 'border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.06]'
              )}
            >
              <Star size={14} className={clsx(isStarred && 'fill-current')} aria-hidden="true" />
              {isPublicListing && <span>{starCount.toLocaleString()}</span>}
            </button>
          </Tooltip>
          {canManage ? (
            <>
              <Tooltip content="Edit template" side="bottom">
                <button
                  type="button"
                  onClick={() => onEdit(template.userTemplateRecord!)}
                  aria-label="Edit template"
                  className={clsx(
                    'inline-flex items-center justify-center gap-1.5 min-w-[44px] min-h-[44px] rounded-lg text-xs font-medium text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0',
                    isWide ? 'lg:min-w-0 lg:min-h-0 px-3 py-1.5' : 'lg:min-w-0 lg:min-h-0 px-2.5 py-1.5'
                  )}
                >
                  <Pencil size={14} aria-hidden="true" />
                  {isWide && <span>Edit</span>}
                </button>
              </Tooltip>
              <Tooltip content={isPublic ? 'Make private' : 'Share publicly'} side="bottom">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void onToggleVisibility(template)}
                  aria-label={isPublic ? 'Make template private' : 'Share template publicly'}
                  className={clsx(
                    'inline-flex items-center justify-center gap-1.5 min-w-[44px] min-h-[44px] rounded-lg text-xs font-medium text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/[0.06] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0',
                    isWide ? 'lg:min-w-0 lg:min-h-0 px-3 py-1.5' : 'lg:min-w-0 lg:min-h-0 px-2.5 py-1.5'
                  )}
                >
                  {isPublic ? <Lock size={14} aria-hidden="true" /> : <Globe size={14} aria-hidden="true" />}
                  {isWide && <span>{isPublic ? 'Make Private' : 'Make Public'}</span>}
                </button>
              </Tooltip>
              <Tooltip content="Delete template" side="bottom">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onDelete(template)}
                  aria-label="Delete template"
                  className={clsx(
                    'inline-flex items-center justify-center min-w-[44px] min-h-[44px] px-2.5 py-1.5 rounded-lg text-xs font-medium text-red-600 dark:text-red-400 border border-red-200 dark:border-red-500/20 hover:bg-red-50 dark:hover:bg-red-500/10 disabled:opacity-50 transition-colors shrink-0',
                    !isCompact && 'lg:min-w-0 lg:min-h-0'
                  )}
                >
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              </Tooltip>
            </>
          ) : (
            <Tooltip
              content={isPublicListing ? 'Fork to My Templates' : 'Duplicate to My Templates'}
              side="bottom"
            >
              <button
                type="button"
                onClick={() => onFork(template)}
                aria-label={
                  isPublicListing
                    ? `Fork template to My Templates, ${forkCount} ${forkCount === 1 ? 'fork' : 'forks'}`
                    : 'Duplicate template to My Templates'
                }
                className={clsx(
                  'inline-flex items-center justify-center gap-1.5 min-w-[44px] min-h-[44px] rounded-lg text-xs font-medium tabular-nums text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0',
                  isWide ? 'lg:min-w-0 lg:min-h-0 px-3 py-1.5' : 'lg:min-w-0 lg:min-h-0 px-2.5 py-1.5'
                )}
              >
                {isPublicListing ? (
                  <GitFork size={14} aria-hidden="true" />
                ) : (
                  <CopyPlus size={14} aria-hidden="true" />
                )}
                {isWide && <span>{isPublicListing ? 'Fork' : 'Duplicate'}</span>}
                {isPublicListing && (
                  <span className="text-zinc-500 dark:text-zinc-400">{forkCount.toLocaleString()}</span>
                )}
              </button>
            </Tooltip>
          )}
          <Tooltip content="Load into chat" side="bottom">
            <button
              type="button"
              onClick={() => onLoad(template)}
              aria-label="Load into chat"
              className={clsx(
                'inline-flex items-center justify-center gap-1.5 min-w-[44px] min-h-[44px] rounded-lg text-xs font-semibold bg-accent-solid hover:opacity-90 transition-opacity whitespace-nowrap shrink-0',
                isCompact ? 'px-2.5 py-1.5' : 'lg:min-w-0 lg:min-h-0 px-3 py-1.5'
              )}
            >
              {!isCompact && <span>{isWide ? 'Load into chat' : 'Use'}</span>}
              <ArrowUpRight size={14} aria-hidden="true" />
            </button>
          </Tooltip>
        </>
      }
    >
      <div
        className={clsx(
          'flex-1 min-h-0 rounded-xl overflow-hidden border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114]',
          isShortViewport ? 'my-2 mx-3 sm:mx-5 lg:mx-6' : 'my-3 sm:my-4 mx-3.5 sm:mx-6 lg:mx-8'
        )}
      >
        <Suspense
          fallback={
            <div
              role="status"
              aria-live="polite"
              className="h-full min-h-[240px] flex items-center justify-center gap-2 text-xs text-zinc-500 dark:text-zinc-400"
            >
              <Loader2 size={16} className="animate-spin" aria-hidden="true" />
              <span>Loading preview…</span>
            </div>
          }
        >
          <LazyTemplatePreviewBody
            template={template}
            previewMode={previewMode}
            activeManifestPath={activeManifestPath}
            onSelectManifestPath={onSelectManifestPath}
          />
        </Suspense>
      </div>
    </WorkspaceViewShell>
  );
};

export default TemplatePreviewShell;
