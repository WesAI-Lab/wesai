import React, { memo } from 'react';
import { Session, AppMode, UserProfile, Project } from '../types';
import { useResizable } from '../hooks/useResizable';
import { useSidebarLogic } from '../hooks/useSidebarLogic';
import { useSidebarPreferences } from '../hooks/useSidebarPreferences';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { useIsCompactNav } from '../hooks/useIsMobile';
import ConfirmationModal from './ConfirmationModal';
import SessionList from './SessionList';
import SidebarHeader from './SidebarHeader';
import SidebarFooter from './SidebarFooter';
import SidebarCustomizeModal from './SidebarCustomizeModal';
import { haveSessionsChanged } from '../utils/sessionUtils';
import clsx from 'clsx';

interface SidebarProps {
  sessions: Session[];
  currentSessionId: string | null;
  currentMode: AppMode;
  user: UserProfile | null;
  onSelectSession: (id: string) => void;
  onDeleteSession: (id: string, e: React.MouseEvent) => void;
  onUpdateSessionTitle: (id: string, newTitle: string) => void;
  onAutoRenameSession?: (id: string, e: React.MouseEvent) => void;
  onTogglePinSession?: (id: string, e: React.MouseEvent) => void;
  onToggleArchiveSession?: (id: string, e: React.MouseEvent) => void;
  onUpdateSessionTags?: (id: string, tags: string[]) => void;
  renamingSessionIds?: string[];
  onNewSession: () => void;
  onSetMode: (mode: AppMode) => void;
  onLogout: () => void;
  onClearAllHistory: () => void;
  isOpen: boolean; 
  isDesktopOpen: boolean; 
  onCloseMobile: () => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  userAvatar: string | null;
  onUpdateAvatar: (avatar: string | null) => void;
  toggleSidebar?: () => void;
  onRestartTour?: () => void;
  onOpenSettings?: () => void;
  onOpenSearch?: () => void;
  isSearchOpen?: boolean;
  onOpenLibrary?: () => void;
  isLibraryOpen?: boolean;
  artifactCount?: number;
  projects?: Project[];
  onOpenProjects?: () => void;
  isProjectsOpen?: boolean;
  onOpenTasks?: () => void;
  isTasksOpen?: boolean;
  activeTasksCount?: number;
  onOpenTemplates?: () => void;
  isTemplatesOpen?: boolean;
  onOpenDecisions?: () => void;
  isDecisionsOpen?: boolean;
  onOpenMemory?: () => void;
  isMemoryOpen?: boolean;
  onOpenSkills?: () => void;
  isSkillsOpen?: boolean;
  onOpenAdmin?: () => void;
  isAdminOpen?: boolean;
}

