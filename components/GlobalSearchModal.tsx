import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Project, Session, Skill } from '../types';
import type { LibraryArtifactItem } from '../utils/artifactExtractor';
import { useDialogFocus } from '../hooks/useDialogFocus';
import SearchPaletteHeader from './search/SearchPaletteHeader';
import SearchResultsList from './search/SearchResultsList';
import { useGlobalSearchController } from './search/useGlobalSearchController';
import { useGlobalSearchData } from './search/useGlobalSearchData';
import type {
  CommandPaletteView,
  FilterType,
  PaletteTemplatePayload,
} from './search/types';

export type { CommandPaletteView, PaletteTemplatePayload };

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
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
    return () => setMounted(false);
  }, []);

  const data = useGlobalSearchData({
    isOpen,
    userId,
    sessions,
    customSkills,
    hasActiveMessages,
    isAdmin,
    theme,
    onNewSession,
    onUseAutoSkillInChat,
    onExportActiveSession,
    onNavigateView,
    onToggleTheme,
    onOpenSettings,
  });

  const controller = useGlobalSearchController({
    isOpen,
    onClose,
    sessions,
    projects,
    memories: data.memories,
    allArtifacts: data.allArtifacts,
    allTemplates: data.allTemplates,
    allSkillEntries: data.allSkillEntries,
    quickActions: data.quickActions,
    onSelectSession,
    onOpenMemory,
    onNavigateView,
    onOpenArtifact,
    onLoadTemplate,
    onSelectSkill,
    onStartChatInProject,
    onOpenProject,
  });

  useDialogFocus(isOpen, dialogRef, onClose, controller.inputRef);

  const filterTabs = useMemo<Array<{ id: FilterType; label: string }>>(
    () => [
      { id: 'all', label: 'All' },
      { id: 'actions', label: `Actions (${controller.results.totalMatchedActions})` },
      { id: 'sessions', label: `Chats (${controller.results.totalMatchedSessions})` },
      { id: 'artifacts', label: `Artifacts (${controller.results.totalMatchedArtifacts})` },
      { id: 'templates', label: `Templates (${controller.results.totalMatchedTemplates})` },
      { id: 'skills', label: `Skills (${controller.results.totalMatchedSkills})` },
      { id: 'projects', label: `Projects (${controller.results.totalMatchedProjects})` },
      { id: 'memories', label: `Memories (${controller.results.totalMatchedMemories})` },
    ],
    [
      controller.results.totalMatchedActions,
      controller.results.totalMatchedSessions,
      controller.results.totalMatchedArtifacts,
      controller.results.totalMatchedTemplates,
      controller.results.totalMatchedSkills,
      controller.results.totalMatchedProjects,
      controller.results.totalMatchedMemories,
    ]
  );

  if (!isOpen || !mounted) return null;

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
        <SearchPaletteHeader
          query={controller.query}
          isCommandMode={controller.paletteQuery.isCommandMode}
          activeTagFilter={controller.activeTagFilter}
          effectiveFilter={controller.effectiveFilter}
          activeItemId={controller.activeItemId}
          inputRef={controller.inputRef}
          filterTabs={filterTabs}
          onQueryChange={controller.setQuery}
          onKeyDown={controller.handleInputKeyDown}
          onClearFilters={controller.clearFilters}
          onClearTagFilter={controller.clearTagFilter}
          onSelectFilterTab={controller.handleSelectFilterTab}
          onClose={onClose}
        />

        {/* Screen Reader Live Region */}
        <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
          {controller.hasSearchOrFilter
            ? `${controller.flatItems.length} ${controller.flatItems.length === 1 ? 'result' : 'results'} shown`
            : ''}
        </div>

        <SearchResultsList
          results={controller.results}
          effectiveFilter={controller.effectiveFilter}
          activeTagFilter={controller.activeTagFilter}
          hasRawQuery={Boolean(controller.parsedQuery.raw)}
          hasSearchOrFilter={controller.hasSearchOrFilter}
          activeIndex={controller.activeIndex}
          flatItemCount={controller.flatItems.length}
          setItemRef={controller.setItemRef}
          onHighlight={controller.setActiveIndex}
          onActivateItem={controller.activateItem}
          onApplyTagFilter={controller.applyTagFilter}
          onOpenProjectFolder={controller.handleOpenProjectFolder}
          onClearFilters={controller.clearFilters}
        />

        {/* Footer */}
        <div className="px-4 py-2.5 bg-zinc-50 dark:bg-[#121215] border-t border-zinc-200 dark:border-white/10 flex items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
          <span className="truncate">
            ↑↓ Navigate · Enter Open · &gt; Commands · #tag Filter · Esc Close
          </span>
          <span className="hidden sm:inline shrink-0">Ctrl+K / Cmd+K</span>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default GlobalSearchModal;
