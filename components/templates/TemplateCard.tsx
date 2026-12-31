import React from 'react';
import clsx from 'clsx';
import {
  ArrowUpRight,
  CopyPlus,
  Eye,
  GitFork,
  Globe,
  Lock,
  Pencil,
  Star,
  Trash2,
} from 'lucide-react';
import type { UserTemplateRecord } from '../../services/templateService';
import { getTemplateFormatLabel } from '../../utils/templateFormatUtils';
import {
  getTemplateVisibilityLabel,
  type LoadableTemplate,
} from '../../utils/templateItemUtils';
import ArtifactCardPreview from '../ArtifactCardPreview';
import Tooltip from '../Tooltip';

interface TemplateCardProps {
  template: LoadableTemplate;
  isStarred: boolean;
  isStarring: boolean;
  isBusy: boolean;
  onPreview: (template: LoadableTemplate) => void;
  onLoad: (template: LoadableTemplate) => void;
  onToggleStar: (template: LoadableTemplate) => void;
  onEdit: (record: UserTemplateRecord) => void;
  onFork: (template: LoadableTemplate) => void;
  onToggleVisibility: (template: LoadableTemplate) => void;
  onDelete: (template: LoadableTemplate) => void;
  onSelectTag?: (tag: string) => void;
  onSelectCreator?: (template: LoadableTemplate) => void;
}

