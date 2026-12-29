import React from 'react';
import clsx from 'clsx';
import { useWorkspaceLayout } from '../contexts/WorkspaceLayoutContext';
import { useIsShortViewport } from '../hooks/useIsMobile';

interface WorkspaceViewShellProps {
  title: string;
  subtitle?: string;
  headerActions?: React.ReactNode;
  headerSubBar?: React.ReactNode;
  isSidebarCollapsed?: boolean;
  fullBleedBody?: boolean;
  maxWidthClass?: string;
  children: React.ReactNode;
}

const WorkspaceViewShell: React.FC<WorkspaceViewShellProps> = ({
  title,
  subtitle,
  headerActions,
  headerSubBar,
  isSidebarCollapsed: _isSidebarCollapsed = false,
  fullBleedBody = false,
  maxWidthClass = 'max-w-6xl',
  children,
}) => {
  const { isCompact } = useWorkspaceLayout();
  const isShortViewport = useIsShortViewport();

  return (
    <div
      className={clsx(
        'flex-1 flex flex-col h-full min-h-0 bg-[#f3f4f7] dark:bg-[#020202] text-zinc-900 dark:text-[#f3f4f7]',
        fullBleedBody
          ? 'overflow-hidden'
          : isCompact
            ? 'overflow-y-auto overflow-x-hidden custom-scrollbar'
            : 'overflow-y-auto overflow-x-hidden lg:overflow-hidden custom-scrollbar'
      )}
    >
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
              ? 'pl-[4.25rem] pr-3 lg:px-4 pb-2 lg:pt-3'
              : isShortViewport
                ? 'pl-[4.25rem] pr-3 sm:pl-[4.25rem] sm:pr-6 lg:px-6 pb-2 lg:pt-3.5'
                : 'pl-[4.25rem] pr-3 sm:pl-[4.25rem] sm:pr-6 lg:px-8 pb-2.5 lg:pt-5',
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
                <p
                  className={clsx(
                    'hidden sm:block text-zinc-600 dark:text-zinc-400 truncate sm:whitespace-normal',
                    isShortViewport
                      ? 'text-xs mt-0.5 leading-snug'
                      : 'text-xs lg:text-sm mt-0.5 lg:mt-1 leading-snug lg:leading-relaxed'
                  )}
                >
                  {subtitle}
                </p>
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

      {headerSubBar && (
        <div className="shrink-0 border-b border-zinc-200 dark:border-white/10 bg-white/85 dark:bg-[#0a0a0a]/90 backdrop-blur-sm">
          <div
            className={clsx(
              maxWidthClass,
              'mx-auto',
              isCompact
                ? 'px-3.5 py-2'
                : isShortViewport
                  ? 'px-3.5 sm:px-6 lg:px-6 py-1.5 lg:pt-0 lg:pb-2.5'
                  : 'px-3.5 sm:px-6 lg:px-8 py-2 lg:pt-0 lg:pb-3'
            )}
          >
            {headerSubBar}
          </div>
        </div>
      )}

      {fullBleedBody ? (
        <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
          <div className={clsx(maxWidthClass, 'mx-auto w-full flex-1 min-h-0 flex flex-col')}>
            {children}
          </div>
        </div>
      ) : (
        <div
          className={clsx(
            'flex-1 custom-scrollbar',
            isCompact
              ? 'px-3.5 py-3.5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]'
              : isShortViewport
                ? 'lg:overflow-y-auto lg:overflow-x-hidden px-3.5 sm:px-6 lg:px-6 py-3 sm:py-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] lg:pb-4'
                : 'lg:overflow-y-auto lg:overflow-x-hidden px-3.5 sm:px-6 lg:px-8 py-4 sm:py-5 lg:py-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] lg:pb-6'
          )}
        >
          <div className={clsx(maxWidthClass, 'mx-auto min-w-0')}>{children}</div>
        </div>
      )}
    </div>
  );
};

export default WorkspaceViewShell;
