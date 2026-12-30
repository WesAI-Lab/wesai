import React, { useEffect, useId, useRef, useState } from 'react';
import clsx from 'clsx';
import {
  Blocks,
  Braces,
  ChevronDown,
  FileCode2,
  FileSpreadsheet,
  FileText,
  FileType2,
  Plus,
} from 'lucide-react';
import {
  BLANK_SANDBOX_PRESETS,
  BLANK_SANDBOX_PRESET_GROUPS,
  type BlankSandboxPreset,
  type BlankSandboxPresetOption,
} from '../utils/sandboxModeUtils';

export function getSandboxPresetVisual(preset: BlankSandboxPreset): {
  Icon: React.ElementType;
  colorClass: string;
} {
  switch (preset) {
    case 'csv':
      return { Icon: FileSpreadsheet, colorClass: 'text-emerald-600 dark:text-emerald-400' };
    case 'markdown':
      return { Icon: FileText, colorClass: 'text-sky-600 dark:text-sky-400' };
    case 'text':
      return { Icon: FileType2, colorClass: 'text-zinc-500 dark:text-zinc-400' };
    case 'json':
      return { Icon: Braces, colorClass: 'text-amber-600 dark:text-amber-400' };
    case 'html':
      return { Icon: FileCode2, colorClass: 'text-indigo-600 dark:text-indigo-400' };
    case 'react-app':
      return { Icon: Blocks, colorClass: 'text-violet-600 dark:text-violet-400' };
  }
}

interface NewArtifactOptionListProps {
  onSelect: (preset: BlankSandboxPreset) => void;
  role?: 'menu' | 'group';
  compact?: boolean;
  itemRefs?: React.MutableRefObject<Array<HTMLButtonElement | null>>;
}

/**
 * Grouped list of blank artifact starter options shared by the Sandbox empty-state
 * dropdown and the expandable section inside the Tools & Modes menu.
 */
export const NewArtifactOptionList: React.FC<NewArtifactOptionListProps> = ({
  onSelect,
  role = 'menu',
  compact = false,
  itemRefs,
}) => {
  let runningIndex = 0;

  return (
    <div className={clsx(compact ? 'space-y-2' : 'space-y-2.5')}>
      {BLANK_SANDBOX_PRESET_GROUPS.map((group, groupIdx) => {
        const items = BLANK_SANDBOX_PRESETS.filter((p) => p.group === group.id);
        return (
          <div
            key={group.id}
            className={clsx(
              groupIdx > 0 && 'pt-2 border-t border-zinc-100 dark:border-white/10'
            )}
          >
            <div className="px-2.5 pb-1 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              {group.label}
            </div>
            <div className="space-y-0.5">
              {items.map((option: BlankSandboxPresetOption) => {
                const { Icon, colorClass } = getSandboxPresetVisual(option.id);
                const idx = runningIndex++;
                return (
                  <button
                    key={option.id}
                    ref={(el) => {
                      if (itemRefs) itemRefs.current[idx] = el;
                    }}
                    type="button"
                    role={role === 'menu' ? 'menuitem' : undefined}
                    onClick={() => onSelect(option.id)}
                    className={clsx(
                      'w-full flex items-center gap-2.5 rounded-lg text-left transition-colors duration-150',
                      'text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10',
                      'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:bg-zinc-100 dark:focus-visible:bg-white/10',
                      compact ? 'min-h-[44px] px-2.5 py-2' : 'min-h-[44px] lg:min-h-0 px-2.5 py-2'
                    )}
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-zinc-100 dark:bg-white/[0.06]">
                      <Icon size={15} className={colorClass} aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium leading-tight truncate">
                        {option.label}
                      </span>
                      <span className="block text-xs text-zinc-500 dark:text-zinc-400 leading-tight truncate mt-0.5">
                        {option.extension}
                        <span aria-hidden="true"> · </span>
                        {option.description}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
};

interface NewArtifactButtonProps {
  onSelect: (preset: BlankSandboxPreset) => void;
  className?: string;
}

/**
 * Single "New Artifact" trigger button opening a keyboard-accessible format dropdown.
 * Flips upward automatically when there is limited space below the trigger.
 */
export const NewArtifactButton: React.FC<NewArtifactButtonProps> = ({
  onSelect,
  className,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [openUpward, setOpenUpward] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const menuId = useId();

  useEffect(() => {
    if (!isOpen) return;

    const triggerRect = triggerRef.current?.getBoundingClientRect();
    if (triggerRect) {
      const spaceBelow = window.innerHeight - triggerRect.bottom;
      setOpenUpward(spaceBelow < 360 && triggerRect.top > spaceBelow);
    }

    const rafId = requestAnimationFrame(() => {
      itemRefs.current[0]?.focus();
    });

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      const items = itemRefs.current.filter(Boolean) as HTMLButtonElement[];
      if (items.length === 0) return;

      if (event.key === 'Escape') {
        event.preventDefault();
        setIsOpen(false);
        triggerRef.current?.focus();
        return;
      }

      const activeIdx = items.indexOf(document.activeElement as HTMLButtonElement);
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        items[(activeIdx + 1) % items.length]?.focus();
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        items[(activeIdx - 1 + items.length) % items.length]?.focus();
      } else if (event.key === 'Home') {
        event.preventDefault();
        items[0]?.focus();
      } else if (event.key === 'End') {
        event.preventDefault();
        items[items.length - 1]?.focus();
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      cancelAnimationFrame(rafId);
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const handleSelect = (preset: BlankSandboxPreset) => {
    setIsOpen(false);
    onSelect(preset);
  };

  return (
    <div ref={containerRef} className={clsx('relative inline-flex', className)}>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-controls={isOpen ? menuId : undefined}
        onClick={() => setIsOpen((prev) => !prev)}
        className={clsx(
          'inline-flex items-center gap-1.5 min-h-[44px] lg:min-h-0 rounded-full border px-3.5 py-2 lg:py-1.5',
          'text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 transition-colors duration-150',
          'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary',
          isOpen
            ? 'border-zinc-300 bg-white text-zinc-950 dark:border-white/25 dark:bg-white/10 dark:text-white'
            : 'border-zinc-200 bg-white/70 text-zinc-700 hover:border-zinc-300 hover:bg-white hover:text-zinc-950 dark:border-white/10 dark:bg-white/[0.03] dark:text-zinc-300 dark:hover:bg-white/10 dark:hover:text-white'
        )}
      >
        <Plus size={14} aria-hidden="true" />
        <span>New Artifact</span>
        <ChevronDown
          size={14}
          aria-hidden="true"
          className={clsx('transition-transform duration-150 opacity-75', isOpen && 'rotate-180')}
        />
      </button>

      {isOpen && (
        <div
          id={menuId}
          role="menu"
          aria-label="Choose artifact format"
          className={clsx(
            'absolute left-1/2 -translate-x-1/2 z-50 w-[min(19rem,calc(100vw-2rem))] max-h-[min(26rem,65dvh)]',
            'overflow-y-auto custom-scrollbar rounded-xl border border-zinc-200 dark:border-white/10',
            'bg-white dark:bg-zinc-900 shadow-xl p-2',
            'animate-in fade-in zoom-in-95 duration-150',
            openUpward ? 'bottom-full mb-2 origin-bottom' : 'top-full mt-2 origin-top'
          )}
        >
          <NewArtifactOptionList onSelect={handleSelect} role="menu" itemRefs={itemRefs} />
        </div>
      )}
    </div>
  );
};
