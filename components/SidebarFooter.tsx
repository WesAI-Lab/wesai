import React, { memo } from 'react';
import { Settings } from 'lucide-react';
import clsx from 'clsx';
import UserAvatar from './UserAvatar';
import { HOVER_TOKENS } from './HoverActions';
import { UserProfile } from '../types';

interface SidebarFooterProps {
    user: UserProfile | null;
    userAvatar: string | null;
    onOpenSettings?: () => void;
}

const SidebarFooter: React.FC<SidebarFooterProps> = ({ user, userAvatar, onOpenSettings }) => {
    const name = user?.user_metadata?.full_name || user?.email || 'Partner';

    return (
        <div className="p-3 border-t border-zinc-200 dark:border-white/5 shrink-0 bg-[#fcfcfc] dark:bg-[#121212] overflow-hidden">
            <button
                id="tour-settings"
                type="button"
                onClick={onOpenSettings}
                className={clsx(
                    "w-full min-w-0 overflow-hidden flex items-center gap-3 p-2 rounded-xl group text-left",
                    HOVER_TOKENS.sidebarRow,
                    HOVER_TOKENS.focusRing
                )}
                aria-label="Open Settings"
            >
                <UserAvatar
                    src={userAvatar}
                    name={name}
                    size="md"
                />
                <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                        {name}
                    </div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                        {user?.email || 'Settings'}
                    </div>
                </div>
                <Settings
                    size={16}
                    className="shrink-0 text-zinc-400 dark:text-zinc-500 group-hover:text-zinc-700 dark:group-hover:text-zinc-200 transition-colors"
                />
            </button>
        </div>
    );
};

// Memoize to prevent re-renders when parent Sidebar renders if user/avatar hasn't changed
export default memo(SidebarFooter);