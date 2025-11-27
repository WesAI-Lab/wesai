import React, { memo, useState, useMemo, useRef, useCallback, useEffect } from 'react';
import { Session, AppMode } from '../types';
import { MessageSquare, Image, Plus, Trash2, Settings, Video, Pencil, Search, X, GripVertical, Brain, Globe, Zap } from 'lucide-react';
import WesAILogo from './WesAILogo';
import SettingsModal from './SettingsModal';
import clsx from 'clsx';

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
  isOpen: boolean; // Mobile state
  isDesktopOpen: boolean; // Desktop state
  onCloseMobile: () => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  userAvatar: string | null;
  onUpdateAvatar: (avatar: string | null) => void;
}

// Helper to determine date label
const getDateLabel = (timestamp: number) => {
  const date = new Date(timestamp);
  const now = new Date();
  
  // Normalize to start of day for accurate comparison
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  
  const lastWeek = new Date(today);
  lastWeek.setDate(lastWeek.getDate() - 7);
  
  const lastMonth = new Date(today);
  lastMonth.setDate(lastMonth.getDate() - 30);

  // Compare timestamps
  if (date >= today) return 'Today';
  if (date >= yesterday) return 'Yesterday';
  if (date >= lastWeek) return 'Previous 7 Days';
  if (date >= lastMonth) return 'Previous 30 Days';
  return 'Older';
};

