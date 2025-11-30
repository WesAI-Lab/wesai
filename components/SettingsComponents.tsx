import React from 'react';
import { Moon, Sun, Activity } from 'lucide-react';
import Tooltip from './Tooltip';

export const SettingsSection: React.FC<{ 
    icon: React.ElementType, 
    title: string, 
    children: React.ReactNode 
}> = ({ icon: Icon, title, children }) => (
    <section>
        <h3 className="text-xs font-semibold text-zinc-500 uppercase tracking-wider mb-4 flex items-center gap-2">
            <Icon size={14} /> {title}
        </h3>
        {children}
    </section>
);

export const ShortcutItem: React.FC<{ label: string, keys: string[] }> = ({ label, keys }) => (
    <div className="flex items-center justify-between text-xs py-1.5 border-b border-zinc-100 dark:border-white/5 last:border-0">
        <span className="text-zinc-600 dark:text-zinc-400">{label}</span>
        <div className="flex gap-1">
            {keys.map((k, i) => (
                <kbd key={i} className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-white/10 text-zinc-500 dark:text-zinc-300 font-mono text-[10px] min-w-[20px] text-center border border-zinc-200 dark:border-white/5">
                    {k}
                </kbd>
            ))}
        </div>
    </div>
);

export const ThemeToggle: React.FC<{ theme: 'light' | 'dark', onToggle: () => void }> = ({ theme, onToggle }) => (
    <div className="bg-secondary/30 rounded-xl p-4 border border-zinc-200 dark:border-white/5 flex items-center justify-between group hover:border-primary/20 transition-all duration-300">
        <div>
            <div className="text-sm font-medium text-zinc-900 dark:text-white">Theme Preference</div>
            <div className="text-xs text-zinc-500 dark:text-gray-400 mt-1">
                {theme === 'dark' ? 'Dark Mode Active' : 'Light Mode Active'}
            </div>
        </div>
        <Tooltip content={theme === 'dark' ? "Switch to Light Mode" : "Switch to Dark Mode"} side="left">
            <button 
                onClick={onToggle}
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
);

interface InputSettingProps {
    description: string;
    value: string;
    onChange: (val: string) => void;
    onSave: () => void;
    onClear: () => void;
    isSaved: boolean;
    placeholder: string;
    multiline?: boolean;
    secure?: boolean;
    saveLabel?: string;
    activeLabel?: string;
}

export const InputSetting: React.FC<InputSettingProps> = ({
    description,
    value,
    onChange,
    onSave,
    onClear,
    isSaved,
    placeholder,
    multiline = false,
    secure = false,
    saveLabel = "Save",
    activeLabel = "Active"
}) => {
    return (
        <div className="bg-secondary/30 rounded-xl p-4 border border-zinc-200 dark:border-white/5 space-y-3">
            <p className="text-xs text-zinc-500 dark:text-gray-400 leading-relaxed">
                {description}
            </p>
            {multiline ? (
                <textarea 
                    value={value}
                    onChange={(e) => onChange(e.target.value)}
                    placeholder={placeholder}
                    className="w-full bg-white dark:bg-black/20 border border-zinc-300 dark:border-white/10 rounded-lg px-3 py-2 text-sm text-zinc-900 dark:text-white focus:outline-none focus:border-primary/50 font-mono placeholder-zinc-400 dark:placeholder-gray-600 resize-none h-24 custom-scrollbar transition-colors"
                />
            ) : (
                <div className="flex gap-2">
                    <input 
                        type={secure ? "password" : "text"}
                        value={value}
                        onChange={(e) => onChange(e.target.value)}
                        placeholder={placeholder}
                        className="flex-1 bg-white dark:bg-black/20 border border-zinc-300 dark:border-white/10 rounded-lg px-3 py-2 text-sm text-zinc-900 dark:text-white focus:outline-none focus:border-primary/50 font-mono placeholder-zinc-400 dark:placeholder-gray-600 transition-colors"
                        autoComplete="off"
                    />
                </div>
            )}
            
            <div className="flex justify-between items-center mt-2">
                 <div className="h-5">
                    {isSaved && (
                        <div className="flex items-center gap-2 text-xs text-green-500 dark:text-green-400 animate-in fade-in duration-300">
                            <Activity size={12} />
                            <span>{activeLabel}</span>
                        </div>
                    )}
                 </div>
                 <div className="flex gap-2">
                     {isSaved ? (
                        <button 
                            onClick={onClear}
                            className="px-3 py-1.5 bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-500/20 border border-red-500/20 rounded-lg text-xs font-medium transition-colors"
                        >
                            Remove
                        </button>
                    ) : (
                        <button 
                            onClick={onSave}
                            disabled={!value.trim()}
                            className={`px-3 py-1.5 border rounded-lg text-xs font-medium transition-colors ${
                                !value.trim() 
                                    ? 'bg-zinc-100 dark:bg-white/5 text-zinc-400 dark:text-gray-600 border-zinc-200 dark:border-white/5 cursor-not-allowed'
                                    : 'bg-primary/10 text-primary hover:bg-primary/20 border-primary/20'
                            }`}
                        >
                            {saveLabel}
                        </button>
                    )}
                 </div>
            </div>
        </div>
    );
};