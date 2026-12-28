import React from 'react';
import clsx from 'clsx';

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
  return (
    <div
      className={clsx(
        'flex-1 flex flex-col h-full min-h-0 bg-[#f3f4f7] dark:bg-[#020202] text-zinc-900 dark:text-[#f3f4f7]',
        fullBleedBody
          ? 'overflow-hidden'
          : 'overflow-y-auto overflow-x-hidden lg:overflow-hidden custom-scrollbar'
      )}
    >
      <header
        className={clsx(
          'shrink-0 z-20 border-b border-zinc-200 dark:border-white/10 bg-white/90 dark:bg-[#0a0a0a]/95 backdrop-blur-md',
          !fullBleedBody && 'sticky top-0 lg:static',
          headerSubBar && 'lg:border-b-0'
        )}
      >
        <div
          className={clsx(
            maxWidthClass,
            'mx-auto pl-[4.25rem] pr-3 sm:pl-[4.25rem] sm:pr-6 lg:px-8 pt-[calc(0.625rem+env(safe-area-inset-top))] pb-2.5 lg:pt-6',
            headerSubBar ? 'lg:pb-3' : 'lg:pb-4'
          )}
        >
          <div className="flex items-center justify-between gap-2 sm:gap-4 min-h-[44px] lg:min-h-0">
            <div className="min-w-0 flex-1">
              <h1 className="text-[17px] sm:text-xl lg:text-2xl font-semibold tracking-tight text-zinc-950 dark:text-[#f3f4f7] truncate leading-tight">
                {title}
              </h1>
              {subtitle && (
                <p className="hidden sm:block text-xs lg:text-sm text-zinc-600 dark:text-zinc-400 mt-0.5 lg:mt-1 leading-snug lg:leading-relaxed truncate sm:whitespace-normal">
                  {subtitle}
                </p>
              )}
            </div>

            {headerActions && (
              <div className="flex items-center gap-1 sm:gap-2 shrink-0">
                {headerActions}
              </div>
            )}
          </div>
        </div>
      </header>

      {headerSubBar && (
        <div className="shrink-0 border-b border-zinc-200 dark:border-white/10 bg-white/85 dark:bg-[#0a0a0a]/90 backdrop-blur-sm">
          <div className={clsx(maxWidthClass, 'mx-auto px-3.5 sm:px-6 lg:px-8 py-2 lg:pt-0 lg:pb-3.5')}>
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
        <div className="flex-1 lg:overflow-y-auto lg:overflow-x-hidden px-3.5 sm:px-6 lg:px-8 py-4 sm:py-5 lg:py-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] lg:pb-6 custom-scrollbar">
          <div className={clsx(maxWidthClass, 'mx-auto min-w-0')}>{children}</div>
        </div>
      )}
    </div>
  );
};

export default WorkspaceViewShell;
