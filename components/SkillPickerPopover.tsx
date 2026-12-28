import React, { useRef, useLayoutEffect, useEffect, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import clsx from 'clsx';
import { Sparkles, Check, X, ChevronRight, Plus, Loader2, Wand2 } from 'lucide-react';
import { Skill } from '../types';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { SKILL_TEMPLATES } from '../data/skills';
import { AUTO_SKILL_ID, isAutoSkillMode, resolveSkillById } from '../utils/skillUtils';
import { HOVER_TOKENS } from './HoverActions';

interface SkillPickerPopoverProps {
  isOpen: boolean;
  anchorRef: React.RefObject<HTMLElement | null>;
  onClose: () => void;
  customSkills: Skill[];
  activeSkillId?: string | null;
  lastAutoPickedSkill?: Skill | null;
  isLoadingSkills?: boolean;
  onSelectSkill: (skillId: string | null) => void;
  onOpenSkillsManager: () => void;
}

interface PopoverPlacement {
  side: 'top' | 'bottom';
  top?: number;
  bottom?: number;
  left: number;
  width: number;
  maxHeight: number;
}

const VIEWPORT_PADDING = 12;
const ANCHOR_GAP = 10;
const MAX_POPOVER_WIDTH = 300;
const MAX_POPOVER_HEIGHT = 400;
const MIN_POPOVER_HEIGHT = 150;

export const SkillPickerPopover: React.FC<SkillPickerPopoverProps> = ({
  isOpen,
  anchorRef,
  onClose,
  customSkills,
  activeSkillId,
  lastAutoPickedSkill = null,
  isLoadingSkills = false,
  onSelectSkill,
  onOpenSkillsManager,
}) => {
  const [placement, setPlacement] = useState<PopoverPlacement>({
    side: 'top',
    bottom: 72,
    left: 16,
    width: 280,
    maxHeight: 340,
  });
  const popoverRef = useRef<HTMLDivElement>(null);

  useDialogFocus(isOpen, popoverRef, onClose);

  const isAutoActive = isAutoSkillMode(activeSkillId);
  const activeSkill = isAutoActive
    ? null
    : resolveSkillById(activeSkillId, customSkills, SKILL_TEMPLATES);

  const updatePosition = useCallback(() => {
    const anchor = anchorRef.current;
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const vv = window.visualViewport;
    const vh = vv ? vv.height : window.innerHeight;
    const vw = vv ? vv.width : window.innerWidth;
    const offsetTop = vv ? vv.offsetTop : 0;
    const offsetLeft = vv ? vv.offsetLeft : 0;

    const width = Math.max(220, Math.min(MAX_POPOVER_WIDTH, vw - VIEWPORT_PADDING * 2));
    const left = Math.max(
      offsetLeft + VIEWPORT_PADDING,
      Math.min(rect.left, offsetLeft + vw - width - VIEWPORT_PADDING)
    );

    const spaceAbove = rect.top - offsetTop - ANCHOR_GAP - VIEWPORT_PADDING;
    const spaceBelow = offsetTop + vh - rect.bottom - ANCHOR_GAP - VIEWPORT_PADDING;
    const openAbove = spaceAbove >= 220 || spaceAbove >= spaceBelow;

    if (openAbove) {
      const maxHeight = Math.max(MIN_POPOVER_HEIGHT, Math.min(MAX_POPOVER_HEIGHT, spaceAbove));
      setPlacement({
        side: 'top',
        bottom: Math.max(VIEWPORT_PADDING, window.innerHeight - rect.top + ANCHOR_GAP),
        left,
        width,
        maxHeight,
      });
    } else {
      const maxHeight = Math.max(MIN_POPOVER_HEIGHT, Math.min(MAX_POPOVER_HEIGHT, spaceBelow));
      setPlacement({
        side: 'bottom',
        top: Math.max(offsetTop + VIEWPORT_PADDING, rect.bottom + ANCHOR_GAP),
        left,
        width,
        maxHeight,
      });
    }
  }, [anchorRef]);

  useLayoutEffect(() => {
    if (!isOpen) return;
    updatePosition();
  }, [isOpen, updatePosition, customSkills.length, activeSkillId]);

  useEffect(() => {
    if (!isOpen) return;
    const vv = window.visualViewport;
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    vv?.addEventListener('resize', updatePosition);
    vv?.addEventListener('scroll', updatePosition);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
      vv?.removeEventListener('resize', updatePosition);
      vv?.removeEventListener('scroll', updatePosition);
    };
  }, [isOpen, updatePosition]);

  if (!isOpen) return null;

  const style: React.CSSProperties = {
    left: placement.left,
    width: placement.width,
    maxHeight: placement.maxHeight,
    ...(placement.side === 'top' ? { bottom: placement.bottom } : { top: placement.top }),
  };

  return createPortal(
    <div
      ref={popoverRef}
      tabIndex={-1}
      className="fixed inset-0 z-[80] outline-none"
    >
      <div
        className="fixed inset-0 bg-black/15 dark:bg-black/35 transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Choose WesAI skill"
        className="fixed z-10 flex flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-white/10 dark:bg-[#111114] animate-in fade-in zoom-in-95 duration-150"
        style={style}
      >
        {/* Pinned Header */}
        <div className="shrink-0 px-3 pt-2.5 pb-2 border-b border-zinc-100 dark:border-white/5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-900 dark:text-white min-w-0">
              {isAutoActive ? (
                <Wand2 size={14} className="shrink-0 text-accent-ink" aria-hidden="true" />
              ) : (
                <Sparkles size={14} className="shrink-0 text-accent-ink" aria-hidden="true" />
              )}
              <span className="truncate">WesAI Skill</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className={clsx(
                'p-1 rounded-md text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 dark:hover:text-zinc-200 dark:hover:bg-white/10 transition-colors shrink-0',
                HOVER_TOKENS.focusRing
              )}
              aria-label="Close skill picker"
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>

          <div className="mt-1 flex items-center gap-1.5 text-[11px] min-w-0">
            <span
              className={clsx(
                'truncate',
                isAutoActive || activeSkill
                  ? 'font-medium text-accent-ink'
                  : 'text-zinc-500 dark:text-zinc-400'
              )}
            >
              {isAutoActive
                ? lastAutoPickedSkill
                  ? `Auto active · Last: ${lastAutoPickedSkill.name}`
                  : 'Auto active — picks best skill per message'
                : activeSkill
                  ? `Manual override: ${activeSkill.name}`
                  : 'No skill loaded (standard chat)'}
            </span>
          </div>
        </div>

        {/* Scrollable Skill List */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-2 space-y-0.5 custom-scrollbar">
          {/* Auto Mode Option */}
          <button
            type="button"
            onClick={() => {
              onSelectSkill(AUTO_SKILL_ID);
              onClose();
            }}
            className={clsx(
              'flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-xs font-medium transition-colors text-left min-h-[44px] lg:min-h-0',
              HOVER_TOKENS.focusRing,
              isAutoActive
                ? 'bg-primary/10 text-accent-ink border border-primary/25'
                : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-white/5 border border-transparent'
            )}
          >
            <div className="flex items-start gap-2 min-w-0 flex-1">
              <Wand2
                size={14}
                className={clsx('shrink-0 mt-0.5', isAutoActive ? 'text-accent-ink' : 'text-zinc-400')}
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold">Auto (WesAI picks)</div>
                <div className="truncate text-[10px] text-zinc-500 dark:text-zinc-400 font-normal">
                  Selects the best skill per turn automatically
                </div>
              </div>
            </div>
            {isAutoActive && <Check size={13} className="shrink-0 text-accent-ink" aria-hidden="true" />}
          </button>

          {/* None / Clear Option */}
          <button
            type="button"
            onClick={() => {
              onSelectSkill(null);
              onClose();
            }}
            className={clsx(
              'flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-xs font-medium transition-colors text-left min-h-[44px] lg:min-h-0',
              HOVER_TOKENS.focusRing,
              !isAutoActive && !activeSkill
                ? 'bg-primary/10 text-accent-ink'
                : 'text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-white/5'
            )}
          >
            <span className="truncate">None (Standard chat)</span>
            {!isAutoActive && !activeSkill && (
              <Check size={13} className="shrink-0 text-accent-ink" aria-hidden="true" />
            )}
          </button>

          {/* Loading indicator when hydrating custom skills */}
          {isLoadingSkills && customSkills.length === 0 && (
            <div className="flex items-center gap-2 px-2.5 py-2 text-[11px] text-zinc-500 dark:text-zinc-400">
              <Loader2 size={12} className="animate-spin shrink-0 text-accent-ink" aria-hidden="true" />
              <span>Loading custom skills…</span>
            </div>
          )}

          {/* Custom Skills Section */}
          {customSkills.length > 0 && (
            <div className="pt-2">
              <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Custom Skills ({customSkills.length})
              </div>
              {customSkills.map((skill) => {
                const isSelected = activeSkill?.id === skill.id;
                return (
                  <button
                    key={skill.id}
                    type="button"
                    onClick={() => {
                      onSelectSkill(skill.id);
                      onClose();
                    }}
                    className={clsx(
                      'flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-xs font-medium transition-colors text-left',
                      HOVER_TOKENS.focusRing,
                      isSelected
                        ? 'bg-primary/10 text-accent-ink'
                        : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-white/5'
                    )}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold">{skill.name}</div>
                      <div className="truncate text-[10px] text-zinc-500 dark:text-zinc-400">
                        {skill.description || skill.category}
                      </div>
                    </div>
                    {isSelected && (
                      <Check size={13} className="shrink-0 text-accent-ink" aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* Templates Section */}
          <div className="pt-2">
            <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Ready-made Templates ({SKILL_TEMPLATES.length})
            </div>
            {SKILL_TEMPLATES.map((skill) => {
              const isSelected = activeSkill?.id === skill.id;
              return (
                <button
                  key={skill.id}
                  type="button"
                  onClick={() => {
                    onSelectSkill(skill.id);
                    onClose();
                  }}
                  className={clsx(
                    'flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-xs font-medium transition-colors text-left',
                    HOVER_TOKENS.focusRing,
                    isSelected
                      ? 'bg-primary/10 text-accent-ink'
                      : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-white/5'
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold">{skill.name}</div>
                    <div className="truncate text-[10px] text-zinc-500 dark:text-zinc-400">
                      {skill.description}
                    </div>
                  </div>
                  {isSelected && (
                    <Check size={13} className="shrink-0 text-accent-ink" aria-hidden="true" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Pinned Footer CTA */}
        <div className="shrink-0 p-2 border-t border-zinc-100 dark:border-white/5 bg-zinc-50/70 dark:bg-white/[0.02]">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenSkillsManager();
            }}
            className={clsx(
              'flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors group',
              HOVER_TOKENS.focusRing
            )}
          >
            <span className="flex items-center gap-1.5 min-w-0">
              <Plus size={13} className="shrink-0" aria-hidden="true" />
              <span className="truncate">Manage skills &amp; templates</span>
            </span>
            <ChevronRight size={13} className="shrink-0 text-zinc-400 group-hover:translate-x-0.5 transition-transform" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default SkillPickerPopover;
