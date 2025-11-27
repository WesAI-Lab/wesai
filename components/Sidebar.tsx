import React, { memo } from 'react';
import { Session, AppMode } from '../types';
import { MessageSquare, Image, Plus, Trash2, Github, Database, Video, LogOut } from 'lucide-react';
import clsx from 'clsx';

interface SidebarProps {
  sessions: Session[];
  currentSessionId: string | null;
  currentMode: AppMode;
  onSelectSession: (id: string) => void;
  onDeleteSession: (id: string, e: React.MouseEvent) => void;
  onNewSession: () => void;
  onSetMode: (mode: AppMode) => void;
  onLogout: () => void;
  isOpen: boolean; // Mobile state
  isDesktopOpen: boolean; // Desktop state
  onCloseMobile: () => void;
}

const Sidebar: React.FC<SidebarProps> = ({ 
  sessions, 
  currentSessionId, 
  onSelectSession, 
  onDeleteSession,
  onNewSession,
  onSetMode,
  onLogout,
  currentMode,
  isOpen,
  isDesktopOpen,
  onCloseMobile
}) => {
  return (
    <>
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
        "fixed md:relative inset-y-0 left-0 z-30 bg-surface border-r border-white/5 flex flex-col transition-all duration-300 ease-in-out overflow-hidden",
        "w-72",
        isOpen ? "translate-x-0" : "-translate-x-full",
        "md:translate-x-0",
        isDesktopOpen ? "md:w-72 md:opacity-100" : "md:w-0 md:opacity-0 md:border-r-0"
      )}>
        <div className="w-72 flex flex-col h-full min-w-[18rem]">
            {/* Header */}
            <div className="p-4 border-b border-white/5">
                <div className="flex items-center gap-3 mb-6">
                    <div className="relative h-10 w-10 flex-shrink-0">
                        <svg viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg" className="w-full h-full">
                            <defs>
                                <linearGradient id="wesai-logo-gradient" x1="0%" y1="0%" x2="100%" y2="100%">
                                    <stop offset="0%" stopColor="#3B82F6" />
                                    <stop offset="50%" stopColor="#8B5CF6" />
                                    <stop offset="100%" stopColor="#DB2777" />
                                </linearGradient>
                            </defs>
                            <circle cx="20" cy="20" r="19" stroke="url(#wesai-logo-gradient)" strokeWidth="1" strokeOpacity="0.3" fill="none"/>
                            <g transform="translate(0, 0)"> 
                                <path d="M15 12C15 10.8954 15.8954 10 17 10H23C24.1046 10 25 10.8954 25 12V16C25 17.1046 24.1046 18 23 18H17C15.8954 18 15 17.1046 15 16V12Z" fill="url(#wesai-logo-gradient)" opacity="0.9"/>
                                <circle cx="12" cy="24" r="2" fill="url(#wesai-logo-gradient)" opacity="0.6"/>
                                <circle cx="20" cy="24" r="3" fill="url(#wesai-logo-gradient)"/>
                                <circle cx="28" cy="24" r="2" fill="url(#wesai-logo-gradient)" opacity="0.6"/>
                                <path d="M14 24H18M22 24H26" stroke="url(#wesai-logo-gradient)" strokeWidth="1.5" strokeLinecap="round" opacity="0.7"/>
                            </g>
                        </svg>
                    </div>
                    <div>
                        <h1 className="text-white font-bold text-lg tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-blue-400 via-purple-400 to-pink-500">
                            WesAI
                        </h1>
                        <span className="text-xs text-gray-500 bg-white/5 px-1.5 py-0.5 rounded border border-white/5">v2.2 Codex</span>
                    </div>
                </div>

                <button 
                    onClick={onNewSession}
                    className="w-full flex items-center gap-2 justify-center bg-white/5 hover:bg-white/10 text-white p-3 rounded-lg border border-white/5 transition-all hover:border-white/20 group"
                    aria-label="Start a new chat"
                >
                    <Plus size={18} className="text-gray-400 group-hover:text-white" />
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
                            currentMode === AppMode.CHAT ? "bg-primary/10 text-primary border border-primary/20" : "text-gray-400 hover:text-gray-200 hover:bg-white/5"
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
                            currentMode === AppMode.VIDEO ? "bg-pink-500/10 text-pink-400 border border-pink-500/20" : "text-gray-400 hover:text-gray-200 hover:bg-white/5"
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
                            currentMode === AppMode.IMAGE ? "bg-purple-500/10 text-purple-400 border border-purple-500/20" : "text-gray-400 hover:text-gray-200 hover:bg-white/5"
                        )}
                        aria-pressed={currentMode === AppMode.IMAGE}
                    >
                        <Image size={18} />
                        Image Generation
                    </button>
                </div>

                <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3 px-3">
                    History
                </div>
                
                <div className="space-y-1" role="list">
                    {sessions.length === 0 ? (
                        <div className="px-3 text-sm text-gray-600 italic">No stored sessions.</div>
                    ) : (
                        sessions.map(session => (
                            <div 
                                key={session.id}
                                role="listitem"
                                className={clsx(
                                    "group flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-colors cursor-pointer",
                                    currentSessionId === session.id ? "bg-white/10 text-white" : "text-gray-400 hover:bg-white/5 hover:text-gray-200"
                                )}
                                onClick={() => onSelectSession(session.id)}
                            >
                                <span className="truncate flex-1 pr-2">{session.title}</span>
                                <button 
                                    onClick={(e) => onDeleteSession(session.id, e)}
                                    className="opacity-0 group-hover:opacity-100 p-1 hover:text-red-400 transition-opacity"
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
            <div className="p-4 border-t border-white/5 mt-auto space-y-2">
                <button 
                    onClick={onLogout}
                    className="w-full flex items-center gap-3 text-gray-400 hover:text-red-400 transition-colors text-xs p-2 rounded hover:bg-white/5"
                    aria-label="Sign Out"
                >
                    <LogOut size={16} />
                    <span>Sign Out</span>
                </button>

                <div className="flex flex-col gap-3">
                    <div className="flex items-center gap-2 text-xs text-green-400 bg-green-900/10 p-2 rounded border border-green-900/30">
                        <Database size={12} />
                        <span>Sync Active</span>
                        <span className="w-1.5 h-1.5 bg-green-500 rounded-full ml-auto animate-pulse"></span>
                    </div>
                    
                    <a 
                        href="https://github.com/johnwesleyquintero/wesai-genx" 
                        target="_blank" 
                        rel="noreferrer" 
                        className="flex items-center gap-3 text-gray-400 hover:text-white transition-colors text-xs p-2 rounded hover:bg-white/5"
                        aria-label="View Source Code on GitHub"
                    >
                        <Github size={16} />
                        <span>View Source</span>
                    </a>
                </div>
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
    prev.sessions.length !== next.sessions.length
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
