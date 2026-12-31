import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type React from 'react';
import type { Project, Session, Skill } from '../../types';
import type { MemoryEntry } from '../../services/memoryService';
import type { LibraryArtifactItem } from '../../utils/artifactExtractor';
import { normalizeSessionTags, normalizeTag } from '../../utils/sessionUtils';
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
  type RankedSessionMatch,
  type TagSearchEntry,
} from '../../utils/globalSearchUtils';
import type {
  CommandPaletteView,
  FilterType,
  MemoryDisplayMatch,
  PaletteTemplatePayload,
  QuickActionItem,
  SearchResultItem,
  SearchResultsSnapshot,
  SessionDisplayMatch,
  SkillSearchEntry,
} from './types';

interface UseGlobalSearchControllerParams {
  isOpen: boolean;
  onClose: () => void;
  sessions: Session[];
  projects: Project[];
  memories: MemoryEntry[];
  allArtifacts: LibraryArtifactItem[];
  allTemplates: PaletteTemplatePayload[];
  allSkillEntries: SkillSearchEntry[];
  quickActions: QuickActionItem[];
  onSelectSession: (sessionId: string) => void;
  onOpenMemory?: () => void;
  onNavigateView?: (view: CommandPaletteView) => void;
  onOpenArtifact?: (item: LibraryArtifactItem) => void;
  onLoadTemplate?: (template: PaletteTemplatePayload) => void;
  onSelectSkill?: (skill: Skill) => void;
  onStartChatInProject?: (projectId: string) => void;
  onOpenProject?: (projectId: string) => void;
}

