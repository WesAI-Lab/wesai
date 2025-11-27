import React from 'react';
import { X, User, Shield, HardDrive, LogOut, Activity } from 'lucide-react';
import WesAILogo from './WesAILogo';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: any;
  onSignOut: () => void;
  onClearAllHistory: () => void;
}

const SettingsModal: React.FC<SettingsModalProps> = ({ 
  isOpen, 
  onClose, 
  user, 
  onSignOut,
  onClearAllHistory 
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div 
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Modal Content */}
      <div className="relative w-full max-w-md bg-surface border border-white/10 rounded-2xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-white/5 bg-white/5">
          <div className="flex items-center gap-3">
             <WesAILogo variant="icon" size="small" />
             <h2 className="text-lg font-semibold text-white">Settings</h2>
          </div>
          <button 
            onClick={onClose}
            className="p-2 text-gray-400 hover:text-white hover:bg-white/10 rounded-full transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        <div className="p-6 space-y-8">
            {/* Profile Section */}
            <section>
                <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4 flex items-center gap-2">
                    <User size={14} /> Profile
                </h3>
                <div className="bg-white/5 rounded-xl p-4 border border-white/5">
                    <div className="flex items-center gap-4">
                        <div className="h-12 w-12 rounded-full bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center text-white font-bold text-xl shadow-lg">
                            {user?.email?.[0].toUpperCase() || 'W'}
                        </div>
                        <div className="overflow-hidden">
                            <p className="text-white font-medium truncate">
                                {user?.user_metadata?.full_name || user?.email}
                            </p>
                            <p className="text-xs text-gray-500 font-mono truncate max-w-[200px]">ID: {user?.id}</p>
                        </div>
                    </div>
                </div>
            </section>

            {/* Data Management */}
            <section>
                <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4 flex items-center gap-2">
                    <HardDrive size={14} /> Data Management
                </h3>
                <div className="space-y-3">
                    <button 
                        onClick={() => {
                            if (window.confirm("Are you sure you want to delete ALL conversation history? This cannot be undone.")) {
                                onClearAllHistory();
                                onClose();
                            }
                        }}
                        className="w-full flex items-center justify-between p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 hover:bg-red-500/20 transition-colors"
                    >
                        <span className="text-sm font-medium">Clear All History</span>
                        <Shield size={16} />
                    </button>
                </div>
            </section>

             {/* System Info */}
             <section>
                <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4 flex items-center gap-2">
                    <Activity size={14} /> System
                </h3>
                <div className="bg-black/20 rounded-lg p-3 border border-white/5">
                    <div className="flex justify-between text-xs py-1">
                        <span className="text-gray-500">Version</span>
                        <span className="text-gray-300 font-mono">v2.2 Codex</span>
                    </div>
                    <div className="flex justify-between text-xs py-1">
                        <span className="text-gray-500">Model</span>
                        <span className="text-gray-300 font-mono">Gemini 2.5 Flash</span>
                    </div>
                    <div className="flex justify-between text-xs py-1">
                        <span className="text-gray-500">Status</span>
                        <span className="text-green-400 flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse"/> Operational
                        </span>
                    </div>
                </div>
            </section>
        </div>

        {/* Footer Actions */}
        <div className="p-4 bg-white/5 border-t border-white/5">
            <button 
                onClick={onSignOut}
                className="w-full flex items-center justify-center gap-2 p-3 rounded-lg bg-secondary hover:bg-white/10 text-gray-300 transition-colors font-medium text-sm"
            >
                <LogOut size={16} />
                Sign Out
            </button>
        </div>
      </div>
    </div>
  );
};

export default SettingsModal;
