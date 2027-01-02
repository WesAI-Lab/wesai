import React, { useRef, useEffect, useMemo } from 'react';
import clsx from 'clsx';
import {
  MessageSquare,
  Brain,
  Globe,
  Image as ImageIcon,
  Video,
  Zap,
  Mic,
  Sparkles,
  LayoutTemplate,
  Scale,
  RotateCcw,
  FolderKanban,
  Clock,
  History,
  Wand2,
  Power,
  FileSpreadsheet,
  HelpCircle,
  BookmarkCheck,
} from 'lucide-react';
import { AppMode, Skill } from '../types';
import { BLANK_SANDBOX_PRESETS, type BlankSandboxPreset } from '../utils/sandboxModeUtils';
import { getSandboxPresetVisual } from './NewArtifactMenu';

export interface SlashCommand {
  id: string;
  name: string;
  description: string;
  category: 'mode' | 'skill' | 'tool';
  icon: React.ElementType;
  shortcut?: string;
  execute: () => void;
}

export interface BuildSlashCommandsParams {
  onSetMode: (mode: AppMode) => void;
  onSelectSkill: (skill: Skill) => void;
  onSelectAutoSkill?: () => void;
  aiEnabled?: boolean;
  onToggleAiEnabled?: () => void;
  onOpenSandboxBlank?: (preset?: BlankSandboxPreset) => void;
  onOpenTemplates?: () => void;
  onOpenDecisions?: () => void;
  onOpenSkills?: () => void;
  onOpenProjects?: () => void;
  onOpenTasks?: () => void;
  onToggleRecall?: () => void;
  workspaceRecallEnabled?: boolean;
  onClearThread?: () => void;
  onInsertTemplate?: (template: string) => void;
  customSkills: Skill[];
  builtInSkills: Skill[];
}

