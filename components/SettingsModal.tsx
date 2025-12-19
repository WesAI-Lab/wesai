import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, User, Shield, HardDrive, LogOut, Activity, Key, Command, FileText, Moon, Sun, Camera, Trash2, Loader2, ExternalLink, ShieldCheck } from 'lucide-react';
import WesAILogo from './WesAILogo';
import Tooltip from './Tooltip';
import UserAvatar from './UserAvatar';
import { UserProfile } from '../types';
import { useUserSettings } from '../hooks/useUserSettings';
import { SettingsSection, ShortcutItem, ThemeToggle, InputSetting } from './SettingsComponents';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: UserProfile | null;
  onSignOut: () => void;
  onClearAllHistory: () => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  userAvatar: string | null;
  onUpdateAvatar: (avatar: string | null) => void;
  onRestartTour?: () => void;
}

const SettingsModal: React.FC<SettingsModalProps> = ({ 
  isOpen, 
  onClose, 
  user, 
  onSignOut,
  onClearAllHistory,
  theme,
  onToggleTheme,
  userAvatar,
  onUpdateAvatar,
}) => {
  const [mounted, setMounted] = useState(false);

  // Use custom hook for logic
  const {
    isProtocolActive,
    isCheckingProtocol,
    isAIStudioAvailable,
    handleConnectProtocol,
    customInstruction,
    setCustomInstruction,
    isInstructionSaved,
    setIsInstructionSaved,
    handleSaveInstruction,
    handleClearInstruction,
    isAvatarUploading,
    handleAvatarSelect,
    triggerAvatarUpload,
    fileInputRef
  } = useUserSettings({ onUpdateAvatar, isOpen });

  useEffect(() => {
    setMounted(true);
    return () => setMounted(false);
  }, []);

  useEffect(() => {
    if (isOpen) {
        document.body.style.overflow = 'hidden';
    } else {
        document.body.style.overflow = '';
    }
    return () => { document.body.style.overflow = ''; };
  }, [isOpen]);

  if (!isOpen || !mounted) return null;

  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-4">
      <div 
        className="absolute inset-0 bg-black/60 backdrop-blur-sm transition-opacity duration-300"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative w-full max-w-md bg-surface border border-zinc-200 dark:border-white/10 rounded-2xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200 flex flex-col max-h-[90vh] transition-colors duration-300">
        
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-zinc-200 dark:border-white/5 bg-secondary/50 shrink-0">
          <div className="flex items-center gap-3">
             <WesAILogo variant="icon" size="small" />
             <h2 className="text-lg font-semibold text-zinc-900 dark:text-white">Settings</h2>
          </div>
          <Tooltip content="Close Settings" side="left">
            <button 
                onClick={onClose}
                className="p-2 text-zinc-500 dark:text-gray-400 hover:text-zinc-900 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 rounded-full transition-colors"
            >
                <X size={20} />
            </button>
          </Tooltip>
        </div>

        <div className="p-6 space-y-8 overflow-y-auto custom-scrollbar bg-surface text-zinc-900 dark:text-gray-200">
            {/* Appearance Section */}
            <SettingsSection icon={theme === 'dark' ? Moon : Sun} title="Appearance">
                <ThemeToggle theme={theme} onToggle={onToggleTheme} />
            </SettingsSection>

            {/* Profile Section */}
            <SettingsSection icon={User} title="Profile">
                <div className="bg-secondary/30 rounded-xl p-4 border border-zinc-200 dark:border-white/5">
                    <div className="flex items-center gap-4">
                        <Tooltip content="Upload New Avatar" side="top">
                            <div className="relative group shrink-0">
                                <input 
                                    type="file" 
                                    ref={fileInputRef} 
                                    onChange={handleAvatarSelect}
                                    accept="image/*"
                                    className="hidden"
                                    disabled={isAvatarUploading}
                                />
                                
                                <UserAvatar 
                                    src={userAvatar}
                                    name={user?.user_metadata?.full_name || user?.email}
                                    size="lg"
                                    className="ring-2 ring-white/10"
                                    onClick={triggerAvatarUpload}
                                />
                                
                                {isAvatarUploading && (
                                    <div className="absolute inset-0 flex items-center justify-center bg-black/50 rounded-full backdrop-blur-sm z-10 pointer-events-none">
                                        <Loader2 size={20} className="text-white animate-spin" />
                                    </div>
                                )}
                                
                                {!isAvatarUploading && (
                                    <div 
                                        className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none"
                                    >
                                        <Camera size={20} className="text-white drop-shadow-md" />
                                    </div>
                                )}
                            </div>
                        </Tooltip>

                        <div className="overflow-hidden flex-1">
                            <p className="text-zinc-900 dark:text-white font-medium truncate">
                                {user?.user_metadata?.full_name || user?.email}
                            </p>
                            <div className="flex items-center justify-between mt-1">
                                <p className="text-xs text-zinc-500 dark:text-gray-500 font-mono truncate max-w-[150px]">
                                    ID: {user?.id?.substring(0, 8)}...
                                </p>
                                {userAvatar && (
                                    <button 
                                        onClick={() => onUpdateAvatar(null)}
                                        disabled={isAvatarUploading}
                                        className="text-[10px] flex items-center gap-1 text-red-500 hover:text-red-400 bg-red-500/10 px-1.5 py-0.5 rounded border border-red-500/20 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                    >
                                        <Trash2 size={10} />
                                        Reset
                                    </button>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            </SettingsSection>
            
            {/* Keyboard Shortcuts */}
            <SettingsSection icon={Command} title="Keyboard Shortcuts">
                <div className="bg-secondary/30 rounded-xl p-4 border border-zinc-200 dark:border-white/5">
                    <ShortcutItem label="Focus Input" keys={['Cmd', 'K']} />
                    <ShortcutItem label="Send Message" keys={['Enter', '/', 'Cmd', 'Enter']} />
                    <ShortcutItem label="New Session" keys={['Cmd', 'Shift', 'N']} />
                    <ShortcutItem label="Toggle Sidebar" keys={['Cmd', '/']} />
                    <ShortcutItem label="Open Settings" keys={['Cmd', 'Shift', 'S']} />
                    <ShortcutItem label="Switch Modes" keys={['Alt', '1-6']} />
                    <ShortcutItem label="History Nav" keys={['Alt', '↑', '↓']} />
                </div>
            </SettingsSection>

            {/* Neural Imprinting */}
            <SettingsSection icon={FileText} title="Neural Imprinting">
                <InputSetting
                    description="Inject specific rules, context, or formatting preferences into the WesAI protocol."
                    value={customInstruction}
                    onChange={(val) => {
                        setCustomInstruction(val);
                        if (isInstructionSaved && val !== localStorage.getItem('wesai_custom_instruction')) {
                            setIsInstructionSaved(false);
                        }
                    }}
                    onSave={handleSaveInstruction}
                    onClear={handleClearInstruction}
                    isSaved={isInstructionSaved && customInstruction === localStorage.getItem('wesai_custom_instruction')}
                    placeholder="E.g., Always answer in bullet points. Focus on Python code."
                    multiline={true}
                    saveLabel="Save Imprint"
                    activeLabel="Imprint Active"
                />
            </SettingsSection>

            {/* API Configuration - ENHANCED FOR SECURITY & COMPLIANCE */}
            <SettingsSection icon={Key} title="Protocol Configuration">
                <div className="bg-secondary/30 rounded-xl p-4 border border-zinc-200 dark:border-white/5 space-y-4">
                    <div className="flex items-center justify-between">
                        <div className="flex flex-col">
                            <span className="text-sm font-medium text-zinc-900 dark:text-white">API Protocol Status</span>
                            <span className="text-xs text-zinc-500 dark:text-gray-400 mt-0.5">
                                {isCheckingProtocol ? 'Verifying Link...' : isProtocolActive ? 'Connected & Authenticated' : 'Disconnected'}
                            </span>
                        </div>
                        {isProtocolActive && !isCheckingProtocol && (
                            <div className="p-1.5 bg-green-500/10 text-green-500 rounded-full">
                                <ShieldCheck size={18} />
                            </div>
                        )}
                    </div>

                    {isAIStudioAvailable ? (
                        <>
                            <p className="text-xs text-zinc-500 dark:text-gray-400 leading-relaxed">
                                Connecting your own API key is recommended for higher rate limits and optimal performance.
                            </p>

                            <div className="flex flex-col gap-2">
                                <button 
                                    onClick={handleConnectProtocol}
                                    className="w-full flex items-center justify-center gap-2 py-2.5 rounded-lg bg-zinc-900 dark:bg-white text-white dark:text-black font-semibold text-sm hover:scale-[1.02] active:scale-[0.98] transition-all shadow-sm"
                                >
                                    <Key size={14} />
                                    {isProtocolActive ? 'Switch Protocol Key' : 'Connect Protocol Key'}
                                </button>
                                
                                <a 
                                    href="https://ai.google.dev/gemini-api/docs/billing" 
                                    target="_blank" 
                                    rel="noopener noreferrer"
                                    className="flex items-center justify-center gap-1 text-[11px] text-zinc-400 hover:text-primary transition-colors py-1"
                                >
                                    <ExternalLink size={10} />
                                    View API Key Documentation
                                </a>
                            </div>
                        </>
                    ) : (
                        <div className="p-3 rounded-lg bg-yellow-500/10 border border-yellow-500/20 text-yellow-600 dark:text-yellow-400 text-xs leading-relaxed">
                            <strong className="block mb-1 font-semibold">Environment Config Required</strong>
                            This application is running in an environment where strict API key injection is unavailable. 
                            <br/><br/>
                            Please set <code>VITE_API_KEY</code> in your environment variables (e.g., .env, Vercel Settings) to establish a connection.
                        </div>
                    )}
                </div>
            </SettingsSection>

            {/* Data Management */}
            <SettingsSection icon={HardDrive} title="Data Management">
                <div className="space-y-3">
                    <button 
                        onClick={() => {
                            if (window.confirm("Are you sure you want to delete ALL conversation history? This cannot be undone.")) {
                                onClearAllHistory();
                                onClose();
                            }
                        }}
                        className="w-full flex items-center justify-between p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-red-600 dark:text-red-400 hover:bg-red-500/20 transition-colors"
                    >
                        <span className="text-sm font-medium">Clear All History</span>
                        <Shield size={16} />
                    </button>
                </div>
            </SettingsSection>

             {/* System Info */}
             <SettingsSection icon={Activity} title="System">
                <div className="bg-secondary/30 rounded-lg p-3 border border-zinc-200 dark:border-white/5">
                    <div className="flex justify-between text-xs py-1">
                        <span className="text-zinc-500">Version</span>
                        <span className="text-zinc-900 dark:text-gray-300 font-mono">v2.6 Stable (Flash)</span>
                    </div>
                    <div className="flex justify-between text-xs py-1">
                        <span className="text-zinc-500">Status</span>
                        <span className="text-green-500 dark:text-green-400 flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-green-500 dark:bg-green-400 animate-pulse"/> Operational
                        </span>
                    </div>
                </div>
            </SettingsSection>
        </div>

        {/* Footer Actions */}
        <div className="p-4 bg-secondary/50 border-t border-zinc-200 dark:border-white/5 shrink-0">
            <button 
                onClick={onSignOut}
                className="w-full flex items-center justify-center gap-2 p-3 rounded-lg bg-white dark:bg-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-700 border border-zinc-200 dark:border-white/5 text-zinc-800 dark:text-gray-300 transition-colors font-medium text-sm shadow-sm"
            >
                <LogOut size={16} />
                Sign Out
            </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default SettingsModal;