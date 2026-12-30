import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import clsx from 'clsx';
import {
  Search,
  X,
  MessageSquare,
  Brain,
  ArrowRight,
  Pin,
  Archive,
  Hash,
  FolderOpen,
  Folder,
  LayoutTemplate,
  Sparkles,
  Plus,
  Settings,
  Sun,
  Moon,
  Scale,
  Wrench,
  CalendarClock,
  ShieldCheck,
  Terminal,
  Wand2,
  FileText,
  FileJson,
  Code2,
} from 'lucide-react';
import { navigateToLocalPath } from '../utils/redirectUtils';
import { Project, Session, Skill } from '../types';
import { SKILL_CATEGORY_LABELS, SKILL_TEMPLATES } from '../data/skills';
import { getCachedMemories, MEMORIES_CHANGE_EVENT } from '../services/memoryService';
import {
  getCachedPublicTemplates,
  getCachedUserTemplates,
  getTemplateCategoryLabel,
  type ExtendedTemplateCategory,
  type TemplateArtifactKind,
  type TemplateVisibility,
  type UserTemplateRecord,
} from '../services/templateService';
import { ARTIFACT_TEMPLATES } from '../data/artifactTemplates';
import {
  extractArtifactsFromSessions,
  type LibraryArtifactItem,
} from '../utils/artifactExtractor';
import { normalizeSessionTags, normalizeTag } from '../utils/sessionUtils';
import {
  collectSearchTags,
  filterAndRankMemories,
  filterQuickActions,
  getGlobalSearchSnippet,
  getVisibleTagEntries,
  parseCommandPaletteQuery,
  parseGlobalSearchQuery,
  rankAndFilterArtifacts,
  rankAndFilterProjects,
  rankAndFilterSessions,
  rankAndFilterSkills,
  rankAndFilterTemplates,
  type CommandActionEntry,
  type RankedSessionMatch,
  type TagSearchEntry,
} from '../utils/globalSearchUtils';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { HOVER_TOKENS } from './HoverActions';

export type CommandPaletteView =
  | 'chat'
  | 'library'
  | 'projects'
  | 'tasks'
  | 'templates'
  | 'decisions'
  | 'memory'
  | 'skills'
  | 'admin';

export interface PaletteTemplatePayload {
  id: string;
  title: string;
  category: ExtendedTemplateCategory;
  categoryLabel: string;
  fileName: string;
  summary: string;
  followUpHint: string;
  kind: TemplateArtifactKind;
  language: string;
  content: string;
  source: 'builtin' | 'mine' | 'community';
  visibility?: TemplateVisibility;
  isOwnedByCurrentUser?: boolean;
  userTemplateRecord?: UserTemplateRecord;
  updatedAt?: number;
}

interface QuickActionItem extends CommandActionEntry {
  icon: React.ElementType;
  shortcut?: string;
  run: () => void;
}

interface GlobalSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  sessions: Session[];
  projects?: Project[];
  customSkills?: Skill[];
  hasActiveMessages?: boolean;
  isAdmin?: boolean;
  theme?: 'light' | 'dark';
  onSelectSession: (sessionId: string) => void;
  onOpenMemory?: () => void;
  onNavigateView?: (view: CommandPaletteView) => void;
  onNewSession?: () => void;
  onOpenArtifact?: (item: LibraryArtifactItem) => void;
  onLoadTemplate?: (template: PaletteTemplatePayload) => void;
  onSelectSkill?: (skill: Skill) => void;
  onUseAutoSkillInChat?: () => void;
  onStartChatInProject?: (projectId: string) => void;
  onOpenProject?: (projectId: string) => void;
  onExportActiveSession?: (format: 'md' | 'json') => void;
  onToggleTheme?: () => void;
  onOpenSettings?: () => void;
  userId?: string;
}

type FilterType =
  | 'all'
  | 'actions'
  | 'sessions'
  | 'artifacts'
  | 'templates'
  | 'skills'
  | 'projects'
  | 'memories';

