import React, { memo, useState, useMemo, useCallback, Suspense } from 'react';
import { Session, AppMode, UserProfile } from '../types';
import { Plus, Settings, Search, PanelLeftClose, X, Loader2 } from 'lucide-react';
// import SettingsModal from './SettingsModal'; // Replaced with Lazy Import
import Tooltip from './Tooltip';
import clsx from 'clsx';
import WesAILogo from './WesAILogo';
import { groupSessionsByDate, GROUP_ORDER } from '../utils/sessionUtils';
import { useResizable } from '../hooks/useResizable';
import { useDebounce } from '../hooks/useDebounce'; // New Hook
import SessionItem from './SessionItem';
import ConfirmationModal from './ConfirmationModal';

// Code Splitting: Lazy load the heavy Settings modal
const SettingsModal = React.lazy(() => import('./SettingsModal'));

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
  // New props for external settings control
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
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [sessionToDelete, setSessionToDelete] = useState<string | null>(null);
  
  // Performance: Debounce search to prevent layout thrashing on every keypress
  const debouncedSearchQuery = useDebounce(searchQuery, 300);
  
  // Resizable Logic abstracted to hook
  const { width, isResizing, startResizing } = useResizable({
      initialWidth: 260,
      minWidth: 220,
      maxWidth: 450,
      storageKey: 'wesai_sidebar_width'
  });
  
  const groupedSessions = useMemo(() => {
    return groupSessionsByDate(sessions, debouncedSearchQuery);
  }, [sessions, debouncedSearchQuery]); // Depend on debounced value

  const handleStartEdit = useCallback((e: React.MouseEvent, session: Session) => {
    e.stopPropagation();
    setEditingSessionId(session.id);
    setEditTitle(session.title);
  }, []);

  const handleSaveEdit = useCallback((id: string) => {
    if (editingSessionId === id && editTitle.trim()) {
        onUpdateSessionTitle(id, editTitle);
    }
    setEditingSessionId(null);
  }, [editingSessionId, editTitle, onUpdateSessionTitle]);
  
  const handleDeleteClick = useCallback((id: string, e: React.MouseEvent) => {
      e.stopPropagation();
      setSessionToDelete(id);
  }, []);

  const handleConfirmDelete = useCallback(() => {
      if (sessionToDelete) {
          // Create a synthetic event or cast as needed since App.tsx expects an event for stopPropagation
          const dummyEvent = { stopPropagation: () => {} } as React.MouseEvent;
          onDeleteSession(sessionToDelete, dummyEvent);
          setSessionToDelete(null);
      }
  }, [sessionToDelete, onDeleteSession]);

  const clearSearch = () => setSearchQuery('');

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
            {/* Header */}
            <div className="px-3 pt-4 pb-2 shrink-0">
                <div className="flex items-center justify-between px-1 mb-4">
                     <div className="pl-1">
                        <WesAILogo variant="full" size="small" />
                     </div>

                     <div className="flex items-center gap-1">
                         <button 
                             onClick={onCloseMobile}
                             className="md:hidden p-1.5 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 transition-colors rounded-md hover:bg-zinc-200/50 dark:hover:bg-white/5"
                             aria-label="Close sidebar"
                         >
                             <PanelLeftClose size={18} />
                         </button>
                         
                         <Tooltip content="Collapse Sidebar (Cmd/Ctrl + \)" side="right">
                            <button 
                                onClick={toggleSidebar}
                                className="hidden md:block p-1.5 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 transition-colors rounded-md hover:bg-zinc-200/50 dark:hover:bg-white/5"
                            >
                                <PanelLeftClose size={18} />
                            </button>
                         </Tooltip>
                     </div>
                </div>

                <Tooltip content="Start Fresh Conversation (Cmd+Shift+N)" side="bottom" className="w-full">
                    <button
                        onClick={onNewSession}
                        className="w-full flex items-center justify-center gap-2 px-3 py-2.5 bg-zinc-900 dark:bg-white border border-transparent rounded-xl hover:bg-zinc-800 dark:hover:bg-zinc-200 text-white dark:text-black transition-all duration-200 shadow-sm hover:shadow group mb-3 font-medium text-sm"
                    >
                        <Plus size={16} />
                        <span>New Thread</span>
                    </button>
                </Tooltip>

                 {sessions.length > 0 && (
                     <div className="relative mb-2 group">
                         <Search size={14} className="absolute left-3 top-2.5 text-zinc-400 group-focus-within:text-primary transition-colors" />
                         <input 
                             type="text" 
                             value={searchQuery}
                             onChange={(e) => setSearchQuery(e.target.value)}
                             placeholder="Search history..."
                             className="w-full bg-zinc-100 dark:bg-zinc-900/50 border border-transparent focus:bg-white dark:focus:bg-black focus:border-zinc-300 dark:focus:border-zinc-700 rounded-lg pl-9 pr-8 py-2 text-sm text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 focus:outline-none transition-all"
                         />
                         {searchQuery && (
                             <button 
                                 onClick={clearSearch}
                                 className="absolute right-2 top-2 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300"
                             >
                                 <X size={14} />
                             </button>
                         )}
                     </div>
                 )}
            </div>

            {/* Session List */}
            <div className="flex-1 overflow-y-auto px-2 pb-2 custom-scrollbar">
                {sessions.length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-40 text-center px-4">
                        <p className="text-zinc-400 text-sm">No history yet.</p>
                        <p className="text-zinc-500 text-xs mt-1">Start a new thread to begin.</p>
                    </div>
                ) : (
                    <div className="space-y-4 mt-2">
                        {GROUP_ORDER.map(group => {
                            const groupSessions = groupedSessions[group];
                            if (!groupSessions || groupSessions.length === 0) return null;

                            return (
                                <div key={group}>
                                    <h3 className="px-3 text-[11px] font-semibold text-zinc-400 uppercase tracking-wider mb-1 mt-2">
                                        {group}
                                    </h3>
                                    <div className="space-y-0.5">
                                        {groupSessions.map(session => (
                                            <SessionItem 
                                                key={session.id}
                                                session={session}
                                                isActive={currentSessionId === session.id}
                                                editingId={editingSessionId}
                                                onSelect={onSelectSession}
                                                onStartEdit={handleStartEdit}
                                                onDelete={handleDeleteClick}
                                                onSaveEdit={handleSaveEdit}
                                                editTitle={editTitle}
                                                setEditTitle={setEditTitle}
                                            />
                                        ))}
                                    </div>
                                </div>
                            );
                        })}
                        
                        {/* Empty search state */}
                        {searchQuery && Object.values(groupedSessions).every(g => g.length === 0) && (
                             <div className="text-center py-8 text-zinc-500 text-sm">
                                 No results found for "{searchQuery}"
                             </div>
                        )}
                    </div>
                )}
            </div>

            {/* Footer / User Profile */}
            <div className="p-3 border-t border-zinc-200 dark:border-white/5 shrink-0 bg-[#fcfcfc] dark:bg-[#121212]">
                <button
                    id="tour-settings"
                    onClick={onOpenSettings}
                    className="w-full flex items-center gap-3 p-2 rounded-xl hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors group text-left"
                >
                    <div className="relative shrink-0">
                         {userAvatar ? (
                             <img src={userAvatar} alt="Profile" className="w-8 h-8 rounded-full object-cover border border-zinc-200 dark:border-white/10" />
                         ) : (
                            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center text-white text-xs font-bold shadow-sm">
                                {user?.email?.[0].toUpperCase() || 'U'}
                            </div>
                         )}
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

// Strict optimization: Only re-render if metadata, selection, or visibility changes.
// We purposely ignore changes to `sessions[i].messages` content to avoid re-rendering
// the entire list while streaming a response.
function areSidebarPropsEqual(prev: SidebarProps, next: SidebarProps) {
  // 1. Simple primitives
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

  // 2. Session List Structural Check
  // Check length first
  if (prev.sessions.length !== next.sessions.length) return false;

  // Check metadata of first few sessions (usually where updates happen)
  // We check up to 5 most recent sessions for title/updatedAt changes.
  // This covers the case where a new message updates the 'updatedAt' of the current session
  // or renames it.
  for (let i = 0; i < Math.min(prev.sessions.length, 5); i++) {
      if (
          prev.sessions[i].id !== next.sessions[i].id ||
          prev.sessions[i].updatedAt !== next.sessions[i].updatedAt ||
          prev.sessions[i].title !== next.sessions[i].title ||
          prev.sessions[i].mode !== next.sessions[i].mode
      ) {
          return false;
      }
  }

  // If strict deep equality on messages is required, we return false, 
  // but for Sidebar, we return true to skip the render.
  return true;
}

export default memo(Sidebar, areSidebarPropsEqual);