export function useGlobalSearchController({
  isOpen,
  onClose,
  sessions,
  projects,
  memories,
  allArtifacts,
  allTemplates,
  allSkillEntries,
  quickActions,
  onSelectSession,
  onOpenMemory,
  onNavigateView,
  onOpenArtifact,
  onLoadTemplate,
  onSelectSkill,
  onStartChatInProject,
  onOpenProject,
}: UseGlobalSearchControllerParams) {
  const [query, setQuery] = useState('');
  const [filterType, setFilterType] = useState<FilterType>('all');
  const [activeTagFilter, setActiveTagFilter] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const itemRefs = useRef<Array<HTMLElement | null>>([]);

  useEffect(() => {
    if (!isOpen) {
      setQuery('');
      setFilterType('all');
      setActiveTagFilter(null);
      setActiveIndex(0);
    }
  }, [isOpen]);

  const setItemRef = useCallback((flatIdx: number, el: HTMLElement | null) => {
    itemRefs.current[flatIdx] = el;
  }, []);

  const paletteQuery = useMemo(() => parseCommandPaletteQuery(query), [query]);
  const parsedQuery = useMemo(
    () => parseGlobalSearchQuery(paletteQuery.searchQuery),
    [paletteQuery.searchQuery]
  );
  const effectiveFilter: FilterType = paletteQuery.isCommandMode ? 'actions' : filterType;
  const allTags = useMemo(() => collectSearchTags(sessions, memories), [sessions, memories]);

  const results = useMemo<SearchResultsSnapshot>(() => {
    // Compute matched quick actions once for both visible items and tab count.
    const matchedActions = filterQuickActions(quickActions, paletteQuery.commandText);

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
        : effectiveFilter === 'all' &&
            !activeTagFilter &&
            !parsedQuery.hasBareHash &&
            parsedQuery.tagTokens.length === 0
          ? matchedActions.slice(0, parsedQuery.raw ? 5 : 6)
          : [];

    const visibleSessionMatches: SessionDisplayMatch[] = (
      effectiveFilter === 'all' || effectiveFilter === 'sessions' ? rankedSessions : []
    )
      .slice(0, effectiveFilter === 'sessions' ? 20 : 8)
      .map((match) => {
        const visibleBadges = match.orderedTags.slice(0, 3);
        return {
          session: match.session,
          visibleBadges,
          overflowCount: Math.max(0, match.orderedTags.length - visibleBadges.length),
          matchedTagSet: new Set(match.matchedTags),
          snippet: getGlobalSearchSnippet(match.session, parsedQuery),
        };
      });

    const visibleMemoryMatches: MemoryDisplayMatch[] = (
      effectiveFilter === 'all' || effectiveFilter === 'memories' ? rankedMemories : []
    )
      .slice(0, effectiveFilter === 'memories' ? 20 : parsedQuery.raw ? 6 : 4)
      .map((entry) => ({
        entry,
        cleanTag: normalizeTag(entry.tag || ''),
        contextTags: normalizeSessionTags(entry.contextTags).slice(0, 3),
      }));

    return {
      actions: showActionsInAll,
      totalMatchedActions: matchedActions.length,
      tags: visibleTags,
      sessions: visibleSessionMatches,
      artifacts: (effectiveFilter === 'all' || effectiveFilter === 'artifacts'
        ? rankedArtifacts
        : []
      ).slice(0, effectiveFilter === 'artifacts' ? 20 : parsedQuery.raw ? 6 : 4),
      templates: (effectiveFilter === 'all' || effectiveFilter === 'templates'
        ? rankedTemplates
        : []
      ).slice(0, effectiveFilter === 'templates' ? 20 : parsedQuery.raw ? 5 : 3),
      skills: (effectiveFilter === 'all' || effectiveFilter === 'skills'
        ? rankedSkills
        : []
      ).slice(0, effectiveFilter === 'skills' ? 20 : parsedQuery.raw ? 5 : 4),
      projects: (effectiveFilter === 'all' || effectiveFilter === 'projects'
        ? rankedProjects
        : []
      ).slice(0, effectiveFilter === 'projects' ? 20 : 4),
      memories: visibleMemoryMatches,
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
      items.push({
        kind: 'skill',
        id: `skill-${entry.id}`,
        skill: entry.skill,
        isCustom: entry.isCustom,
      });
    });
    results.projects.forEach((project) => {
      items.push({ kind: 'project', id: `project-${project.id}`, project });
    });
    results.memories.forEach((mem) => {
      items.push({
        kind: 'memory',
        id: `memory-${mem.entry.id}`,
        content: mem.entry.content,
        source: mem.entry.source,
        tag: mem.entry.tag,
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

  const clearTagFilter = useCallback(() => {
    setActiveTagFilter(null);
    inputRef.current?.focus();
  }, []);

  const handleSelectFilterTab = useCallback(
    (tabId: FilterType) => {
      if (paletteQuery.isCommandMode && tabId !== 'actions') {
        setQuery('');
      }
      setFilterType(tabId);
    },
    [paletteQuery.isCommandMode]
  );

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

  const handleOpenProjectFolder = useCallback(
    (projectId: string) => {
      if (onOpenProject) {
        onOpenProject(projectId);
      } else {
        onNavigateView?.('projects');
      }
      onClose();
    },
    [onOpenProject, onNavigateView, onClose]
  );

  const handleInputKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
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
    },
    [query, activeTagFilter, flatItems, activeIndex, activateItem]
  );

  const activeItemId = flatItems[activeIndex]
    ? `global-search-${flatItems[activeIndex].id}`
    : undefined;
  const hasSearchOrFilter = Boolean(
    parsedQuery.raw || activeTagFilter || paletteQuery.isCommandMode
  );

  return {
    query,
    setQuery,
    activeTagFilter,
    activeIndex,
    setActiveIndex,
    inputRef,
    setItemRef,
    paletteQuery,
    parsedQuery,
    effectiveFilter,
    results,
    flatItems,
    activeItemId,
    hasSearchOrFilter,
    applyTagFilter,
    clearFilters,
    clearTagFilter,
    handleSelectFilterTab,
    activateItem,
    handleOpenProjectFolder,
    handleInputKeyDown,
  };
}
