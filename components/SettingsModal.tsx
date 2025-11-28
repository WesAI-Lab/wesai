
import React, { useState, useEffect, useRef } from 'react';
import { X, User, Shield, HardDrive, LogOut, Activity, Key, HelpCircle, FileText, Moon, Sun, Camera, Trash2, Loader2, Map } from 'lucide-react';
import WesAILogo from './WesAILogo';
import Tooltip from './Tooltip';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: any;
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
  onRestartTour
}) => {
  // API Key State
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [isKeySaved, setIsKeySaved] = useState(false);

  // Custom Instruction State
  const [customInstruction, setCustomInstruction] = useState('');
  const [isInstructionSaved, setIsInstructionSaved] = useState(false);

  // Avatar Upload State
  const [isAvatarUploading, setIsAvatarUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
        // Load API Key
        const savedKey = localStorage.getItem('wesai_custom_api_key');
        if (savedKey) {
            setApiKeyInput(savedKey);
            setIsKeySaved(true);
        } else {
            setApiKeyInput('');
            setIsKeySaved(false);
        }

        // Load Custom Instructions
        const savedInstruction = localStorage.getItem('wesai_custom_instruction');
        if (savedInstruction) {
            setCustomInstruction(savedInstruction);
            setIsInstructionSaved(true);
        } else {
            setCustomInstruction('');
            setIsInstructionSaved(false);
        }
    }
  }, [isOpen]);

  // API Key Handlers
  const handleSaveKey = () => {
    if (!apiKeyInput.trim()) return;
    localStorage.setItem('wesai_custom_api_key', apiKeyInput.trim());
    setIsKeySaved(true);
  };

  const handleClearKey = () => {
    localStorage.removeItem('wesai_custom_api_key');
    setApiKeyInput('');
    setIsKeySaved(false);
  };

  // Custom Instruction Handlers
  const handleSaveInstruction = () => {
    if (!customInstruction.trim()) return;
    localStorage.setItem('wesai_custom_instruction', customInstruction.trim());
    setIsInstructionSaved(true);
  };

  const handleClearInstruction = () => {
    localStorage.removeItem('wesai_custom_instruction');
    setCustomInstruction('');
    setIsInstructionSaved(false);
  };

  // Avatar Handlers
  const handleAvatarSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
        setIsAvatarUploading(true);
        const file = e.target.files[0];
        
        // Use FileReader to read the file
        const reader = new FileReader();
        reader.onload = (event) => {
            const img = new Image();
            img.onload = () => {
                // Create a canvas to resize
                const canvas = document.createElement('canvas');
                const ctx = canvas.getContext('2d');
                
                // Max size constraints
                const MAX_WIDTH = 150;
                const MAX_HEIGHT = 150;
                let width = img.width;
                let height = img.height;
                
                // Calculate new dimensions
                if (width > height) {
                    if (width > MAX_WIDTH) {
                        height *= MAX_WIDTH / width;
                        width = MAX_WIDTH;
                    }
                } else {
                    if (height > MAX_HEIGHT) {
                        width *= MAX_HEIGHT / height;
                        height = MAX_HEIGHT;
                    }
                }
                
                canvas.width = width;
                canvas.height = height;
                
                // Draw and compress
                ctx?.drawImage(img, 0, 0, width, height);
                const dataUrl = canvas.toDataURL('image/jpeg', 0.7); // 70% quality JPEG
                
                onUpdateAvatar(dataUrl);
                setIsAvatarUploading(false);
            };
            img.src = event.target?.result as string;
        };
        reader.readAsDataURL(file);
    }
    // Reset input
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div 
        className="absolute inset-0 bg-black/60 backdrop-blur-sm transition-opacity duration-300"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Modal Content */}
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
            <section>
                <h3 className="text-xs font-semibold text-zinc-500 uppercase tracking-wider mb-4 flex items-center gap-2">
                    {theme === 'dark' ? <Moon size={14} /> : <Sun size={14} />} Appearance
                </h3>
                <div className="bg-secondary/30 rounded-xl p-4 border border-zinc-200 dark:border-white/5 flex items-center justify-between group hover:border-primary/20 transition-all duration-300">
                    <div>
                        <div className="text-sm font-medium text-zinc-900 dark:text-white">Theme Preference</div>
                        <div className="text-xs text-zinc-500 dark:text-gray-400 mt-1">
                            {theme === 'dark' ? 'Dark Mode Active' : 'Light Mode Active'}
                        </div>
                    </div>
                    <Tooltip content={theme === 'dark' ? "Switch to Light Mode" : "Switch to Dark Mode"} side="left">
                        <button 
                            onClick={onToggleTheme}
                            className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors duration-300 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 focus:ring-offset-surface ${theme === 'dark' ? 'bg-primary' : 'bg-zinc-300'}`}
                            aria-label="Toggle Theme"
                        >
                            <span className="sr-only">Toggle Theme</span>
                            <span 
                                className={`inline-flex items-center justify-center h-5 w-5 transform rounded-full bg-white transition-transform duration-300 shadow-sm ${theme === 'dark' ? 'translate-x-6' : 'translate-x-1'}`} 
                            >
                                {theme === 'dark' ? (
                                    <Moon size={10} className="text-primary" />
                                ) : (
                                    <Sun size={10} className="text-amber-500" />
                                )}
                            </span>
                        </button>
                    </Tooltip>
                </div>
            </section>

            {/* Profile Section */}
            <section>
                <h3 className="text-xs font-semibold text-zinc-500 uppercase tracking-wider mb-4 flex items-center gap-2">
                    <User size={14} /> Profile
                </h3>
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
                                {userAvatar ? (
                                    <img 
                                        src={userAvatar} 
                                        alt="Profile" 
                                        className="h-14 w-14 rounded-full object-cover border-2 border-white/10 shadow-md group-hover:brightness-50 transition-all cursor-pointer"
                                        onClick={() => !isAvatarUploading && fileInputRef.current?.click()}
                                    />
                                ) : (
                                    <div 
                                        className="h-14 w-14 rounded-full bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center text-white font-bold text-xl shadow-lg ring-2 ring-white/10 cursor-pointer group-hover:brightness-90 transition-all"
                                        onClick={() => !isAvatarUploading && fileInputRef.current?.click()}
                                    >
                                        {user?.email?.[0].toUpperCase() || 'W'}
                                    </div>
                                )}
                                
                                {/* Loading Overlay */}
                                {isAvatarUploading && (
                                    <div className="absolute inset-0 flex items-center justify-center bg-black/50 rounded-full backdrop-blur-sm z-10">
                                        <Loader2 size={20} className="text-white animate-spin" />
                                    </div>
                                )}
                                
                                {/* Camera Overlay Icon (Only when not loading) */}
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
            </section>

            {/* Help Center */}
            <section>
                <h3 className="text-xs font-semibold text-zinc-500 uppercase tracking-wider mb-4 flex items-center gap-2">
                    <HelpCircle size={14} /> Help Center
                </h3>
                <div className="bg-secondary/30 rounded-xl p-4 border border-zinc-200 dark:border-white/5 space-y-4">
                    <div className="space-y-3">
                        <div className="flex gap-3">
                            <div className="w-8 h-8 rounded-lg bg-blue-500/10 flex items-center justify-center shrink-0 border border-blue-500/20">
                                <span className="text-blue-500 dark:text-blue-400 text-xs font-bold">AI</span>
                            </div>
                            <div>
                                <h4 className="text-sm font-medium text-zinc-900 dark:text-white">The Codex Persona</h4>
                                <p className="text-xs text-zinc-500 dark:text-gray-400 mt-1 leading-relaxed">
                                    WesAI acts as a strategic partner, focusing on system building, operations management, and high-level decision support.
                                </p>
                            </div>
                        </div>

                        <div className="h-px bg-zinc-200 dark:bg-white/5 w-full" />

                        <div className="grid grid-cols-1 gap-3">
                            <div>
                                <h4 className="text-xs font-semibold text-zinc-700 dark:text-gray-300 mb-2">Capabilities</h4>
                                <ul className="text-xs text-zinc-600 dark:text-gray-400 space-y-2">
                                    <li className="flex items-start gap-2">
                                        <div className="w-1 h-1 rounded-full bg-primary mt-1.5 shrink-0" />
                                        <span><strong className="text-zinc-800 dark:text-gray-300">Video Analysis:</strong> Upload MP4/MOV files (max 20MB) for summaries and technical extraction.</span>
                                    </li>
                                    <li className="flex items-start gap-2">
                                        <div className="w-1 h-1 rounded-full bg-purple-500 dark:bg-purple-400 mt-1.5 shrink-0" />
                                        <span><strong className="text-zinc-800 dark:text-gray-300">Image Generation:</strong> Switch to Image Mode to create high-fidelity visuals.</span>
                                    </li>
                                    <li className="flex items-start gap-2">
                                        <div className="w-1 h-1 rounded-full bg-pink-500 dark:bg-pink-400 mt-1.5 shrink-0" />
                                        <span><strong className="text-zinc-800 dark:text-gray-300">Context:</strong> Use specific instructions. The system remembers conversation history for deep context.</span>
                                    </li>
                                </ul>
                            </div>
                        </div>
                        
                        {onRestartTour && (
                            <button 
                                onClick={() => {
                                    onRestartTour();
                                    onClose();
                                }}
                                className="w-full flex items-center justify-center gap-2 mt-2 px-3 py-2 rounded-lg bg-zinc-100 dark:bg-white/5 hover:bg-zinc-200 dark:hover:bg-white/10 text-xs font-medium transition-colors text-zinc-700 dark:text-zinc-300"
                            >
                                <Map size={14} />
                                Restart Welcome Tour
                            </button>
                        )}
                    </div>
                </div>
            </section>

            {/* Neural Imprinting (Custom Instructions) */}
            <section>
                <h3 className="text-xs font-semibold text-zinc-500 uppercase tracking-wider mb-4 flex items-center gap-2">
                    <FileText size={14} /> Neural Imprinting
                </h3>
                <div className="bg-secondary/30 rounded-xl p-4 border border-zinc-200 dark:border-white/5 space-y-3">
                    <p className="text-xs text-zinc-500 dark:text-gray-400 leading-relaxed">
                        Inject specific rules, context, or formatting preferences into the WesAI protocol. 
                        These will be appended to the core system instructions for every session.
                    </p>
                    <textarea 
                        value={customInstruction}
                        onChange={(e) => {
                            setCustomInstruction(e.target.value);
                            if (isInstructionSaved) setIsInstructionSaved(false);
                        }}
                        placeholder="E.g., Always answer in bullet points. Focus on Python code. Be ultra-concise."
                        className="w-full bg-white dark:bg-black/20 border border-zinc-300 dark:border-white/10 rounded-lg px-3 py-2 text-sm text-zinc-900 dark:text-white focus:outline-none focus:border-primary/50 font-mono placeholder-zinc-400 dark:placeholder-gray-600 resize-none h-24 custom-scrollbar transition-colors"
                    />
                    <div className="flex justify-end gap-2">
                         {isInstructionSaved && customInstruction === localStorage.getItem('wesai_custom_instruction') ? (
                            <button 
                                onClick={handleClearInstruction}
                                className="px-3 py-1.5 bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-500/20 border border-red-500/20 rounded-lg text-xs font-medium transition-colors"
                            >
                                Clear
                            </button>
                        ) : (
                            <button 
                                onClick={handleSaveInstruction}
                                disabled={!customInstruction.trim()}
                                className={`px-3 py-1.5 border rounded-lg text-xs font-medium transition-colors ${
                                    !customInstruction.trim() 
                                        ? 'bg-zinc-100 dark:bg-white/5 text-zinc-400 dark:text-gray-600 border-zinc-200 dark:border-white/5 cursor-not-allowed'
                                        : 'bg-primary/10 text-primary hover:bg-primary/20 border-primary/20'
                                }`}
                            >
                                Save Imprint
                            </button>
                        )}
                    </div>
                     {isInstructionSaved && customInstruction === localStorage.getItem('wesai_custom_instruction') && (
                        <div className="flex items-center gap-2 text-xs text-green-500 dark:text-green-400 animate-in fade-in duration-300 mt-1">
                            <Activity size={12} />
                            <span>Imprint Active</span>
                        </div>
                    )}
                </div>
            </section>

            {/* API Configuration */}
            <section>
                <h3 className="text-xs font-semibold text-zinc-500 uppercase tracking-wider mb-4 flex items-center gap-2">
                    <Key size={14} /> API Configuration
                </h3>
                <div className="bg-secondary/30 rounded-xl p-4 border border-zinc-200 dark:border-white/5 space-y-3">
                    <p className="text-xs text-zinc-500 dark:text-gray-400 leading-relaxed">
                        Override the default API connection with your own Gemini API key. 
                        The key is stored locally on your device and never transmitted to our servers.
                    </p>
                    <div className="flex gap-2">
                        <input 
                            type="password" 
                            value={apiKeyInput}
                            onChange={(e) => {
                                setApiKeyInput(e.target.value);
                                if (isKeySaved) setIsKeySaved(false);
                            }}
                            placeholder="Paste your Gemini API Key..."
                            className="flex-1 bg-white dark:bg-black/20 border border-zinc-300 dark:border-white/10 rounded-lg px-3 py-2 text-sm text-zinc-900 dark:text-white focus:outline-none focus:border-primary/50 font-mono placeholder-zinc-400 dark:placeholder-gray-600 transition-colors"
                            autoComplete="off"
                        />
                        {isKeySaved && apiKeyInput === localStorage.getItem('wesai_custom_api_key') ? (
                            <button 
                                onClick={handleClearKey}
                                className="px-4 py-2 bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-500/20 border border-red-500/20 rounded-lg text-xs font-medium transition-colors whitespace-nowrap"
                            >
                                Remove
                            </button>
                        ) : (
                            <button 
                                onClick={handleSaveKey}
                                disabled={!apiKeyInput.trim()}
                                className={`px-4 py-2 border rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                                    !apiKeyInput.trim() 
                                        ? 'bg-zinc-100 dark:bg-white/5 text-zinc-400 dark:text-gray-600 border-zinc-200 dark:border-white/5 cursor-not-allowed'
                                        : 'bg-primary/10 text-primary hover:bg-primary/20 border-primary/20'
                                }`}
                            >
                                Save Key
                            </button>
                        )}
                    </div>
                    {isKeySaved && apiKeyInput === localStorage.getItem('wesai_custom_api_key') && (
                        <div className="flex items-center gap-2 text-xs text-green-500 dark:text-green-400 animate-in fade-in duration-300">
                            <Activity size={12} />
                            <span>Custom API Protocol Active</span>
                        </div>
                    )}
                </div>
            </section>

            {/* Data Management */}
            <section>
                <h3 className="text-xs font-semibold text-zinc-500 uppercase tracking-wider mb-4 flex items-center gap-2">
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
                        className="w-full flex items-center justify-between p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-red-600 dark:text-red-400 hover:bg-red-500/20 transition-colors"
                    >
                        <span className="text-sm font-medium">Clear All History</span>
                        <Shield size={16} />
                    </button>
                </div>
            </section>

             {/* System Info */}
             <section>
                <h3 className="text-xs font-semibold text-zinc-500 uppercase tracking-wider mb-4 flex items-center gap-2">
                    <Activity size={14} /> System
                </h3>
                <div className="bg-secondary/30 rounded-lg p-3 border border-zinc-200 dark:border-white/5">
                    <div className="flex justify-between text-xs py-1">
                        <span className="text-zinc-500">Version</span>
                        <span className="text-zinc-900 dark:text-gray-300 font-mono">v2.2 Codex</span>
                    </div>
                    <div className="flex justify-between text-xs py-1">
                        <span className="text-zinc-500">Model</span>
                        <span className="text-zinc-900 dark:text-gray-300 font-mono">Gemini 2.5 Flash</span>
                    </div>
                    <div className="flex justify-between text-xs py-1">
                        <span className="text-zinc-500">Status</span>
                        <span className="text-green-500 dark:text-green-400 flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-green-500 dark:bg-green-400 animate-pulse"/> Operational
                        </span>
                    </div>
                </div>
            </section>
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
    </div>
  );
};

export default SettingsModal;