export function buildSlashCommands({
  onSetMode,
  onSelectSkill,
  onSelectAutoSkill,
  aiEnabled = true,
  onToggleAiEnabled,
  onOpenSandboxBlank,
  onOpenTemplates,
  onOpenDecisions,
  onOpenSkills,
  onOpenProjects,
  onOpenTasks,
  onToggleRecall,
  workspaceRecallEnabled = true,
  onClearThread,
  onInsertTemplate,
  customSkills,
  builtInSkills,
}: BuildSlashCommandsParams): SlashCommand[] {
  const list: SlashCommand[] = [
    {
      id: 'mode-chat',
      name: '/chat',
      description: 'Generalist conversation and multimodal reasoning',
      category: 'mode',
      icon: MessageSquare,
      shortcut: 'Alt+1',
      execute: () => onSetMode(AppMode.CHAT),
    },
    {
      id: 'mode-thinking',
      name: '/think',
      description: 'Deep reasoning model for math, logic, and code',
      category: 'mode',
      icon: Brain,
      shortcut: 'Alt+4',
      execute: () => onSetMode(AppMode.THINKING),
    },
    {
      id: 'mode-search',
      name: '/search',
      description: 'Ground answers with live web search results',
      category: 'mode',
      icon: Globe,
      shortcut: 'Alt+2',
      execute: () => onSetMode(AppMode.SEARCH),
    },
    {
      id: 'mode-image',
      name: '/image',
      description: 'Generate high-fidelity illustrations and visuals',
      category: 'mode',
      icon: ImageIcon,
      shortcut: 'Alt+3',
      execute: () => onSetMode(AppMode.IMAGE),
    },
    {
      id: 'mode-video',
      name: '/video',
      description: 'Generate short video visuals via Imagen',
      category: 'mode',
      icon: Video,
      execute: () => onSetMode(AppMode.VIDEO),
    },
    {
      id: 'mode-fast',
      name: '/fast',
      description: 'Ultra-low latency model for quick questions',
      category: 'mode',
      icon: Zap,
      shortcut: 'Alt+5',
      execute: () => onSetMode(AppMode.FAST),
    },
    {
      id: 'mode-live',
      name: '/voice',
      description: 'Real-time bidirectional speech conversation',
      category: 'mode',
      icon: Mic,
      shortcut: 'Alt+6',
      execute: () => onSetMode(AppMode.LIVE),
    },
  ];

  if (onToggleAiEnabled) {
    list.push({
      id: 'tool-sandbox-toggle',
      name: aiEnabled ? '/sandbox' : '/ai',
      description: aiEnabled
        ? 'Pause AI loading and edit files/artifacts offline in Sandbox mode'
        : 'Turn AI back on so messages chat with WesAI',
      category: 'tool',
      icon: Power,
      execute: onToggleAiEnabled,
    });
  }

  if (onOpenSandboxBlank) {
    for (const option of BLANK_SANDBOX_PRESETS) {
      const { Icon } = getSandboxPresetVisual(option.id);
      list.push({
        id: `tool-sandbox-new-${option.id}`,
        name: option.slashCommand,
        description: `New ${option.label} (${option.extension}) — ${option.description}`,
        category: 'tool',
        icon: Icon,
        execute: () => onOpenSandboxBlank(option.id),
      });
    }
    list.push({
      id: 'tool-sandbox-sheet',
      name: '/sheet',
      description: 'Open a blank editable CSV spreadsheet in the Sandbox editor',
      category: 'tool',
      icon: FileSpreadsheet,
      execute: () => onOpenSandboxBlank('csv'),
    });
  }

  if (onOpenProjects) {
    list.push({
      id: 'tool-projects',
      name: '/projects',
      description: 'Open Projects workspace for shared instructions & grouped chats',
      category: 'tool',
      icon: FolderKanban,
      execute: onOpenProjects,
    });
  }

  if (onOpenTasks) {
    list.push({
      id: 'tool-tasks',
      name: '/tasks',
      description: 'Schedule or inspect background long-running generation tasks',
      category: 'tool',
      icon: Clock,
      execute: onOpenTasks,
    });
  }

  if (onToggleRecall) {
    list.push({
      id: 'tool-recall',
      name: '/recall',
      description: workspaceRecallEnabled
        ? 'Cross-chat workspace recall is ON — click to pause'
        : 'Cross-chat workspace recall is OFF — click to enable',
      category: 'tool',
      icon: History,
      execute: onToggleRecall,
    });
  }

  if (onOpenSkills) {
    list.push({
      id: 'tool-skills',
      name: '/skills',
      description: 'Open WesAI Skills Studio to manage & customize skills',
      category: 'tool',
      icon: Sparkles,
      execute: onOpenSkills,
    });
  }

  if (onOpenTemplates) {
    list.push({
      id: 'tool-templates',
      name: '/templates',
      description: 'Browse ready-to-run HTML tools & dashboard templates',
      category: 'tool',
      icon: LayoutTemplate,
      execute: onOpenTemplates,
    });
  }

  if (onOpenDecisions) {
    list.push({
      id: 'tool-decisions',
      name: '/decide',
      description: 'Sort, classify, score, and evaluate options via rubric',
      category: 'tool',
      icon: Scale,
      execute: onOpenDecisions,
    });
  }

  if (onClearThread) {
    list.push({
      id: 'tool-clear',
      name: '/clear',
      description: 'Reset thread context and start fresh greeting',
      category: 'tool',
      icon: RotateCcw,
      execute: onClearThread,
    });
  }

  if (onSelectAutoSkill) {
    list.push({
      id: 'skill-auto',
      name: '/auto',
      description: 'Auto-pick the best WesAI skill per message turn',
      category: 'skill',
      icon: Wand2,
      execute: onSelectAutoSkill,
    });
  }

  if (onInsertTemplate) {
    list.push({
      id: 'template-grill',
      name: '/grill',
      description: 'Grill me with A–D options before writing code',
      category: 'tool',
      icon: HelpCircle,
      execute: () =>
        onInsertTemplate(
          [
            'Grill me before writing any code on this feature/bugfix.',
            'Ask me 4 short, high-signal questions grounded in this conversation and repo.',
            'Format each question with 2-4 labeled options (A, B, C, D), mark your pick with (Recommended) (vary the recommended letter across options), and wait for my reply (e.g. 1A 2B 3C) before writing any code.',
            'Goal / context: ',
          ].join('\n')
        ),
    });
    list.push({
      id: 'template-grillmem',
      name: '/grillmem',
      description: 'Grill me with options before saving a rule to memory',
      category: 'tool',
      icon: BookmarkCheck,
      execute: () =>
        onInsertTemplate(
          [
            'Grill me before saving this rule/preference/workflow.',
            'Ask me 3-4 short, high-signal questions grounded in what you already remember.',
            'Format each question with 2-4 labeled options (A, B, C, D), mark your pick with (Recommended) (vary the recommended letter across options), and wait for my reply (e.g. 1A 2B 3C) before saving anything.',
            'Save candidate: ',
          ].join('\n')
        ),
    });
  }

  for (const skill of customSkills) {
    list.push({
      id: `skill-${skill.id}`,
      name: `/${skill.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      description: skill.description || `Custom skill: ${skill.category}`,
      category: 'skill',
      icon: Sparkles,
      execute: () => onSelectSkill(skill),
    });
  }

  for (const skill of builtInSkills) {
    list.push({
      id: `template-${skill.id}`,
      name: `/${skill.id}`,
      description: skill.description,
      category: 'skill',
      icon: Sparkles,
      execute: () => onSelectSkill(skill),
    });
  }

  return list;
}

export function filterSlashCommands(commands: SlashCommand[], query: string): SlashCommand[] {
  const cleanQuery = query.toLowerCase().replace(/^\//, '').trim();
  if (!cleanQuery) return commands;
  return commands.filter((cmd) => {
    const matchName = cmd.name.toLowerCase().includes(cleanQuery);
    const matchDesc = cmd.description.toLowerCase().includes(cleanQuery);
    return matchName || matchDesc;
  });
}

interface SlashCommandMenuProps {
  isOpen: boolean;
  query: string;
  onClose: () => void;
  onSetMode: (mode: AppMode) => void;
  onSelectSkill: (skill: Skill) => void;
  onSelectAutoSkill?: () => void;
  aiEnabled?: boolean;
  onToggleAiEnabled?: () => void;
  onOpenSandboxBlank?: (preset?: BlankSandboxPreset) => void;
  onOpenTemplates?: () => void;
  onOpenDecisions?: () => void;
  onOpenSkills?: () => void;
  onOpenProjects?: () => void;
  onOpenTasks?: () => void;
  onToggleRecall?: () => void;
  workspaceRecallEnabled?: boolean;
  onClearThread?: () => void;
  onInsertTemplate?: (template: string) => void;
  customSkills: Skill[];
  builtInSkills: Skill[];
  anchorRef?: React.RefObject<HTMLElement | null>;
  selectedIndex: number;
  onSelectIndex: (index: number) => void;
}

export const SlashCommandMenu: React.FC<SlashCommandMenuProps> = ({
  isOpen,
  query,
  onClose,
  onSetMode,
  onSelectSkill,
  onSelectAutoSkill,
  aiEnabled = true,
  onToggleAiEnabled,
  onOpenSandboxBlank,
  onOpenTemplates,
  onOpenDecisions,
  onOpenSkills,
  onOpenProjects,
  onOpenTasks,
  onToggleRecall,
  workspaceRecallEnabled = true,
  onClearThread,
  onInsertTemplate,
  customSkills,
  builtInSkills,
  selectedIndex,
  onSelectIndex,
}) => {
  const listRef = useRef<HTMLDivElement>(null);

  const commands = useMemo<SlashCommand[]>(
    () =>
      buildSlashCommands({
        onSetMode,
        onSelectSkill,
        onSelectAutoSkill,
        aiEnabled,
        onToggleAiEnabled,
        onOpenSandboxBlank,
        onOpenTemplates,
        onOpenDecisions,
        onOpenSkills,
        onOpenProjects,
        onOpenTasks,
        onToggleRecall,
        workspaceRecallEnabled,
        onClearThread,
        onInsertTemplate,
        customSkills,
        builtInSkills,
      }),
    [
      onSetMode,
      onSelectSkill,
      onSelectAutoSkill,
      aiEnabled,
      onToggleAiEnabled,
      onOpenSandboxBlank,
      onOpenTemplates,
      onOpenDecisions,
      onOpenSkills,
      onOpenProjects,
      onOpenTasks,
      onToggleRecall,
      workspaceRecallEnabled,
      onClearThread,
      onInsertTemplate,
      customSkills,
      builtInSkills,
    ]
  );

  const filteredCommands = useMemo(
    () => filterSlashCommands(commands, query),
    [commands, query]
  );

  // Keep selected index within bounds
  useEffect(() => {
    if (selectedIndex >= filteredCommands.length) {
      onSelectIndex(Math.max(0, filteredCommands.length - 1));
    }
  }, [filteredCommands.length, selectedIndex, onSelectIndex]);

  // Scroll active item into view
  useEffect(() => {
    if (!isOpen || !listRef.current) return;
    const activeEl = listRef.current.querySelector<HTMLElement>('[data-active="true"]');
    if (activeEl) {
      activeEl.scrollIntoView({ block: 'nearest' });
    }
  }, [isOpen, selectedIndex]);

  // Dismiss on outside click or Escape even if textarea is not focused
  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (listRef.current?.contains(target)) return;
      if (target instanceof HTMLElement && target.id === 'wesai-message-input') return;
      onClose();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen || filteredCommands.length === 0) return null;

  return (
    <div
      role="listbox"
      aria-label="Slash commands"
      className="absolute bottom-full left-0 right-0 mb-2 z-50 max-h-[min(18rem,calc(100dvh-10rem))] overflow-y-auto overscroll-contain rounded-2xl border border-zinc-200 bg-white p-1.5 shadow-2xl dark:border-white/10 dark:bg-[#111114] custom-scrollbar animate-in fade-in slide-in-from-bottom-2 duration-150"
      ref={listRef}
    >
      <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400 flex items-center justify-between">
        <span>Commands ({filteredCommands.length})</span>
        <span className="text-[9px] font-normal lowercase tracking-normal">↑↓ to navigate · Enter · Esc</span>
      </div>

      <div className="space-y-0.5 mt-1">
        {filteredCommands.map((cmd, index) => {
          const isSelected = index === selectedIndex;
          const Icon = cmd.icon;
          return (
            <div
              key={cmd.id}
              role="option"
              aria-selected={isSelected}
              data-active={isSelected ? 'true' : 'false'}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                cmd.execute();
                onClose();
              }}
              onMouseEnter={() => onSelectIndex(index)}
              className={clsx(
                'flex items-center justify-between gap-3 px-3 py-2 rounded-xl text-xs cursor-pointer transition-colors select-none',
                isSelected
                  ? 'bg-zinc-100 dark:bg-white/10 text-zinc-900 dark:text-white font-medium'
                  : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-white/5'
              )}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={clsx(
                    'p-1.5 rounded-lg shrink-0',
                    cmd.category === 'mode'
                      ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400'
                      : cmd.category === 'skill'
                      ? 'bg-primary/10 text-accent-ink'
                      : 'bg-purple-500/10 text-purple-600 dark:text-purple-400'
                  )}
                >
                  <Icon size={14} />
                </div>
                <div className="min-w-0">
                  <div className="font-semibold text-zinc-900 dark:text-white flex items-center gap-1.5">
                    <span>{cmd.name}</span>
                    <span className="text-[10px] font-normal uppercase px-1 rounded bg-black/5 dark:bg-white/5 text-zinc-400">
                      {cmd.category}
                    </span>
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                    {cmd.description}
                  </div>
                </div>
              </div>

              {cmd.shortcut && (
                <kbd className="hidden sm:inline-block font-mono text-[10px] text-zinc-400 dark:text-zinc-500 shrink-0 px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-white/5">
                  {cmd.shortcut}
                </kbd>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default SlashCommandMenu;