const Sidebar: React.FC<SidebarProps> = ({ 
  sessions, 
  currentSessionId, 
  user,
  onSelectSession, 
  onDeleteSession,
  onUpdateSessionTitle,
  onNewSession,
  onSetMode,
  onLogout,
  onClearAllHistory,
  currentMode,
  isOpen,
  isDesktopOpen,
  onCloseMobile,
  theme,
  onToggleTheme,
  userAvatar,
  onUpdateAvatar
}) => {
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  
  // State for delete confirmation
  const [sessionToDelete, setSessionToDelete] = useState<string | null>(null);

  // Resizable Sidebar State
  const [width, setWidth] = useState(() => {
    if (typeof window !== 'undefined') {
        const saved = localStorage.getItem('wesai_sidebar_width');
        return saved ? parseInt(saved) : 288; // Default 18rem (288px)
    }
    return 288;
  });
  const [isResizing, setIsResizing] = useState(false);
  const sidebarRef = useRef<HTMLDivElement>(null);

  // Group sessions by date with Search Filter
  const groupedSessions = useMemo(() => {
    const groups: Record<string, Session[]> = {
        'Today': [],
        'Yesterday': [],
        'Previous 7 Days': [],
        'Previous 30 Days': [],
        'Older': []
    };
    
    // 1. Filter first
    const filteredSessions = sessions.filter(s => {
        if (!searchQuery.trim()) return true;
        return s.title.toLowerCase().includes(searchQuery.toLowerCase());
    });

    // 2. Sort sessions by updatedAt descending
    const sortedSessions = [...filteredSessions].sort((a, b) => b.updatedAt - a.updatedAt);
    
    // 3. Group
    sortedSessions.forEach(session => {
        const label = getDateLabel(session.updatedAt);
        if (groups[label]) {
            groups[label].push(session);
        } else {
            groups['Older'].push(session);
        }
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
    if (editingSessionId === id) {
        if (editTitle.trim()) {
            onUpdateSessionTitle(id, editTitle);
        }
        setEditingSessionId(null);
    }
  };

  const handleCancelEdit = () => {
      setEditingSessionId(null);
      setEditTitle('');
  };

  const handleKeyDown = (e: React.KeyboardEvent, id: string) => {
    if (e.key === 'Enter') {
        handleSaveEdit(id);
    } else if (e.key === 'Escape') {
        handleCancelEdit();
    }
  };

  // Resizing Logic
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
        // limit between 240px and 500px
        let newWidth = e.clientX;
        if (newWidth < 240) newWidth = 240;
        if (newWidth > 500) newWidth = 500;
        setWidth(newWidth);
    }
  }, [isResizing]);

  useEffect(() => {
    if (isResizing) {
        window.addEventListener('mousemove', resize);
        window.addEventListener('mouseup', stopResizing);
        // Add class to body to prevent selection while dragging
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
        document.body.style.cursor = '';
        document.body.classList.remove('select-none');
    };
  }, [isResizing, resize, stopResizing]);

  return (
    <>
      {/* Settings Modal */}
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

      {/* Delete Confirmation Modal */}
      {sessionToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div 
                className="absolute inset-0 bg-black/60 backdrop-blur-sm transition-opacity"
                onClick={(e) => {
                    e.stopPropagation();
                    setSessionToDelete(null);
                }}
            />
            <div className="relative w-full max-w-sm bg-surface border border-zinc-200 dark:border-white/10 rounded-xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
                 <div className="p-6">
                     <div className="flex items-center gap-4 mb-4">
                         <div className="w-10 h-10 rounded-full bg-red-100 dark:bg-red-900/30 flex items-center justify-center text-red-600 dark:text-red-400 shrink-0 border border-red-500/20">
                             <Trash2 size={20} />
                         </div>
                         <div>
                             <h3 className="text-lg font-semibold text-zinc-900 dark:text-white">Delete Chat?</h3>
                             <p className="text-sm text-zinc-500 dark:text-gray-400">This action cannot be undone.</p>
                         </div>
                     </div>
                     
                     <div className="flex justify-end gap-3 mt-4">
                         <button 
                             onClick={(e) => {
                                 e.stopPropagation();
                                 setSessionToDelete(null);
                             }}
                             className="px-4 py-2 text-sm font-medium text-zinc-700 dark:text-gray-300 hover:bg-zinc-100 dark:hover:bg-white/5 rounded-lg transition-colors border border-transparent hover:border-zinc-200 dark:hover:border-white/5"
                         >
                             Cancel
                         </button>
                         <button 
                             onClick={(e) => {
                                 onDeleteSession(sessionToDelete, e);
                                 setSessionToDelete(null);
                             }}
                             className="px-4 py-2 text-sm font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg shadow-sm transition-colors ring-1 ring-red-700"
                         >
                             Delete
                         </button>
                     </div>
                 </div>
            </div>
        </div>
      )}

      {/* Mobile Overlay */}
      {isOpen && (
        <div 
          className="fixed inset-0 bg-black/60 z-20 md:hidden backdrop-blur-sm"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      {/* Sidebar Content */}
      <div 
        ref={sidebarRef}
        className={clsx(
            "fixed md:relative inset-y-0 left-0 z-30 bg-surface border-r border-black/5 dark:border-white/5 flex flex-col transition-all ease-in-out overflow-hidden group/sidebar",
            // Responsive width logic: Mobile w-72, Desktop varies
            "w-72 max-w-[85vw]", 
            // Visibility logic
            isOpen ? "translate-x-0" : "-translate-x-full",
            "md:translate-x-0",
            // Desktop width & opacity logic with dynamic variable
            isDesktopOpen 
                ? "md:w-[var(--sidebar-width)] md:opacity-100" 
                : "md:w-0 md:opacity-0 md:border-r-0",
            // Disable transition during resize for performance
            isResizing ? "duration-0" : "duration-300"
        )}
        style={{ '--sidebar-width': `${width}px` } as React.CSSProperties}
      >
        <div className="w-full flex flex-col h-full min-w-[15rem]">
            {/* Header Area (Sticky) */}
            <div className="shrink-0 bg-surface z-10">
                {/* Brand & New Chat */}
                <div className="p-4 pb-2">
                    <div className="flex items-center gap-3 mb-4">
                        <WesAILogo variant="icon" size="small" />
                        <div className="overflow-hidden">
                            <h1 className="text-zinc-900 dark:text-white font-bold text-lg tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-blue-600 via-purple-600 to-pink-600 dark:from-blue-400 dark:via-purple-400 dark:to-pink-500 whitespace-nowrap">
                                WesAI
                            </h1>
                            <span className="text-[10px] text-zinc-500 dark:text-zinc-500 bg-black/5 dark:bg-white/5 px-1.5 py-0.5 rounded border border-black/5 dark:border-white/5 whitespace-nowrap">v2.3 Codex</span>
                        </div>
                    </div>

                    <button 
                        onClick={onNewSession}
                        className="w-full flex items-center gap-2 justify-center bg-white border-zinc-200 dark:bg-white/5 hover:bg-zinc-50 dark:hover:bg-white/10 text-zinc-800 dark:text-white p-2.5 rounded-lg border dark:border-white/5 transition-all hover:border-zinc-300 dark:hover:border-white/20 group shadow-sm dark:shadow-none mb-3"
                        aria-label="Start a new chat"
                    >
                        <Plus size={16} className="text-zinc-500 dark:text-gray-400 group-hover:text-zinc-800 dark:group-hover:text-white" />
                        <span className="font-medium text-sm whitespace-nowrap">New Chat</span>
                    </button>
                    
                    {/* Search Bar */}
                    <div className="relative group">
                        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                            <Search size={14} className="text-zinc-400 dark:text-zinc-500 group-focus-within:text-primary transition-colors" />
                        </div>
                        <input 
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Search threads..."
                            className="w-full bg-zinc-100 dark:bg-black/20 border border-transparent focus:bg-white dark:focus:bg-black/40 border-zinc-200 dark:border-white/5 focus:border-primary/30 dark:focus:border-primary/30 rounded-lg py-2 pl-9 pr-8 text-xs text-zinc-900 dark:text-zinc-200 placeholder-zinc-500 dark:placeholder-zinc-600 focus:outline-none transition-all"
                        />
                        {searchQuery && (
                            <button 
                                onClick={() => setSearchQuery('')}
                                className="absolute inset-y-0 right-0 pr-2 flex items-center text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 transition-colors"
                            >
                                <X size={14} />
                            </button>
                        )}
                    </div>
                </div>

                {/* Mode Selectors */}
                <div className="px-3 pb-3 border-b border-black/5 dark:border-white/5">
                    <div className="grid grid-cols-6 gap-1" role="group" aria-label="App Modes">
                        <button 
                            onClick={() => onSetMode(AppMode.CHAT)}
                            title="Assistant Mode"
                            className={clsx(
                                "flex items-center justify-center py-2 rounded-lg transition-colors",
                                currentMode === AppMode.CHAT 
                                  ? "bg-primary/10 text-primary" 
                                  : "text-zinc-500 dark:text-zinc-400 hover:bg-black/5 dark:hover:bg-white/5"
                            )}
                        >
                            <MessageSquare size={18} />
                        </button>
                        <button 
                            onClick={() => onSetMode(AppMode.FAST)}
                            title="Fast Mode"
                            className={clsx(
                                "flex items-center justify-center py-2 rounded-lg transition-colors",
                                currentMode === AppMode.FAST 
                                  ? "bg-yellow-500/10 text-yellow-600 dark:text-yellow-400" 
                                  : "text-zinc-500 dark:text-zinc-400 hover:bg-black/5 dark:hover:bg-white/5"
                            )}
                        >
                            <Zap size={18} />
                        </button>
                        <button 
                            onClick={() => onSetMode(AppMode.SEARCH)}
                            title="Search Grounding Mode"
                            className={clsx(
                                "flex items-center justify-center py-2 rounded-lg transition-colors",
                                currentMode === AppMode.SEARCH 
                                  ? "bg-orange-500/10 text-orange-600 dark:text-orange-400" 
                                  : "text-zinc-500 dark:text-zinc-400 hover:bg-black/5 dark:hover:bg-white/5"
                            )}
                        >
                            <Globe size={18} />
                        </button>
                        <button 
                            onClick={() => onSetMode(AppMode.THINKING)}
                            title="Thinking Mode"
                            className={clsx(
                                "flex items-center justify-center py-2 rounded-lg transition-colors",
                                currentMode === AppMode.THINKING 
                                  ? "bg-teal-500/10 text-teal-600 dark:text-teal-400" 
                                  : "text-zinc-500 dark:text-zinc-400 hover:bg-black/5 dark:hover:bg-white/5"
                            )}
                        >
                            <Brain size={18} />
                        </button>
                        <button 
                            onClick={() => onSetMode(AppMode.VIDEO)}
                            title="Video Analysis"
                            className={clsx(
                                "flex items-center justify-center py-2 rounded-lg transition-colors",
                                currentMode === AppMode.VIDEO 
                                  ? "bg-pink-500/10 text-pink-600 dark:text-pink-400" 
                                  : "text-zinc-500 dark:text-zinc-400 hover:bg-black/5 dark:hover:bg-white/5"
                            )}
                        >
                            <Video size={18} />
                        </button>
                        <button 
                            onClick={() => onSetMode(AppMode.IMAGE)}
                            title="Image Generation"
                            className={clsx(
                                "flex items-center justify-center py-2 rounded-lg transition-colors",
                                currentMode === AppMode.IMAGE 
                                  ? "bg-purple-500/10 text-purple-600 dark:text-purple-400" 
                                  : "text-zinc-500 dark:text-zinc-400 hover:bg-black/5 dark:hover:bg-white/5"
                            )}
                        >
                            <Image size={18} />
                        </button>
                    </div>
                </div>
            </div>

            {/* Scrollable History List */}
            <div className="flex-1 overflow-y-auto custom-scrollbar px-3 py-4">
                {sessions.length === 0 ? (
                    <div className="text-center py-8">
                        <div className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-zinc-100 dark:bg-white/5 mb-2">
                            <MessageSquare size={16} className="text-zinc-400" />
                        </div>
                        <p className="text-xs text-zinc-500 dark:text-zinc-500">No history yet.</p>
                    </div>
                ) : (
                    <div className="space-y-5">
                         {/* Check if search has results */}
                         {Object.values(groupedSessions).every((g: Session[]) => g.length === 0) && searchQuery && (
                            <div className="text-center py-8">
                                <p className="text-xs text-zinc-500 dark:text-zinc-500">No matches found for "{searchQuery}"</p>
                            </div>
                         )}

                        {groupOrder.map(groupLabel => {
                            const groupSessions = groupedSessions[groupLabel];
                            if (groupSessions.length === 0) return null;

                            return (
                                <div key={groupLabel}>
                                    <div className="px-2 text-[10px] font-bold text-zinc-400 dark:text-zinc-600 uppercase tracking-widest mb-2 opacity-80 sticky top-0 bg-surface/95 backdrop-blur z-0 py-1">
                                        {groupLabel}
                                    </div>
                                    <div className="space-y-0.5">
                                        {groupSessions.map(session => (
                                            <div 
                                                key={session.id}
                                                role="listitem"
                                                className={clsx(
                                                    "group flex items-center justify-between px-3 py-2.5 rounded-lg text-sm transition-all cursor-pointer relative",
                                                    currentSessionId === session.id 
                                                    ? "bg-black/5 dark:bg-white/10 text-zinc-900 dark:text-white font-medium shadow-sm" 
                                                    : "text-zinc-600 dark:text-gray-400 hover:bg-black/5 dark:hover:bg-white/5 hover:text-zinc-900 dark:hover:text-gray-200"
                                                )}
                                                onClick={() => onSelectSession(session.id)}
                                                onDoubleClick={(e) => handleStartEdit(e, session)}
                                            >
                                                {editingSessionId === session.id ? (
                                                    <input 
                                                        type="text"
                                                        value={editTitle}
                                                        onChange={(e) => setEditTitle(e.target.value)}
                                                        onBlur={() => handleSaveEdit(session.id)}
                                                        onKeyDown={(e) => handleKeyDown(e, session.id)}
                                                        onClick={(e) => e.stopPropagation()}
                                                        className="flex-1 bg-transparent border border-primary/50 rounded px-1 py-0.5 text-sm text-zinc-900 dark:text-white focus:outline-none min-w-0"
                                                        autoFocus
                                                    />
                                                ) : (
                                                    <div className="flex items-center gap-2 overflow-hidden flex-1">
                                                        {/* Icon indicator based on mode */}
                                                        <span className={clsx(
                                                            "shrink-0",
                                                            session.mode === 'image' ? "text-purple-500" :
                                                            session.mode === 'video' ? "text-pink-500" :
                                                            session.mode === 'thinking' ? "text-teal-500" :
                                                            session.mode === 'search' ? "text-orange-500" :
                                                            session.mode === 'fast' ? "text-yellow-500" :
                                                            "text-zinc-400"
                                                        )}>
                                                            {session.mode === 'image' ? <Image size={12} /> :
                                                             session.mode === 'video' ? <Video size={12} /> :
                                                             session.mode === 'thinking' ? <Brain size={12} /> :
                                                             session.mode === 'search' ? <Globe size={12} /> :
                                                             session.mode === 'fast' ? <Zap size={12} /> :
                                                             <MessageSquare size={12} />}
                                                        </span>
                                                        <span className="truncate" title={session.title}>
                                                            {session.title}
                                                        </span>
                                                    </div>
                                                )}

                                                {/* Action Buttons */}
                                                {editingSessionId !== session.id && (
                                                    <div className={clsx(
                                                        "flex items-center gap-1 absolute right-2 pl-4 transition-opacity",
                                                        // Always show actions on hover, or if focused.
                                                        "opacity-0 group-hover:opacity-100",
                                                        // Ensure long titles don't overlap actions messily
                                                        "bg-gradient-to-l from-surface via-surface to-transparent dark:from-[#18181b] dark:via-[#18181b]"
                                                    )}>
                                                        <button 
                                                            onClick={(e) => handleStartEdit(e, session)}
                                                            className="p-1.5 rounded-md hover:bg-black/10 dark:hover:bg-white/10 text-zinc-400 hover:text-zinc-900 dark:hover:text-white transition-colors"
                                                            title="Rename Session"
                                                            aria-label={`Rename session ${session.title}`}
                                                        >
                                                            <Pencil size={12} />
                                                        </button>
                                                        <button 
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                setSessionToDelete(session.id);
                                                            }}
                                                            className="p-1.5 rounded-md hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400 transition-colors"
                                                            title="Delete Session"
                                                            aria-label={`Delete session ${session.title}`}
                                                        >
                                                            <Trash2 size={12} />
                                                        </button>
                                                    </div>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* Footer (Sticky Bottom) */}
            <div className="p-4 border-t border-black/5 dark:border-white/5 bg-surface z-10 shrink-0">
                <button 
                    onClick={() => setIsSettingsOpen(true)}
                    className="w-full flex items-center gap-3 text-zinc-600 dark:text-gray-400 hover:text-zinc-900 dark:hover:text-white transition-colors text-xs p-2.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 group"
                    aria-label="Open Settings"
                >
                    <Settings size={16} className="group-hover:rotate-90 transition-transform duration-500 shrink-0" />
                    <span className="font-medium truncate">Settings & Preferences</span>
                </button>
            </div>
        </div>
        
        {/* Resizer Handle - Desktop Only */}
        <div
            className={clsx(
                "hidden md:block absolute right-0 top-0 bottom-0 w-1 cursor-col-resize z-40 transition-colors delay-100",
                isResizing 
                    ? "bg-primary" 
                    : "bg-transparent hover:bg-primary/50"
            )}
            onMouseDown={startResizing}
        >
             {/* Visual Grip Indicator (Optional) - Centered vertically */}
             <div className={clsx(
                 "absolute top-1/2 -translate-y-1/2 -left-1 w-3 h-8 flex items-center justify-center transition-opacity duration-200",
                 isResizing ? "opacity-100" : "opacity-0 group-hover/sidebar:opacity-50"
             )}>
                 <div className="w-1 h-4 rounded-full bg-zinc-300 dark:bg-zinc-600" />
             </div>
        </div>
      </div>
    </>
  );
};

// Check properties for re-render optimization
const areSidebarPropsEqual = (prev: SidebarProps, next: SidebarProps) => {
  // Shallow check for primitives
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

  const prevSessions = prev.sessions as Session[];
  const nextSessions = next.sessions as Session[];

  // Check array length
  if (prevSessions.length !== nextSessions.length) {
    return false;
  }

  // Deep check session list changes (title/updatedAt)
  for (let i = 0; i < prevSessions.length; i++) {
    const s1 = prevSessions[i];
    const s2 = nextSessions[i];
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

export default memo(Sidebar, areSidebarPropsEqual);