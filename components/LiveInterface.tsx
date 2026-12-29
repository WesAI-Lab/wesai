import React from 'react';
import { Mic, MicOff, PhoneOff, AlertTriangle, Menu, Search } from 'lucide-react';
import Visualizer from './Visualizer';
import { useLiveSession } from '../hooks/useLiveSession';
import Tooltip from './Tooltip';
import MobileActionMenu, { type MobileMenuActionItem } from './MobileActionMenu';
import { useWorkspaceLayout } from '../contexts/WorkspaceLayoutContext';
import { useIsCompactNav, useIsMobile } from '../hooks/useIsMobile';

interface LiveInterfaceProps {
    onClose: () => void;
}

const LiveInterface: React.FC<LiveInterfaceProps> = ({ onClose }) => {
    const { status, volume, errorMsg, disconnect } = useLiveSession({ onClose });
    const { onOpenMobileMenu, onOpenSearch } = useWorkspaceLayout();
    const isMobile = useIsMobile();
    const isCompactNav = useIsCompactNav();

    const isConnected = status === 'connected';

    const mobileActions: MobileMenuActionItem[] = [
        {
            id: 'live-end-session',
            label: 'End Voice Session',
            icon: PhoneOff,
            destructive: true,
            onSelect: disconnect,
        },
        ...(onOpenSearch
            ? [
                  {
                      id: 'live-quick-search',
                      label: 'Quick Search',
                      icon: Search,
                      dividerBefore: true,
                      onSelect: onOpenSearch,
                  },
              ]
            : []),
    ];

    return (
        <div className="flex-1 flex flex-col relative bg-black overflow-hidden animate-in fade-in duration-500">
            {/* Background Ambient */}
            <div className="absolute inset-0 bg-gradient-to-b from-blue-900/10 via-black to-black pointer-events-none" />

            {/* Mobile / Tablet Top Controls */}
            {isMobile ? (
                <header className="relative z-20 px-2.5 pt-[calc(0.25rem+env(safe-area-inset-top))] pb-1.5 min-h-[52px] grid grid-cols-[44px_minmax(0,1fr)_44px] items-center gap-2">
                    {onOpenMobileMenu ? (
                        <button
                            type="button"
                            onClick={onOpenMobileMenu}
                            aria-label="Open Sidebar"
                            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-zinc-200 hover:bg-white/10 active:scale-95 transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                            <Menu size={20} aria-hidden="true" />
                        </button>
                    ) : (
                        <div aria-hidden="true" />
                    )}

                    <span className="text-[15px] font-semibold tracking-tight text-zinc-100 text-center truncate">
                        Voice Mode
                    </span>

                    <div className="flex items-center justify-end">
                        <MobileActionMenu
                            items={mobileActions}
                            triggerAriaLabel="Voice mode actions"
                            menuAriaLabel="Voice mode actions"
                            triggerClassName="text-zinc-200 hover:bg-white/10"
                        />
                    </div>
                </header>
            ) : (
                isCompactNav &&
                onOpenMobileMenu && (
                    <div className="absolute top-[calc(0.625rem+env(safe-area-inset-top))] left-3 z-20">
                        <button
                            type="button"
                            onClick={onOpenMobileMenu}
                            aria-label="Open Sidebar"
                            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-zinc-900/80 backdrop-blur-md border border-white/10 text-zinc-200 hover:bg-zinc-800 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                            <Menu size={20} aria-hidden="true" />
                        </button>
                    </div>
                )
            )}

            {/* Header */}
            <div className="relative z-10 flex justify-center pt-4 md:pt-8">
                <div className="flex flex-col items-center gap-2">
                    <span
                        role="status"
                        aria-live="polite"
                        aria-atomic="true"
                        className="text-[10px] font-mono text-zinc-500 uppercase tracking-[0.2em] animate-pulse"
                    >
                        {status === 'connecting' ? 'Establishing Handshake...' : 
                         status === 'connected' ? 'Secure Voice Line Active' : 
                         'Signal Lost'}
                    </span>
                </div>
            </div>

            {/* Error Toast */}
            {errorMsg && (
                <div
                    role="alert"
                    aria-live="assertive"
                    className="absolute top-20 left-1/2 -translate-x-1/2 z-50 bg-red-500/10 border border-red-500/20 text-red-500 px-4 py-2 rounded-lg flex items-center gap-2 text-sm shadow-xl backdrop-blur-md"
                >
                    <AlertTriangle size={16} aria-hidden="true" />
                    <span>{errorMsg}</span>
                </div>
            )}

            {/* Visualizer Area */}
            <div className="flex-1 relative flex items-center justify-center">
                <Visualizer isActive={isConnected} volume={volume} />
            </div>

            {/* Controls */}
            <div className="relative z-10 pb-12 flex justify-center items-center gap-6">
                
                {/* Mute Button (Visual Only for now, implies listening state) */}
                <div className="flex flex-col items-center gap-2">
                     <button aria-label={isConnected ? 'Mute microphone' : 'Microphone unavailable'} className="p-4 rounded-full bg-zinc-800 text-zinc-400 hover:bg-zinc-700 hover:text-white transition-colors border border-zinc-700">
                        {isConnected ? <Mic size={24} /> : <MicOff size={24} />}
                     </button>
                     <span className="text-[10px] text-zinc-500 uppercase tracking-wider">Mic</span>
                </div>

                {/* End Call */}
                <div className="flex flex-col items-center gap-2">
                     <Tooltip content="End Session" side="top">
                        <button 
                            onClick={disconnect}
                            aria-label="End session"
                            className="p-6 rounded-full bg-red-500/20 text-red-500 hover:bg-red-500 hover:text-white transition-all border border-red-500/50 shadow-[0_0_30px_rgba(239,68,68,0.3)] hover:shadow-[0_0_50px_rgba(239,68,68,0.6)] hover:scale-105"
                        >
                            <PhoneOff size={32} fill="currentColor" />
                        </button>
                     </Tooltip>
                     <span className="text-[10px] text-red-500/70 uppercase tracking-wider">Terminate</span>
                </div>

            </div>
        </div>
    );
};

export default LiveInterface;