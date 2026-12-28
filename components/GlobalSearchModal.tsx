import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import clsx from 'clsx';
import { Search, X, MessageSquare, Brain, ArrowRight, Pin, Archive, Hash } from 'lucide-react';
import { Session } from '../types';
import { getCachedMemories, MEMORIES_CHANGE_EVENT } from '../services/memoryService';
import { normalizeSessionTags, normalizeTag } from '../utils/sessionUtils';
import {
  collectSearchTags,
  filterAndRankMemories,
  getGlobalSearchSnippet,
  getVisibleTagEntries,
  parseGlobalSearchQuery,
  rankAndFilterSessions,
  type RankedSessionMatch,
  type TagSearchEntry,
} from '../utils/globalSearchUtils';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { HOVER_TOKENS } from './HoverActions';

interface GlobalSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  sessions: Session[];
  onSelectSession: (sessionId: string) => void;
  onOpenMemory?: () => void;
  userId?: string;
}

type SearchResultItem =
  | { kind: 'tag'; id: string; tag: string }
  | { kind: 'session'; id: string; session: Session }
  | { kind: 'memory'; id: string; content: string; source: string; tag: string };

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({
  isOpen,
  onClose,
  sessions,
  onSelectSession,
  onOpenMemory,
  userId,
}) => {
  const [mounted, setMounted] = useState(false);
  const [query, setQuery] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'sessions' | 'memories'>('all');
  const [activeTagFilter, setActiveTagFilter] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Array<HTMLElement | null>>([]);

  useEffect(() => {
    setMounted(true);
    return () => setMounted(false);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      setQuery('');
      setFilterType('all');
      setActiveTagFilter(null);
      setActiveIndex(0);
    }
  }, [isOpen]);

  useDialogFocus(isOpen, dialogRef, onClose, inputRef);

  const [memoryVersion, setMemoryVersion] = useState(0);

  useEffect(() => {
    const handleChange = () => setMemoryVersion((v) => v + 1);
    window.addEventListener(MEMORIES_CHANGE_EVENT, handleChange);
    return () => window.removeEventListener(MEMORIES_CHANGE_EVENT, handleChange);
  }, []);

  const memories = useMemo(() => {
    if (!isOpen) return [];
    return getCachedMemories(userId);
  }, [isOpen, userId, memoryVersion]);

  const parsedQuery = useMemo(() => parseGlobalSearchQuery(query), [query]);

  const allTags = useMemo(() => collectSearchTags(sessions, memories), [sessions, memories]);

  const results = useMemo(() => {
    const rankedSessions: RankedSessionMatch[] = rankAndFilterSessions({
      sessions,
      parsedQuery,
      activeTagFilter,
    });

    const rankedMemories = filterAndRankMemories({
      memories,
      parsedQuery,
      activeTagFilter,
    });

    const visibleTags: TagSearchEntry[] =
      filterType === 'memories'
        ? []
        : getVisibleTagEntries({
            allTags,
            matchedSessions: rankedSessions,
            parsedQuery,
            activeTagFilter,
            limit: 12,
          });

    return {
      tags: visibleTags,
      sessions: (filterType === 'memories' ? [] : rankedSessions).slice(0, 15),
      memories: (filterType === 'sessions' ? [] : rankedMemories).slice(0, 10),
      totalMatchedSessions: rankedSessions.length,
      totalMatchedMemories: rankedMemories.length,
    };
  }, [sessions, memories, allTags, parsedQuery, activeTagFilter, filterType]);

  const flatItems = useMemo<SearchResultItem[]>(() => {
    const items: SearchResultItem[] = results.tags.map((entry) => ({
      kind: 'tag',
      id: `tag-${entry.tag}`,
      tag: entry.tag,
    }));
    results.sessions.forEach((match) => {
      items.push({
        kind: 'session',
        id: `session-${match.session.id}`,
        session: match.session,
      });
    });
    results.memories.forEach((mem) => {
      items.push({
        kind: 'memory',
        id: `memory-${mem.id}`,
        content: mem.content,
        source: mem.source,
        tag: mem.tag,
      });
    });
    return items;
  }, [results]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, filterType, activeTagFilter, isOpen]);

  useEffect(() => {
    if (!isOpen || flatItems.length === 0) return;
    itemRefs.current[activeIndex]?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, flatItems.length, isOpen]);

  const applyTagFilter = useCallback(
    (rawTag: string) => {
      const clean = normalizeTag(rawTag);
      if (!clean) return;
      setActiveTagFilter(clean);
      // Clear redundant #tag token or exact matching text so user can refine inside the tag
      const strippedTokens = query
        .trim()
        .split(/\s+/)
        .filter((token) => {
          if (!token) return false;
          if (token.startsWith('#')) {
            const norm = normalizeTag(token);
            return norm.length > 0 && norm !== clean && !clean.startsWith(norm);
          }
          return normalizeTag(token) !== clean;
        });
      setQuery(strippedTokens.join(' '));
      if (filterType === 'memories') {
        setFilterType('all');
      }
      setActiveIndex(0);
      inputRef.current?.focus();
    },
    [query, filterType]
  );

  const clearFilters = useCallback(() => {
    setQuery('');
    setActiveTagFilter(null);
    setActiveIndex(0);
    inputRef.current?.focus();
  }, []);

  const activateItem = useCallback(
    (item: SearchResultItem) => {
      if (item.kind === 'tag') {
        applyTagFilter(item.tag);
        return;
      }
      if (item.kind === 'session') {
        onSelectSession(item.session.id);
      } else {
        onOpenMemory?.();
      }
      onClose();
    },
    [applyTagFilter, onSelectSession, onOpenMemory, onClose]
  );

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !query && activeTagFilter) {
      e.preventDefault();
      setActiveTagFilter(null);
      return;
    }
    if (flatItems.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % flatItems.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + flatItems.length) % flatItems.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = flatItems[activeIndex];
      if (target) activateItem(target);
    }
  };

  if (!isOpen || !mounted) return null;

  const activeItemId = flatItems[activeIndex] ? `global-search-${flatItems[activeIndex].id}` : undefined;
  const hasSearchOrFilter = Boolean(parsedQuery.raw || activeTagFilter);
  const sessionsOffset = results.tags.length;
  const memoriesOffset = results.tags.length + results.sessions.length;

  return createPortal(
    <div
      ref={dialogRef}
      tabIndex={-1}
      className="fixed inset-0 z-[100] flex items-start justify-center pt-6 sm:pt-20 px-3 sm:px-4 outline-none"
      role="dialog"
      aria-modal="true"
      aria-label="Global Search"
    >
      <div
        className="modal-backdrop absolute inset-0 transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="modal-surface relative w-full max-w-2xl overflow-hidden flex flex-col animate-in fade-in zoom-in-95 duration-150">
        {/* Search Input Bar */}
        <div className="flex flex-col border-b border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#141418]">
          <div className="flex items-center gap-2.5 px-4 py-3">
            <Search size={18} className="text-accent-ink shrink-0" aria-hidden="true" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleInputKeyDown}
              role="combobox"
              aria-expanded="true"
              aria-controls="global-search-listbox"
              aria-activedescendant={activeItemId}
              aria-autocomplete="list"
              placeholder={
                activeTagFilter
                  ? `Search inside #${activeTagFilter}...`
                  : 'Search conversations, #tags, and saved memories...'
              }
              aria-label="Search conversations, tags, and saved memories"
              className="flex-1 min-w-0 bg-transparent text-sm text-zinc-900 dark:text-white placeholder-zinc-400 rounded-md px-1 -mx-1 py-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            />
            {(query || activeTagFilter) && (
              <button
                type="button"
                onClick={clearFilters}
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
              aria-label="Close search (Escape)"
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
              aria-label="Close search"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>

          {/* Interactive Filter Bar + Active Tag Chip */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar px-4 pb-2.5 pt-0.5" role="group" aria-label="Search filter tabs">
            {[
              { id: 'all' as const, label: 'All' },
              { id: 'sessions' as const, label: `Chats (${results.totalMatchedSessions})` },
              { id: 'memories' as const, label: `Memories (${results.totalMatchedMemories})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterType(tab.id)}
                className={clsx(
                  'min-h-[36px] sm:min-h-0 px-3 py-1.5 sm:py-1 rounded-lg text-xs font-medium whitespace-nowrap transition-colors shrink-0 border',
                  filterType === tab.id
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
                onClick={() => {
                  setActiveTagFilter(null);
                  inputRef.current?.focus();
                }}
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

        {/* Screen Reader Live Region */}
        <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
          {hasSearchOrFilter
            ? `${activeTagFilter ? `Filtered by tag ${activeTagFilter}. ` : ''}${results.tags.length} tags, ${results.sessions.length} ${results.sessions.length === 1 ? 'conversation' : 'conversations'}, and ${results.memories.length} ${results.memories.length === 1 ? 'memory' : 'memories'} shown`
            : ''}
        </div>

        {/* Results List */}
        <div
          id="global-search-listbox"
          role="listbox"
          aria-label="Search results"
          className="max-h-[70vh] sm:max-h-[60vh] overflow-y-auto p-3 space-y-4 custom-scrollbar bg-white dark:bg-[#0b0b0e]"
        >
          {/* Tags / Related Tags Section */}
          {results.tags.length > 0 && (
            <div>
              <div className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                {activeTagFilter
                  ? `Related Tags (${results.tags.length})`
                  : parsedQuery.raw
                    ? `Matching Tags (${results.tags.length})`
                    : `Tags (${results.tags.length})`}
              </div>
              <div className="flex flex-wrap gap-1.5 px-3 pt-1">
                {results.tags.map((entry, idx) => {
                  const isHighlighted = activeIndex === idx;
                  return (
                    <button
                      key={entry.tag}
                      id={`global-search-tag-${entry.tag}`}
                      ref={(el) => {
                        itemRefs.current[idx] = el;
                      }}
                      type="button"
                      role="option"
                      aria-selected={isHighlighted}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => applyTagFilter(entry.tag)}
                      title={
                        entry.archivedCount > 0
                          ? `Filter by #${entry.tag} (${entry.count} chats, ${entry.archivedCount} archived)`
                          : `Filter by #${entry.tag} (${entry.count} ${entry.count === 1 ? 'chat' : 'chats'})`
                      }
                      className={clsx(
                        'inline-flex items-center gap-1 min-h-[34px] sm:min-h-0 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors',
                        isHighlighted
                          ? 'bg-primary/20 border-primary/50 text-accent-ink ring-1 ring-primary/40'
                          : 'bg-zinc-50 dark:bg-white/[0.04] border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-200 hover:bg-primary/10 hover:border-primary/30 hover:text-accent-ink'
                      )}
                    >
                      <Hash size={11} className="shrink-0 opacity-75" aria-hidden="true" />
                      <span className="truncate max-w-[160px]">{entry.tag}</span>
                      <span className="text-[10px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                        {entry.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Sessions */}
          {filterType !== 'memories' && (
            <div>
              <div className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                {hasSearchOrFilter
                  ? `Conversations (${results.totalMatchedSessions})`
                  : `Recent Conversations (${results.sessions.length})`}
              </div>
              {results.sessions.length === 0 ? (
                <div className="px-3 py-3 text-xs text-zinc-500 flex items-center justify-between gap-2">
                  <span>No matching conversations found.</span>
                  {hasSearchOrFilter && (
                    <button
                      type="button"
                      onClick={clearFilters}
                      className="text-accent-ink font-medium hover:underline underline-offset-2 shrink-0"
                    >
                      Reset filters
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-1 mt-1">
                  {results.sessions.map((match, idx) => {
                    const { session, orderedTags, matchedTags } = match;
                    const flatIdx = sessionsOffset + idx;
                    const isHighlighted = activeIndex === flatIdx;
                    const matchedTagSet = new Set(matchedTags);
                    const visibleBadges = orderedTags.slice(0, 3);
                    const overflowCount = Math.max(0, orderedTags.length - visibleBadges.length);

                    return (
                      <div
                        key={session.id}
                        id={`global-search-session-${session.id}`}
                        ref={(el) => {
                          itemRefs.current[flatIdx] = el;
                        }}
                        role="option"
                        tabIndex={-1}
                        aria-selected={isHighlighted}
                        onMouseEnter={() => setActiveIndex(flatIdx)}
                        onClick={() => activateItem({ kind: 'session', id: `session-${session.id}`, session })}
                        className={clsx(
                          'w-full text-left px-3 py-2.5 rounded-xl transition-colors flex items-center justify-between gap-3 group cursor-pointer',
                          isHighlighted
                            ? 'bg-zinc-100 dark:bg-white/[0.08]'
                            : 'hover:bg-zinc-100/80 dark:hover:bg-white/[0.05]'
                        )}
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <div className="w-7 h-7 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center text-accent-ink shrink-0">
                            <MessageSquare size={14} aria-hidden="true" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                              {session.pinned && (
                                <Pin size={11} className="shrink-0 text-accent-ink rotate-45" aria-label="Pinned" />
                              )}
                              {session.archived && (
                                <Archive size={11} className="shrink-0 text-zinc-400" aria-label="Archived" />
                              )}
                              <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                                {session.title}
                              </p>
                              {visibleBadges.map((tag) => {
                                const isMatch = matchedTagSet.has(tag);
                                return (
                                  <button
                                    key={tag}
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      applyTagFilter(tag);
                                    }}
                                    aria-label={`Filter by tag ${tag}`}
                                    className={clsx(
                                      'shrink-0 text-[10px] font-medium px-1.5 py-0.5 rounded transition-colors border',
                                      isMatch
                                        ? 'text-accent-ink bg-primary/15 border-primary/35 hover:bg-primary/25'
                                        : 'text-zinc-600 dark:text-zinc-300 bg-zinc-100 dark:bg-white/[0.06] border-transparent hover:border-primary/30 hover:text-accent-ink'
                                    )}
                                  >
                                    #{tag}
                                  </button>
                                );
                              })}
                              {overflowCount > 0 && (
                                <span className="shrink-0 text-[10px] font-medium text-zinc-500 dark:text-zinc-400">
                                  +{overflowCount}
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                              {getGlobalSearchSnippet(session, parsedQuery)}
                            </p>
                          </div>
                        </div>
                        <ArrowRight
                          size={14}
                          aria-hidden="true"
                          className={clsx(
                            'shrink-0 transition-colors',
                            isHighlighted
                              ? 'text-accent-ink'
                              : 'text-zinc-400 group-hover:text-accent-ink'
                          )}
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Memories */}
          {filterType !== 'sessions' && (
            <div>
              <div className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                Saved Memories ({results.totalMatchedMemories})
              </div>
              {results.memories.length === 0 ? (
                <div className="px-3 py-3 text-xs text-zinc-500">No matching memories found.</div>
              ) : (
                <div className="space-y-1 mt-1">
                  {results.memories.map((mem, memIdx) => {
                    const flatIdx = memoriesOffset + memIdx;
                    const isHighlighted = activeIndex === flatIdx;
                    const cleanMemTag = normalizeTag(mem.tag || '');
                    const contextTags = normalizeSessionTags(mem.contextTags);
                    return (
                      <div
                        key={mem.id}
                        id={`global-search-memory-${mem.id}`}
                        ref={(el) => {
                          itemRefs.current[flatIdx] = el;
                        }}
                        role="option"
                        tabIndex={-1}
                        aria-selected={isHighlighted}
                        onMouseEnter={() => setActiveIndex(flatIdx)}
                        onClick={() =>
                          activateItem({
                            kind: 'memory',
                            id: `memory-${mem.id}`,
                            content: mem.content,
                            source: mem.source,
                            tag: mem.tag,
                          })
                        }
                        className={clsx(
                          'w-full text-left px-3 py-2.5 rounded-xl transition-colors flex items-center justify-between gap-3 group cursor-pointer',
                          isHighlighted
                            ? 'bg-zinc-100 dark:bg-white/[0.08]'
                            : 'hover:bg-zinc-100/80 dark:hover:bg-white/[0.05]'
                        )}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-7 h-7 rounded-lg bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center text-cyan-600 dark:text-cyan-400 shrink-0">
                            <Brain size={14} aria-hidden="true" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs text-zinc-900 dark:text-zinc-100 truncate">
                              {mem.content}
                            </p>
                            <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                              {cleanMemTag && (
                                <span className="text-[10px] font-medium text-cyan-700 dark:text-cyan-400 bg-cyan-500/10 px-1.5 py-0.5 rounded">
                                  {cleanMemTag}
                                </span>
                              )}
                              <span className="text-[10px] text-zinc-500 uppercase font-medium">
                                {mem.source}
                              </span>
                              {contextTags.slice(0, 3).map((cTag) => (
                                <button
                                  key={cTag}
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    applyTagFilter(cTag);
                                  }}
                                  aria-label={`Filter by tag ${cTag}`}
                                  className="shrink-0 text-[10px] font-medium px-1.5 py-0.5 rounded border text-zinc-600 dark:text-zinc-300 bg-zinc-100 dark:bg-white/[0.06] border-transparent hover:border-primary/30 hover:text-accent-ink transition-colors"
                                >
                                  #{cTag}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>
                        <ArrowRight
                          size={14}
                          aria-hidden="true"
                          className={clsx(
                            'shrink-0 transition-colors',
                            isHighlighted
                              ? 'text-cyan-600 dark:text-cyan-400'
                              : 'text-zinc-400 group-hover:text-cyan-600 dark:group-hover:text-cyan-400'
                          )}
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 bg-zinc-50 dark:bg-[#121215] border-t border-zinc-200 dark:border-white/10 flex items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
          <span className="truncate">↑↓ Navigate · Enter Filter/Open · #tag Search · Esc Close</span>
          <span className="hidden sm:inline shrink-0">Ctrl+K / Cmd+K</span>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default GlobalSearchModal;
