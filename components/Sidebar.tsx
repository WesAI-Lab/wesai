import React, { memo, useState, useMemo } from 'react';
import { Session, AppMode } from '../types';
import { MessageSquare, Image, Plus, Trash2, Settings, Video, Pencil, AlertTriangle } from 'lucide-react';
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
  
  // State for delete confirmation
  const [sessionToDelete, setSessionToDelete] = useState<string | null>(null);

  // Group sessions by date
  const groupedSessions = useMemo(() => {
    const groups: Record<string, Session[]> = {
        'Today': [],
        'Yesterday': [],
        'Previous 7 Days': [],
        'Previous 30 Days': [],
        'Older': []
    };
    
    // Sort sessions by updatedAt descending to ensure most recent are at top
    const sortedSessions = [...sessions].sort((a, b) => b.updatedAt - a.updatedAt);
    
    sortedSessions.forEach(session => {
        const label = getDateLabel(session.updatedAt);
        if (groups[label]) {
            groups[label].push(session);
        } else {
            groups['Older'].push(session);
        }
    });
    
    return groups;
  }, [sessions]);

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
      <div className={clsx(
        "fixed md:relative inset-y-0 left-0 z-30 bg-surface border-r border-black/5 dark:border-white/5 flex flex-col transition-all duration-300 ease-in-out overflow-hidden",
        "w-72 max-w-[85vw]", // Mobile safety constraint
        isOpen ? "translate-x-0" : "-translate-x-full",
        "md:translate-x-0",
        isDesktopOpen ? "md:w-72 md:opacity-100" : "md:w-0 md:opacity-0 md:border-r-0"
      )}>
        <div className="w-72 flex flex-col h-full min-w-[18rem]">
            {/* Header */}
            <div className="p-4 border-b border-black/5 dark:border-white/5">
                <div className="flex items-center gap-3 mb-6">
                    <WesAILogo variant="icon" size="small" />
                    <div>
                        <h1 className="text-zinc-900 dark:text-white font-bold text-lg tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-blue-600 via-purple-600 to-pink-600 dark:from-blue-400 dark:via-purple-400 dark:to-pink-500">
                            WesAI
                        </h1>
                        <span className="text-xs text-zinc-500 dark:text-zinc-500 bg-black/5 dark:bg-white/5 px-1.5 py-0.5 rounded border border-black/5 dark:border-white/5">v2.2 Codex</span>
                    </div>
                </div>

                <button 
                    onClick={onNewSession}
                    className="w-full flex items-center gap-2 justify-center bg-white border-zinc-200 dark:bg-white/5 hover:bg-zinc-50 dark:hover:bg-white/10 text-zinc-800 dark:text-white p-3 rounded-lg border dark:border-white/5 transition-all hover:border-zinc-300 dark:hover:border-white/20 group shadow-sm dark:shadow-none"
                    aria-label="Start a new chat"
                >
                    <Plus size={18} className="text-zinc-500 dark:text-gray-400 group-hover:text-zinc-800 dark:group-hover:text-white" />
                    <span className="font-medium">New Chat</span>
                </button>
            </div>

            {/* Navigation */}
            <div className="px-3 py-4 flex-1 overflow-y-auto custom-scrollbar">
                <div className="space-y-1 mb-6" role="group" aria-label="App Modes">
                    <button 
                        onClick={() => onSetMode(AppMode.CHAT)}
                        className={clsx(
                            "w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors",
                            currentMode === AppMode.CHAT 
                              ? "bg-primary/10 text-primary border border-primary/20" 
                              : "text-zinc-600 dark:text-gray-400 hover:text-zinc-900 dark:hover:text-gray-200 hover:bg-black/5 dark:hover:bg-white/5"
                        )}
                        aria-pressed={currentMode === AppMode.CHAT}
                    >
                        <MessageSquare size={18} />
                        Assistant
                    </button>
                    <button 
                        onClick={() => onSetMode(AppMode.VIDEO)}
                        className={clsx(
                            "w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors",
                            currentMode === AppMode.VIDEO 
                              ? "bg-pink-500/10 text-pink-600 dark:text-pink-400 border border-pink-500/20" 
                              : "text-zinc-600 dark:text-gray-400 hover:text-zinc-900 dark:hover:text-gray-200 hover:bg-black/5 dark:hover:bg-white/5"
                        )}
                        aria-pressed={currentMode === AppMode.VIDEO}
                    >
                        <Video size={18} />
                        Video Analysis
                    </button>
                    <button 
                        onClick={() => onSetMode(AppMode.IMAGE)}
                        className={clsx(
                            "w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors",
                            currentMode === AppMode.IMAGE 
                              ? "bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20" 
                              : "text-zinc-600 dark:text-gray-400 hover:text-zinc-900 dark:hover:text-gray-200 hover:bg-black/5 dark:hover:bg-white/5"
                        )}
                        aria-pressed={currentMode === AppMode.IMAGE}
                    >
                        <Image size={18} />
                        Image Generation
                    </button>
                </div>

                <div className="text-xs font-semibold text-zinc-400 dark:text-zinc-600 uppercase tracking-wider mb-2 px-3">
                    History
                </div>
                
                <div className="space-y-4" role="list">
                    {sessions.length === 0 ? (
                        <div className="px-3 text-sm text-zinc-500 italic">No stored sessions.</div>
                    ) : (
                        groupOrder.map(groupLabel => {
                            const groupSessions = groupedSessions[groupLabel];
                            if (groupSessions.length === 0) return null;

                            return (
                                <div key={groupLabel}>
                                    <div className="px-3 text-[10px] font-medium text-zinc-400 dark:text-zinc-500 uppercase tracking-widest mb-1.5 opacity-80">
                                        {groupLabel}
                                    </div>
                                    <div className="space-y-0.5">
                                        {groupSessions.map(session => (
                                            <div 
                                                key={session.id}
                                                role="listitem"
                                                className={clsx(
                                                    "group flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-all cursor-pointer relative",
                                                    currentSessionId === session.id 
                                                    ? "bg-black/5 dark:bg-white/10 text-zinc-900 dark:text-white font-medium" 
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
                                                    <span className="truncate flex-1 pr-6" title={session.title}>
                                                        {session.title}
                                                    </span>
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
                                                            <Pencil size={13} />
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
                                                            <Trash2 size={13} />
                                                        </button>
                                                    </div>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            );
                        })
                    )}
                </div>
            </div>

            {/* Footer */}
            <div className="p-4 border-t border-black/5 dark:border-white/5 mt-auto bg-surface z-10">
                <button 
                    onClick={() => setIsSettingsOpen(true)}
                    className="w-full flex items-center gap-3 text-zinc-600 dark:text-gray-400 hover:text-zinc-900 dark:hover:text-white transition-colors text-xs p-2.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 group"
                    aria-label="Open Settings"
                >
                    <Settings size={16} className="group-hover:rotate-90 transition-transform duration-500" />
                    <span className="font-medium">Settings & Preferences</span>
                </button>
            </div>
        </div>
      </div>
    </>
  );
};

const areSidebarPropsEqual = (prev: SidebarProps, next: SidebarProps) => {
  if (
    prev.isOpen !== next.isOpen ||
    prev.isDesktopOpen !== next.isDesktopOpen ||
    prev.currentSessionId !== next.currentSessionId ||
    prev.currentMode !== next.currentMode ||
    prev.sessions.length !== next.sessions.length ||
    prev.user?.id !== next.user?.id ||
    prev.theme !== next.theme ||
    prev.userAvatar !== next.userAvatar
  ) {
    return false;
  }

  for (let i = 0; i < prev.sessions.length; i++) {
    if (
        prev.sessions[i].id !== next.sessions[i].id || 
        prev.sessions[i].title !== next.sessions[i].title ||
        prev.sessions[i].updatedAt !== next.sessions[i].updatedAt 
    ) {
        return false;
    }
  }

  return true;
};

export default memo(Sidebar, areSidebarPropsEqual);