type SearchResultItem =
  | { kind: 'action'; id: string; action: QuickActionItem }
  | { kind: 'tag'; id: string; tag: string }
  | { kind: 'session'; id: string; session: Session }
  | { kind: 'artifact'; id: string; artifact: LibraryArtifactItem }
  | { kind: 'template'; id: string; template: PaletteTemplatePayload }
  | { kind: 'skill'; id: string; skill: Skill; isCustom: boolean }
  | { kind: 'project'; id: string; project: Project }
  | { kind: 'memory'; id: string; content: string; source: string; tag: string };

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({
  isOpen,
  onClose,
  sessions,
  projects = [],
  customSkills = [],
  hasActiveMessages = false,
  isAdmin = false,
  theme = 'dark',
  onSelectSession,
  onOpenMemory,
  onNavigateView,
  onNewSession,
  onOpenArtifact,
  onLoadTemplate,
  onSelectSkill,
  onUseAutoSkillInChat,
  onStartChatInProject,
  onOpenProject,
  onExportActiveSession,
  onToggleTheme,
  onOpenSettings,
  userId,
}) => {
  const [mounted, setMounted] = useState(false);
  const [query, setQuery] = useState('');
  const [filterType, setFilterType] = useState<FilterType>('all');
  const [activeTagFilter, setActiveTagFilter] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Array<HTMLElement | null>>([]);

  useEffect(() => {
    setMounted(true);
    return () => setMounted(false);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      setQuery('');
      setFilterType('all');
      setActiveTagFilter(null);
      setActiveIndex(0);
    }
  }, [isOpen]);

  useDialogFocus(isOpen, dialogRef, onClose, inputRef);

  const [memoryVersion, setMemoryVersion] = useState(0);

  useEffect(() => {
    const handleChange = () => setMemoryVersion((v) => v + 1);
    window.addEventListener(MEMORIES_CHANGE_EVENT, handleChange);
    return () => window.removeEventListener(MEMORIES_CHANGE_EVENT, handleChange);
  }, []);

  const memories = useMemo(() => {
    if (!isOpen) return [];
    return getCachedMemories(userId);
  }, [isOpen, userId, memoryVersion]);

  const allArtifacts = useMemo(() => {
    if (!isOpen) return [];
    return extractArtifactsFromSessions(sessions);
  }, [isOpen, sessions]);

  const allTemplates = useMemo<PaletteTemplatePayload[]>(() => {
    if (!isOpen) return [];
    const builtIn: PaletteTemplatePayload[] = ARTIFACT_TEMPLATES.map((tpl) => ({
      id: tpl.id,
      title: tpl.title,
      category: tpl.category,
      categoryLabel: tpl.categoryLabel,
      fileName: tpl.fileName,
      summary: tpl.summary,
      followUpHint: tpl.followUpHint,
      kind: tpl.kind || 'html',
      language: tpl.language || (tpl.kind === 'code' ? 'json' : 'html'),
      content: tpl.html,
      source: 'builtin',
    }));

    const mine: PaletteTemplatePayload[] = getCachedUserTemplates(userId).map((rec) => ({
      id: rec.id,
      title: rec.title,
      category: rec.category,
      categoryLabel: getTemplateCategoryLabel(rec.category),
      fileName: rec.fileName,
      summary: rec.summary,
      followUpHint: rec.followUpHint,
      kind: rec.kind,
      language: rec.language,
      content: rec.content,
      source: 'mine',
      visibility: rec.visibility,
      isOwnedByCurrentUser: true,
      userTemplateRecord: rec,
      updatedAt: rec.updatedAt,
    }));

    const communityIds = new Set(mine.map((m) => m.userTemplateRecord?.publicTemplateId).filter(Boolean));
    const community: PaletteTemplatePayload[] = getCachedPublicTemplates()
      .filter((pub) => pub.ownerId !== userId && !communityIds.has(pub.id))
      .map((pub) => ({
        id: pub.id,
        title: pub.title,
        category: pub.category,
        categoryLabel: getTemplateCategoryLabel(pub.category),
        fileName: pub.fileName,
        summary: pub.summary,
        followUpHint: pub.followUpHint,
        kind: pub.kind,
        language: pub.language,
        content: pub.content,
        source: 'community',
        updatedAt: pub.updatedAt,
      }));

    return [...mine, ...builtIn, ...community];
  }, [isOpen, userId]);

  const allSkillEntries = useMemo(() => {
    if (!isOpen) return [];
    const customIds = new Set(customSkills.map((s) => s.id));
    return [
      ...customSkills.map((skill) => ({
        id: skill.id,
        name: skill.name,
        description: skill.description,
        category: skill.category,
        instructions: skill.instructions,
        recommendedMode: skill.recommendedMode,
        skill,
        isCustom: true,
      })),
      ...SKILL_TEMPLATES.filter((s) => !customIds.has(s.id)).map((skill) => ({
        id: skill.id,
        name: skill.name,
        description: skill.description,
        category: skill.category,
        instructions: skill.instructions,
        recommendedMode: skill.recommendedMode,
        skill,
        isCustom: false,
      })),
    ];
  }, [isOpen, customSkills]);

  const quickActions = useMemo<QuickActionItem[]>(() => {
    const actions: QuickActionItem[] = [];
    if (onNewSession) {
      actions.push({
        id: 'new-chat',
        label: 'New Chat',
        description: 'Start a fresh conversation thread',
        keywords: ['create', 'thread', 'conversation', 'reset'],
        icon: Plus,
        run: onNewSession,
      });
    }
    if (onUseAutoSkillInChat) {
      actions.push({
        id: 'auto-skill',
        label: 'Enable Auto Skill Picking',
        description: 'Let WesAI choose the best skill per message in the active chat',
        keywords: ['auto', 'skill', 'routing', 'pick', 'intelligent'],
        icon: Wand2,
        run: onUseAutoSkillInChat,
      });
    }
    if (hasActiveMessages && onExportActiveSession) {
      actions.push(
        {
          id: 'export-chat-md',
          label: 'Export Active Chat as Markdown',
          description: 'Download the current conversation as a .md transcript',
          keywords: ['export', 'markdown', 'download', 'save', 'transcript'],
          icon: FileText,
          run: () => onExportActiveSession('md'),
        },
        {
          id: 'export-chat-json',
          label: 'Export Active Chat as JSON',
          description: 'Download structured messages and metadata as .json',
          keywords: ['export', 'json', 'download', 'backup'],
          icon: FileJson,
          run: () => onExportActiveSession('json'),
        }
      );
    }
    if (onNavigateView) {
      actions.push(
        {
          id: 'go-artifacts',
          label: 'Go to Artifacts Library',
          description: 'Browse outputs, favorites, insights, and shared links',
          keywords: ['library', 'artifacts', 'html', 'docs', 'shared', 'links'],
          icon: FolderOpen,
          run: () => onNavigateView('library'),
        },
        {
          id: 'go-templates',
          label: 'Go to Templates',
          description: 'Preview, edit, fork, and load reusable templates',
          keywords: ['templates', 'starter', 'reuse', 'fork'],
          icon: LayoutTemplate,
          run: () => onNavigateView('templates'),
        },
        {
          id: 'go-projects',
          label: 'Go to Projects',
          description: 'Organize threads, instructions, and context folders',
          keywords: ['projects', 'folders', 'context', 'workspace'],
          icon: Folder,
          run: () => onNavigateView('projects'),
        },
        {
          id: 'go-decisions',
          label: 'Go to Sort & Decide',
          description: 'Score, rank, and evaluate options with rubrics',
          keywords: ['decisions', 'score', 'rank', 'evaluate', 'rubric'],
          icon: Scale,
          run: () => onNavigateView('decisions'),
        },
        {
          id: 'go-memory',
          label: 'Go to Memory',
          description: 'Review saved context and personal intelligence',
          keywords: ['memory', 'memories', 'context', 'preferences'],
          icon: Brain,
          run: () => onNavigateView('memory'),
        },
        {
          id: 'go-skills',
          label: 'Go to Skills',
          description: 'Configure custom instructions and reusable skills',
          keywords: ['skills', 'prompts', 'instructions', 'tools'],
          icon: Wrench,
          run: () => onNavigateView('skills'),
        },
        {
          id: 'go-tasks',
          label: 'Go to Scheduled Tasks',
          description: 'Manage background and recurring tasks',
          keywords: ['tasks', 'schedule', 'background', 'jobs'],
          icon: CalendarClock,
          run: () => onNavigateView('tasks'),
        }
      );
      if (isAdmin) {
        actions.push({
          id: 'go-admin',
          label: 'Go to Admin & Quotas',
          description: 'Inspect usage metrics, quota probes, and alerts',
          keywords: ['admin', 'quotas', 'metrics', 'telemetry', 'alerts'],
          icon: ShieldCheck,
          run: () => onNavigateView('admin'),
        });
      }
    }
    if (onToggleTheme) {
      actions.push({
        id: 'toggle-theme',
        label: theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode',
        description: 'Toggle workspace appearance theme',
        keywords: ['theme', 'dark', 'light', 'appearance', 'color'],
        icon: theme === 'dark' ? Sun : Moon,
        run: onToggleTheme,
      });
    }
    if (onOpenSettings) {
      actions.push({
        id: 'open-settings',
        label: 'Open Settings',
        description: 'Account, avatar, tour, and workspace preferences',
        keywords: ['settings', 'preferences', 'account', 'profile'],
        icon: Settings,
        run: onOpenSettings,
      });
    }
    actions.push({
      id: 'open-vscode-extension',
      label: 'Download VS Code Extension',
      description: 'Open /vscode-extention to download and connect WesAI for VS Code',
      keywords: ['vscode', 'extension', 'ide', 'download', 'editor', 'zip', 'vsix'],
      icon: Code2,
      run: () => navigateToLocalPath('/vscode-extention'),
    });
    return actions;
  }, [
    hasActiveMessages,
    isAdmin,
    onExportActiveSession,
    onNavigateView,
    onNewSession,
    onOpenSettings,
    onToggleTheme,
    onUseAutoSkillInChat,
    theme,
  ]);

  const paletteQuery = useMemo(() => parseCommandPaletteQuery(query), [query]);
  const parsedQuery = useMemo(
    () => parseGlobalSearchQuery(paletteQuery.searchQuery),
    [paletteQuery.searchQuery]
  );

  const effectiveFilter: FilterType = paletteQuery.isCommandMode ? 'actions' : filterType;
  const allTags = useMemo(() => collectSearchTags(sessions, memories), [sessions, memories]);

  const results = useMemo(() => {
    const matchedActions =
      effectiveFilter === 'all' || effectiveFilter === 'actions'
        ? filterQuickActions(quickActions, paletteQuery.commandText)
        : [];

    const rankedSessions: RankedSessionMatch[] = rankAndFilterSessions({
      sessions,
      parsedQuery,
      activeTagFilter,
    });

    const rankedMemories = filterAndRankMemories({
      memories,
      parsedQuery,
      activeTagFilter,
    });

    const rankedArtifacts = activeTagFilter
      ? []
      : rankAndFilterArtifacts(allArtifacts, parsedQuery);

    const rankedTemplates = activeTagFilter
      ? []
      : rankAndFilterTemplates(allTemplates, parsedQuery);

    const rankedSkills = activeTagFilter
      ? []
      : rankAndFilterSkills(allSkillEntries, parsedQuery);

    const rankedProjects = rankAndFilterProjects(projects, parsedQuery);

    const visibleTags: TagSearchEntry[] =
      effectiveFilter !== 'all' && effectiveFilter !== 'sessions'
        ? []
        : getVisibleTagEntries({
            allTags,
            matchedSessions: rankedSessions,
            parsedQuery,
            activeTagFilter,
            limit: 10,
          });

    const showActionsInAll =
      effectiveFilter === 'actions'
        ? matchedActions
        : !activeTagFilter && !parsedQuery.hasBareHash && parsedQuery.tagTokens.length === 0
          ? matchedActions.slice(0, parsedQuery.raw ? 5 : 6)
          : [];

    return {
      actions: showActionsInAll,
      totalMatchedActions: filterQuickActions(quickActions, paletteQuery.commandText).length,
      tags: visibleTags,
      sessions: (effectiveFilter === 'all' || effectiveFilter === 'sessions' ? rankedSessions : []).slice(
        0,
        effectiveFilter === 'sessions' ? 20 : 8
      ),
      artifacts: (effectiveFilter === 'all' || effectiveFilter === 'artifacts' ? rankedArtifacts : []).slice(
        0,
        effectiveFilter === 'artifacts' ? 20 : parsedQuery.raw ? 6 : 4
      ),
      templates: (effectiveFilter === 'all' || effectiveFilter === 'templates' ? rankedTemplates : []).slice(
        0,
        effectiveFilter === 'templates' ? 20 : parsedQuery.raw ? 5 : 3
      ),
      skills: (effectiveFilter === 'all' || effectiveFilter === 'skills' ? rankedSkills : []).slice(
        0,
        effectiveFilter === 'skills' ? 20 : parsedQuery.raw ? 5 : 4
      ),
      projects: (effectiveFilter === 'all' || effectiveFilter === 'projects' ? rankedProjects : []).slice(
        0,
        effectiveFilter === 'projects' ? 20 : 4
      ),
      memories: (effectiveFilter === 'all' || effectiveFilter === 'memories' ? rankedMemories : []).slice(
        0,
        effectiveFilter === 'memories' ? 20 : parsedQuery.raw ? 6 : 4
      ),
      totalMatchedSessions: rankedSessions.length,
      totalMatchedArtifacts: rankedArtifacts.length,
      totalMatchedTemplates: rankedTemplates.length,
      totalMatchedSkills: rankedSkills.length,
      totalMatchedProjects: rankedProjects.length,
      totalMatchedMemories: rankedMemories.length,
    };
  }, [
    effectiveFilter,
    quickActions,
    paletteQuery.commandText,
    sessions,
    parsedQuery,
    activeTagFilter,
    memories,
    allArtifacts,
    allTemplates,
    allSkillEntries,
    projects,
    allTags,
  ]);

  const flatItems = useMemo<SearchResultItem[]>(() => {
    const items: SearchResultItem[] = [];
    results.actions.forEach((action) => {
      items.push({ kind: 'action', id: `action-${action.id}`, action });
    });
    results.tags.forEach((entry) => {
      items.push({ kind: 'tag', id: `tag-${entry.tag}`, tag: entry.tag });
    });
    results.sessions.forEach((match) => {
      items.push({ kind: 'session', id: `session-${match.session.id}`, session: match.session });
    });
    results.artifacts.forEach((artifact) => {
      items.push({ kind: 'artifact', id: `artifact-${artifact.id}`, artifact });
    });
    results.templates.forEach((template) => {
      items.push({ kind: 'template', id: `template-${template.id}`, template });
    });
    results.skills.forEach((entry) => {
      items.push({ kind: 'skill', id: `skill-${entry.id}`, skill: entry.skill, isCustom: entry.isCustom });
    });
    results.projects.forEach((project) => {
      items.push({ kind: 'project', id: `project-${project.id}`, project });
    });
    results.memories.forEach((mem) => {
      items.push({
        kind: 'memory',
        id: `memory-${mem.id}`,
        content: mem.content,
        source: mem.source,
        tag: mem.tag,
      });
    });
    return items;
  }, [results]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, filterType, activeTagFilter, isOpen]);

  useEffect(() => {
    if (!isOpen || flatItems.length === 0) return;
    itemRefs.current[activeIndex]?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, flatItems.length, isOpen]);

  const applyTagFilter = useCallback(
    (rawTag: string) => {
      const clean = normalizeTag(rawTag);
      if (!clean) return;
      setActiveTagFilter(clean);
      const strippedTokens = query
        .trim()
        .split(/\s+/)
        .filter((token) => {
          if (!token) return false;
          if (token.startsWith('#')) {
            const norm = normalizeTag(token);
            return norm.length > 0 && norm !== clean && !clean.startsWith(norm);
          }
          return normalizeTag(token) !== clean;
        });
      setQuery(strippedTokens.join(' '));
      if (filterType !== 'all' && filterType !== 'sessions' && filterType !== 'projects') {
        setFilterType('all');
      }
      setActiveIndex(0);
      inputRef.current?.focus();
    },
    [query, filterType]
  );

  const clearFilters = useCallback(() => {
    setQuery('');
    setActiveTagFilter(null);
    setFilterType('all');
    setActiveIndex(0);
    inputRef.current?.focus();
  }, []);

  const activateItem = useCallback(
    (item: SearchResultItem) => {
      if (item.kind === 'tag') {
        applyTagFilter(item.tag);
        return;
      }
      if (item.kind === 'action') {
        item.action.run();
      } else if (item.kind === 'session') {
        onSelectSession(item.session.id);
      } else if (item.kind === 'artifact') {
        if (onOpenArtifact) {
          onOpenArtifact(item.artifact);
        } else {
          onNavigateView?.('library');
        }
      } else if (item.kind === 'template') {
        if (onLoadTemplate) {
          onLoadTemplate(item.template);
        } else {
          onNavigateView?.('templates');
        }
      } else if (item.kind === 'skill') {
        if (onSelectSkill) {
          onSelectSkill(item.skill);
        } else {
          onNavigateView?.('skills');
        }
      } else if (item.kind === 'project') {
        if (onStartChatInProject) {
          onStartChatInProject(item.project.id);
        } else if (onOpenProject) {
          onOpenProject(item.project.id);
        } else {
          onNavigateView?.('projects');
        }
      } else {
        onOpenMemory?.();
      }
      onClose();
    },
    [
      applyTagFilter,
      onSelectSession,
      onOpenArtifact,
      onLoadTemplate,
      onSelectSkill,
      onStartChatInProject,
      onOpenProject,
      onNavigateView,
      onOpenMemory,
      onClose,
    ]
  );

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !query && activeTagFilter) {
      e.preventDefault();
      setActiveTagFilter(null);
      return;
    }
    if (flatItems.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % flatItems.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + flatItems.length) % flatItems.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = flatItems[activeIndex];
      if (target) activateItem(target);
    }
  };

  if (!isOpen || !mounted) return null;

  const activeItemId = flatItems[activeIndex] ? `global-search-${flatItems[activeIndex].id}` : undefined;
  const hasSearchOrFilter = Boolean(parsedQuery.raw || activeTagFilter || paletteQuery.isCommandMode);

  let cursor = 0;
  const actionsOffset = cursor;
  cursor += results.actions.length;
  const tagsOffset = cursor;
  cursor += results.tags.length;
  const sessionsOffset = cursor;
  cursor += results.sessions.length;
  const artifactsOffset = cursor;
  cursor += results.artifacts.length;
  const templatesOffset = cursor;
  cursor += results.templates.length;
  const skillsOffset = cursor;
  cursor += results.skills.length;
  const projectsOffset = cursor;
  cursor += results.projects.length;
  const memoriesOffset = cursor;

  const filterTabs: Array<{ id: FilterType; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'actions', label: `Actions (${results.totalMatchedActions})` },
    { id: 'sessions', label: `Chats (${results.totalMatchedSessions})` },
    { id: 'artifacts', label: `Artifacts (${results.totalMatchedArtifacts})` },
    { id: 'templates', label: `Templates (${results.totalMatchedTemplates})` },
    { id: 'skills', label: `Skills (${results.totalMatchedSkills})` },
    { id: 'projects', label: `Projects (${results.totalMatchedProjects})` },
    { id: 'memories', label: `Memories (${results.totalMatchedMemories})` },
  ];

  return createPortal(
    <div
      ref={dialogRef}
      tabIndex={-1}
      className="fixed inset-0 z-[100] flex items-start justify-center pt-4 sm:pt-[min(4.5rem,7dvh)] pb-4 px-3 sm:px-4 outline-none"
      role="dialog"
      aria-modal="true"
      aria-label="Search and Commands"
    >
      <div
        className="modal-backdrop absolute inset-0 transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="modal-surface relative w-full max-w-2xl overflow-hidden flex flex-col animate-in fade-in zoom-in-95 duration-150">
        {/* Search Input Bar */}
        <div className="flex flex-col border-b border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#141418]">
          <div className="flex items-center gap-2.5 px-4 py-3">
            {paletteQuery.isCommandMode ? (
              <Terminal size={18} className="text-accent-ink shrink-0" aria-hidden="true" />
            ) : (
              <Search size={18} className="text-accent-ink shrink-0" aria-hidden="true" />
            )}
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleInputKeyDown}
              role="combobox"
              aria-expanded="true"
              aria-controls="global-search-listbox"
              aria-activedescendant={activeItemId}
              aria-autocomplete="list"
              placeholder={
                activeTagFilter
                  ? `Search inside #${activeTagFilter}...`
                  : paletteQuery.isCommandMode
                    ? 'Type a command to jump or run...'
                    : 'Search chats, artifacts, templates, projects, or type > for commands...'
              }
              aria-label="Search workspace and run commands"
              className="flex-1 min-w-0 bg-transparent text-sm text-zinc-900 dark:text-white placeholder-zinc-400 rounded-md px-1 -mx-1 py-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            />
            {(query || activeTagFilter) && (
              <button
                type="button"
                onClick={clearFilters}
                className="min-h-[40px] sm:min-h-0 px-2.5 py-1 rounded-md text-xs font-medium text-zinc-500 hover:text-zinc-900 hover:bg-zinc-200/70 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/10 transition-colors shrink-0"
                aria-label="Clear search query and active tag filter"
              >
                Clear
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className={clsx(
                'hidden sm:inline-flex items-center px-2 py-1 text-[10px] font-mono font-semibold text-zinc-500 dark:text-zinc-400 bg-zinc-200/60 dark:bg-white/5 border border-zinc-300/70 dark:border-white/10 rounded-md hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200 dark:hover:bg-white/10 transition-colors shrink-0',
                HOVER_TOKENS.focusRing
              )}
              aria-label="Close command palette (Escape)"
            >
              ESC
            </button>
            <button
              type="button"
              onClick={onClose}
              className={clsx(
                'min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 flex items-center justify-center sm:p-1.5 rounded-lg text-zinc-500 hover:text-zinc-900 hover:bg-zinc-200/70 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/10 transition-colors shrink-0',
                HOVER_TOKENS.focusRing
              )}
              aria-label="Close command palette"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>

          {/* Interactive Filter Bar + Active Tag Chip */}
          <div
            className="flex items-center gap-1.5 overflow-x-auto no-scrollbar px-4 pb-2.5 pt-0.5"
            role="group"
            aria-label="Search filter tabs"
          >
            {filterTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  if (paletteQuery.isCommandMode && tab.id !== 'actions') {
                    setQuery('');
                  }
                  setFilterType(tab.id);
                }}
                className={clsx(
                  'min-h-[36px] sm:min-h-0 px-2.5 py-1.5 sm:py-1 rounded-lg text-xs font-medium whitespace-nowrap transition-colors shrink-0 border',
                  effectiveFilter === tab.id
                    ? 'bg-zinc-900 dark:bg-white text-white dark:text-[#020202] border-transparent'
                    : 'text-zinc-600 dark:text-zinc-400 bg-white dark:bg-white/5 border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/10'
                )}
              >
                {tab.label}
              </button>
            ))}

            {activeTagFilter && (
              <button
                type="button"
                onClick={() => {
                  setActiveTagFilter(null);
                  inputRef.current?.focus();
                }}
                aria-label={`Remove tag filter ${activeTagFilter}`}
                className="inline-flex items-center gap-1 min-h-[36px] sm:min-h-0 px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 border border-primary/30 bg-primary/15 text-accent-ink hover:bg-primary/25 transition-colors"
              >
                <Hash size={12} aria-hidden="true" />
                <span>{activeTagFilter}</span>
                <X size={12} aria-hidden="true" className="opacity-80" />
              </button>
            )}
          </div>
        </div>

        {/* Screen Reader Live Region */}
        <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
          {hasSearchOrFilter
            ? `${flatItems.length} ${flatItems.length === 1 ? 'result' : 'results'} shown`
            : ''}
        </div>

        {/* Results List */}
        <div
          id="global-search-listbox"
          role="listbox"
          aria-label="Search and command results"
          className="max-h-[min(68dvh,500px)] sm:max-h-[min(58dvh,520px)] overflow-y-auto p-3 space-y-4 custom-scrollbar bg-white dark:bg-[#0b0b0e]"
        >
          {/* Quick Actions */}
          {results.actions.length > 0 && (
            <div>
              <div className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                Quick Actions
              </div>
              <div className="space-y-1 mt-1">
                {results.actions.map((action, idx) => {
                  const flatIdx = actionsOffset + idx;
                  const isHighlighted = activeIndex === flatIdx;
                  const ActionIcon = action.icon;
                  return (
                    <div
                      key={action.id}
                      id={`global-search-action-${action.id}`}
                      ref={(el) => {
                        itemRefs.current[flatIdx] = el;
                      }}
                      role="option"
                      tabIndex={-1}
                      aria-selected={isHighlighted}
                      onMouseEnter={() => setActiveIndex(flatIdx)}
                      onClick={() =>
                        activateItem({ kind: 'action', id: `action-${action.id}`, action })
                      }
                      className={clsx(
                        'w-full text-left px-3 py-2 rounded-xl transition-colors flex items-center justify-between gap-3 group cursor-pointer',
                        isHighlighted
                          ? 'bg-zinc-100 dark:bg-white/[0.08]'
                          : 'hover:bg-zinc-100/80 dark:hover:bg-white/[0.05]'
                      )}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-7 h-7 rounded-lg bg-zinc-100 dark:bg-white/[0.06] border border-zinc-200 dark:border-white/10 flex items-center justify-center text-zinc-700 dark:text-zinc-200 shrink-0">
                          <ActionIcon size={14} aria-hidden="true" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                            {action.label}
                          </p>
                          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                            {action.description}
                          </p>
                        </div>
                      </div>
                      <ArrowRight
                        size={14}
                        aria-hidden="true"
                        className={clsx(
                          'shrink-0 transition-colors',
                          isHighlighted
                            ? 'text-accent-ink'
                            : 'text-zinc-400 group-hover:text-accent-ink'
                        )}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Tags / Related Tags Section */}
          {results.tags.length > 0 && (
            <div>
              <div className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                {activeTagFilter
                  ? `Related Tags (${results.tags.length})`
                  : parsedQuery.raw
                    ? `Matching Tags (${results.tags.length})`
                    : `Tags (${results.tags.length})`}
              </div>
              <div className="flex flex-wrap gap-1.5 px-3 pt-1">
                {results.tags.map((entry, idx) => {
                  const flatIdx = tagsOffset + idx;
                  const isHighlighted = activeIndex === flatIdx;
                  return (
                    <button
                      key={entry.tag}
                      id={`global-search-tag-${entry.tag}`}
                      ref={(el) => {
                        itemRefs.current[flatIdx] = el;
                      }}
                      type="button"
                      role="option"
                      aria-selected={isHighlighted}
                      onMouseEnter={() => setActiveIndex(flatIdx)}
                      onClick={() => applyTagFilter(entry.tag)}
                      title={`Filter by #${entry.tag} (${entry.count} items)`}
                      className={clsx(
                        'inline-flex items-center gap-1 min-h-[34px] sm:min-h-0 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors',
                        isHighlighted
                          ? 'bg-primary/20 border-primary/50 text-accent-ink ring-1 ring-primary/40'
                          : 'bg-zinc-50 dark:bg-white/[0.04] border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-200 hover:bg-primary/10 hover:border-primary/30 hover:text-accent-ink'
                      )}
                    >
                      <Hash size={11} className="shrink-0 opacity-75" aria-hidden="true" />
                      <span className="truncate max-w-[160px]">{entry.tag}</span>
                      <span className="text-[10px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                        {entry.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Sessions */}
          {(effectiveFilter === 'all' || effectiveFilter === 'sessions') && results.sessions.length > 0 && (
            <div>
              <div className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                {hasSearchOrFilter
                  ? `Conversations (${results.totalMatchedSessions})`
                  : `Recent Conversations (${results.sessions.length})`}
              </div>
              <div className="space-y-1 mt-1">
                {results.sessions.map((match, idx) => {
                  const { session, orderedTags, matchedTags } = match;
                  const flatIdx = sessionsOffset + idx;
                  const isHighlighted = activeIndex === flatIdx;
                  const matchedTagSet = new Set(matchedTags);
                  const visibleBadges = orderedTags.slice(0, 3);
                  const overflowCount = Math.max(0, orderedTags.length - visibleBadges.length);

                  return (
                    <div
                      key={session.id}
                      id={`global-search-session-${session.id}`}
                      ref={(el) => {
                        itemRefs.current[flatIdx] = el;
                      }}
                      role="option"
                      tabIndex={-1}
                      aria-selected={isHighlighted}
                      onMouseEnter={() => setActiveIndex(flatIdx)}
                      onClick={() =>
                        activateItem({ kind: 'session', id: `session-${session.id}`, session })
                      }
                      className={clsx(
                        'w-full text-left px-3 py-2.5 rounded-xl transition-colors flex items-center justify-between gap-3 group cursor-pointer',
                        isHighlighted
                          ? 'bg-zinc-100 dark:bg-white/[0.08]'
                          : 'hover:bg-zinc-100/80 dark:hover:bg-white/[0.05]'
                      )}
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <div className="w-7 h-7 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center text-accent-ink shrink-0">
                          <MessageSquare size={14} aria-hidden="true" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                            {session.pinned && (
                              <Pin size={11} className="shrink-0 text-accent-ink rotate-45" aria-label="Pinned" />
                            )}
                            {session.archived && (
                              <Archive size={11} className="shrink-0 text-zinc-400" aria-label="Archived" />
                            )}
                            <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                              {session.title}
                            </p>
                            {visibleBadges.map((tag) => {
                              const isMatch = matchedTagSet.has(tag);
                              return (
                                <button
                                  key={tag}
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    applyTagFilter(tag);
                                  }}
                                  aria-label={`Filter by tag ${tag}`}
                                  className={clsx(
                                    'shrink-0 text-[10px] font-medium px-1.5 py-0.5 rounded transition-colors border',
                                    isMatch
                                      ? 'text-accent-ink bg-primary/15 border-primary/35 hover:bg-primary/25'
                                      : 'text-zinc-600 dark:text-zinc-300 bg-zinc-100 dark:bg-white/[0.06] border-transparent hover:border-primary/30 hover:text-accent-ink'
                                  )}
                                >
                                  #{tag}
                                </button>
                              );
                            })}
                            {overflowCount > 0 && (
                              <span className="shrink-0 text-[10px] font-medium text-zinc-500 dark:text-zinc-400">
                                +{overflowCount}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                            {getGlobalSearchSnippet(session, parsedQuery)}
                          </p>
                        </div>
                      </div>
                      <ArrowRight
                        size={14}
                        aria-hidden="true"
                        className={clsx(
                          'shrink-0 transition-colors',
                          isHighlighted
                            ? 'text-accent-ink'
                            : 'text-zinc-400 group-hover:text-accent-ink'
                        )}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Artifacts */}
          {(effectiveFilter === 'all' || effectiveFilter === 'artifacts') && results.artifacts.length > 0 && (
            <div>
              <div className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                Artifacts ({results.totalMatchedArtifacts})
              </div>
              <div className="space-y-1 mt-1">
                {results.artifacts.map((artifact, idx) => {
                  const flatIdx = artifactsOffset + idx;
                  const isHighlighted = activeIndex === flatIdx;
                  return (
                    <div
                      key={artifact.id}
                      id={`global-search-artifact-${artifact.id}`}
                      ref={(el) => {
                        itemRefs.current[flatIdx] = el;
                      }}
                      role="option"
                      tabIndex={-1}
                      aria-selected={isHighlighted}
                      onMouseEnter={() => setActiveIndex(flatIdx)}
                      onClick={() =>
                        activateItem({ kind: 'artifact', id: `artifact-${artifact.id}`, artifact })
                      }
                      className={clsx(
                        'w-full text-left px-3 py-2 rounded-xl transition-colors flex items-center justify-between gap-3 group cursor-pointer',
                        isHighlighted
                          ? 'bg-zinc-100 dark:bg-white/[0.08]'
                          : 'hover:bg-zinc-100/80 dark:hover:bg-white/[0.05]'
                      )}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-7 h-7 rounded-lg bg-sky-500/10 border border-sky-500/20 flex items-center justify-center text-sky-600 dark:text-sky-400 shrink-0">
                          <FolderOpen size={14} aria-hidden="true" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                            {artifact.title}
                          </p>
                          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                            {artifact.kind.toUpperCase()}
                            {artifact.fileName ? ` · ${artifact.fileName}` : ''} · {artifact.sessionTitle}
                          </p>
                        </div>
                      </div>
                      <ArrowRight
                        size={14}
                        aria-hidden="true"
                        className={clsx(
                          'shrink-0 transition-colors',
                          isHighlighted
                            ? 'text-sky-600 dark:text-sky-400'
                            : 'text-zinc-400 group-hover:text-sky-600 dark:group-hover:text-sky-400'
                        )}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Templates */}
          {(effectiveFilter === 'all' || effectiveFilter === 'templates') && results.templates.length > 0 && (
            <div>
              <div className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                Templates ({results.totalMatchedTemplates})
              </div>
              <div className="space-y-1 mt-1">
                {results.templates.map((template, idx) => {
                  const flatIdx = templatesOffset + idx;
                  const isHighlighted = activeIndex === flatIdx;
                  return (
                    <div
                      key={`${template.source}-${template.id}`}
                      id={`global-search-template-${template.id}`}
                      ref={(el) => {
                        itemRefs.current[flatIdx] = el;
                      }}
                      role="option"
                      tabIndex={-1}
                      aria-selected={isHighlighted}
                      onMouseEnter={() => setActiveIndex(flatIdx)}
                      onClick={() =>
                        activateItem({ kind: 'template', id: `template-${template.id}`, template })
                      }
                      className={clsx(
                        'w-full text-left px-3 py-2 rounded-xl transition-colors flex items-center justify-between gap-3 group cursor-pointer',
                        isHighlighted
                          ? 'bg-zinc-100 dark:bg-white/[0.08]'
                          : 'hover:bg-zinc-100/80 dark:hover:bg-white/[0.05]'
                      )}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-7 h-7 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
                          <LayoutTemplate size={14} aria-hidden="true" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                            {template.title}
                          </p>
                          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                            {template.categoryLabel} · {template.source === 'builtin' ? 'Built-in' : template.source === 'mine' ? 'My Template' : 'Community'} · {template.fileName}
                          </p>
                        </div>
                      </div>
                      <Sparkles
                        size={13}
                        aria-hidden="true"
                        className={clsx(
                          'shrink-0 transition-colors',
                          isHighlighted
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-zinc-400 group-hover:text-emerald-600 dark:group-hover:text-emerald-400'
                        )}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Skills */}
          {(effectiveFilter === 'all' || effectiveFilter === 'skills') && results.skills.length > 0 && (
            <div>
              <div className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                Skills ({results.totalMatchedSkills})
              </div>
              <div className="space-y-1 mt-1">
                {results.skills.map((entry, idx) => {
                  const flatIdx = skillsOffset + idx;
                  const isHighlighted = activeIndex === flatIdx;
                  const catLabel = SKILL_CATEGORY_LABELS[entry.skill.category] || entry.skill.category;
                  return (
                    <div
                      key={entry.id}
                      id={`global-search-skill-${entry.id}`}
                      ref={(el) => {
                        itemRefs.current[flatIdx] = el;
                      }}
                      role="option"
                      tabIndex={-1}
                      aria-selected={isHighlighted}
                      onMouseEnter={() => setActiveIndex(flatIdx)}
                      onClick={() =>
                        activateItem({
                          kind: 'skill',
                          id: `skill-${entry.id}`,
                          skill: entry.skill,
                          isCustom: entry.isCustom,
                        })
                      }
                      className={clsx(
                        'w-full text-left px-3 py-2 rounded-xl transition-colors flex items-center justify-between gap-3 group cursor-pointer',
                        isHighlighted
                          ? 'bg-zinc-100 dark:bg-white/[0.08]'
                          : 'hover:bg-zinc-100/80 dark:hover:bg-white/[0.05]'
                      )}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-7 h-7 rounded-lg bg-violet-500/10 border border-violet-500/20 flex items-center justify-center text-violet-600 dark:text-violet-400 shrink-0">
                          <Wrench size={14} aria-hidden="true" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                            {entry.name}
                          </p>
                          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                            {catLabel} · {entry.isCustom ? 'Custom' : 'Template'}
                            {entry.description ? ` · ${entry.description}` : ''}
                          </p>
                        </div>
                      </div>
                      <ArrowRight
                        size={14}
                        aria-hidden="true"
                        className={clsx(
                          'shrink-0 transition-colors',
                          isHighlighted
                            ? 'text-violet-600 dark:text-violet-400'
                            : 'text-zinc-400 group-hover:text-violet-600 dark:group-hover:text-violet-400'
                        )}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Projects */}
          {(effectiveFilter === 'all' || effectiveFilter === 'projects') && results.projects.length > 0 && (
            <div>
              <div className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                Projects ({results.totalMatchedProjects})
              </div>
              <div className="space-y-1 mt-1">
                {results.projects.map((project, idx) => {
                  const flatIdx = projectsOffset + idx;
                  const isHighlighted = activeIndex === flatIdx;
                  return (
                    <div
                      key={project.id}
                      id={`global-search-project-${project.id}`}
                      ref={(el) => {
                        itemRefs.current[flatIdx] = el;
                      }}
                      role="option"
                      tabIndex={-1}
                      aria-selected={isHighlighted}
                      onMouseEnter={() => setActiveIndex(flatIdx)}
                      onClick={() =>
                        activateItem({ kind: 'project', id: `project-${project.id}`, project })
                      }
                      className={clsx(
                        'w-full text-left px-3 py-2 rounded-xl transition-colors flex items-center justify-between gap-3 group cursor-pointer',
                        isHighlighted
                          ? 'bg-zinc-100 dark:bg-white/[0.08]'
                          : 'hover:bg-zinc-100/80 dark:hover:bg-white/[0.05]'
                      )}
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <div className="w-7 h-7 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">
                          <Folder size={14} aria-hidden="true" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                            {project.name}
                          </p>
                          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                            {project.description ? `${project.description} · Start chat` : `Start new chat in ${project.name}`}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (onOpenProject) {
                              onOpenProject(project.id);
                            } else {
                              onNavigateView?.('projects');
                            }
                            onClose();
                          }}
                          className="px-2 py-1 rounded-md text-[10px] font-medium border border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors"
                        >
                          Folder
                        </button>
                        <ArrowRight
                          size={14}
                          aria-hidden="true"
                          className={clsx(
                            'shrink-0 transition-colors',
                            isHighlighted
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-zinc-400 group-hover:text-amber-600 dark:group-hover:text-amber-400'
                          )}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Memories */}
          {(effectiveFilter === 'all' || effectiveFilter === 'memories') && results.memories.length > 0 && (
            <div>
              <div className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                Saved Memories ({results.totalMatchedMemories})
              </div>
              <div className="space-y-1 mt-1">
                {results.memories.map((mem, memIdx) => {
                  const flatIdx = memoriesOffset + memIdx;
                  const isHighlighted = activeIndex === flatIdx;
                  const cleanMemTag = normalizeTag(mem.tag || '');
                  const contextTags = normalizeSessionTags(mem.contextTags);
                  return (
                    <div
                      key={mem.id}
                      id={`global-search-memory-${mem.id}`}
                      ref={(el) => {
                        itemRefs.current[flatIdx] = el;
                      }}
                      role="option"
                      tabIndex={-1}
                      aria-selected={isHighlighted}
                      onMouseEnter={() => setActiveIndex(flatIdx)}
                      onClick={() =>
                        activateItem({
                          kind: 'memory',
                          id: `memory-${mem.id}`,
                          content: mem.content,
                          source: mem.source,
                          tag: mem.tag,
                        })
                      }
                      className={clsx(
                        'w-full text-left px-3 py-2.5 rounded-xl transition-colors flex items-center justify-between gap-3 group cursor-pointer',
                        isHighlighted
                          ? 'bg-zinc-100 dark:bg-white/[0.08]'
                          : 'hover:bg-zinc-100/80 dark:hover:bg-white/[0.05]'
                      )}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-7 h-7 rounded-lg bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center text-cyan-600 dark:text-cyan-400 shrink-0">
                          <Brain size={14} aria-hidden="true" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs text-zinc-900 dark:text-zinc-100 truncate">
                            {mem.content}
                          </p>
                          <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                            {cleanMemTag && (
                              <span className="text-[10px] font-medium text-cyan-700 dark:text-cyan-400 bg-cyan-500/10 px-1.5 py-0.5 rounded">
                                {cleanMemTag}
                              </span>
                            )}
                            <span className="text-[10px] text-zinc-500 uppercase font-medium">
                              {mem.source}
                            </span>
                            {contextTags.slice(0, 3).map((cTag) => (
                              <button
                                key={cTag}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  applyTagFilter(cTag);
                                }}
                                aria-label={`Filter by tag ${cTag}`}
                                className="shrink-0 text-[10px] font-medium px-1.5 py-0.5 rounded border text-zinc-600 dark:text-zinc-300 bg-zinc-100 dark:bg-white/[0.06] border-transparent hover:border-primary/30 hover:text-accent-ink transition-colors"
                              >
                                #{cTag}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                      <ArrowRight
                        size={14}
                        aria-hidden="true"
                        className={clsx(
                          'shrink-0 transition-colors',
                          isHighlighted
                            ? 'text-cyan-600 dark:text-cyan-400'
                            : 'text-zinc-400 group-hover:text-cyan-600 dark:group-hover:text-cyan-400'
                        )}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Empty State */}
          {flatItems.length === 0 && (
            <div className="py-12 px-4 text-center">
              <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
                No matching items found.
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                Try another keyword, clear filters, or type &gt; to browse quick actions.
              </p>
              {hasSearchOrFilter && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="mt-3 text-xs font-semibold text-accent-ink hover:underline underline-offset-2"
                >
                  Reset filters
                </button>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 bg-zinc-50 dark:bg-[#121215] border-t border-zinc-200 dark:border-white/10 flex items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
          <span className="truncate">↑↓ Navigate · Enter Open · &gt; Commands · #tag Filter · Esc Close</span>
          <span className="hidden sm:inline shrink-0">Ctrl+K / Cmd+K</span>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default GlobalSearchModal;
