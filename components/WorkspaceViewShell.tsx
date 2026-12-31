import React, { useMemo } from 'react';
import clsx from 'clsx';
import { Menu, MessageSquare, Search } from 'lucide-react';
import { useWorkspaceLayout } from '../contexts/WorkspaceLayoutContext';
import { useIsCompactNav, useIsMobile, useIsShortViewport } from '../hooks/useIsMobile';
import MobileActionMenu, { type MobileMenuActionItem } from './MobileActionMenu';

interface WorkspaceViewShellProps {
  title: string;
  subtitle?: React.ReactNode;
  headerActions?: React.ReactNode;
  mobileActions?: MobileMenuActionItem[];
  headerSubBar?: React.ReactNode;
  isSidebarCollapsed?: boolean;
  fullBleedBody?: boolean;
  fixedHeightBodyOnMobile?: boolean;
  maxWidthClass?: string;
  children: React.ReactNode;
}

const WorkspaceViewShell: React.FC<WorkspaceViewShellProps> = ({
  title,
  subtitle,
  headerActions,
  mobileActions,
  headerSubBar,
  isSidebarCollapsed: _isSidebarCollapsed = false,
  fullBleedBody = false,
  fixedHeightBodyOnMobile = false,
  maxWidthClass = 'max-w-6xl',
  children,
}) => {
  const { isCompact, onOpenMobileMenu, onBackToChat, onOpenSearch } = useWorkspaceLayout();
  const isMobile = useIsMobile();
  const isCompactNav = useIsCompactNav();
  const isShortViewport = useIsShortViewport();

  const resolvedMobileActions = useMemo<MobileMenuActionItem[]>(() => {
    const base = [...(mobileActions ?? [])];
    const hasNavigationItems = Boolean(onOpenSearch || onBackToChat);
    if (hasNavigationItems) {
      let needsDivider = base.length > 0;
      if (onOpenSearch) {
        base.push({
          id: 'workspace-quick-search',
          label: 'Quick Search',
          icon: Search,
          dividerBefore: needsDivider,
          onSelect: onOpenSearch,
        });
        needsDivider = false;
      }
      if (onBackToChat) {
        base.push({
          id: 'workspace-back-to-chat',
          label: 'Back to Chat',
          icon: MessageSquare,
          dividerBefore: needsDivider,
          onSelect: onBackToChat,
        });
      }
    }
    return base;
  }, [mobileActions, onOpenSearch, onBackToChat]);

  const useFixedBody = fullBleedBody && (!isMobile || fixedHeightBodyOnMobile);

  return (
    <div
      className={clsx(
        'flex-1 flex flex-col h-full min-h-0 bg-[#f3f4f7] dark:bg-[#020202] text-zinc-900 dark:text-[#f3f4f7]',
        useFixedBody
          ? 'overflow-hidden'
          : isCompact || isMobile
            ? 'overflow-y-auto overflow-x-hidden custom-scrollbar'
            : 'overflow-y-auto overflow-x-hidden lg:overflow-hidden custom-scrollbar'
      )}
    >
      {isMobile ? (
        <header className="sticky top-0 z-20 shrink-0 border-b border-zinc-200/70 dark:border-white/[0.06] bg-[#f3f4f7]/90 dark:bg-[#020202]/90 backdrop-blur-md">
          <div className="px-2.5 pt-[calc(0.25rem+env(safe-area-inset-top))] pb-1.5 min-h-[52px] grid grid-cols-[44px_minmax(0,1fr)_44px] items-center gap-2">
            {onOpenMobileMenu ? (
              <button
                type="button"
                onClick={onOpenMobileMenu}
                aria-label="Open Sidebar"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/60 dark:hover:bg-white/10 active:scale-95 transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <Menu size={20} aria-hidden="true" />
              </button>
            ) : (
              <div aria-hidden="true" />
            )}

            <h1 className="text-[15px] font-semibold tracking-tight text-zinc-950 dark:text-[#f3f4f7] text-center truncate">
              {title}
            </h1>

            <div className="flex items-center justify-end">
              <MobileActionMenu
                items={resolvedMobileActions}
                triggerAriaLabel={`${title} actions`}
                menuAriaLabel={`${title} actions`}
              />
            </div>
          </div>
        </header>
      ) : (
        <header
          className={clsx(
            'shrink-0 z-20 border-b border-zinc-200 dark:border-white/10 bg-white/90 dark:bg-[#0a0a0a]/95 backdrop-blur-md',
            !fullBleedBody && (isCompact ? 'sticky top-0' : 'sticky top-0 lg:static'),
            headerSubBar && !isCompact && 'lg:border-b-0'
          )}
        >
          <div
            className={clsx(
              maxWidthClass,
              'mx-auto pt-[calc(0.625rem+env(safe-area-inset-top))]',
              isCompact
                ? 'px-4 pb-2 lg:pt-3'
                : isShortViewport
                  ? 'px-5 lg:px-6 pb-2 lg:pt-3.5'
                  : 'px-6 lg:px-8 pb-2.5 lg:pt-5',
              headerSubBar
                ? isCompact || isShortViewport
                  ? 'lg:pb-2'
                  : 'lg:pb-2.5'
                : isCompact || isShortViewport
                  ? 'lg:pb-2.5'
                  : 'lg:pb-4'
            )}
          >
            <div
              className={clsx(
                'flex items-center justify-between gap-2 min-h-[44px]',
                !isCompact && 'sm:gap-4 lg:min-h-0'
              )}
            >
              {isCompactNav && onOpenMobileMenu && (
                <button
                  type="button"
                  onClick={onOpenMobileMenu}
                  aria-label="Open Sidebar"
                  className="min-h-[44px] min-w-[44px] -ml-1 flex items-center justify-center rounded-xl text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <Menu size={20} aria-hidden="true" />
                </button>
              )}

              <div className="min-w-0 flex-1">
                <h1
                  className={clsx(
                    'font-semibold tracking-tight text-zinc-950 dark:text-[#f3f4f7] truncate leading-tight',
                    isCompact
                      ? 'text-[17px]'
                      : isShortViewport
                        ? 'text-[17px] sm:text-lg lg:text-xl'
                        : 'text-[17px] sm:text-xl lg:text-2xl'
                  )}
                >
                  {title}
                </h1>
                {subtitle && !isCompact && (
                  <div
                    className={clsx(
                      'hidden sm:block text-zinc-600 dark:text-zinc-400 truncate sm:whitespace-normal',
                      isShortViewport
                        ? 'text-xs mt-0.5 leading-snug'
                        : 'text-xs lg:text-sm mt-0.5 lg:mt-1 leading-snug lg:leading-relaxed'
                    )}
                  >
                    {subtitle}
                  </div>
                )}
              </div>

              {headerActions && (
                <div className={clsx('flex items-center shrink-0', isCompact ? 'gap-1' : 'gap-1 sm:gap-2')}>
                  {headerActions}
                </div>
              )}
            </div>
          </div>
        </header>
      )}

      {headerSubBar && !isMobile && (
        <div className="shrink-0 border-b border-zinc-200 dark:border-white/10 bg-white/85 dark:bg-[#0a0a0a]/90 backdrop-blur-sm">
          <div
            className={clsx(
              maxWidthClass,
              'mx-auto',
              isCompact
                ? 'px-3.5 py-2'
                : isShortViewport
                  ? 'px-5 lg:px-6 py-1.5 lg:pt-0 lg:pb-2.5'
                  : 'px-6 lg:px-8 py-2 lg:pt-0 lg:pb-3'
            )}
          >
            {headerSubBar}
          </div>
        </div>
      )}

      {useFixedBody ? (
        <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
          <div className={clsx(maxWidthClass, 'mx-auto w-full flex-1 min-h-0 flex flex-col')}>
            {children}
          </div>
        </div>
      ) : (
        <div
          className={clsx(
            'flex-1 custom-scrollbar',
            isMobile
              ? fullBleedBody
                ? 'pb-[calc(1rem+env(safe-area-inset-bottom))]'
                : 'px-3.5 py-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))]'
              : isCompact
                ? 'px-3.5 py-3.5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]'
                : isShortViewport
                  ? 'lg:overflow-y-auto lg:overflow-x-hidden px-5 lg:px-6 py-3 sm:py-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] lg:pb-4'
                  : 'lg:overflow-y-auto lg:overflow-x-hidden px-6 lg:px-8 py-4 sm:py-5 lg:py-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] lg:pb-6'
          )}
        >
          <div className={clsx(maxWidthClass, 'mx-auto min-w-0')}>
            {isMobile && headerSubBar && (
              <div
                className={clsx(
                  'pb-3 mb-3 border-b border-zinc-200/70 dark:border-white/[0.08]',
                  fullBleedBody && 'px-3.5 pt-3 mb-0'
                )}
              >
                {headerSubBar}
              </div>
            )}
            {children}
          </div>
        </div>
      )}
    </div>
  );
};

export default WorkspaceViewShell;
