import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, MoreHorizontal } from 'lucide-react';
import clsx from 'clsx';

export interface MobileMenuActionItem {
  id: string;
  label: string;
  subtitle?: string;
  icon?: React.ElementType;
  onSelect: () => void;
  checked?: boolean;
  disabled?: boolean;
  destructive?: boolean;
  dividerBefore?: boolean;
  sectionLabel?: string;
  keepOpenOnSelect?: boolean;
  statusText?: string;
}

interface MobileActionMenuProps {
  items?: MobileMenuActionItem[];
  renderContent?: (helpers: { close: () => void }) => React.ReactNode;
  triggerAriaLabel?: string;
  menuAriaLabel?: string;
  onOpenChange?: (open: boolean) => void;
  triggerClassName?: string;
  align?: 'right' | 'left';
}

const MobileActionMenu: React.FC<MobileActionMenuProps> = ({
  items = [],
  renderContent,
  triggerAriaLabel = 'View actions',
  menuAriaLabel = 'View actions',
  onOpenChange,
  triggerClassName,
  align = 'right',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const setOpenState = useCallback(
    (next: boolean) => {
      setIsOpen(next);
      onOpenChange?.(next);
    },
    [onOpenChange]
  );

  const close = useCallback(() => {
    setOpenState(false);
  }, [setOpenState]);

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        close();
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown, { passive: true });
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, close]);

  const hasContent = Boolean(renderContent) || items.length > 0;
  if (!hasContent) return null;

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpenState(!isOpen)}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-label={triggerAriaLabel}
        className={clsx(
          'min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/60 dark:hover:bg-white/10 active:scale-95 transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-primary',
          isOpen && 'bg-zinc-200/70 dark:bg-white/10 text-zinc-950 dark:text-white',
          triggerClassName
        )}
      >
        <MoreHorizontal size={20} aria-hidden="true" />
      </button>

      {isOpen && (
        <div
          role="menu"
          aria-label={menuAriaLabel}
          className={clsx(
            'absolute top-full mt-1.5 z-50 min-w-[228px] max-w-[min(288px,calc(100vw-1.5rem))] max-h-[min(72dvh,420px)] overflow-y-auto custom-scrollbar rounded-2xl border border-zinc-200/90 dark:border-white/10 bg-white/95 dark:bg-[#18181b]/95 backdrop-blur-xl p-1.5 shadow-xl shadow-black/10 dark:shadow-black/50 animate-in fade-in zoom-in-95 duration-150 motion-reduce:animate-none',
            align === 'right' ? 'right-0 origin-top-right' : 'left-0 origin-top-left'
          )}
        >
          {renderContent ? (
            renderContent({ close })
          ) : (
            <div className="space-y-0.5">
              {items.map((item) => {
                const Icon = item.icon;
                return (
                  <React.Fragment key={item.id}>
                    {item.dividerBefore && (
                      <div className="my-1 border-t border-zinc-100 dark:border-white/10" role="separator" />
                    )}
                    {item.sectionLabel && (
                      <div className="px-2.5 pt-1.5 pb-1 text-[11px] font-semibold text-zinc-400 dark:text-zinc-500">
                        {item.sectionLabel}
                      </div>
                    )}
                    <button
                      type="button"
                      role="menuitem"
                      disabled={item.disabled}
                      onClick={() => {
                        if (item.disabled) return;
                        if (!item.keepOpenOnSelect) {
                          close();
                        }
                        item.onSelect();
                      }}
                      className={clsx(
                        'w-full min-h-[44px] flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl text-[13px] font-medium text-left transition-colors disabled:opacity-45 disabled:pointer-events-none focus:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                        item.destructive
                          ? 'text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10'
                          : item.checked
                            ? 'bg-zinc-100/90 dark:bg-white/10 text-zinc-950 dark:text-white'
                            : 'text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100/80 dark:hover:bg-white/[0.07]'
                      )}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        {Icon && (
                          <Icon
                            size={16}
                            className={clsx(
                              'shrink-0',
                              item.destructive
                                ? 'text-red-500 dark:text-red-400'
                                : item.checked
                                  ? 'text-accent-ink dark:text-primary'
                                  : 'text-zinc-500 dark:text-zinc-400'
                            )}
                            aria-hidden="true"
                          />
                        )}
                        <span className="min-w-0 flex flex-col">
                          <span className="truncate">{item.label}</span>
                          {item.subtitle && (
                            <span className="text-[11px] font-normal text-zinc-500 dark:text-zinc-400 truncate">
                              {item.subtitle}
                            </span>
                          )}
                        </span>
                      </span>

                      <span className="flex items-center gap-1.5 shrink-0">
                        {item.statusText && (
                          <span
                            className={clsx(
                              'text-xs font-medium',
                              item.checked
                                ? 'text-accent-ink dark:text-primary'
                                : 'text-zinc-400 dark:text-zinc-500'
                            )}
                          >
                            {item.statusText}
                          </span>
                        )}
                        {item.checked && (
                          <Check size={15} className="text-accent-ink dark:text-primary shrink-0" aria-hidden="true" />
                        )}
                      </span>
                    </button>
                  </React.Fragment>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default MobileActionMenu;
