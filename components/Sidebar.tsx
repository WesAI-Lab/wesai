import React, { memo } from 'react';
import { Session, AppMode, UserProfile } from '../types';
import { Settings } from 'lucide-react';
import UserAvatar from './UserAvatar';
import { useResizable } from '../hooks/useResizable';
import { useSidebarLogic } from '../hooks/useSidebarLogic';
import ConfirmationModal from './ConfirmationModal';
import SessionList from './SessionList';
import SidebarHeader from './SidebarHeader';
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
}

const Sidebar: React.FC<SidebarProps> = ({ 
  sessions, 
  currentSessionId, 
  user,
  onSelectSession, 
  onDeleteSession,
  onUpdateSessionTitle,
  onNewSession,
  isOpen,
  isDesktopOpen,
  onCloseMobile,
  userAvatar,
  toggleSidebar,
  onOpenSettings
}) => {
  // Logic extracted to hook
  const {
      searchQuery,
      setSearchQuery,
      debouncedSearchQuery,
      clearSearch,
      editingSessionId,
      editTitle,
      setEditTitle,
      handleStartEdit,
      handleSaveEdit,
      sessionToDelete,
      setSessionToDelete,
      handleDeleteClick,
      handleConfirmDelete
  } = useSidebarLogic({ onUpdateSessionTitle, onDeleteSession });
  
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
        className={clsx(
            "relative h-full bg-[#fcfcfc] dark:bg-[#121212] flex flex-col transition-[width,opacity] ease-in-out shrink-0 z-40 border-r border-zinc-200 dark:border-white/5",
            isOpen ? "w-[260px] opacity-100" : "w-0 opacity-0",
            isDesktopOpen 
                ? "md:w-[var(--sidebar-width)] md:opacity-100" 
                : "md:w-0 md:opacity-0 overflow-hidden",
            isResizing ? "duration-0" : "duration-300"
        )}
        style={{ '--sidebar-width': `${width}px` } as React.CSSProperties}
      >
        <div className="flex flex-col h-full min-w-[200px]">
            {/* Header Component */}
            <SidebarHeader 
                onCloseMobile={onCloseMobile}
                toggleSidebar={() => toggleSidebar && toggleSidebar()}
                onNewSession={onNewSession}
                searchQuery={searchQuery}
                setSearchQuery={setSearchQuery}
                clearSearch={clearSearch}
                hasSessions={sessions.length > 0}
            />

            {/* Session List */}
            <div className="flex-1 overflow-y-auto px-2 pb-2 custom-scrollbar">
                <SessionList 
                    sessions={sessions}
                    searchQuery={debouncedSearchQuery}
                    currentSessionId={currentSessionId}
                    editingSessionId={editingSessionId}
                    editTitle={editTitle}
                    onSelectSession={onSelectSession}
                    onStartEdit={handleStartEdit}
                    onDeleteSession={handleDeleteClick}
                    onSaveEdit={handleSaveEdit}
                    setEditTitle={setEditTitle}
                />
            </div>

            {/* Footer / User Profile */}
            <div className="p-3 border-t border-zinc-200 dark:border-white/5 shrink-0 bg-[#fcfcfc] dark:bg-[#121212]">
                <button
                    id="tour-settings"
                    onClick={onOpenSettings}
                    className="w-full flex items-center gap-3 p-2 rounded-xl hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors group text-left"
                >
                    <div className="relative shrink-0">
                         <UserAvatar 
                            src={userAvatar}
                            name={user?.user_metadata?.full_name || user?.email}
                            size="md"
                         />
                         <div className="absolute -bottom-0.5 -right-0.5 bg-green-500 w-2.5 h-2.5 rounded-full border-2 border-white dark:border-[#121212]" />
                    </div>
                    <div className="flex-1 overflow-hidden">
                        <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                            {user?.user_metadata?.full_name || 'Partner'}
                        </div>
                        <div className="text-xs text-zinc-500 truncate flex items-center gap-1">
                             <Settings size={10} />
                             <span>Configure Codex</span>
                        </div>
                    </div>
                </button>
            </div>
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
      prev.user?.id !== next.user?.id
  ) {
      return false;
  }

  // Use the extracted utility for deep but efficient comparison
  return !haveSessionsChanged(prev.sessions, next.sessions);
}

export default memo(Sidebar, areSidebarPropsEqual);