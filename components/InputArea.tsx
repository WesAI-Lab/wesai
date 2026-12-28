import React, { memo, useEffect, useRef, useState } from 'react';
import { ArrowUp, X, Square, Plus, Brain, Mic, Sparkles } from 'lucide-react';
import { Attachment, AppMode, Skill } from '../types';
import Tooltip from './Tooltip';
import clsx from 'clsx';
import ModeSelector from './ModeSelector';
import AttachmentPreviewList from './AttachmentPreviewList';
import PastedSnippetList from './PastedSnippetList';
import DragOverlay from './DragOverlay';
import SkillPickerPopover from './SkillPickerPopover';
import SlashCommandMenu, { buildSlashCommands, filterSlashCommands } from './SlashCommandMenu';
import { SKILL_TEMPLATES } from '../data/skills';
import { MODE_ICONS, MODE_COLORS, getPlaceholderForMode, getAcceptTypesForMode } from '../utils/uiConstants';
import { useInputController } from '../hooks/useInputController';
import { resolveSkillById } from '../utils/skillUtils';

interface InputAreaProps {
  onSend: (text: string, attachments: Attachment[]) => void;
  onStop?: () => void;
  isLoading: boolean;
  mode: AppMode;
  onSetMode: (mode: AppMode) => void;
  onPreviewImage: (url: string) => void;
  variant?: 'default' | 'hero';
  prefill?: { text: string; seq: number } | null;
  onOpenTemplates?: () => void;
  onOpenDecisions?: () => void;
  onOpenSkills?: () => void;
  onOpenProjects?: () => void;
  onOpenTasks?: () => void;
  onToggleRecall?: () => void;
  workspaceRecallEnabled?: boolean;
  customSkills?: Skill[];
  defaultSkillId?: string | null;
  activeSkillId?: string | null;
  isLoadingSkills?: boolean;
  onSelectSkill?: (skillId: string | null) => void;
  onClearThread?: () => void;
}

