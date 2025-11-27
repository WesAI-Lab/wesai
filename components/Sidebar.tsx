import React, { memo, useState } from 'react';
import { Session, AppMode } from '../types';
import { MessageSquare, Image, Plus, Trash2, Settings, Video } from 'lucide-react';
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

const Sidebar: React.FC<SidebarProps> = ({ 
  sessions, 
  currentSessionId, 
  user,
  onSelectSession, 
  onDeleteSession,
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

                <div className="text-xs font-semibold text-zinc-500 uppercase tracking-wider mb-3 px-3">
                    History
                </div>
                
                <div className="space-y-1" role="list">
                    {sessions.length === 0 ? (
                        <div className="px-3 text-sm text-zinc-500 italic">No stored sessions.</div>
                    ) : (
                        sessions.map(session => (
                            <div 
                                key={session.id}
                                role="listitem"
                                className={clsx(
                                    "group flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-colors cursor-pointer",
                                    currentSessionId === session.id 
                                      ? "bg-black/5 dark:bg-white/10 text-zinc-900 dark:text-white font-medium" 
                                      : "text-zinc-600 dark:text-gray-400 hover:bg-black/5 dark:hover:bg-white/5 hover:text-zinc-900 dark:hover:text-gray-200"
                                )}
                                onClick={() => onSelectSession(session.id)}
                            >
                                <span className="truncate flex-1 pr-2">{session.title}</span>
                                <button 
                                    onClick={(e) => onDeleteSession(session.id, e)}
                                    className="opacity-0 group-hover:opacity-100 p-1 hover:text-red-500 dark:hover:text-red-400 transition-opacity"
                                    title="Delete Session"
                                    aria-label={`Delete session ${session.title}`}
                                >
                                    <Trash2 size={14} />
                                </button>
                            </div>
                        ))
                    )}
                </div>
            </div>

            {/* Footer */}
            <div className="p-4 border-t border-black/5 dark:border-white/5 mt-auto">
                <button 
                    onClick={() => setIsSettingsOpen(true)}
                    className="w-full flex items-center gap-3 text-zinc-600 dark:text-gray-400 hover:text-zinc-900 dark:hover:text-white transition-colors text-xs p-2 rounded hover:bg-black/5 dark:hover:bg-white/5"
                    aria-label="Open Settings"
                >
                    <Settings size={16} />
                    <span>Settings</span>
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
        prev.sessions[i].title !== next.sessions[i].title
    ) {
        return false;
    }
  }

  return true;
};

export default memo(Sidebar, areSidebarPropsEqual);