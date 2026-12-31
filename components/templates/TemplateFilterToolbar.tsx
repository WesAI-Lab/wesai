import React, { useMemo } from 'react';
import clsx from 'clsx';
import {
  BarChart3,
  CheckSquare,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Folder,
  Globe,
  Hash,
  LayoutGrid,
  Lock,
  Search,
  Sparkles,
  Star,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  EXTENDED_TEMPLATE_CATEGORIES,
  type ExtendedTemplateCategory,
} from '../../services/templateService';
import {
  TEMPLATE_SORT_OPTIONS,
  type LibrarySortMode,
} from '../../utils/libraryPreferences';
import type { TemplateFormatFilter } from '../../utils/templateFormatUtils';
import type { TemplateScope } from '../../utils/templateItemUtils';
import IconTabBar from '../IconTabBar';

const FORMAT_FILTER_OPTIONS: { id: TemplateFormatFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'html', label: 'HTML' },
  { id: 'mini-app', label: 'Mini-App' },
];

const CATEGORY_ICON_MAP: Record<'all' | ExtendedTemplateCategory, React.ElementType> = {
  all: LayoutGrid,
  dashboards: BarChart3,
  'data-tools': FileSpreadsheet,
  documents: FileText,
  code: FileCode2,
  productivity: CheckSquare,
  finance: TrendingUp,
  other: Folder,
};

interface TemplateFilterToolbarProps {
  scope: TemplateScope;
  category: 'all' | ExtendedTemplateCategory;
  formatFilter: TemplateFormatFilter;
  searchQuery: string;
  sortMode: LibrarySortMode;
  isWide: boolean;
  isShortViewport: boolean;
  allCount: number;
  favoriteCount: number;
  builtInCount: number;
  userCount: number;
  communityCount: number;
  categoryCounts: Map<string, number>;
  formatCounts: Map<TemplateFormatFilter, number>;
  availableTags: Array<{ tag: string; count: number }>;
  selectedTag: string | null;
  onScopeChange: (scope: TemplateScope) => void;
  onCategoryChange: (category: 'all' | ExtendedTemplateCategory) => void;
  onFormatChange: (format: TemplateFormatFilter) => void;
  onSearchChange: (value: string) => void;
  onSortChange: (mode: LibrarySortMode) => void;
  onToggleTag: (tag: string) => void;
  onClearTag: () => void;
}

