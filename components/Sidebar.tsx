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
  theme,
  onToggleTheme,
  onLogout,
  onClearAllHistory,
  userAvatar,
  onUpdateAvatar,
  toggleSidebar,
  onRestartTour
}) => {
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  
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

  const clearSearch = () => setSearchQuery('');

  return (
    <>
      {/* Lazy Loaded Settings Modal wrapped in Suspense */}
      {isSettingsOpen && (
        <Suspense fallback={null}>
          <SettingsModal 
            isOpen={isSettingsOpen}
            onClose={() => setIsSettingsOpen(false)}
            user={user}
            onSignOut={onLogout}
            onClearAllHistory={onClearAllHistory}
            theme={theme}
            onToggleTheme={onToggleTheme}
            userAvatar={userAvatar}
            onUpdateAvatar={onUpdateAvatar}
            onRestartTour={onRestartTour}
          />
        </Suspense>
      )}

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
                         
                         <Tooltip content="Collapse Sidebar" side="right">
                            <button 
                                onClick={toggleSidebar}
                                className="hidden md:block p-1.5 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 transition-colors rounded-md hover:bg-zinc-200/50 dark:hover:bg-white/5"
                            >
                                <PanelLeftClose size={18} />
                            </button>
                         </Tooltip>
                     </div>
                </div>

                <Tooltip content="Start Fresh Conversation" side="bottom" className="w-full">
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
                             className="w-full bg-zinc-100 dark:bg-zinc-800/50 rounded-lg py-2 pl-9 pr-8 text-sm text-zinc-700 dark:text-zinc-200 focus:outline-none focus:bg-white dark:focus:bg-zinc-800 focus:ring-1 focus:ring-zinc-300 dark:focus:ring-zinc-700 transition-all placeholder-zinc-400 border border-transparent focus:border-zinc-200 dark:focus:border-zinc-700"
                         />
                         {searchQuery && (
                             <button 
                                onClick={clearSearch}
                                className="absolute right-2 top-2 p-0.5 text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200 rounded-full hover:bg-zinc-200 dark:hover:bg-white/10 transition-colors"
                             >
                                 <X size={14} />
                             </button>
                         )}
                     </div>
                 )}
            </div>

            {/* History List */}
            <div className="flex-1 overflow-y-auto custom-scrollbar px-3 pb-2">
                 <div className="space-y-6 mt-2">
                    {GROUP_ORDER.map(groupLabel => {
                        const groupSessions = groupedSessions[groupLabel];
                        if (groupSessions.length === 0) return null;

                        return (
                            <div key={groupLabel}>
                                <div className="px-3 text-[10px] font-semibold text-zinc-400 dark:text-zinc-500 mb-2 uppercase tracking-wide opacity-80">
                                    {groupLabel}
                                </div>
                                <div className="space-y-0.5">
                                    {groupSessions.map(session => (
                                        <SessionItem 
                                            key={session.id}
                                            session={session}
                                            isActive={currentSessionId === session.id}
                                            editingId={editingSessionId}
                                            editTitle={editTitle}
                                            setEditTitle={setEditTitle}
                                            onSelect={onSelectSession}
                                            onStartEdit={handleStartEdit}
                                            onDelete={onDeleteSession}
                                            onSaveEdit={handleSaveEdit}
                                        />
                                    ))}
                                </div>
                            </div>
                        );
                    })}
                    {sessions.length > 0 && Object.values(groupedSessions).every(g => g.length === 0) && (
                        <div className="text-center py-8 text-zinc-400 text-sm">
                            No conversations found matching "{searchQuery}"
                        </div>
                    )}
                 </div>
            </div>

            {/* User Profile */}
            <div className="p-3 border-t border-zinc-200 dark:border-white/5 bg-white/50 dark:bg-black/20 backdrop-blur-sm">
                <Tooltip content="Settings & Profile" side="top" className="w-full">
                    <button 
                        id="tour-settings"
                        onClick={() => setIsSettingsOpen(true)}
                        className="flex items-center gap-3 w-full p-2.5 hover:bg-white dark:hover:bg-zinc-800 rounded-xl transition-all duration-200 text-left group border border-transparent hover:border-zinc-200 dark:hover:border-white/5 hover:shadow-sm"
                        aria-label="Open settings"
                    >
                        {userAvatar ? (
                            <img src={userAvatar} className="w-8 h-8 rounded-full object-cover ring-2 ring-white/10" alt="User" />
                        ) : (
                            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center text-xs font-bold text-white shadow-sm">
                                {user?.email?.[0].toUpperCase()}
                            </div>
                        )}
                        <div className="flex-1 min-w-0">
                            <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate group-hover:text-primary transition-colors">
                                {user?.user_metadata?.full_name || 'Partner'}
                            </div>
                            <div className="text-[10px] text-zinc-500 dark:text-zinc-400 truncate">
                                Settings & Preferences
                            </div>
                        </div>
                        <Settings size={16} className="text-zinc-400 group-hover:rotate-45 transition-transform duration-300" />
                    </button>
                </Tooltip>
            </div>
        </div>

        {/* Resizer Handle */}
        <div
            className="hidden md:block absolute right-0 top-0 bottom-0 w-3 cursor-col-resize z-50 group hover:bg-transparent -mr-1.5"
            onMouseDown={startResizing}
        >
            <div className="absolute right-1/2 top-0 bottom-0 w-[1px] bg-transparent group-hover:bg-primary/50 transition-colors delay-75 shadow-[0_0_4px_rgba(59,130,246,0.5)]" />
        </div>
      </div>
    </>
  );
};

// Advanced Memoization:
// Only re-render Sidebar if relevant props change.
// CRITICAL: We intentionally ignore changes to 'messages' content within sessions
// to prevent sidebar thrashing during streaming.
function arePropsEqual(prev: SidebarProps, next: SidebarProps) {
    if (prev.currentSessionId !== next.currentSessionId) return false;
    if (prev.isOpen !== next.isOpen) return false;
    if (prev.isDesktopOpen !== next.isDesktopOpen) return false;
    if (prev.user !== next.user) return false;
    if (prev.theme !== next.theme) return false;
    if (prev.userAvatar !== next.userAvatar) return false;
    if (prev.sessions.length !== next.sessions.length) return false;

    // Deep check of session metadata (ID, Title, Mode, UpdateTime)
    // This allows us to ignore message content updates
    for (let i = 0; i < prev.sessions.length; i++) {
        const s1 = prev.sessions[i];
        const s2 = next.sessions[i];
        if (s1.id !== s2.id) return false;
        if (s1.title !== s2.title) return false;
        if (s1.updatedAt !== s2.updatedAt) return false;
        if (s1.mode !== s2.mode) return false;
    }

    return true;
}

export default memo(Sidebar, arePropsEqual);