import React from 'react';
import clsx from 'clsx';
import { Hash, Search, Terminal, X } from 'lucide-react';
import { HOVER_TOKENS } from '../HoverActions';
import type { FilterType } from './types';

interface SearchPaletteHeaderProps {
  query: string;
  isCommandMode: boolean;
  activeTagFilter: string | null;
  effectiveFilter: FilterType;
  activeItemId?: string;
  inputRef: React.RefObject<HTMLInputElement | null>;
  filterTabs: Array<{ id: FilterType; label: string }>;
  onQueryChange: (value: string) => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  onClearFilters: () => void;
  onClearTagFilter: () => void;
  onSelectFilterTab: (tabId: FilterType) => void;
  onClose: () => void;
}

const SearchPaletteHeader: React.FC<SearchPaletteHeaderProps> = React.memo(
  ({
    query,
    isCommandMode,
    activeTagFilter,
    effectiveFilter,
    activeItemId,
    inputRef,
    filterTabs,
    onQueryChange,
    onKeyDown,
    onClearFilters,
    onClearTagFilter,
    onSelectFilterTab,
    onClose,
  }) => (
    <div className="flex flex-col border-b border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#141418]">
      <div className="flex items-center gap-2.5 px-4 py-3">
        {isCommandMode ? (
          <Terminal size={18} className="text-accent-ink shrink-0" aria-hidden="true" />
        ) : (
          <Search size={18} className="text-accent-ink shrink-0" aria-hidden="true" />
        )}
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          onKeyDown={onKeyDown}
          role="combobox"
          aria-expanded="true"
          aria-controls="global-search-listbox"
          aria-activedescendant={activeItemId}
          aria-autocomplete="list"
          placeholder={
            activeTagFilter
              ? `Search inside #${activeTagFilter}...`
              : isCommandMode
                ? 'Type a command to jump or run...'
                : 'Search chats, artifacts, templates, projects, or type > for commands...'
          }
          aria-label="Search workspace and run commands"
          className="flex-1 min-w-0 bg-transparent text-sm text-zinc-900 dark:text-white placeholder-zinc-400 rounded-md px-1 -mx-1 py-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        />
        {(query || activeTagFilter) && (
          <button
            type="button"
            onClick={onClearFilters}
            className="min-h-[40px] sm:min-h-0 px-2.5 py-1 rounded-md text-xs font-medium text-zinc-500 hover:text-zinc-900 hover:bg-zinc-200/70 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/10 transition-colors shrink-0"
            aria-label="Clear search query and active tag filter"
          >
            Clear
          </button>
        )}
        <button
          type="button"
          onClick={onClose}
          className={clsx(
            'hidden sm:inline-flex items-center px-2 py-1 text-[10px] font-mono font-semibold text-zinc-500 dark:text-zinc-400 bg-zinc-200/60 dark:bg-white/5 border border-zinc-300/70 dark:border-white/10 rounded-md hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200 dark:hover:bg-white/10 transition-colors shrink-0',
            HOVER_TOKENS.focusRing
          )}
          aria-label="Close command palette (Escape)"
        >
          ESC
        </button>
        <button
          type="button"
          onClick={onClose}
          className={clsx(
            'min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 flex items-center justify-center sm:p-1.5 rounded-lg text-zinc-500 hover:text-zinc-900 hover:bg-zinc-200/70 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/10 transition-colors shrink-0',
            HOVER_TOKENS.focusRing
          )}
          aria-label="Close command palette"
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>

      {/* Interactive Filter Bar + Active Tag Chip */}
      <div
        className="flex items-center gap-1.5 overflow-x-auto no-scrollbar px-4 pb-2.5 pt-0.5"
        role="group"
        aria-label="Search filter tabs"
      >
        {filterTabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => onSelectFilterTab(tab.id)}
            className={clsx(
              'min-h-[36px] sm:min-h-0 px-2.5 py-1.5 sm:py-1 rounded-lg text-xs font-medium whitespace-nowrap transition-colors shrink-0 border',
              effectiveFilter === tab.id
                ? 'bg-zinc-900 dark:bg-white text-white dark:text-[#020202] border-transparent'
                : 'text-zinc-600 dark:text-zinc-400 bg-white dark:bg-white/5 border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/10'
            )}
          >
            {tab.label}
          </button>
        ))}

        {activeTagFilter && (
          <button
            type="button"
            onClick={onClearTagFilter}
            aria-label={`Remove tag filter ${activeTagFilter}`}
            className="inline-flex items-center gap-1 min-h-[36px] sm:min-h-0 px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 border border-primary/30 bg-primary/15 text-accent-ink hover:bg-primary/25 transition-colors"
          >
            <Hash size={12} aria-hidden="true" />
            <span>{activeTagFilter}</span>
            <X size={12} aria-hidden="true" className="opacity-80" />
          </button>
        )}
      </div>
    </div>
  )
);

SearchPaletteHeader.displayName = 'SearchPaletteHeader';

export default SearchPaletteHeader;