const Sidebar: React.FC<SidebarProps> = ({ 
  sessions, 
  currentSessionId, 
  user,
  onSelectSession, 
  onDeleteSession,
  onUpdateSessionTitle,
  onAutoRenameSession,
  onTogglePinSession,
  onToggleArchiveSession,
  onUpdateSessionTags,
  renamingSessionIds = [],
  onNewSession,
  isOpen,
  isDesktopOpen,
  onCloseMobile,
  userAvatar,
  toggleSidebar,
  onOpenSettings,
  onOpenSearch,
  isSearchOpen = false,
  onOpenLibrary,
  isLibraryOpen,
  artifactCount,
  projects = [],
  onOpenProjects,
  isProjectsOpen,
  onOpenTasks,
  isTasksOpen,
  activeTasksCount = 0,
  onOpenTemplates,
  isTemplatesOpen,
  onOpenDecisions,
  isDecisionsOpen,
  onOpenMemory,
  isMemoryOpen,
  onOpenSkills,
  isSkillsOpen,
  onOpenAdmin,
  isAdminOpen
}) => {
  const [isCustomizeOpen, setIsCustomizeOpen] = React.useState(false);
  const [isMoreOpen, setIsMoreOpen] = React.useState(false);
  const sidebarRef = React.useRef<HTMLDivElement>(null);
  // Logic extracted to hook
  const {
      editingSessionId,
      editTitle,
      setEditTitle,
      handleStartEdit,
      handleSaveEdit,
      handleCancelEdit,
      sessionToDelete,
      setSessionToDelete,
      handleDeleteClick,
      handleConfirmDelete
  } = useSidebarLogic({ onUpdateSessionTitle, onDeleteSession });

  const isCompactNav = useIsCompactNav();
  const isCompactDrawerActive = isCompactNav && isOpen && !isCustomizeOpen && !isMoreOpen && !sessionToDelete && !isSearchOpen;
  useDialogFocus(isCompactDrawerActive, sidebarRef, onCloseMobile);

  const {
      prefs,
      isCustomized,
      toggleVisibility,
      setSortMode,
      toggleAutoCollapse,
      toggleGroupCollapsed,
      setAllGroupsCollapsed,
      resetToDefault,
  } = useSidebarPreferences(user?.id);
  
  // Resizable Logic (View concern)
  const { width, isResizing, startResizing } = useResizable({
      initialWidth: 260,
      minWidth: 220,
      maxWidth: 450,
      storageKey: 'wesai_sidebar_width'
  });

  return (
    <>
      <div 
        id="tour-sidebar"
        ref={sidebarRef}
        tabIndex={isCompactNav && isOpen ? -1 : undefined}
        role={isCompactNav && isOpen ? 'dialog' : undefined}
        aria-modal={isCompactNav && isOpen ? 'true' : undefined}
        aria-label={isCompactNav && isOpen ? 'Navigation sidebar' : undefined}
        aria-hidden={isCompactNav && !isOpen ? true : undefined}
        className={clsx(
            "fixed inset-y-0 left-0 lg:relative lg:inset-auto h-full bg-[#fcfcfc] dark:bg-[#121212] flex flex-col shrink-0 z-40 border-0 lg:border-r lg:border-zinc-200 lg:dark:border-white/5 outline-none pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] lg:pt-0 lg:pb-0",
            "w-full transition-[transform,width,opacity] ease-out overflow-hidden",
            isOpen
                ? "translate-x-0 opacity-100 pointer-events-auto"
                : "-translate-x-full opacity-0 pointer-events-none lg:translate-x-0 lg:opacity-100 lg:pointer-events-auto",
            isDesktopOpen 
                ? "lg:w-[var(--sidebar-width)]" 
                : "lg:w-16 lg:overflow-visible",
            isResizing ? "duration-0" : "duration-200"
        )}
        style={{ '--sidebar-width': `${width}px` } as React.CSSProperties}
      >
        <div className={clsx("flex flex-col h-full w-full min-w-0", isDesktopOpen ? "overflow-hidden" : "overflow-hidden lg:overflow-visible")}>
            {/* Header Component */}
            <SidebarHeader 
                onCloseMobile={onCloseMobile}
                toggleSidebar={() => toggleSidebar && toggleSidebar()}
                onNewSession={onNewSession}
                onOpenSearch={() => onOpenSearch?.()}
                isSearchOpen={isSearchOpen}
                onOpenLibrary={onOpenLibrary}
                isLibraryOpen={isLibraryOpen}
                artifactCount={artifactCount}
                onOpenProjects={onOpenProjects}
                isProjectsOpen={isProjectsOpen}
                projectsCount={projects.length}
                onOpenTasks={onOpenTasks}
                isTasksOpen={isTasksOpen}
                activeTasksCount={activeTasksCount}
                onOpenTemplates={onOpenTemplates}
                isTemplatesOpen={isTemplatesOpen}
                onOpenDecisions={onOpenDecisions}
                isDecisionsOpen={isDecisionsOpen}
                onOpenMemory={onOpenMemory}
                isMemoryOpen={isMemoryOpen}
                onOpenSkills={onOpenSkills}
                isSkillsOpen={isSkillsOpen}
                onOpenAdmin={onOpenAdmin}
                isAdminOpen={isAdminOpen}
                prefs={prefs}
                onOpenCustomize={() => setIsCustomizeOpen(true)}
                onMoreOpenChange={setIsMoreOpen}
                isDesktopCollapsed={!isDesktopOpen}
            />

            {/* Session List (hidden on desktop icon-only rail) */}
            <div className={clsx("flex-1 overflow-y-auto overflow-x-hidden px-2 pb-2 custom-scrollbar", !isDesktopOpen && "lg:hidden")}>
                <SessionList 
                    sessions={sessions}
                    projects={projects}
                    searchQuery=""
                    currentSessionId={currentSessionId}
                    editingSessionId={editingSessionId}
                    editTitle={editTitle}
                    renamingSessionIds={renamingSessionIds}
                    onSelectSession={onSelectSession}
                    onStartEdit={handleStartEdit}
                    onAutoRename={onAutoRenameSession}
                    onTogglePin={onTogglePinSession}
                    onToggleArchive={onToggleArchiveSession}
                    onUpdateTags={onUpdateSessionTags}
                    onDeleteSession={handleDeleteClick}
                    onSaveEdit={handleSaveEdit}
                    onCancelEdit={handleCancelEdit}
                    setEditTitle={setEditTitle}
                    showChats={prefs.showChats}
                    onShowChats={() => toggleVisibility('showChats')}
                    sortMode={prefs.sortMode}
                    onChangeSortMode={setSortMode}
                    autoCollapseLargeLists={prefs.autoCollapseLargeLists}
                    collapsedGroups={prefs.collapsedGroups}
                    onToggleGroupCollapsed={toggleGroupCollapsed}
                    onSetAllGroupsCollapsed={setAllGroupsCollapsed}
                    onOpenCustomize={() => setIsCustomizeOpen(true)}
                />
            </div>

            {!isDesktopOpen && <div className="hidden lg:block flex-1" aria-hidden="true" />}

            {/* Footer / User Profile */}
            <SidebarFooter 
                user={user}
                userAvatar={userAvatar}
                onOpenSettings={onOpenSettings}
                isDesktopCollapsed={!isDesktopOpen}
            />
        </div>

        {/* Drag Handle (desktop expanded only) */}
        {isDesktopOpen && (
            <div 
                className={clsx(
                    "hidden lg:block absolute right-0 top-0 bottom-0 w-1 cursor-col-resize hover:bg-primary/50 transition-colors z-50",
                    isResizing && "bg-primary"
                )}
                onMouseDown={startResizing}
            />
        )}
      </div>

      <SidebarCustomizeModal
        isOpen={isCustomizeOpen}
        onClose={() => setIsCustomizeOpen(false)}
        anchorRef={sidebarRef}
        prefs={prefs}
        isCustomized={isCustomized}
        available={{
          showLibrary: Boolean(onOpenLibrary),
          showProjects: Boolean(onOpenProjects),
          showTasks: Boolean(onOpenTasks),
          showTemplates: Boolean(onOpenTemplates),
          showDecisions: Boolean(onOpenDecisions),
          showMemory: Boolean(onOpenMemory),
          showSkills: Boolean(onOpenSkills),
          showAdmin: Boolean(onOpenAdmin),
          showChats: true,
        }}
        onToggleVisibility={toggleVisibility}
        onChangeSortMode={setSortMode}
        onToggleAutoCollapse={toggleAutoCollapse}
        onResetDefault={resetToDefault}
      />

      {/* Confirmation Modal */}
      <ConfirmationModal 
        isOpen={!!sessionToDelete}
        onClose={() => setSessionToDelete(null)}
        onConfirm={handleConfirmDelete}
        title="Delete Conversation?"
        message="This action cannot be undone. The conversation history will be permanently removed."
        confirmLabel="Delete Forever"
      />
    </>
  );
};