const TemplateFilterToolbar: React.FC<TemplateFilterToolbarProps> = React.memo(
  ({
    scope,
    category,
    formatFilter,
    searchQuery,
    sortMode,
    isWide,
    isShortViewport,
    allCount,
    favoriteCount,
    builtInCount,
    userCount,
    communityCount,
    categoryCounts,
    formatCounts,
    availableTags,
    selectedTag,
    onScopeChange,
    onCategoryChange,
    onFormatChange,
    onSearchChange,
    onSortChange,
    onToggleTag,
    onClearTag,
  }) => {
    const scopeOptions = useMemo(
      () => [
        { id: 'all' as TemplateScope, label: 'All', shortLabel: 'All', count: allCount, icon: LayoutGrid },
        { id: 'favorites' as TemplateScope, label: 'Favorites', shortLabel: 'Favs', count: favoriteCount, icon: Star },
        { id: 'builtin' as TemplateScope, label: 'Built-in', shortLabel: 'Built-in', count: builtInCount, icon: Sparkles },
        { id: 'mine' as TemplateScope, label: 'My Templates', shortLabel: 'Mine', count: userCount, icon: Lock },
        { id: 'community' as TemplateScope, label: 'Community', shortLabel: 'Public', count: communityCount, icon: Globe },
      ],
      [allCount, favoriteCount, builtInCount, userCount, communityCount]
    );

    const categoryItems = useMemo(
      () =>
        EXTENDED_TEMPLATE_CATEGORIES.map((cat) => ({
          id: cat.id,
          label: cat.label,
          shortLabel: cat.shortLabel,
          icon: CATEGORY_ICON_MAP[cat.id],
          count: categoryCounts.get(cat.id) ?? 0,
          controlsId: `template-panel-${cat.id}`,
        })),
      [categoryCounts]
    );

    return (
      <div className={isShortViewport ? 'flex flex-col gap-2 min-w-0' : 'flex flex-col gap-2.5 min-w-0'}>
        <div
          className={clsx(
            'flex justify-between gap-2.5 min-w-0',
            isWide ? 'flex-row items-center' : 'flex-col'
          )}
        >
          <IconTabBar
            tabIdPrefix="template-scope"
            ariaLabel="Template sources"
            activeId={scope}
            onChange={onScopeChange}
            items={scopeOptions}
          />

          <div className={clsx('flex items-center gap-2 min-w-0', isWide ? 'w-auto shrink-0' : 'w-full')}>
            <div className={clsx('relative flex-1 min-w-0', isWide && 'w-52 flex-initial')}>
              <Search
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Search templates..."
                aria-label="Search templates"
                className="w-full bg-zinc-100 dark:bg-white/5 border border-zinc-200 dark:border-white/10 focus:bg-white dark:focus:bg-[#121215] focus:border-primary rounded-xl pl-9 pr-8 py-2 sm:py-1.5 text-sm text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 focus:outline-none transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                  aria-label="Clear search"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            <select
              value={sortMode}
              onChange={(e) => onSortChange(e.target.value as LibrarySortMode)}
              aria-label="Sort templates"
              className="min-h-[40px] sm:min-h-0 bg-zinc-100 dark:bg-white/5 border border-zinc-200 dark:border-white/10 rounded-xl px-2.5 py-2 sm:py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 focus:outline-none focus:border-primary shrink-0"
            >
              {TEMPLATE_SORT_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
          <IconTabBar
            tabIdPrefix="template-tab"
            ariaLabel="Template categories"
            activeId={category}
            onChange={onCategoryChange}
            items={categoryItems}
          />

          <div
            role="group"
            aria-label="Filter templates by format"
            className="inline-flex items-center gap-0.5 p-1 rounded-lg bg-zinc-100 dark:bg-white/[0.06] border border-zinc-200/80 dark:border-white/10 shrink-0"
          >
            {FORMAT_FILTER_OPTIONS.map((opt) => {
              const isActive = formatFilter === opt.id;
              const count = formatCounts.get(opt.id) ?? 0;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => onFormatChange(opt.id)}
                  className={clsx(
                    'min-h-[36px] sm:min-h-0 px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                    isActive
                      ? 'bg-white dark:bg-[#27272c] text-zinc-950 dark:text-white shadow-sm'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                  )}
                >
                  <span>{opt.label}</span>
                  <span className="font-mono tabular-nums text-[11px] opacity-70">{count}</span>
                </button>
              );
            })}
          </div>
        </div>

        {availableTags.length > 0 && (
          <div
            role="group"
            aria-label="Filter templates by tag"
            className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 min-w-0"
          >
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-500 dark:text-zinc-400 shrink-0 mr-0.5">
              <Hash size={11} aria-hidden="true" />
              <span>Tags</span>
            </span>
            {availableTags.map(({ tag, count }) => {
              const isActive = selectedTag === tag;
              return (
                <button
                  key={tag}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => onToggleTag(tag)}
                  className={clsx(
                    'inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium whitespace-nowrap shrink-0 border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                    isActive
                      ? 'bg-accent-solid border-transparent'
                      : 'bg-white dark:bg-white/[0.04] border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:border-zinc-300 dark:hover:border-white/20 hover:text-zinc-900 dark:hover:text-white'
                  )}
                >
                  <span>#{tag}</span>
                  <span
                    className={clsx(
                      'font-mono tabular-nums text-[10px]',
                      isActive ? 'opacity-85' : 'text-zinc-400 dark:text-zinc-500'
                    )}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
            {selectedTag && (
              <button
                type="button"
                onClick={onClearTag}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200 whitespace-nowrap shrink-0"
              >
                <X size={11} aria-hidden="true" />
                <span>Clear</span>
              </button>
            )}
          </div>
        )}
      </div>
    );
  }
);

TemplateFilterToolbar.displayName = 'TemplateFilterToolbar';

export default TemplateFilterToolbar;
