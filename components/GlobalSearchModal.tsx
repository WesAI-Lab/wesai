import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import clsx from 'clsx';
import { Search, X, MessageSquare, Brain, ArrowRight, Pin, Archive } from 'lucide-react';
import { Session } from '../types';
import { getCachedMemories } from '../services/memoryService';
import { normalizeSessionTags } from '../utils/sessionUtils';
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
  | { kind: 'session'; id: string; session: Session }
  | { kind: 'memory'; id: string; content: string; source: string };

function getSessionSnippet(session: Session, q: string): string {
  if (q) {
    const matchedMsg = session.messages.find((m) => m.content.toLowerCase().includes(q));
    if (matchedMsg) {
      const idx = matchedMsg.content.toLowerCase().indexOf(q);
      const start = Math.max(0, idx - 24);
      const prefix = start > 0 ? '…' : '';
      return prefix + matchedMsg.content.slice(start, start + 96);
    }
  }
  return session.messages[session.messages.length - 1]?.content.slice(0, 96) || 'Empty session';
}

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
  const [filterType, setFilterType] = useState<string>('all');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    setMounted(true);
    return () => setMounted(false);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      setQuery('');
      setFilterType('all');
      setActiveIndex(0);
    }
  }, [isOpen]);

  useDialogFocus(isOpen, dialogRef, onClose, inputRef);

  const memories = useMemo(() => {
    if (!isOpen) return [];
    return getCachedMemories(userId);
  }, [isOpen, userId]);

  const normalizedQuery = query.trim().toLowerCase();

  const results = useMemo(() => {
    const matchedSessions = sessions.filter((s) => {
      const tags = normalizeSessionTags(s.tags);
      const matchesQ =
        !normalizedQuery ||
        s.title.toLowerCase().includes(normalizedQuery) ||
        tags.some((t) => t.toLowerCase().includes(normalizedQuery)) ||
        s.messages.some((m) => m.content.toLowerCase().includes(normalizedQuery));
      return matchesQ;
    });

    const matchedMemories = memories.filter((m) => {
      const matchesQ =
        !normalizedQuery ||
        m.content.toLowerCase().includes(normalizedQuery) ||
        m.tag.toLowerCase().includes(normalizedQuery);
      return matchesQ;
    });

    const filteredSessions =
      filterType === 'all' || filterType === 'sessions' || filterType === 'chats'
        ? matchedSessions
        : filterType.startsWith('tag-')
          ? matchedSessions.filter((s) =>
              normalizeSessionTags(s.tags).some(
                (t) => t.toLowerCase() === filterType.replace('tag-', '').toLowerCase()
              )
            )
          : [];

    const filteredMemories =
      filterType === 'all' || filterType === 'memories'
        ? matchedMemories
        : filterType.startsWith('memory-tag-')
          ? matchedMemories.filter(
              (m) => m.tag.toLowerCase() === filterType.replace('memory-tag-', '').toLowerCase()
            )
          : [];

    return {
      sessions: (filterType === 'memories' ? [] : filteredSessions).slice(0, 12),
      memories: (filterType === 'sessions' || filterType === 'chats' ? [] : filteredMemories).slice(0, 10),
      totalMatchedSessions: matchedSessions.length,
      totalMatchedMemories: matchedMemories.length,
    };
  }, [normalizedQuery, filterType, sessions, memories]);

  const flatItems = useMemo<SearchResultItem[]>(() => {
    const items: SearchResultItem[] = results.sessions.map((session) => ({
      kind: 'session',
      id: `session-${session.id}`,
      session,
    }));
    results.memories.forEach((mem) => {
      items.push({
        kind: 'memory',
        id: `memory-${mem.id}`,
        content: mem.content,
        source: mem.source,
      });
    });
    return items;
  }, [results]);

  useEffect(() => {
    setActiveIndex(0);
  }, [normalizedQuery, filterType, isOpen]);

  useEffect(() => {
    if (!isOpen || flatItems.length === 0) return;
    itemRefs.current[activeIndex]?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, flatItems.length, isOpen]);

  const activateItem = useCallback(
    (item: SearchResultItem) => {
      if (item.kind === 'session') {
        onSelectSession(item.session.id);
      } else {
        onOpenMemory?.();
      }
      onClose();
    },
    [onSelectSession, onOpenMemory, onClose]
  );

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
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
              placeholder="Search conversations, tags, and saved memories..."
              aria-label="Search conversations, tags, and saved memories"
              className="flex-1 min-w-0 bg-transparent text-sm text-zinc-900 dark:text-white placeholder-zinc-400 rounded-md px-1 -mx-1 py-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  inputRef.current?.focus();
                }}
                className="min-h-[40px] sm:min-h-0 px-2.5 py-1 rounded-md text-xs font-medium text-zinc-500 hover:text-zinc-900 hover:bg-zinc-200/70 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/10 transition-colors shrink-0"
                aria-label="Clear search query"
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

          {/* Interactive Filter Bar directly below search input */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar px-4 pb-2.5 pt-0.5" role="group" aria-label="Search filter tabs">
            {[
              { id: 'all', label: 'All' },
              { id: 'sessions', label: `Chats (${results.totalMatchedSessions})` },
              { id: 'memories', label: `Memories (${results.totalMatchedMemories})` },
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
          </div>
        </div>

        {/* Results List */}
        <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
          {normalizedQuery
            ? `${results.sessions.length} ${results.sessions.length === 1 ? 'conversation' : 'conversations'} and ${results.memories.length} ${results.memories.length === 1 ? 'memory' : 'memories'} found`
            : ''}
        </div>
        <div
          id="global-search-listbox"
          role="listbox"
          aria-label="Search results"
          className="max-h-[70vh] sm:max-h-[60vh] overflow-y-auto p-3 space-y-4 custom-scrollbar bg-white dark:bg-[#0b0b0e]"
        >
          {/* Sessions */}
          <div>
            <div className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              {normalizedQuery ? `Conversations (${results.sessions.length})` : `Recent Conversations (${results.sessions.length})`}
            </div>
            {results.sessions.length === 0 ? (
              <div className="px-3 py-3 text-xs text-zinc-500">No matching conversations found.</div>
            ) : (
              <div className="space-y-1 mt-1">
                {results.sessions.map((session, idx) => {
                  const isHighlighted = activeIndex === idx;
                  const tags = normalizeSessionTags(session.tags);
                  return (
                    <button
                      key={session.id}
                      id={`global-search-session-${session.id}`}
                      ref={(el) => {
                        itemRefs.current[idx] = el;
                      }}
                      type="button"
                      role="option"
                      aria-selected={isHighlighted}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => activateItem({ kind: 'session', id: `session-${session.id}`, session })}
                      className={clsx(
                        'w-full text-left px-3 py-2.5 rounded-xl transition-colors flex items-center justify-between gap-3 group',
                        isHighlighted
                          ? 'bg-zinc-100 dark:bg-white/[0.08]'
                          : 'hover:bg-zinc-100/80 dark:hover:bg-white/[0.05]'
                      )}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-7 h-7 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center text-accent-ink shrink-0">
                          <MessageSquare size={14} aria-hidden="true" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            {session.pinned && (
                              <Pin size={11} className="shrink-0 text-accent-ink rotate-45" aria-label="Pinned" />
                            )}
                            {session.archived && (
                              <Archive size={11} className="shrink-0 text-zinc-400" aria-label="Archived" />
                            )}
                            <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                              {session.title}
                            </p>
                            {tags.length > 0 && (
                              <span className="shrink-0 text-[10px] font-medium text-accent-ink bg-primary/10 px-1.5 py-0.5 rounded">
                                #{tags[0]}{tags.length > 1 ? ` +${tags.length - 1}` : ''}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                            {getSessionSnippet(session, normalizedQuery)}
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
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Memories */}
          <div>
            <div className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              Saved Memories ({results.memories.length})
            </div>
            {results.memories.length === 0 ? (
              <div className="px-3 py-3 text-xs text-zinc-500">No matching memories found.</div>
            ) : (
              <div className="space-y-1 mt-1">
                {results.memories.map((mem, memIdx) => {
                  const flatIdx = results.sessions.length + memIdx;
                  const isHighlighted = activeIndex === flatIdx;
                  return (
                    <button
                      key={mem.id}
                      id={`global-search-memory-${mem.id}`}
                      ref={(el) => {
                        itemRefs.current[flatIdx] = el;
                      }}
                      type="button"
                      role="option"
                      aria-selected={isHighlighted}
                      onMouseEnter={() => setActiveIndex(flatIdx)}
                      onClick={() =>
                        activateItem({
                          kind: 'memory',
                          id: `memory-${mem.id}`,
                          content: mem.content,
                          source: mem.source,
                        })
                      }
                      className={clsx(
                        'w-full text-left px-3 py-2.5 rounded-xl transition-colors flex items-center justify-between gap-3 group',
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
                          <span className="text-[10px] text-zinc-500 uppercase font-medium">{mem.source}</span>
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
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 bg-zinc-50 dark:bg-[#121215] border-t border-zinc-200 dark:border-white/10 flex items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
          <span className="truncate">↑↓ Navigate · Enter Open · Esc Close</span>
          <span className="hidden sm:inline shrink-0">Ctrl+K / Cmd+K</span>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default GlobalSearchModal;
