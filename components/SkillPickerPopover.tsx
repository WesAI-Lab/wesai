import React, { useRef, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import clsx from 'clsx';
import { Sparkles, Check, X, Layers, ChevronRight, Plus } from 'lucide-react';
import { Skill } from '../types';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { SKILL_TEMPLATES } from '../data/skills';

interface SkillPickerPopoverProps {
  isOpen: boolean;
  anchorRef: React.RefObject<HTMLElement | null>;
  onClose: () => void;
  customSkills: Skill[];
  activeSkillId?: string | null;
  onSelectSkill: (skillId: string | null) => void;
  onOpenSkillsManager: () => void;
}

export const SkillPickerPopover: React.FC<SkillPickerPopoverProps> = ({
  isOpen,
  anchorRef,
  onClose,
  customSkills,
  activeSkillId,
  onSelectSkill,
  onOpenSkillsManager,
}) => {
  const [position, setPosition] = useState({ bottom: 70, left: 24 });
  const popoverRef = useRef<HTMLDivElement>(null);

  useDialogFocus(isOpen, popoverRef, onClose);

  useEffect(() => {
    if (!isOpen) return;
    const updatePosition = () => {
      const anchor = anchorRef.current;
      if (!anchor) return;
      const rect = anchor.getBoundingClientRect();
      const width = 280;
      const gutter = 12;
      setPosition({
        bottom: window.innerHeight - rect.top + gutter,
        left: Math.max(16, Math.min(rect.left, window.innerWidth - width - 16)),
      });
    };
    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [anchorRef, isOpen]);

  if (!isOpen) return null;

  return createPortal(
    <>
      <button type="button" className="fixed inset-0 z-[70] cursor-default bg-transparent" onClick={onClose} aria-label="Close skill picker" />
      <div
        ref={popoverRef}
        tabIndex={-1}
        role="dialog"
        aria-label="Choose WesAI skill"
        className="fixed z-[80] w-[280px] max-h-[380px] overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-2.5 shadow-2xl dark:border-white/10 dark:bg-[#111114] custom-scrollbar outline-none animate-in fade-in zoom-in-95 duration-150"
        style={{ bottom: position.bottom, left: position.left }}
      >
        <div className="flex items-center justify-between px-2 pt-1 pb-2 border-b border-zinc-100 dark:border-white/5 mb-1.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-900 dark:text-white">
            <Sparkles size={14} className="text-[#34d399]" />
            <span>WesAI Skill</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
            aria-label="Close skill picker"
          >
            <X size={14} />
          </button>
        </div>

        <div className="space-y-0.5">
          {/* None / Clear Option */}
          <button
            type="button"
            onClick={() => {
              onSelectSkill(null);
              onClose();
            }}
            className={clsx(
              'flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs font-medium transition-colors text-left',
              !activeSkillId
                ? 'bg-emerald-500/10 text-emerald-700 dark:text-[#34d399]'
                : 'text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-white/5'
            )}
          >
            <span className="truncate">None (Standard chat)</span>
            {!activeSkillId && <Check size={13} className="shrink-0 text-emerald-700 dark:text-[#34d399]" />}
          </button>

          {/* Custom Skills Section */}
          {customSkills.length > 0 && (
            <div className="pt-2">
              <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                Custom Skills
              </div>
              {customSkills.map((skill) => {
                const isSelected = activeSkillId === skill.id;
                return (
                  <button
                    key={skill.id}
                    type="button"
                    onClick={() => {
                      onSelectSkill(skill.id);
                      onClose();
                    }}
                    className={clsx(
                      'flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs font-medium transition-colors text-left',
                      isSelected
                        ? 'bg-emerald-500/10 text-emerald-700 dark:text-[#34d399]'
                        : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-white/5'
                    )}
                  >
                    <div className="min-w-0 pr-2">
                      <div className="truncate font-semibold">{skill.name}</div>
                      <div className="truncate text-[10px] text-zinc-400">{skill.description || skill.category}</div>
                    </div>
                    {isSelected && <Check size={13} className="shrink-0 text-emerald-700 dark:text-[#34d399]" />}
                  </button>
                );
              })}
            </div>
          )}

          {/* Templates Section */}
          <div className="pt-2">
            <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              Ready-made Templates
            </div>
            {SKILL_TEMPLATES.map((skill) => {
              const isSelected = activeSkillId === skill.id;
              return (
                <button
                  key={skill.id}
                  type="button"
                  onClick={() => {
                    onSelectSkill(skill.id);
                    onClose();
                  }}
                  className={clsx(
                    'flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs font-medium transition-colors text-left',
                    isSelected
                      ? 'bg-emerald-500/10 text-emerald-700 dark:text-[#34d399]'
                      : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-white/5'
                  )}
                >
                  <div className="min-w-0 pr-2">
                    <div className="truncate font-semibold">{skill.name}</div>
                    <div className="truncate text-[10px] text-zinc-400">{skill.description}</div>
                  </div>
                  {isSelected && <Check size={13} className="shrink-0 text-emerald-700 dark:text-[#34d399]" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Manage Skills Footer CTA */}
        <div className="mt-2 pt-2 border-t border-zinc-100 dark:border-white/5">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenSkillsManager();
            }}
            className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors group"
          >
            <span className="flex items-center gap-1.5">
              <Plus size={13} />
              <span>Manage skills &amp; templates</span>
            </span>
            <ChevronRight size={13} className="text-zinc-400 group-hover:translate-x-0.5 transition-transform" />
          </button>
        </div>
      </div>
    </>,
    document.body
  );
};

export default SkillPickerPopover;
