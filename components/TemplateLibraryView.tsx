import React, { useCallback } from 'react';
import clsx from 'clsx';
import { GitFork, RefreshCw, Star, User, X } from 'lucide-react';
import { EXTENDED_TEMPLATE_CATEGORIES } from '../services/templateService';
import type { LoadableTemplate, TemplateScope } from '../utils/templateItemUtils';
import { useClipboard } from '../hooks/useClipboard';
import { useWorkspaceLayout } from '../contexts/WorkspaceLayoutContext';
import { useIsMobile, useIsShortViewport } from '../hooks/useIsMobile';
import Tooltip from './Tooltip';
import WorkspaceViewShell from './WorkspaceViewShell';
import TemplateCard from './templates/TemplateCard';
import TemplateFilterToolbar from './templates/TemplateFilterToolbar';
import TemplateModals from './templates/TemplateModals';
import TemplatePreviewShell from './templates/TemplatePreviewShell';
import { useTemplateLibraryState } from './templates/useTemplateLibraryState';

export type { TemplateScope, LoadableTemplate };

interface TemplateLibraryViewProps {
  userId?: string;
  onLoadTemplate: (template: LoadableTemplate) => void;
  isSidebarCollapsed?: boolean;
}

const TemplateLibraryView: React.FC<TemplateLibraryViewProps> = ({
  userId,
  onLoadTemplate,
  isSidebarCollapsed = false,
}) => {
  const { isCompact, isMedium, isWide } = useWorkspaceLayout();
  const isMobile = useIsMobile();
  const isShortViewport = useIsShortViewport();
  const { isCopied, copyToClipboard } = useClipboard();

  const state = useTemplateLibraryState(userId);
  const { setEditingTemplate, setForkTemplate, setActiveManifestPath } = state;

  const handleCloseEdit = useCallback(() => setEditingTemplate(null), [setEditingTemplate]);
  const handleCloseFork = useCallback(() => setForkTemplate(null), [setForkTemplate]);
  const handleSelectManifestPath = useCallback(
    (path: string) => setActiveManifestPath(path),
    [setActiveManifestPath]
  );

  const modals = (
    <TemplateModals
      userId={userId}
      editingTemplate={state.editingTemplate}
      forkTemplate={state.forkTemplate}
      publicById={state.publicById}
      forkedPublicIds={state.forkedPublicIds}
      onCloseEdit={handleCloseEdit}
      onCloseFork={handleCloseFork}
      onUpdated={state.handleTemplateUpdated}
      onForked={state.handleTemplateForked}
    />
  );

  if (state.previewTemplate) {
    const isStarring = state.previewTemplate.publicTemplateId
      ? state.starringIds.has(state.previewTemplate.publicTemplateId)
      : false;
    return (
      <>
        <TemplatePreviewShell
          template={state.previewTemplate}
          previewMode={state.previewMode}
          activeManifestPath={state.activeManifestPath}
          isSidebarCollapsed={isSidebarCollapsed}
          isCompact={isCompact}
          isWide={isWide}
          isMobile={isMobile}
          isShortViewport={isShortViewport}
          isCopied={isCopied}
          isStarred={state.isTemplateStarred(state.previewTemplate)}
          isStarring={isStarring}
          isBusy={state.mutatingId === state.previewTemplate.id}
          onBack={state.closePreview}
          onLoad={onLoadTemplate}
          onPreviewModeChange={state.setPreviewMode}
          onSelectManifestPath={handleSelectManifestPath}
          onCopy={copyToClipboard}
          onDownload={state.handleDownloadTemplate}
          onToggleStar={state.handleToggleStar}
          onEdit={state.handleOpenEdit}
          onFork={state.handleOpenFork}
          onToggleVisibility={state.handleToggleVisibility}
          onDelete={state.handleDeleteTemplate}
          onSelectTag={(tag) => {
            state.handleToggleTag(tag);
            state.closePreview();
          }}
          onSelectCreator={(tpl) => {
            state.handleSelectCreator(tpl);
            state.closePreview();
          }}
        />
        {modals}
      </>
    );
  }

  return (
    <WorkspaceViewShell
      title="Template Library"
      subtitle="Load built-in starters, your private templates, or community-shared artifacts directly into chat."
      isSidebarCollapsed={isSidebarCollapsed}
      mobileActions={[
        {
          id: 'templates-refresh',
          label: state.isRefreshing ? 'Refreshing…' : 'Refresh templates',
          icon: RefreshCw,
          disabled: state.isRefreshing,
          onSelect: () => void state.refreshTemplates(),
        },
      ]}
      headerActions={
        <Tooltip content="Refresh templates" side="bottom">
          <button
            type="button"
            onClick={() => void state.refreshTemplates()}
            disabled={state.isRefreshing}
            aria-label="Refresh templates"
            className={clsx(
              'inline-flex items-center justify-center gap-1.5 min-w-[44px] min-h-[44px] rounded-lg text-xs font-medium text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/[0.06] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0',
              isCompact ? 'px-2.5 py-1.5' : 'sm:min-w-0 lg:min-h-0 px-2.5 sm:px-3 py-1.5'
            )}
          >
            <RefreshCw
              size={14}
              className={clsx(state.isRefreshing && 'animate-spin')}
              aria-hidden="true"
            />
            {!isCompact && <span className="hidden sm:inline">Refresh</span>}
          </button>
        </Tooltip>
      }
      headerSubBar={
        <TemplateFilterToolbar
          scope={state.scope}
          category={state.category}
          formatFilter={state.formatFilter}
          searchQuery={state.searchQuery}
          sortMode={state.sortMode}
          isWide={isWide}
          isShortViewport={isShortViewport}
          allCount={state.allUniqueItems.length}
          favoriteCount={state.favoriteItems.length}
          builtInCount={state.builtInItems.length}
          userCount={state.userItems.length}
          communityCount={state.communityItems.length}
          categoryCounts={state.categoryCounts}
          formatCounts={state.formatCounts}
          availableTags={state.availableTags}
          selectedTag={state.selectedTag}
          onScopeChange={state.setScope}
          onCategoryChange={state.setCategory}
          onFormatChange={state.setFormatFilter}
          onSearchChange={state.setSearchQuery}
          onSortChange={state.setSortMode}
          onToggleTag={state.handleToggleTag}
          onClearTag={() => state.setSelectedTag(null)}
        />
      }
    >
      <div
        role="tabpanel"
        id={`template-panel-${state.category}`}
        aria-labelledby={`template-tab-${state.category}`}
        tabIndex={0}
        className="outline-none"
      >
        <span role="status" aria-live="polite" aria-atomic="true" className="sr-only">
          {`Showing ${state.filteredTemplates.length} ${state.filteredTemplates.length === 1 ? 'template' : 'templates'}${state.searchQuery.trim() ? ` for ${state.searchQuery.trim()}` : ''}`}
        </span>

        {state.selectedCreator && state.creatorSummary && (
          <div className="mb-4 p-3.5 sm:px-4 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-zinc-100 dark:bg-white/[0.06] border border-zinc-200/80 dark:border-white/10 flex items-center justify-center text-zinc-700 dark:text-zinc-200 shrink-0">
                <User size={16} aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Creator Spotlight
                </p>
                <p className="text-sm font-semibold text-zinc-950 dark:text-[#f3f4f7] truncate">
                  {state.creatorSummary.creatorName}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-600 dark:text-zinc-300 tabular-nums">
              <span>
                <strong className="font-semibold text-zinc-900 dark:text-white">
                  {state.creatorSummary.templateCount.toLocaleString()}
                </strong>{' '}
                {state.creatorSummary.templateCount === 1 ? 'template' : 'templates'}
              </span>
              <span className="inline-flex items-center gap-1">
                <Star size={13} className="text-amber-500" aria-hidden="true" />
                <strong className="font-semibold text-zinc-900 dark:text-white">
                  {state.creatorSummary.totalStars.toLocaleString()}
                </strong>
              </span>
              <span className="inline-flex items-center gap-1">
                <GitFork size={13} className="text-zinc-400" aria-hidden="true" />
                <strong className="font-semibold text-zinc-900 dark:text-white">
                  {state.creatorSummary.totalForks.toLocaleString()}
                </strong>
              </span>
              <button
                type="button"
                onClick={state.clearCreator}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors"
              >
                <X size={12} aria-hidden="true" />
                <span>All creators</span>
              </button>
            </div>
          </div>
        )}

        {state.filteredTemplates.length === 0 ? (
          <div className="flex flex-col items-center justify-center text-center py-20 px-4">
            <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
              {state.searchQuery.trim()
                ? `No templates match "${state.searchQuery.trim()}"`
                : state.selectedTag
                  ? `No templates tagged #${state.selectedTag} here.`
                  : state.selectedCreator
                    ? `No matching templates by ${state.selectedCreator.creatorName}.`
                    : state.scope === 'mine'
                      ? 'You have not published any personal templates yet.'
                      : state.scope === 'community'
                        ? 'No community templates have been shared yet.'
                        : 'No templates in this category.'}
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1.5 max-w-sm">
              {state.scope === 'mine' && !state.searchQuery.trim() && !state.selectedTag
                ? 'Open any editable artifact in chat and click Template to save it privately or share it publicly.'
                : 'Try adjusting your source filter, category, tag, or search term.'}
            </p>
            {(state.category !== 'all' ||
              state.formatFilter !== 'all' ||
              state.selectedTag !== null ||
              state.selectedCreator !== null ||
              state.searchQuery.trim() ||
              state.scope !== 'all') && (
              <button
                type="button"
                onClick={state.resetFilters}
                className="mt-3 px-3.5 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors"
              >
                Reset filters
              </button>
            )}
          </div>
        ) : (
          <div
            className={clsx(
              'grid gap-4',
              isCompact
                ? 'grid-cols-1'
                : isMedium
                  ? 'grid-cols-2'
                  : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
            )}
          >
            {state.filteredTemplates.map((template) => (
              <TemplateCard
                key={template.id}
                template={template}
                isStarred={state.isTemplateStarred(template)}
                isStarring={
                  template.publicTemplateId
                    ? state.starringIds.has(template.publicTemplateId)
                    : false
                }
                isBusy={state.mutatingId === template.id}
                onPreview={state.openPreview}
                onLoad={onLoadTemplate}
                onToggleStar={state.handleToggleStar}
                onEdit={state.handleOpenEdit}
                onFork={state.handleOpenFork}
                onToggleVisibility={state.handleToggleVisibility}
                onDelete={state.handleDeleteTemplate}
                onSelectTag={state.handleToggleTag}
                onSelectCreator={state.handleSelectCreator}
              />
            ))}
          </div>
        )}
      </div>
      {EXTENDED_TEMPLATE_CATEGORIES.filter((cat) => cat.id !== state.category).map((cat) => (
        <div
          key={cat.id}
          role="tabpanel"
          id={`template-panel-${cat.id}`}
          aria-labelledby={`template-tab-${cat.id}`}
          hidden
        />
      ))}
      {modals}
    </WorkspaceViewShell>
  );
};

export default TemplateLibraryView;
