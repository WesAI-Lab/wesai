import React, { memo, useState, useMemo, useRef, useCallback, useEffect } from 'react';
import { Session, AppMode } from '../types';
import { MessageSquare, Plus, Trash2, Settings, Video, Pencil, Search, PanelLeftClose } from 'lucide-react';
import SettingsModal from './SettingsModal';
import clsx from 'clsx';
import WesAILogo from './WesAILogo';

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
  toggleSidebar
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
  
  const groupedSessions = useMemo(() => {
    const groups: Record<string, Session[]> = {
        'Today': [],
        'Yesterday': [],
        'Previous 7 Days': [],
        'Previous 30 Days': [],
        'Older': []
    };
    
    const filtered = sessions
        .filter(s => !searchQuery.trim() || s.title.toLowerCase().includes(searchQuery.toLowerCase()))
        .sort((a, b) => b.updatedAt - a.updatedAt);
    
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const yesterday = new Date(today); yesterday.setDate(yesterday.getDate() - 1);
    const lastWeek = new Date(today); lastWeek.setDate(lastWeek.getDate() - 7);
    const lastMonth = new Date(today); lastMonth.setDate(lastMonth.getDate() - 30);

    filtered.forEach(session => {
        const date = new Date(session.updatedAt);
        if (date >= today) groups['Today'].push(session);
        else if (date >= yesterday) groups['Yesterday'].push(session);
        else if (date >= lastWeek) groups['Previous 7 Days'].push(session);
        else if (date >= lastMonth) groups['Previous 30 Days'].push(session);
        else groups['Older'].push(session);
    });
    
    return groups;
  }, [sessions, searchQuery]);

  const groupOrder = ['Today', 'Yesterday', 'Previous 7 Days', 'Previous 30 Days', 'Older'];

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
    localStorage.setItem('wesai_sidebar_width', width.toString());
  }, [width]);

  const resize = useCallback((e: MouseEvent) => {
    if (isResizing) {
        let newWidth = e.clientX;
        if (newWidth < 200) newWidth = 200;
        if (newWidth > 400) newWidth = 400;
        setWidth(newWidth);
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
      />

      <div 
        className={clsx(
            "relative h-full bg-[#f9f9f9] dark:bg-[#171717] flex flex-col transition-[width,opacity] ease-in-out shrink-0 z-40 border-r border-zinc-200 dark:border-white/5",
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
            <div className="p-3 pb-0">
                <div className="flex items-center justify-between px-1 mb-6 mt-3">
                     <div className="pl-1">
                        <WesAILogo variant="full" size="small" />
                     </div>

                     <div className="flex items-center gap-1">
                        <button
                            onClick={onNewSession}
                            className="p-1.5 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 transition-colors rounded-md hover:bg-zinc-200/50 dark:hover:bg-white/5"
                            title="New Chat"
                        >
                            <Plus size={18} />
                        </button>
                         
                         {/* Mobile Close */}
                         <button 
                             onClick={onCloseMobile}
                             className="md:hidden p-1.5 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 transition-colors rounded-md hover:bg-zinc-200/50 dark:hover:bg-white/5"
                         >
                             <PanelLeftClose size={18} />
                         </button>
                         
                         {/* Desktop Sidebar Toggle (Close) */}
                         <button 
                             onClick={toggleSidebar}
                             className="hidden md:block p-1.5 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 transition-colors rounded-md hover:bg-zinc-200/50 dark:hover:bg-white/5"
                             title="Close Sidebar"
                         >
                             <PanelLeftClose size={18} />
                         </button>
                     </div>
                </div>
            </div>

            {/* History List */}
            <div className="flex-1 overflow-y-auto custom-scrollbar px-3 pb-2">
                 {sessions.length > 5 && (
                     <div className="px-2 mb-4">
                         <div className="relative">
                             <Search size={14} className="absolute left-2.5 top-2 text-zinc-400" />
                             <input 
                                 type="text" 
                                 value={searchQuery}
                                 onChange={(e) => setSearchQuery(e.target.value)}
                                 placeholder="Search..."
                                 className="w-full bg-zinc-200 dark:bg-zinc-800 rounded-md py-1.5 pl-8 pr-2 text-sm text-zinc-700 dark:text-zinc-200 focus:outline-none placeholder-zinc-400"
                             />
                         </div>
                     </div>
                 )}

                 <div className="space-y-6">
                    {groupOrder.map(groupLabel => {
                        const groupSessions = groupedSessions[groupLabel];
                        if (groupSessions.length === 0) return null;

                        return (
                            <div key={groupLabel}>
                                <div className="px-2.5 text-[11px] font-medium text-zinc-400 dark:text-zinc-500 mb-2">
                                    {groupLabel}
                                </div>
                                <div className="space-y-0.5">
                                    {groupSessions.map(session => (
                                        <div 
                                            key={session.id}
                                            className={clsx(
                                                "group relative flex items-center gap-2 px-2.5 py-2 rounded-lg text-sm cursor-pointer transition-colors",
                                                currentSessionId === session.id 
                                                ? "bg-zinc-200 dark:bg-[#2f2f2f] text-zinc-900 dark:text-zinc-100" 
                                                : "text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/50 dark:hover:bg-zinc-800/50 hover:text-zinc-900 dark:hover:text-zinc-200"
                                            )}
                                            onClick={() => onSelectSession(session.id)}
                                        >
                                            {editingSessionId === session.id ? (
                                                <input 
                                                    type="text"
                                                    value={editTitle}
                                                    onChange={(e) => setEditTitle(e.target.value)}
                                                    onBlur={() => handleSaveEdit(session.id)}
                                                    onKeyDown={(e) => e.key === 'Enter' && handleSaveEdit(session.id)}
                                                    autoFocus
                                                    className="w-full bg-transparent outline-none text-zinc-900 dark:text-zinc-100"
                                                />
                                            ) : (
                                                <>
                                                    <span className="truncate flex-1">{session.title}</span>
                                                    <div className="hidden group-hover:flex items-center absolute right-1 top-1/2 -translate-y-1/2 bg-gradient-to-l from-zinc-200 dark:from-[#2f2f2f] via-zinc-200 dark:via-[#2f2f2f] to-transparent pl-2 pr-1">
                                                        <button 
                                                            onClick={(e) => handleStartEdit(e, session)}
                                                            className="p-1 hover:text-zinc-900 dark:hover:text-white"
                                                        >
                                                            <Pencil size={12} />
                                                        </button>
                                                        <button 
                                                            onClick={(e) => onDeleteSession(session.id, e)}
                                                            className="p-1 hover:text-red-500"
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

            {/* User Profile / Settings */}
            <div className="p-3 border-t border-zinc-200 dark:border-white/5">
                <button 
                    onClick={() => setIsSettingsOpen(true)}
                    className="flex items-center gap-3 w-full p-2 hover:bg-zinc-200 dark:hover:bg-zinc-800 rounded-lg transition-colors text-left"
                >
                    {userAvatar ? (
                        <img src={userAvatar} className="w-8 h-8 rounded-full object-cover" alt="User" />
                    ) : (
                        <div className="w-8 h-8 rounded-full bg-zinc-200 dark:bg-zinc-700 flex items-center justify-center text-xs font-bold text-zinc-600 dark:text-zinc-300">
                             {user?.email?.[0].toUpperCase()}
                        </div>
                    )}
                    <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                            {user?.user_metadata?.full_name || 'Partner'}
                        </div>
                    </div>
                    <Settings size={16} className="text-zinc-400" />
                </button>
            </div>
        </div>

        {/* Resizer */}
        <div
            className="hidden md:block absolute right-0 top-0 bottom-0 w-1 cursor-col-resize hover:bg-blue-500/50 transition-colors z-50"
            onMouseDown={startResizing}
        />
      </div>
    </>
  );
};

export default memo(Sidebar);