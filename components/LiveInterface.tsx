import React from 'react';
import { Mic, MicOff, PhoneOff, AlertTriangle } from 'lucide-react';
import Visualizer from './Visualizer';
import { useLiveSession } from '../hooks/useLiveSession';
import Tooltip from './Tooltip';

interface LiveInterfaceProps {
    onClose: () => void;
}

const LiveInterface: React.FC<LiveInterfaceProps> = ({ onClose }) => {
    const { status, volume, errorMsg, disconnect } = useLiveSession({ onClose });

    const isConnected = status === 'connected';

    return (
        <div className="flex-1 flex flex-col relative bg-black overflow-hidden animate-in fade-in duration-500">
            {/* Background Ambient */}
            <div className="absolute inset-0 bg-gradient-to-b from-blue-900/10 via-black to-black pointer-events-none" />

            {/* Header */}
            <div className="relative z-10 flex justify-center pt-8">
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