import React, { memo } from 'react';
import { Settings } from 'lucide-react';
import clsx from 'clsx';
import UserAvatar from './UserAvatar';
import { HOVER_TOKENS } from './HoverActions';
import Tooltip from './Tooltip';
import { UserProfile } from '../types';

interface SidebarFooterProps {
    user: UserProfile | null;
    userAvatar: string | null;
    onOpenSettings?: () => void;
    isDesktopCollapsed?: boolean;
}

const SidebarFooter: React.FC<SidebarFooterProps> = ({
    user,
    userAvatar,
    onOpenSettings,
    isDesktopCollapsed = false,
}) => {
    const name = user?.user_metadata?.full_name || user?.email || 'Partner';

    const button = (
        <button
            id="tour-settings"
            type="button"
            onClick={onOpenSettings}
            className={clsx(
                "w-full min-w-0 overflow-hidden flex items-center rounded-xl group text-left",
                isDesktopCollapsed
                    ? "gap-3 p-2 lg:w-11 lg:h-11 lg:justify-center lg:p-0 lg:mx-auto"
                    : "gap-3 p-2",
                HOVER_TOKENS.sidebarRow,
                HOVER_TOKENS.focusRing
            )}
            aria-label={`Open Settings (${name})`}
        >
            <UserAvatar
                src={userAvatar}
                name={name}
                size="md"
            />
            <div className={clsx("flex-1 min-w-0", isDesktopCollapsed && "lg:hidden")}>
                <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                    {name}
                </div>
                <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                    {user?.email || 'Settings'}
                </div>
            </div>
            <Settings
                size={16}
                className={clsx(
                    "shrink-0 text-zinc-400 dark:text-zinc-500 group-hover:text-zinc-700 dark:group-hover:text-zinc-200 transition-colors",
                    isDesktopCollapsed && "lg:hidden"
                )}
            />
        </button>
    );

    return (
        <div
            className={clsx(
                "border-t border-zinc-200 dark:border-white/5 shrink-0 bg-[#fcfcfc] dark:bg-[#121212]",
                isDesktopCollapsed ? "p-3 lg:px-2 lg:py-2.5 overflow-visible" : "p-3 overflow-hidden"
            )}
        >
            {isDesktopCollapsed ? (
                <Tooltip content={`Settings · ${name}`} side="right">
                    {button}
                </Tooltip>
            ) : (
                button
            )}
        </div>
    );
};

// Memoize to prevent re-renders when parent Sidebar renders if user/avatar hasn't changed
export default memo(SidebarFooter);