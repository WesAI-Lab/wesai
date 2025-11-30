import React, { memo } from 'react';
import { Plus, Search, PanelLeftClose, X } from 'lucide-react';
import WesAILogo from './WesAILogo';
import Tooltip from './Tooltip';

interface SidebarHeaderProps {
    onCloseMobile: () => void;
    toggleSidebar: () => void;
    onNewSession: () => void;
    searchQuery: string;
    setSearchQuery: (query: string) => void;
    clearSearch: () => void;
    hasSessions: boolean;
}

const SidebarHeader: React.FC<SidebarHeaderProps> = ({
    onCloseMobile,
    toggleSidebar,
    onNewSession,
    searchQuery,
    setSearchQuery,
    clearSearch,
    hasSessions
}) => {
    return (
        <div className="px-3 pt-4 pb-2 shrink-0">
            <div className="flex items-center justify-between px-1 mb-4">
                <div className="pl-1">
                    <WesAILogo variant="full" size="small" />
                </div>

                <div className="flex items-center gap-1">
                    <button 
                        onClick={onCloseMobile}
                        className="md:hidden p-1.5 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 transition-colors rounded-md hover:bg-zinc-200/50 dark:hover:bg-white/5"
                        aria-label="Close sidebar"
                    >
                        <PanelLeftClose size={18} />
                    </button>
                    
                    <Tooltip content="Collapse Sidebar (Cmd/Ctrl + \)" side="right">
                        <button 
                            onClick={toggleSidebar}
                            className="hidden md:block p-1.5 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 transition-colors rounded-md hover:bg-zinc-200/50 dark:hover:bg-white/5"
                        >
                            <PanelLeftClose size={18} />
                        </button>
                    </Tooltip>
                </div>
            </div>

            <Tooltip content="Start Fresh Conversation (Cmd+Shift+N)" side="bottom" className="w-full">
                <button
                    onClick={onNewSession}
                    className="w-full flex items-center justify-center gap-2 px-3 py-2.5 bg-zinc-900 dark:bg-white border border-transparent rounded-xl hover:bg-zinc-800 dark:hover:bg-zinc-200 text-white dark:text-black transition-all duration-200 shadow-sm hover:shadow group mb-3 font-medium text-sm"
                >
                    <Plus size={16} />
                    <span>New Thread</span>
                </button>
            </Tooltip>

            {hasSessions && (
                <div className="relative mb-2 group">
                    <Search size={14} className="absolute left-3 top-2.5 text-zinc-400 group-focus-within:text-primary transition-colors" />
                    <input 
                        type="text" 
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search history..."
                        className="w-full bg-zinc-100 dark:bg-zinc-900/50 border border-transparent focus:bg-white dark:focus:bg-black focus:border-zinc-300 dark:focus:border-zinc-700 rounded-lg pl-9 pr-8 py-2 text-sm text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 focus:outline-none transition-all"
                    />
                    {searchQuery && (
                        <button 
                            onClick={clearSearch}
                            className="absolute right-2 top-2 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300"
                        >
                            <X size={14} />
                        </button>
                    )}
                </div>
            )}
        </div>
    );
};

export default memo(SidebarHeader);