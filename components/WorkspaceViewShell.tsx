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
  isSidebarCollapsed = false,
  fullBleedBody = false,
  maxWidthClass = 'max-w-6xl',
  children,
}) => {
  return (
    <div className="flex-1 flex flex-col h-full min-h-0 bg-[#f3f4f7] dark:bg-[#020202] text-zinc-900 dark:text-[#f3f4f7] overflow-hidden">
      <header className="shrink-0 border-b border-zinc-200 dark:border-white/10 bg-white/85 dark:bg-[#0a0a0a]/90 backdrop-blur-sm">
        <div
          className={clsx(
            maxWidthClass,
            'mx-auto px-4 sm:px-6 lg:px-8 pt-[calc(3.75rem+env(safe-area-inset-top))] lg:pt-6 pb-4 transition-[padding]',
            isSidebarCollapsed && 'lg:pl-14'
          )}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-zinc-950 dark:text-[#f3f4f7] truncate">
                {title}
              </h1>
              {subtitle && (
                <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 mt-1 leading-relaxed">
                  {subtitle}
                </p>
              )}
            </div>

            {headerActions && (
              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto sm:shrink-0">
                {headerActions}
              </div>
            )}
          </div>

          {headerSubBar && <div className="mt-3.5 sm:mt-4">{headerSubBar}</div>}
        </div>
      </header>

      {fullBleedBody ? (
        <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
          <div className={clsx(maxWidthClass, 'mx-auto w-full flex-1 min-h-0 flex flex-col')}>
            {children}
          </div>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto overflow-x-hidden px-4 sm:px-6 lg:px-8 py-5 sm:py-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 custom-scrollbar">
          <div className={clsx(maxWidthClass, 'mx-auto min-w-0')}>{children}</div>
        </div>
      )}
    </div>
  );
};

export default WorkspaceViewShell;
