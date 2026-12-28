import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, RotateCcw, X } from 'lucide-react';
import clsx from 'clsx';
import { HOVER_TOKENS } from './HoverActions';
import { useDialogFocus } from '../hooks/useDialogFocus';
import type { SidebarPreferences, SidebarVisibilityKey } from '../hooks/useSidebarPreferences';
import type { SessionSortMode } from '../utils/sessionUtils';

interface SidebarCustomizeModalProps {
  isOpen: boolean;
  onClose: () => void;
  anchorRef: React.RefObject<HTMLElement | null>;
  prefs: SidebarPreferences;
  isCustomized: boolean;
  available: Partial<Record<SidebarVisibilityKey, boolean>>;
  onToggleVisibility: (key: SidebarVisibilityKey) => void;
  onChangeSortMode: (mode: SessionSortMode) => void;
  onToggleAutoCollapse: () => void;
  onResetDefault: () => void;
}

const SidebarCustomizeModal: React.FC<SidebarCustomizeModalProps> = ({
  isOpen,
  onClose,
  anchorRef,
  prefs,
  isCustomized,
  available,
  onToggleVisibility,
  onChangeSortMode,
  onToggleAutoCollapse,
  onResetDefault,
}) => {
  const [position, setPosition] = useState({ top: 72, left: 268 });
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useDialogFocus(isOpen, dialogRef, onClose, closeButtonRef);

  useEffect(() => {
    if (!isOpen) return;

    const updatePosition = () => {
      const anchor = anchorRef.current;
      if (!anchor) return;
      const rect = anchor.getBoundingClientRect();
      const vv = window.visualViewport;
      const vh = vv ? vv.height : window.innerHeight;
      const vw = vv ? vv.width : window.innerWidth;
      const offsetTop = vv ? vv.offsetTop : 0;
      const offsetLeft = vv ? vv.offsetLeft : 0;
      const width = Math.min(320, vw - 32);
      setPosition({
        top: Math.max(offsetTop + 16, Math.min(offsetTop + 72, offsetTop + vh - 520)),
        left: Math.max(offsetLeft + 16, Math.min(rect.right + 12, offsetLeft + vw - width - 16)),
      });
    };

    updatePosition();
    const vv = window.visualViewport;
    window.addEventListener('resize', updatePosition);
    vv?.addEventListener('resize', updatePosition);
    vv?.addEventListener('scroll', updatePosition);
    return () => {
      window.removeEventListener('resize', updatePosition);
      vv?.removeEventListener('resize', updatePosition);
      vv?.removeEventListener('scroll', updatePosition);
    };
  }, [anchorRef, isOpen]);

  if (!isOpen) return null;

  const visibilityItems: Array<{ key: SidebarVisibilityKey; label: string }> = [
    { key: 'showLibrary', label: 'Library' },
    { key: 'showTemplates', label: 'Templates' },
    { key: 'showDecisions', label: 'Sort & Decide' },
    { key: 'showMemory', label: 'Memory' },
    { key: 'showSkills', label: 'Skills & Templates' },
    { key: 'showAdmin', label: 'Admin & Quotas' },
    { key: 'showChats', label: 'Chat history' },
  ];

  return createPortal(
    <div ref={dialogRef} tabIndex={-1} className="fixed inset-0 z-[90] outline-none" role="dialog" aria-modal="true" aria-labelledby="customize-sidebar-title">
      <div className="fixed inset-0 bg-black/20 dark:bg-black/40 transition-opacity" onClick={onClose} aria-hidden="true" />
      <div className="modal-surface fixed z-10 flex flex-col max-h-[calc(100dvh-2rem)] w-[min(20rem,calc(100vw-2rem))] overflow-hidden" style={{ top: position.top, left: position.left }}>
        <div className="shrink-0 flex items-center justify-between gap-3 px-4 py-3 border-b border-zinc-200/80 dark:border-white/10">
          <h2 id="customize-sidebar-title" className="text-sm font-semibold text-zinc-950 dark:text-white">Customize sidebar</h2>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onResetDefault}
              disabled={!isCustomized}
              className={clsx('inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium whitespace-nowrap disabled:pointer-events-none disabled:opacity-40', HOVER_TOKENS.focusRing, HOVER_TOKENS.iconNeutral)}
            >
              <RotateCcw size={11} />
              Default
            </button>
            <button ref={closeButtonRef} type="button" onClick={onClose} className={clsx('rounded-md p-1.5', HOVER_TOKENS.focusRing, HOVER_TOKENS.iconNeutral)} aria-label="Close customize sidebar">
              <X size={15} />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 custom-scrollbar">
        <div className="space-y-1">
          <div className="mb-1 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">Sidebar sections</div>
          {visibilityItems.filter((item) => available[item.key]).map((item) => {
            const checked = prefs[item.key];
            return (
              <button
                key={item.key}
                type="button"
                role="switch"
                aria-checked={checked}
                onClick={() => onToggleVisibility(item.key)}
                className={clsx('flex w-full min-w-0 items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-xs text-zinc-700 dark:text-zinc-300', HOVER_TOKENS.focusRing, HOVER_TOKENS.sidebarRow)}
              >
                <span className="truncate">{item.label}</span>
                <span className={clsx('flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors', checked ? 'border-emerald-600 bg-emerald-600 text-white dark:border-[#34d399] dark:bg-[#34d399] dark:text-zinc-950' : 'border-zinc-300 bg-white text-transparent dark:border-zinc-600 dark:bg-transparent')}>
                  <Check size={11} strokeWidth={3} />
                </span>
              </button>
            );
          })}
        </div>

        <div className="mt-3 space-y-2 border-t border-zinc-200/80 pt-3 dark:border-white/10">
          <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">Chat history</div>
          <div className="grid grid-cols-3 gap-1 rounded-lg bg-zinc-100 p-0.5 dark:bg-white/[0.06]">
            {(['date', 'mode', 'alpha'] as const).map((sortMode) => (
              <button
                key={sortMode}
                type="button"
                onClick={() => onChangeSortMode(sortMode)}
                className={clsx('rounded-md px-2 py-1 text-[11px] font-medium transition-colors', prefs.sortMode === sortMode ? 'bg-white text-zinc-950 shadow-sm dark:bg-[#27272c] dark:text-white' : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200')}
              >
                {sortMode === 'date' ? 'By Date' : sortMode === 'mode' ? 'By Mode' : 'A–Z'}
              </button>
            ))}
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={prefs.autoCollapseLargeLists}
            onClick={onToggleAutoCollapse}
            className={clsx('flex w-full min-w-0 items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-xs text-zinc-700 dark:text-zinc-300', HOVER_TOKENS.focusRing, HOVER_TOKENS.sidebarRow)}
          >
            <span>Auto-collapse long lists</span>
            <span className={clsx('flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors', prefs.autoCollapseLargeLists ? 'border-emerald-600 bg-emerald-600 text-white dark:border-[#34d399] dark:bg-[#34d399] dark:text-zinc-950' : 'border-zinc-300 bg-white text-transparent dark:border-zinc-600 dark:bg-transparent')}>
              <Check size={11} strokeWidth={3} />
            </span>
          </button>
        </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default SidebarCustomizeModal;
