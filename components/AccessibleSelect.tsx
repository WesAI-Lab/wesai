import React, { useState, useRef, useEffect, useId, useCallback } from 'react';
import clsx from 'clsx';
import { Check, ChevronDown } from 'lucide-react';

export interface AccessibleSelectOption<T extends string = string> {
  value: T;
  label: string;
  description?: string;
}

interface AccessibleSelectProps<T extends string = string> {
  value: T;
  onChange: (value: T) => void;
  options: readonly AccessibleSelectOption<T>[];
  ariaLabel: string;
  disabled?: boolean;
  className?: string;
  align?: 'left' | 'right';
}

export function AccessibleSelect<T extends string = string>({
  value,
  onChange,
  options,
  ariaLabel,
  disabled = false,
  className,
  align = 'right',
}: AccessibleSelectProps<T>) {
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(() =>
    Math.max(0, options.findIndex((o) => o.value === value))
  );
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listboxId = useId();

  const selectedOption = options.find((o) => o.value === value) ?? options[0];

  useEffect(() => {
    if (!isOpen) return;
    const idx = options.findIndex((o) => o.value === value);
    setHighlightedIndex(idx >= 0 ? idx : 0);
  }, [isOpen, options, value]);

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isOpen]);

  const commitSelection = useCallback(
    (nextValue: T) => {
      onChange(nextValue);
      setIsOpen(false);
      requestAnimationFrame(() => triggerRef.current?.focus());
    },
    [onChange]
  );

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (disabled || options.length === 0) return;

    if (!isOpen) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        setIsOpen(true);
      }
      return;
    }

    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setHighlightedIndex((prev) => (prev + 1) % options.length);
        break;
      case 'ArrowUp':
        e.preventDefault();
        setHighlightedIndex((prev) => (prev - 1 + options.length) % options.length);
        break;
      case 'Home':
        e.preventDefault();
        setHighlightedIndex(0);
        break;
      case 'End':
        e.preventDefault();
        setHighlightedIndex(options.length - 1);
        break;
      case 'Enter':
      case ' ':
        e.preventDefault();
        if (options[highlightedIndex]) {
          commitSelection(options[highlightedIndex].value);
        }
        break;
      case 'Tab':
        setIsOpen(false);
        break;
      default:
        break;
    }
  };

  return (
    <div ref={containerRef} className={clsx('relative inline-block shrink-0', className)}>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={isOpen ? listboxId : undefined}
        onClick={() => !disabled && setIsOpen((prev) => !prev)}
        onKeyDown={handleKeyDown}
        className={clsx(
          'inline-flex items-center justify-between gap-2 min-h-[38px] lg:min-h-[32px] px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0',
          'bg-zinc-100 dark:bg-[#1a1a1f] border border-zinc-200 dark:border-white/15',
          'text-zinc-900 dark:text-zinc-100 hover:bg-zinc-200/70 dark:hover:bg-[#23232a]',
          'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 focus-visible:ring-offset-white dark:focus-visible:ring-offset-[#111114]',
          'disabled:opacity-50 disabled:cursor-not-allowed'
        )}
      >
        <span>{selectedOption?.label}</span>
        <ChevronDown
          size={13}
          aria-hidden="true"
          className={clsx(
            'text-zinc-500 dark:text-zinc-400 transition-transform duration-150 shrink-0',
            isOpen && 'rotate-180'
          )}
        />
      </button>

      {isOpen && (
        <ul
          id={listboxId}
          role="listbox"
          aria-label={ariaLabel}
          tabIndex={-1}
          onKeyDown={handleKeyDown}
          className={clsx(
            'absolute z-50 mt-1.5 min-w-[168px] py-1 rounded-xl border shadow-xl outline-none',
            'bg-white dark:bg-[#18181d] border-zinc-200 dark:border-white/15',
            align === 'right' ? 'right-0' : 'left-0'
          )}
        >
          {options.map((opt, idx) => {
            const isSelected = opt.value === value;
            const isHighlighted = idx === highlightedIndex;
            return (
              <li
                key={opt.value}
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => setHighlightedIndex(idx)}
                onMouseDown={(e) => {
                  // Prevent trigger blur before selection commits
                  e.preventDefault();
                }}
                onClick={() => commitSelection(opt.value)}
                className={clsx(
                  'flex items-center justify-between gap-3 px-3 py-2 text-xs cursor-pointer transition-colors select-none',
                  isSelected
                    ? 'bg-primary/15 text-zinc-950 dark:text-white font-semibold'
                    : isHighlighted
                    ? 'bg-zinc-100 dark:bg-white/10 text-zinc-900 dark:text-zinc-100 font-medium'
                    : 'text-zinc-700 dark:text-zinc-200 font-normal'
                )}
              >
                <span className="truncate">{opt.label}</span>
                {isSelected && (
                  <Check size={13} className="text-accent-ink shrink-0" aria-hidden="true" />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export default AccessibleSelect;