const TemplateCard: React.FC<TemplateCardProps> = React.memo(
  ({
    template,
    isStarred,
    isStarring,
    isBusy,
    onPreview,
    onLoad,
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
    const visibilityLabel = getTemplateVisibilityLabel(template);
    const isPublicListing = Boolean(template.publicTemplateId);
    const starCount = template.starCount ?? 0;
    const forkCount = template.forkCount ?? 0;
    const visibleTags = (template.tags ?? []).slice(0, 3);

    return (
      <article className="group min-w-0 flex flex-col rounded-xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-white/10 hover:border-zinc-300 dark:hover:border-white/20 overflow-hidden transition-colors">
        <button
          type="button"
          onClick={() => onPreview(template)}
          aria-label={`Preview ${template.title}`}
          className="w-full text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
        >
          <ArtifactCardPreview
            kind={template.kind}
            content={template.content}
            language={template.language}
            fileName={template.fileName}
            title={template.title}
          />
        </button>

        <div className="p-4 flex flex-col flex-1 gap-2">
          <div className="flex items-start justify-between gap-2 min-w-0">
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-zinc-950 dark:text-[#f3f4f7] truncate">
                {template.title}
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate mt-0.5 tabular-nums">
                {template.categoryLabel}
                <span aria-hidden="true"> · </span>
                <span className="font-medium text-zinc-700 dark:text-zinc-300">
                  {getTemplateFormatLabel(template)}
                </span>
                <span aria-hidden="true"> · </span>
                <span
                  className={clsx(
                    template.source !== 'builtin' &&
                      (isPublic
                        ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                        : 'text-amber-700 dark:text-amber-400 font-medium')
                  )}
                >
                  {visibilityLabel}
                </span>
                {isPublicListing && template.creatorName && (
                  <>
                    <span aria-hidden="true"> · </span>
                    {onSelectCreator ? (
                      <button
                        type="button"
                        onClick={() => onSelectCreator(template)}
                        title={`View public templates by ${template.creatorName}`}
                        className="text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white hover:underline transition-colors focus:outline-none focus-visible:underline"
                      >
                        by {template.creatorName}
                      </button>
                    ) : (
                      <span className="text-zinc-600 dark:text-zinc-300">
                        by {template.creatorName}
                      </span>
                    )}
                  </>
                )}
              </p>
            </div>
            <Tooltip
              content={
                isPublicListing
                  ? isStarred
                    ? 'Unstar'
                    : 'Star'
                  : isStarred
                    ? 'Remove favorite'
                    : 'Favorite'
              }
              side="top"
            >
              <button
                type="button"
                disabled={isStarring}
                onClick={() => onToggleStar(template)}
                aria-label={
                  isPublicListing
                    ? `${isStarred ? 'Unstar' : 'Star'} ${template.title}, ${starCount} ${starCount === 1 ? 'star' : 'stars'}`
                    : isStarred
                      ? `Remove ${template.title} from favorites`
                      : `Favorite ${template.title}`
                }
                aria-pressed={isStarred}
                className={clsx(
                  'inline-flex items-center justify-center gap-1 min-w-[30px] min-h-[30px] px-1.5 rounded-lg text-xs font-medium tabular-nums transition-colors whitespace-nowrap shrink-0 disabled:opacity-60',
                  isStarred
                    ? 'text-amber-600 dark:text-amber-400 hover:bg-amber-500/10'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-amber-600 dark:hover:text-amber-400 hover:bg-zinc-100 dark:hover:bg-white/[0.06]'
                )}
              >
                <Star size={14} className={clsx(isStarred && 'fill-current')} aria-hidden="true" />
                {isPublicListing && <span>{starCount.toLocaleString()}</span>}
              </button>
            </Tooltip>
          </div>

          <p className="text-[13px] text-zinc-600 dark:text-zinc-300 leading-relaxed line-clamp-2">
            {template.summary}
          </p>

          {visibleTags.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
              {visibleTags.map((tag, idx) => (
                <React.Fragment key={tag}>
                  {idx > 0 && <span aria-hidden="true">·</span>}
                  {onSelectTag ? (
                    <button
                      type="button"
                      onClick={() => onSelectTag(tag)}
                      className="hover:text-zinc-900 dark:hover:text-zinc-100 hover:underline transition-colors focus:outline-none focus-visible:underline"
                    >
                      #{tag}
                    </button>
                  ) : (
                    <span>#{tag}</span>
                  )}
                </React.Fragment>
              ))}
            </div>
          )}

          <div className="mt-auto pt-3 border-t border-zinc-200/70 dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-0.5">
              {canManage ? (
                <>
                  <Tooltip content="Edit template" side="top">
                    <button
                      type="button"
                      onClick={() => onEdit(template.userTemplateRecord!)}
                      aria-label={`Edit ${template.title}`}
                      className="inline-flex items-center justify-center min-w-[32px] min-h-[32px] rounded-lg text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors"
                    >
                      <Pencil size={14} />
                    </button>
                  </Tooltip>
                  <Tooltip content={isPublic ? 'Make private' : 'Share publicly'} side="top">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void onToggleVisibility(template)}
                      aria-label={
                        isPublic
                          ? `Make ${template.title} private`
                          : `Share ${template.title} publicly`
                      }
                      className="inline-flex items-center justify-center min-w-[32px] min-h-[32px] rounded-lg text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/[0.06] disabled:opacity-40 transition-colors"
                    >
                      {isPublic ? <Lock size={14} /> : <Globe size={14} />}
                    </button>
                  </Tooltip>
                  <Tooltip content="Delete template" side="top">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onDelete(template)}
                      aria-label={`Delete ${template.title}`}
                      className="inline-flex items-center justify-center min-w-[32px] min-h-[32px] rounded-lg text-zinc-500 dark:text-zinc-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 disabled:opacity-40 transition-colors"
                    >
                      <Trash2 size={14} />
                    </button>
                  </Tooltip>
                  {isPublicListing && (
                    <Tooltip
                      content={`${forkCount.toLocaleString()} ${forkCount === 1 ? 'fork' : 'forks'}`}
                      side="top"
                    >
                      <span
                        aria-label={`${forkCount} ${forkCount === 1 ? 'fork' : 'forks'}`}
                        className="inline-flex items-center gap-1 px-1.5 min-h-[32px] text-xs font-medium tabular-nums text-zinc-500 dark:text-zinc-400 whitespace-nowrap shrink-0"
                      >
                        <GitFork size={13} aria-hidden="true" />
                        <span>{forkCount.toLocaleString()}</span>
                      </span>
                    </Tooltip>
                  )}
                </>
              ) : (
                <Tooltip
                  content={isPublicListing ? 'Fork to My Templates' : 'Duplicate to My Templates'}
                  side="top"
                >
                  <button
                    type="button"
                    onClick={() => onFork(template)}
                    aria-label={
                      isPublicListing
                        ? `Fork ${template.title} to My Templates, ${forkCount} ${forkCount === 1 ? 'fork' : 'forks'}`
                        : `Duplicate ${template.title} to My Templates`
                    }
                    className="inline-flex items-center justify-center gap-1 min-w-[32px] min-h-[32px] px-1.5 rounded-lg text-xs font-medium tabular-nums text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0"
                  >
                    {isPublicListing ? (
                      <GitFork size={14} aria-hidden="true" />
                    ) : (
                      <CopyPlus size={14} aria-hidden="true" />
                    )}
                    {isPublicListing && <span>{forkCount.toLocaleString()}</span>}
                  </button>
                </Tooltip>
              )}
            </div>
            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={() => onPreview(template)}
                className="inline-flex items-center gap-1.5 min-h-[44px] lg:min-h-0 px-3 py-2 sm:py-1.5 rounded-lg text-xs font-medium text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0"
              >
                <Eye size={13} />
                <span>Preview</span>
              </button>
              <button
                type="button"
                onClick={() => onLoad(template)}
                className="inline-flex items-center gap-1.5 min-h-[44px] lg:min-h-0 px-3.5 py-2 sm:py-1.5 rounded-lg text-xs font-semibold bg-accent-solid hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
              >
                <span>Load into chat</span>
                <ArrowUpRight size={13} />
              </button>
            </div>
          </div>
        </div>
      </article>
    );
  }
);

TemplateCard.displayName = 'TemplateCard';

export default TemplateCard;
