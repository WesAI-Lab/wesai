import React, { memo } from 'react';
import { Session, AppMode, UserProfile } from '../types';
import { useResizable } from '../hooks/useResizable';
import { useSidebarLogic } from '../hooks/useSidebarLogic';
import { useSidebarPreferences } from '../hooks/useSidebarPreferences';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { useIsMobile } from '../hooks/useIsMobile';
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

  const isMobile = useIsMobile();
  const isMobileDrawerActive = isMobile && isOpen && !isCustomizeOpen && !isMoreOpen && !sessionToDelete && !isSearchOpen;
  useDialogFocus(isMobileDrawerActive, sidebarRef, onCloseMobile);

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
        tabIndex={isMobile && isOpen ? -1 : undefined}
        role={isMobile && isOpen ? 'dialog' : undefined}
        aria-modal={isMobile && isOpen ? 'true' : undefined}
        aria-label={isMobile && isOpen ? 'Navigation sidebar' : undefined}
        className={clsx(
            "relative h-full bg-[#fcfcfc] dark:bg-[#121212] flex flex-col transition-[width,opacity] ease-in-out shrink-0 z-40 border-r border-zinc-200 dark:border-white/5 overflow-hidden outline-none",
            isOpen ? "w-[260px] opacity-100" : "w-0 opacity-0",
            isDesktopOpen 
                ? "md:w-[var(--sidebar-width)] md:opacity-100" 
                : "md:w-0 md:opacity-0",
            isResizing ? "duration-0" : "duration-300"
        )}
        style={{ '--sidebar-width': `${width}px` } as React.CSSProperties}
      >
        <div className="flex flex-col h-full w-full min-w-0 overflow-hidden">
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
            />

            {/* Session List */}
            <div className="flex-1 overflow-y-auto overflow-x-hidden px-2 pb-2 custom-scrollbar">
                <SessionList 
                    sessions={sessions}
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
                    autoCollapseLargeLists={prefs.autoCollapseLargeLists}
                    collapsedGroups={prefs.collapsedGroups}
                    onToggleGroupCollapsed={toggleGroupCollapsed}
                    onSetAllGroupsCollapsed={setAllGroupsCollapsed}
                    onOpenCustomize={() => setIsCustomizeOpen(true)}
                />
            </div>

            {/* Footer / User Profile */}
            <SidebarFooter 
                user={user}
                userAvatar={userAvatar}
                onOpenSettings={onOpenSettings}
            />
        </div>

        {/* Drag Handle */}
        <div 
            className={clsx(
                "absolute right-0 top-0 bottom-0 w-1 cursor-col-resize hover:bg-primary/50 transition-colors z-50",
                isResizing && "bg-primary"
            )}
            onMouseDown={startResizing}
        />
      </div>

      <SidebarCustomizeModal
        isOpen={isCustomizeOpen}
        onClose={() => setIsCustomizeOpen(false)}
        anchorRef={sidebarRef}
        prefs={prefs}
        isCustomized={isCustomized}
        available={{
          showLibrary: Boolean(onOpenLibrary),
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
