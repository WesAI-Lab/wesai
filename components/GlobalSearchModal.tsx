import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import clsx from 'clsx';
import { Search, X, MessageSquare, Brain, ArrowRight } from 'lucide-react';
import { Session } from '../types';
import { getCachedMemories } from '../services/memoryService';
import { useDialogFocus } from '../hooks/useDialogFocus';

interface GlobalSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  sessions: Session[];
  onSelectSession: (sessionId: string) => void;
  onOpenMemory?: () => void;
  userId?: string;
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
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
    return () => setMounted(false);
  }, []);

  useDialogFocus(isOpen, dialogRef, onClose, inputRef);

  // Global shortcut Cmd+K / Ctrl+K
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (isOpen) onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const memories = useMemo(() => {
    if (!isOpen) return [];
    return getCachedMemories(userId);
  }, [isOpen, userId]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return {
        sessions: sessions.slice(0, 5),
        memories: memories.slice(0, 5),
      };
    }

    const matchedSessions = sessions.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.messages.some((m) => m.content.toLowerCase().includes(q))
    ).slice(0, 8);

    const matchedMemories = memories.filter((m) => m.content.toLowerCase().includes(q)).slice(0, 8);

    return {
      sessions: matchedSessions,
      memories: matchedMemories,
    };
  }, [query, sessions, memories]);

  if (!isOpen || !mounted) return null;

  return createPortal(
    <div
      ref={dialogRef}
      tabIndex={-1}
      className="fixed inset-0 z-[100] flex items-start justify-center pt-20 px-4"
      role="dialog"
      aria-modal="true"
      aria-label="Global Search"
    >
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative w-full max-w-2xl bg-[#0f0f12] border border-white/15 rounded-2xl shadow-2xl overflow-hidden flex flex-col animate-in fade-in zoom-in-95 duration-150">
        {/* Search Input Bar */}
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-white/10 bg-[#141418]">
          <Search size={18} className="text-[#34d399] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search across all conversations and saved memories..."
            aria-label="Search conversations and saved memories"
            className="flex-1 bg-transparent text-sm text-white placeholder-zinc-400 rounded-md px-1 -mx-1 py-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#34d399]"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="p-1 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10"
              aria-label="Clear query"
            >
              <X size={16} />
            </button>
          )}
          <kbd className="hidden sm:inline-block px-2 py-0.5 text-[10px] font-mono font-semibold text-zinc-400 bg-white/5 border border-white/10 rounded">
            ESC
          </kbd>
        </div>

        {/* Results List */}
        <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
          {query.trim()
            ? `${results.sessions.length} ${results.sessions.length === 1 ? 'conversation' : 'conversations'} and ${results.memories.length} ${results.memories.length === 1 ? 'memory' : 'memories'} found`
            : ''}
        </div>
        <div className="max-h-[60vh] overflow-y-auto p-3 space-y-4 custom-scrollbar bg-[#0b0b0e]">
          {/* Sessions */}
          <div>
            <div className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              Conversations ({results.sessions.length})
            </div>
            {results.sessions.length === 0 ? (
              <div className="px-3 py-3 text-xs text-zinc-500">No matching conversations found.</div>
            ) : (
              <div className="space-y-1 mt-1">
                {results.sessions.map((session) => (
                  <button
                    key={session.id}
                    type="button"
                    onClick={() => {
                      onSelectSession(session.id);
                      onClose();
                    }}
                    className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-white/5 transition-colors flex items-center justify-between gap-3 group"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-7 h-7 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-[#34d399] shrink-0">
                        <MessageSquare size={14} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-zinc-200 group-hover:text-white truncate">
                          {session.title}
                        </p>
                        <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                          {session.messages[session.messages.length - 1]?.content.slice(0, 80) || 'Empty session'}
                        </p>
                      </div>
                    </div>
                    <ArrowRight size={14} className="text-zinc-500 group-hover:text-[#34d399] shrink-0" />
                  </button>
                ))}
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
                {results.memories.map((mem) => (
                  <button
                    key={mem.id}
                    type="button"
                    onClick={() => {
                      onOpenMemory?.();
                      onClose();
                    }}
                    className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-white/5 transition-colors flex items-center justify-between gap-3 group"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-7 h-7 rounded-lg bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center text-cyan-400 shrink-0">
                        <Brain size={14} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs text-zinc-200 group-hover:text-white truncate">
                          {mem.content}
                        </p>
                        <span className="text-[10px] text-zinc-500 uppercase font-medium">{mem.source}</span>
                      </div>
                    </div>
                    <ArrowRight size={14} className="text-zinc-500 group-hover:text-cyan-400 shrink-0" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 bg-[#121215] border-t border-white/10 flex items-center justify-between text-[11px] text-zinc-400">
          <span>Tip: Press Ctrl+K or Cmd+K anytime to search</span>
          <span>WesAI Universal Search</span>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default GlobalSearchModal;
