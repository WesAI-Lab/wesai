import React, { useState, useMemo } from 'react';
import clsx from 'clsx';
import {
  Search,
  X,
  Eye,
  ArrowLeft,
  ArrowUpRight,
  BarChart3,
  Braces,
  FileSpreadsheet,
  TerminalSquare,
  TrendingUp,
  CheckSquare,
} from 'lucide-react';
import {
  ARTIFACT_TEMPLATES,
  ArtifactTemplate,
  TEMPLATE_CATEGORIES,
  TemplateCategory,
} from '../data/artifactTemplates';
import ArtifactPreview from './ArtifactPreview';
import WorkspaceViewShell from './WorkspaceViewShell';
import Tooltip from './Tooltip';

interface TemplateLibraryViewProps {
  onLoadTemplate: (template: ArtifactTemplate) => void;
  isSidebarCollapsed?: boolean;
}

const TEMPLATE_ICONS: Record<string, React.ElementType> = {
  'kpi-revenue-dashboard': BarChart3,
  'json-explorer': Braces,
  'csv-cleaner-pivot': FileSpreadsheet,
  'api-workbench': TerminalSquare,
  'unit-economics-calc': TrendingUp,
  'sprint-planner': CheckSquare,
};

const TemplateLibraryView: React.FC<TemplateLibraryViewProps> = ({
  onLoadTemplate,
  isSidebarCollapsed = false,
}) => {
  const [category, setCategory] = useState<'all' | TemplateCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [previewTemplate, setPreviewTemplate] = useState<ArtifactTemplate | null>(null);

  const filteredTemplates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ARTIFACT_TEMPLATES.filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        item.categoryLabel.toLowerCase().includes(q) ||
        item.fileName.toLowerCase().includes(q)
      );
    });
  }, [category, searchQuery]);

  if (previewTemplate) {
    return (
      <WorkspaceViewShell
        title={previewTemplate.title}
        subtitle={`${previewTemplate.categoryLabel} · ${previewTemplate.fileName}`}
        isSidebarCollapsed={isSidebarCollapsed}
        fullBleedBody
        headerActions={
          <>
            <Tooltip content="All templates" side="bottom">
              <button
                type="button"
                onClick={() => setPreviewTemplate(null)}
                aria-label="All templates"
                className="inline-flex items-center justify-center gap-1.5 min-w-[44px] min-h-[44px] sm:min-w-0 lg:min-h-0 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0"
              >
                <ArrowLeft size={14} aria-hidden="true" />
                <span className="hidden sm:inline">All templates</span>
              </button>
            </Tooltip>
            <Tooltip content="Load into chat" side="bottom">
              <button
                type="button"
                onClick={() => onLoadTemplate(previewTemplate)}
                aria-label="Load into chat"
                className="inline-flex items-center justify-center gap-1.5 min-w-[44px] min-h-[44px] sm:min-w-0 lg:min-h-0 px-2.5 sm:px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-accent-solid hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
              >
                <span className="hidden sm:inline">Load into chat</span>
                <ArrowUpRight size={14} aria-hidden="true" />
              </button>
            </Tooltip>
          </>
        }
      >
        <div className="flex-1 min-h-0 my-4 rounded-xl overflow-hidden border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] mx-4 sm:mx-6 lg:mx-8">
          <ArtifactPreview code={previewTemplate.html} language="html" fullHeight />
        </div>
      </WorkspaceViewShell>
    );
  }

  return (
    <WorkspaceViewShell
      title="Template Library"
      subtitle="Load an interactive HTML dashboard or utility directly into your chat to run or customize."
      isSidebarCollapsed={isSidebarCollapsed}
      headerSubBar={
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3">
          <div
            className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar min-w-0"
            role="tablist"
            aria-label="Template categories"
          >
          {TEMPLATE_CATEGORIES.map((cat, index) => {
            const count =
              cat.id === 'all'
                ? ARTIFACT_TEMPLATES.length
                : ARTIFACT_TEMPLATES.filter((t) => t.category === cat.id).length;
            const isActive = category === cat.id;
            return (
              <button
                key={cat.id}
                id={`template-tab-${cat.id}`}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-controls={`template-panel-${cat.id}`}
                tabIndex={isActive ? 0 : -1}
                onClick={() => setCategory(cat.id)}
                onKeyDown={(e) => {
                  let nextIndex: number | null = null;
                  if (e.key === 'ArrowRight') nextIndex = (index + 1) % TEMPLATE_CATEGORIES.length;
                  else if (e.key === 'ArrowLeft') nextIndex = (index - 1 + TEMPLATE_CATEGORIES.length) % TEMPLATE_CATEGORIES.length;
                  else if (e.key === 'Home') nextIndex = 0;
                  else if (e.key === 'End') nextIndex = TEMPLATE_CATEGORIES.length - 1;
                  if (nextIndex === null) return;
                  e.preventDefault();
                  const nextCat = TEMPLATE_CATEGORIES[nextIndex];
                  setCategory(nextCat.id);
                  requestAnimationFrame(() => document.getElementById(`template-tab-${nextCat.id}`)?.focus());
                }}
                className={clsx(
                  'flex items-center gap-1.5 min-h-[44px] lg:min-h-0 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors border shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                  isActive
                    ? 'bg-zinc-900 dark:bg-white text-white dark:text-[#020202] border-transparent'
                    : 'bg-transparent text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/5'
                )}
              >
                <span>{cat.label}</span>
                <span
                  className={clsx(
                    'text-[10px] font-semibold tabular-nums',
                    isActive ? 'opacity-70' : 'text-zinc-400 dark:text-zinc-500'
                  )}
                >
                  {count}
                </span>
              </button>
            );
          })}
          </div>
          <div className="relative w-full sm:w-60 shrink-0">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search templates..."
              aria-label="Search templates"
              className="w-full bg-zinc-100 dark:bg-white/5 border border-zinc-200 dark:border-white/10 focus:bg-white dark:focus:bg-[#121215] focus:border-primary rounded-xl pl-9 pr-8 py-2 sm:py-1.5 text-sm text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 focus:outline-none transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                aria-label="Clear search"
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>
      }
    >
      <div
        role="tabpanel"
        id={`template-panel-${category}`}
        aria-labelledby={`template-tab-${category}`}
        tabIndex={0}
        className="outline-none"
      >
        <span role="status" aria-live="polite" aria-atomic="true" className="sr-only">
          {`Showing ${filteredTemplates.length} ${filteredTemplates.length === 1 ? 'template' : 'templates'}${searchQuery.trim() ? ` for ${searchQuery.trim()}` : ''}`}
        </span>
      {filteredTemplates.length === 0 ? (
        <div className="flex flex-col items-center justify-center text-center py-20 px-4">
          <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
            No templates match &ldquo;{searchQuery}&rdquo;
          </p>
          <button
            type="button"
            onClick={() => {
              setCategory('all');
              setSearchQuery('');
            }}
            className="mt-3 px-3.5 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors"
          >
            Reset filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-4">
          {filteredTemplates.map((template) => {
            const Icon = TEMPLATE_ICONS[template.id] || BarChart3;
            return (
              <article
                key={template.id}
                className="min-w-0 flex flex-col justify-between p-4 sm:p-5 rounded-xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-white/10 hover:border-zinc-300 dark:hover:border-white/20 transition-colors"
              >
                <div>
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center text-accent-ink shrink-0">
                      <Icon size={17} />
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-sm font-semibold text-zinc-950 dark:text-[#f3f4f7] truncate">
                        {template.title}
                      </h2>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                        {template.categoryLabel} · {template.fileName}
                      </p>
                    </div>
                  </div>

                  <p className="mt-3.5 text-[13px] text-zinc-600 dark:text-zinc-300 leading-relaxed">
                    {template.summary}
                  </p>
                </div>

                <div className="mt-5 pt-3.5 border-t border-zinc-200/70 dark:border-white/[0.06] flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setPreviewTemplate(template)}
                    className="inline-flex items-center gap-1.5 min-h-[44px] lg:min-h-0 px-3 py-2 sm:py-1.5 rounded-lg text-xs font-medium text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0"
                  >
                    <Eye size={13} />
                    <span>Preview</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onLoadTemplate(template)}
                    className="inline-flex items-center gap-1.5 min-h-[44px] lg:min-h-0 px-3.5 py-2 sm:py-1.5 rounded-lg text-xs font-semibold bg-accent-solid hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
                  >
                    <span>Load into chat</span>
                    <ArrowUpRight size={13} />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
      </div>
      {TEMPLATE_CATEGORIES.filter((cat) => cat.id !== category).map((cat) => (
        <div key={cat.id} role="tabpanel" id={`template-panel-${cat.id}`} aria-labelledby={`template-tab-${cat.id}`} hidden />
      ))}
    </WorkspaceViewShell>
  );
};

export default TemplateLibraryView;