// Optimization: Use robust comparator to ignore streaming updates
function areSidebarPropsEqual(prev: SidebarProps, next: SidebarProps) {
  if (
      prev.isOpen !== next.isOpen ||
      prev.isDesktopOpen !== next.isDesktopOpen ||
      prev.currentSessionId !== next.currentSessionId ||
      prev.currentMode !== next.currentMode ||
      prev.theme !== next.theme ||
      prev.userAvatar !== next.userAvatar ||
      prev.user?.id !== next.user?.id ||
      prev.isSearchOpen !== next.isSearchOpen ||
      prev.isLibraryOpen !== next.isLibraryOpen ||
      prev.isProjectsOpen !== next.isProjectsOpen ||
      prev.isTasksOpen !== next.isTasksOpen ||
      prev.activeTasksCount !== next.activeTasksCount ||
      prev.projects !== next.projects ||
      prev.isTemplatesOpen !== next.isTemplatesOpen ||
      prev.isDecisionsOpen !== next.isDecisionsOpen ||
      prev.isMemoryOpen !== next.isMemoryOpen ||
      prev.isSkillsOpen !== next.isSkillsOpen ||
      prev.isAdminOpen !== next.isAdminOpen ||
      Boolean(prev.onOpenSkills) !== Boolean(next.onOpenSkills) ||
      Boolean(prev.onOpenAdmin) !== Boolean(next.onOpenAdmin) ||
      prev.artifactCount !== next.artifactCount ||
      prev.renamingSessionIds !== next.renamingSessionIds
  ) {
      return false;
  }

  // Use the extracted utility for deep but efficient comparison
  return !haveSessionsChanged(prev.sessions, next.sessions);
}

export default memo(Sidebar, areSidebarPropsEqual);
