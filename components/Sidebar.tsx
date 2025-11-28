import React, { memo, useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { Session, AppMode } from '../types';
import { Plus, Trash2, Settings, Pencil, Search, PanelLeftClose } from 'lucide-react';
import SettingsModal from './SettingsModal';
import Tooltip from './Tooltip';
import clsx from 'clsx';
import WesAILogo from './WesAILogo';
import { groupSessionsByDate, GROUP_ORDER } from '../utils/sessionUtils';

interface SidebarProps {
  sessions: Session[];
  currentSessionId: string | null;
  currentMode: AppMode;
  user: any;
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

const areSidebarPropsEqual = (prev: SidebarProps, next: SidebarProps) => {
  // 1. Check simple scalar props & critical references
  if (
    prev.currentSessionId !== next.currentSessionId ||
    prev.currentMode !== next.currentMode ||
    prev.isOpen !== next.isOpen ||
    prev.isDesktopOpen !== next.isDesktopOpen ||
    prev.theme !== next.theme ||
    prev.userAvatar !== next.userAvatar ||
    prev.user !== next.user // Check reference for User object updates
  ) {
    return false;
  }

  // 2. Check Sessions array efficiently
  // We only care if ID, Title, UpdatedAt, or Mode changes for the list display.
  // We explicitly ignore deep changes to 'messages' to prevent re-renders during streaming.
  if (prev.sessions.length !== next.sessions.length) return false;

  for (let i = 0; i < prev.sessions.length; i++) {
    const s1 = prev.sessions[i];
    const s2 = next.sessions[i];
    
    if (
        s1.id !== s2.id ||
        s1.title !== s2.title ||
        s1.updatedAt !== s2.updatedAt ||
        s1.mode !== s2.mode
    ) {
        return false;
    }
  }

  return true;
};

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
  
  // Resizable Sidebar State
  const [width, setWidth] = useState(() => {
    if (typeof window !== 'undefined') {
        const saved = localStorage.getItem('wesai_sidebar_width');
        return saved ? parseInt(saved) : 260; 
    }
    return 260;
  });
  const [isResizing, setIsResizing] = useState(false);
  
  // Optimization: Use ref for animation frame to throttle resize updates
  const animationFrame = useRef<number | null>(null);
  
  // Use utility for grouping logic
  const groupedSessions = useMemo(() => {
    return groupSessionsByDate(sessions, searchQuery);
  }, [sessions, searchQuery]);

  const handleStartEdit = (e: React.MouseEvent, session: Session) => {
    e.stopPropagation();
    setEditingSessionId(session.id);
    setEditTitle(session.title);
  };

  const handleSaveEdit = (id: string) => {
    if (editingSessionId === id && editTitle.trim()) {
        onUpdateSessionTitle(id, editTitle);
    }
    setEditingSessionId(null);
  };

  const startResizing = useCallback((e: React.MouseEvent) => {
    setIsResizing(true);
    e.preventDefault();
  }, []);

  const stopResizing = useCallback(() => {
    setIsResizing(false);
    if (animationFrame.current) cancelAnimationFrame(animationFrame.current);
    localStorage.setItem('wesai_sidebar_width', width.toString());
  }, [width]);

  const resize = useCallback((e: MouseEvent) => {
    if (isResizing) {
        // Optimization: Throttle resizing using requestAnimationFrame
        if (animationFrame.current) cancelAnimationFrame(animationFrame.current);
        
        animationFrame.current = requestAnimationFrame(() => {
            let newWidth = e.clientX;
            if (newWidth < 220) newWidth = 220; 
            if (newWidth > 450) newWidth = 450;
            setWidth(newWidth);
        });
    }
  }, [isResizing]);

  useEffect(() => {
    if (isResizing) {
        window.addEventListener('mousemove', resize);
        window.addEventListener('mouseup', stopResizing);
        document.body.style.cursor = 'col-resize';
        document.body.classList.add('select-none');
    } else {
        window.removeEventListener('mousemove', resize);
        window.removeEventListener('mouseup', stopResizing);
        document.body.style.cursor = '';
        document.body.classList.remove('select-none');
    }
    return () => {
        window.removeEventListener('mousemove', resize);
        window.removeEventListener('mouseup', stopResizing);
        if (animationFrame.current) cancelAnimationFrame(animationFrame.current);
    };
  }, [isResizing, resize, stopResizing]);

  return (
    <>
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
            {/* Header & Primary Actions */}
            <div className="px-3 pt-4 pb-2 shrink-0">
                <div className="flex items-center justify-between px-1 mb-4">
                     <div className="pl-1">
                        <WesAILogo variant="full" size="small" />
                     </div>

                     <div className="flex items-center gap-1">
                         {/* Mobile Close */}
                         <button 
                             onClick={onCloseMobile}
                             className="md:hidden p-1.5 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 transition-colors rounded-md hover:bg-zinc-200/50 dark:hover:bg-white/5"
                             aria-label="Close sidebar"
                         >
                             <PanelLeftClose size={18} />
                         </button>
                         
                         {/* Desktop Sidebar Toggle (Close) */}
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

                {/* Primary CTA: New Thread */}
                <Tooltip content="Start Fresh Conversation" side="bottom" className="w-full">
                    <button
                        onClick={onNewSession}
                        className="w-full flex items-center justify-center gap-2 px-3 py-2.5 bg-zinc-900 dark:bg-white border border-transparent rounded-xl hover:bg-zinc-800 dark:hover:bg-zinc-200 text-white dark:text-black transition-all duration-200 shadow-sm hover:shadow group mb-3 font-medium text-sm"
                    >
                        <Plus size={16} />
                        <span>New Thread</span>
                    </button>
                </Tooltip>

                 {/* Search Bar */}
                 {sessions.length > 0 && (
                     <div className="relative mb-2 group">
                         <Search size={14} className="absolute left-3 top-2.5 text-zinc-400 group-focus-within:text-primary transition-colors" />
                         <input 
                             type="text" 
                             value={searchQuery}
                             onChange={(e) => setSearchQuery(e.target.value)}
                             placeholder="Search history..."
                             className="w-full bg-zinc-100 dark:bg-zinc-800/50 rounded-lg py-2 pl-9 pr-3 text-sm text-zinc-700 dark:text-zinc-200 focus:outline-none focus:bg-white dark:focus:bg-zinc-800 focus:ring-1 focus:ring-zinc-300 dark:focus:ring-zinc-700 transition-all placeholder-zinc-400 border border-transparent focus:border-zinc-200 dark:focus:border-zinc-700"
                         />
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
                                        <div 
                                            key={session.id}
                                            role="button"
                                            tabIndex={0}
                                            className={clsx(
                                                "group relative flex items-center gap-2 px-3 py-2.5 rounded-lg text-sm cursor-pointer transition-all duration-200",
                                                currentSessionId === session.id 
                                                ? "bg-gradient-to-r from-zinc-100 to-transparent dark:from-white/10 dark:to-transparent text-zinc-900 dark:text-zinc-100 font-medium border-l-2 border-primary" 
                                                : "text-zinc-600 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-800/50 hover:text-zinc-900 dark:hover:text-zinc-200 border-l-2 border-transparent"
                                            )}
                                            onClick={() => onSelectSession(session.id)}
                                            onKeyDown={(e) => e.key === 'Enter' && onSelectSession(session.id)}
                                            title={session.title}
                                        >
                                            {editingSessionId === session.id ? (
                                                <input 
                                                    type="text"
                                                    value={editTitle}
                                                    onChange={(e) => setEditTitle(e.target.value)}
                                                    onBlur={() => handleSaveEdit(session.id)}
                                                    onKeyDown={(e) => e.key === 'Enter' && handleSaveEdit(session.id)}
                                                    autoFocus
                                                    className="w-full bg-transparent outline-none text-zinc-900 dark:text-zinc-100 font-medium px-1 border-b border-primary/50"
                                                />
                                            ) : (
                                                <>
                                                    <span className="truncate flex-1">
                                                        {session.title}
                                                    </span>
                                                    {/* Hover Actions */}
                                                    <div className="hidden group-hover:flex items-center absolute right-2 top-1/2 -translate-y-1/2 bg-gradient-to-l from-zinc-100 dark:from-[#2a2a2a] via-zinc-100 dark:via-[#2a2a2a] to-transparent pl-3 rounded-r-lg">
                                                        <button 
                                                            onClick={(e) => handleStartEdit(e, session)}
                                                            className="p-1.5 hover:text-zinc-900 dark:hover:text-white transition-colors"
                                                            title="Rename"
                                                            aria-label="Rename session"
                                                        >
                                                            <Pencil size={12} />
                                                        </button>
                                                        <button 
                                                            onClick={(e) => onDeleteSession(session.id, e)}
                                                            className="p-1.5 hover:text-red-500 transition-colors"
                                                            title="Delete"
                                                            aria-label="Delete session"
                                                        >
                                                            <Trash2 size={12} />
                                                        </button>
                                                    </div>
                                                </>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            </div>
                        );
                    })}
                 </div>
            </div>

            {/* User Profile / Settings (Glass Effect) */}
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
            {/* Visual Line inside the hit area */}
            <div className="absolute right-1/2 top-0 bottom-0 w-[1px] bg-transparent group-hover:bg-primary/50 transition-colors delay-75 shadow-[0_0_4px_rgba(59,130,246,0.5)]" />
        </div>
      </div>
    </>
  );
};

export default memo(Sidebar, areSidebarPropsEqual);