import React, { useEffect, useRef } from 'react';
import clsx from 'clsx';
import { Hash } from 'lucide-react';
import type { TagSearchEntry } from '../utils/globalSearchUtils';

interface HashtagMenuProps {
  isOpen: boolean;
  suggestions: readonly TagSearchEntry[];
  query: string;
  selectedIndex: number;
  onSelectIndex: (index: number) => void;
  onSelectTag: (tag: string) => void;
  onClose: () => void;
}

export const HashtagMenu: React.FC<HashtagMenuProps> = ({
  isOpen,
  suggestions,
  query,
  selectedIndex,
  onSelectIndex,
  onSelectTag,
  onClose,
}) => {
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (selectedIndex >= suggestions.length) {
      onSelectIndex(Math.max(0, suggestions.length - 1));
    }
  }, [suggestions.length, selectedIndex, onSelectIndex]);

  useEffect(() => {
    if (!isOpen || !listRef.current) return;
    const activeEl = listRef.current.querySelector<HTMLElement>('[data-active="true"]');
    if (activeEl) {
      activeEl.scrollIntoView({ block: 'nearest' });
    }
  }, [isOpen, selectedIndex]);

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (listRef.current?.contains(target)) return;
      if (target instanceof HTMLElement && target.id === 'wesai-message-input') return;
      onClose();
    };

    document.addEventListener('pointerdown', handlePointerDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen || suggestions.length === 0) return null;

  return (
    <div
      id="wesai-hashtag-listbox"
      role="listbox"
      aria-label="Tag suggestions"
      ref={listRef}
      className="absolute bottom-full left-0 right-0 mb-2 z-50 max-h-[min(16rem,calc(100dvh-10rem))] overflow-y-auto overscroll-contain rounded-2xl border border-zinc-200 bg-white p-1.5 shadow-2xl dark:border-white/10 dark:bg-[#111114] custom-scrollbar animate-in fade-in slide-in-from-bottom-2 duration-150"
    >
      <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400 flex items-center justify-between gap-2">
        <span>{query ? `Matching Tags (${suggestions.length})` : `Tags (${suggestions.length})`}</span>
        <span className="text-[9px] font-normal lowercase tracking-normal">↑↓ to navigate · Enter / Tab · Esc</span>
      </div>

      <div className="space-y-0.5 mt-1">
        {suggestions.map((entry, index) => {
          const isSelected = index === selectedIndex;
          return (
            <div
              key={entry.tag}
              role="option"
              aria-selected={isSelected}
              data-active={isSelected ? 'true' : 'false'}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onSelectTag(entry.tag)}
              onMouseEnter={() => onSelectIndex(index)}
              className={clsx(
                'flex items-center justify-between gap-3 px-3 py-2 rounded-xl text-xs cursor-pointer transition-colors select-none',
                isSelected
                  ? 'bg-zinc-100 dark:bg-white/10 text-zinc-900 dark:text-white font-medium'
                  : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-white/5'
              )}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="p-1.5 rounded-lg shrink-0 bg-primary/10 text-accent-ink">
                  <Hash size={13} aria-hidden="true" />
                </div>
                <span className="font-semibold text-zinc-900 dark:text-white truncate">
                  {entry.tag}
                </span>
              </div>
              <span className="text-[10px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400 shrink-0">
                {entry.count} {entry.count === 1 ? 'chat' : 'chats'}
                {entry.archivedCount > 0 ? ` · ${entry.archivedCount} arch` : ''}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default HashtagMenu;
