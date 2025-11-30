import React, { memo } from 'react';
import { Settings } from 'lucide-react';
import UserAvatar from './UserAvatar';
import { UserProfile } from '../types';

interface SidebarFooterProps {
    user: UserProfile | null;
    userAvatar: string | null;
    onOpenSettings?: () => void;
}

const SidebarFooter: React.FC<SidebarFooterProps> = ({ user, userAvatar, onOpenSettings }) => {
    const name = user?.user_metadata?.full_name || user?.email || 'Partner';

    return (
        <div className="p-3 border-t border-zinc-200 dark:border-white/5 shrink-0 bg-[#fcfcfc] dark:bg-[#121212]">
            <button
                id="tour-settings"
                onClick={onOpenSettings}
                className="w-full flex items-center gap-3 p-2 rounded-xl hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors group text-left"
                aria-label="Open Settings"
            >
                <div className="relative shrink-0">
                        <UserAvatar 
                        src={userAvatar}
                        name={name}
                        size="md"
                        />
                        <div className="absolute -bottom-0.5 -right-0.5 bg-green-500 w-2.5 h-2.5 rounded-full border-2 border-white dark:border-[#121212]" />
                </div>
                <div className="flex-1 overflow-hidden">
                    <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                        {name}
                    </div>
                    <div className="text-xs text-zinc-500 truncate flex items-center gap-1">
                            <Settings size={10} />
                            <span>Configure Codex</span>
                    </div>
                </div>
            </button>
        </div>
    );
};

// Memoize to prevent re-renders when parent Sidebar renders if user/avatar hasn't changed
export default memo(SidebarFooter);