const InputArea: React.FC<InputAreaProps> = ({
  onSend,
  onStop,
  isLoading,
  mode,
  onSetMode,
  onPreviewImage,
  variant = 'default',
  prefill = null,
  onOpenTemplates,
  onOpenDecisions,
  onOpenSkills,
  onOpenProjects,
  onOpenTasks,
  onToggleRecall,
  workspaceRecallEnabled = true,
  customSkills = [],
  activeSkillId = null,
  isLoadingSkills = false,
  onSelectSkill,
  onClearThread,
}) => {
  const {
    text,
    setText,
    pastedSnippets,
    handlePaste,
    handleRemovePastedSnippet,
    handleMovePastedInline,
    isMenuOpen,
    setIsMenuOpen,
    isFocused,
    setIsFocused,
    attachments,
    errorMsg,
    setErrorMsg,
    fileInputRef,
    handleFileChange,
    handleRemoveAttachment,
    isDragging,
    dragHandlers,
    textareaRef,
    handleSend,
    handleStop,
    handleKeyDown,
    handleUploadClick,
    handleCloseMenu,
  } = useInputController({ onSend, onStop, isLoading, mode, onSetMode });

  useEffect(() => {
    if (!prefill) return;
    setText(prefill.text);
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
      }
    });
  }, [prefill, setText, textareaRef]);

  const acceptTypes = getAcceptTypesForMode(mode);
  const placeholder = getPlaceholderForMode(mode);
  const canSend = (text.trim().length > 0 || attachments.length > 0 || pastedSnippets.length > 0) && !isLoading;
  const isHero = variant === 'hero';
  const isThinking = mode === AppMode.THINKING;

  const ModeIcon = MODE_ICONS[mode];
  const activeModeColor = MODE_COLORS[mode];

  const activeSkill = resolveSkillById(activeSkillId, customSkills);
  const [isSkillPickerOpen, setIsSkillPickerOpen] = useState(false);
  const skillButtonRef = useRef<HTMLButtonElement>(null);

  // Slash command menu state & shared filtered command list
  const [slashDismissedFor, setSlashDismissedFor] = useState<string | null>(null);
  const [slashSelectedIndex, setSlashSelectedIndex] = useState(0);

  const isSlashQuery = !isLoading && text.startsWith('/') && !text.includes('\n') && !text.includes(' ');
  const isSlashMenuOpen = isSlashQuery && slashDismissedFor !== text;

  const handleSelectSlashSkill = React.useCallback(
    (skill: Skill) => {
      if (onSelectSkill) onSelectSkill(skill.id);
      if (skill.recommendedMode && (Object.values(AppMode) as string[]).includes(skill.recommendedMode)) {
        onSetMode(skill.recommendedMode as AppMode);
      }
      setText(skill.starterPrompt || '');
      requestAnimationFrame(() => textareaRef.current?.focus());
    },
    [onSelectSkill, onSetMode, setText, textareaRef]
  );

  const slashCommands = React.useMemo(
    () =>
      buildSlashCommands({
        onSetMode: (nextMode) => {
          onSetMode(nextMode);
          setText('');
        },
        onSelectSkill: handleSelectSlashSkill,
        onOpenTemplates: onOpenTemplates
          ? () => {
              setText('');
              onOpenTemplates();
            }
          : undefined,
        onOpenDecisions: onOpenDecisions
          ? () => {
              setText('');
              onOpenDecisions();
            }
          : undefined,
        onOpenSkills: onOpenSkills
          ? () => {
              setText('');
              onOpenSkills();
            }
          : undefined,
        onOpenProjects: onOpenProjects
          ? () => {
              setText('');
              onOpenProjects();
            }
          : undefined,
        onOpenTasks: onOpenTasks
          ? () => {
              setText('');
              onOpenTasks();
            }
          : undefined,
        onToggleRecall: onToggleRecall
          ? () => {
              setText('');
              onToggleRecall();
            }
          : undefined,
        workspaceRecallEnabled,
        onClearThread: onClearThread
          ? () => {
              setText('');
              onClearThread();
            }
          : undefined,
        customSkills,
        builtInSkills: SKILL_TEMPLATES,
      }),
    [
      onSetMode,
      setText,
      handleSelectSlashSkill,
      onOpenTemplates,
      onOpenDecisions,
      onOpenSkills,
      onOpenProjects,
      onOpenTasks,
      onToggleRecall,
      workspaceRecallEnabled,
      onClearThread,
      customSkills,
    ]
  );

  const filteredSlashCommands = React.useMemo(
    () => filterSlashCommands(slashCommands, text),
    [slashCommands, text]
  );

  useEffect(() => {
    setSlashSelectedIndex(0);
    if (!text.startsWith('/')) {
      setSlashDismissedFor(null);
    }
  }, [text]);

  const handleCloseSlashMenu = React.useCallback(() => {
    setSlashDismissedFor(text);
  }, [text]);

  const handleTextareaKeyDown = React.useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (isSlashMenuOpen && filteredSlashCommands.length > 0) {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          setSlashSelectedIndex((prev) => (prev + 1) % filteredSlashCommands.length);
          return;
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          setSlashSelectedIndex(
            (prev) => (prev - 1 + filteredSlashCommands.length) % filteredSlashCommands.length
          );
          return;
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          handleCloseSlashMenu();
          return;
        }
        if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') {
          e.preventDefault();
          const chosen =
            filteredSlashCommands[Math.min(slashSelectedIndex, filteredSlashCommands.length - 1)];
          if (chosen) {
            chosen.execute();
            setSlashDismissedFor(null);
            requestAnimationFrame(() => textareaRef.current?.focus());
          }
          return;
        }
      }
      handleKeyDown(e);
    },
    [
      isSlashMenuOpen,
      filteredSlashCommands,
      slashSelectedIndex,
      handleCloseSlashMenu,
      handleKeyDown,
      textareaRef,
    ]
  );

  const handleToggleThink = () => {
    onSetMode(isThinking ? AppMode.CHAT : AppMode.THINKING);
    requestAnimationFrame(() => textareaRef.current?.focus());
  };

  return (
    <>
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileChange}
        aria-label="Attach files to message"
        aria-describedby={errorMsg ? 'attachment-upload-error' : undefined}
        className="hidden"
        accept={acceptTypes}
        multiple
      />

      <div
        className={clsx(
          'w-full',
          isHero
            ? 'px-0'
            : 'px-3 sm:px-4 pt-1.5 sm:pt-2 pb-[calc(0.875rem+env(safe-area-inset-bottom))] sm:pb-[calc(1.25rem+env(safe-area-inset-bottom))]'
        )}
      >
        <div className={clsx('mx-auto w-full relative', isHero ? 'max-w-[680px]' : 'max-w-3xl')}>
          {errorMsg && (
            <div
              id="attachment-upload-error"
              role="alert"
              aria-live="assertive"
              className="absolute -top-14 left-0 right-0 mx-auto w-fit max-w-full mb-3 p-2.5 rounded-lg bg-red-100 dark:bg-red-900/50 text-red-600 dark:text-red-200 text-xs border border-red-500/20 flex items-center gap-2 animate-in fade-in slide-in-from-bottom-2 shadow-sm z-10"
            >
              <div className="w-1.5 h-1.5 rounded-full bg-red-500 shrink-0" aria-hidden="true" />
              <span className="truncate">{errorMsg}</span>
              <button
                type="button"
                onClick={() => setErrorMsg(null)}
                aria-label="Dismiss error"
                className="ml-1 text-red-500/70 hover:text-red-500 shrink-0"
              >
                <X size={10} />
              </button>
            </div>
          )}

          <PastedSnippetList
            snippets={pastedSnippets}
            onRemove={handleRemovePastedSnippet}
            onMoveInline={handleMovePastedInline}
          />

          <AttachmentPreviewList
            attachments={attachments}
            onPreview={onPreviewImage}
            onRemove={handleRemoveAttachment}
          />

          <div
            id="tour-input-container"
            {...dragHandlers}
            className={clsx(
              'relative flex flex-wrap sm:flex-nowrap gap-1.5 px-3 sm:px-2.5 py-2 sm:py-0 rounded-3xl items-center transition-all duration-200',
              'bg-white dark:bg-[#111113]',
              'border',
              isFocused
                ? 'border-zinc-300 dark:border-white/20 shadow-[0_6px_28px_-6px_rgba(0,0,0,0.12)] dark:shadow-[0_8px_30px_-8px_rgba(0,0,0,0.6)]'
                : 'border-zinc-200/90 dark:border-white/10 shadow-[0_2px_16px_-4px_rgba(0,0,0,0.08)] dark:shadow-[0_4px_24px_-6px_rgba(0,0,0,0.5)] hover:border-zinc-300 dark:hover:border-white/15',
              text.includes('\n') || text.length > 72
                ? 'sm:rounded-3xl sm:items-end sm:py-2.5'
                : 'sm:rounded-full sm:items-center sm:h-14'
            )}
          >
            <DragOverlay isDragging={isDragging} />

            <SlashCommandMenu
              isOpen={isSlashMenuOpen}
              query={text}
              onClose={handleCloseSlashMenu}
              onSetMode={(nextMode) => {
                onSetMode(nextMode);
                setText('');
              }}
              onSelectSkill={handleSelectSlashSkill}
              onOpenTemplates={
                onOpenTemplates
                  ? () => {
                      setText('');
                      onOpenTemplates();
                    }
                  : undefined
              }
              onOpenDecisions={
                onOpenDecisions
                  ? () => {
                      setText('');
                      onOpenDecisions();
                    }
                  : undefined
              }
              onOpenSkills={
                onOpenSkills
                  ? () => {
                      setText('');
                      onOpenSkills();
                    }
                  : undefined
              }
              onOpenProjects={
                onOpenProjects
                  ? () => {
                      setText('');
                      onOpenProjects();
                    }
                  : undefined
              }
              onOpenTasks={
                onOpenTasks
                  ? () => {
                      setText('');
                      onOpenTasks();
                    }
                  : undefined
              }
              onToggleRecall={
                onToggleRecall
                  ? () => {
                      setText('');
                      onToggleRecall();
                    }
                  : undefined
              }
              workspaceRecallEnabled={workspaceRecallEnabled}
              onClearThread={
                onClearThread
                  ? () => {
                      setText('');
                      onClearThread();
                    }
                  : undefined
              }
              customSkills={customSkills}
              builtInSkills={SKILL_TEMPLATES}
              selectedIndex={slashSelectedIndex}
              onSelectIndex={setSlashSelectedIndex}
            />

            {/* Left: Attach & Modes (+) */}
            <div className="relative shrink-0 order-2 sm:order-none">
              <Tooltip content="Attachments & Modes" side="top">
                <button
                  id="tour-mode-selector"
                  type="button"
                  onClick={() => setIsMenuOpen(!isMenuOpen)}
                  className={clsx(
                    'w-11 h-11 lg:w-9 lg:h-9 flex items-center justify-center rounded-full transition-all duration-200',
                    isMenuOpen
                      ? 'bg-zinc-100 dark:bg-white/10 text-zinc-900 dark:text-white rotate-45'
                      : 'text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10 hover:text-zinc-900 dark:hover:text-white'
                  )}
                  aria-label="Open menu"
                  aria-expanded={isMenuOpen}
                >
                  <Plus size={19} strokeWidth={1.75} />
                </button>
              </Tooltip>

              <ModeSelector
                isOpen={isMenuOpen}
                currentMode={mode}
                onClose={handleCloseMenu}
                onSetMode={onSetMode}
                onUploadClick={handleUploadClick}
                onOpenTemplates={onOpenTemplates}
                onOpenDecisions={onOpenDecisions}
                onOpenSkills={onOpenSkills}
                onOpenProjects={onOpenProjects}
                onOpenTasks={onOpenTasks}
              />
            </div>

            {/* Active Non-Chat Mode Badge (except THINKING which is toggled inline on the right) */}
            {mode !== AppMode.CHAT && mode !== AppMode.THINKING && (
              <div className="shrink-0 order-2 sm:order-none animate-in fade-in slide-in-from-left-2 duration-200">
                <Tooltip
                  content={`Reset ${
                    mode === AppMode.SEARCH
                      ? 'Search'
                      : mode === AppMode.IMAGE
                      ? 'Image'
                      : mode === AppMode.VIDEO
                      ? 'Video'
                      : mode === AppMode.FAST
                      ? 'Fast'
                      : 'Chat'
                  } mode`}
                  side="top"
                >
                  <div
                    className={clsx(
                      'flex items-center gap-1 min-h-[36px] sm:min-h-0 px-2 sm:px-2.5 py-1 rounded-full text-xs font-medium border select-none whitespace-nowrap',
                      activeModeColor
                    )}
                  >
                    <ModeIcon size={13} aria-hidden="true" />
                    <span className="hidden sm:inline">
                      {mode === AppMode.SEARCH
                        ? 'Search'
                        : mode === AppMode.IMAGE
                        ? 'Image'
                        : mode === AppMode.VIDEO
                        ? 'Video'
                        : mode === AppMode.FAST
                        ? 'Fast'
                        : 'Chat'}
                    </span>
                    <button
                      type="button"
                      onClick={() => onSetMode(AppMode.CHAT)}
                      className="ml-0.5 flex items-center justify-center w-6 h-6 sm:w-auto sm:h-auto hover:bg-black/5 dark:hover:bg-white/10 rounded-full sm:p-0.5 transition-colors opacity-70 hover:opacity-100 cursor-pointer"
                      aria-label={`Reset ${
                        mode === AppMode.SEARCH
                          ? 'Search'
                          : mode === AppMode.IMAGE
                          ? 'Image'
                          : mode === AppMode.VIDEO
                          ? 'Video'
                          : mode === AppMode.FAST
                          ? 'Fast'
                          : 'Chat'
                      } mode`}
                    >
                      <X size={11} aria-hidden="true" />
                    </button>
                  </div>
                </Tooltip>
              </div>
            )}

            {/* Center: Textarea */}
            <textarea
              id="wesai-message-input"
              ref={textareaRef}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onPaste={handlePaste}
              onKeyDown={handleTextareaKeyDown}
              onFocus={() => setIsFocused(true)}
              onBlur={() => setIsFocused(false)}
              placeholder={placeholder}
              className={clsx(
                'order-1 basis-full sm:order-none sm:basis-auto sm:flex-1 min-w-0 bg-transparent border-0 outline-none focus:ring-0 text-zinc-900 dark:text-[#f3f4f7] placeholder-zinc-400 dark:placeholder-zinc-500 resize-none py-1 sm:py-0 px-1 min-h-[28px] sm:min-h-0 h-7 sm:h-6 leading-6 text-[16px] sm:text-[15px] overflow-hidden',
                (text.includes('\n') || text.length > 72) && 'sm:mb-1.5'
              )}
              rows={1}
              disabled={isLoading}
              autoFocus
              aria-label="Message input"
              aria-expanded={isSlashMenuOpen && filteredSlashCommands.length > 0}
              aria-autocomplete="list"
            />

            {/* Right Controls: Skill picker, Think toggle, Mic (Live), Send / Stop */}
            <div className="shrink-0 order-3 ml-auto sm:order-none sm:ml-0 flex items-center gap-0.5 sm:gap-1">
              <div className="relative shrink-0">
                <div
                  className={clsx(
                    'flex items-center h-11 lg:h-8 rounded-full transition-colors',
                    activeSkill
                      ? 'bg-primary/15 text-accent-ink border border-primary/30'
                      : 'text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-white/10 hover:text-zinc-800 dark:hover:text-zinc-200'
                  )}
                >
                  <Tooltip content={activeSkill ? `Skill loaded: ${activeSkill.name}` : 'Select WesAI Skill'} side="top">
                    <button
                      ref={skillButtonRef}
                      type="button"
                      onClick={() => setIsSkillPickerOpen((prev) => !prev)}
                      className={clsx(
                        'flex items-center justify-center gap-1.5 h-full text-[13px] font-medium whitespace-nowrap rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-ink dark:focus-visible:ring-primary',
                        activeSkill && onSelectSkill
                          ? 'pl-2.5 pr-1 md:pl-2.5 md:pr-1'
                          : 'min-w-[44px] md:min-w-0 px-2.5'
                      )}
                      aria-label={activeSkill ? `Active skill: ${activeSkill.name}. Change skill` : 'Select WesAI skill'}
                      aria-haspopup="dialog"
                      aria-expanded={isSkillPickerOpen}
                    >
                      <Sparkles size={15} className={clsx('shrink-0', activeSkill && 'text-accent-ink')} aria-hidden="true" />
                      <span className="hidden md:inline truncate max-w-[110px]">
                        {activeSkill ? activeSkill.name : 'Skills'}
                      </span>
                      {activeSkill && (
                        <span
                          className="md:hidden w-1.5 h-1.5 rounded-full bg-primary shrink-0"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  </Tooltip>
                  {activeSkill && onSelectSkill && (
                    <button
                      type="button"
                      onClick={() => onSelectSkill(null)}
                      className="mr-0.5 lg:mr-1 flex items-center justify-center w-8 h-11 lg:w-auto lg:h-auto hover:bg-black/10 dark:hover:bg-white/20 rounded-full lg:p-0.5 transition-colors cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-ink dark:focus-visible:ring-primary"
                      aria-label={`Clear active skill ${activeSkill.name}`}
                    >
                      <X size={11} aria-hidden="true" />
                    </button>
                  )}
                </div>

                <SkillPickerPopover
                  isOpen={isSkillPickerOpen}
                  anchorRef={skillButtonRef}
                  onClose={() => setIsSkillPickerOpen(false)}
                  customSkills={customSkills}
                  activeSkillId={activeSkillId}
                  isLoadingSkills={isLoadingSkills}
                  onSelectSkill={(skillId) => {
                    if (onSelectSkill) onSelectSkill(skillId);
                  }}
                  onOpenSkillsManager={() => {
                    setIsSkillPickerOpen(false);
                    if (onOpenSkills) onOpenSkills();
                  }}
                />
              </div>

              <Tooltip content={isThinking ? 'Disable thinking mode' : 'Enable thinking mode'} side="top">
                <button
                  type="button"
                  onClick={handleToggleThink}
                  className={clsx(
                    'flex items-center justify-center gap-1.5 w-11 sm:w-auto sm:px-2.5 lg:min-w-[36px] h-11 lg:h-8 rounded-full text-[13px] font-medium transition-colors whitespace-nowrap',
                    isThinking
                      ? 'bg-primary/15 text-accent-ink'
                      : 'text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-white/10 hover:text-zinc-800 dark:hover:text-zinc-200'
                  )}
                  aria-pressed={isThinking}
                  aria-label="Toggle thinking mode"
                >
                  <Brain size={15} strokeWidth={1.75} aria-hidden="true" />
                  <span className="hidden sm:inline">Think</span>
                </button>
              </Tooltip>

              <Tooltip content="Voice Mode" side="top">
                <button
                  type="button"
                  onClick={() => onSetMode(AppMode.LIVE)}
                  className="w-11 h-11 lg:w-8 lg:h-8 flex items-center justify-center rounded-full text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-white/10 hover:text-zinc-900 dark:hover:text-white transition-colors"
                  aria-label="Start voice mode"
                >
                  <Mic size={17} strokeWidth={1.75} />
                </button>
              </Tooltip>

              {isLoading ? (
                <Tooltip content="Stop Generation" side="top">
                  <button
                    type="button"
                    onClick={handleStop}
                    className="w-11 h-11 lg:w-9 lg:h-9 flex items-center justify-center rounded-full bg-zinc-900 dark:bg-[#f3f4f7] text-white dark:text-[#020202] transition-all duration-200 hover:scale-105 active:scale-95"
                    aria-label="Stop generation"
                  >
                    <Square size={12} fill="currentColor" />
                  </button>
                </Tooltip>
              ) : (
                <Tooltip content={canSend ? 'Send Message' : 'Type to Send'} side="top">
                  <button
                    type="button"
                    onClick={handleSend}
                    disabled={!canSend}
                    aria-label="Send message"
                    className={clsx(
                      'w-11 h-11 lg:w-9 lg:h-9 flex items-center justify-center rounded-full transition-all duration-200',
                      canSend
                        ? 'bg-accent-gradient hover:opacity-90 hover:scale-105 active:scale-95 shadow-sm'
                        : 'bg-primary/30 dark:bg-accent/25 text-white/90 dark:text-zinc-300/70 cursor-not-allowed'
                    )}
                  >
                    <ArrowUp size={18} strokeWidth={2.25} />
                  </button>
                </Tooltip>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
};

export default memo(InputArea);