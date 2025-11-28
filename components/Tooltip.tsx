import React, { ReactNode } from 'react';
import clsx from 'clsx';

interface TooltipProps {
  content: string;
  children: ReactNode;
  side?: 'top' | 'bottom' | 'left' | 'right';
  className?: string;
  delay?: number; // ms delay before showing
}

const Tooltip: React.FC<TooltipProps> = ({ 
  content, 
  children, 
  side = 'top', 
  className,
  delay = 300 
}) => {
  const positionClasses = {
    top: 'bottom-full left-1/2 -translate-x-1/2 mb-2',
    bottom: 'top-full left-1/2 -translate-x-1/2 mt-2',
    left: 'right-full top-1/2 -translate-y-1/2 mr-2',
    right: 'left-full top-1/2 -translate-y-1/2 ml-2',
  };

  const arrowClasses = {
    top: 'bottom-[-4px] left-1/2 -translate-x-1/2 border-b border-r',
    bottom: 'top-[-4px] left-1/2 -translate-x-1/2 border-t border-l',
    left: 'right-[-4px] top-1/2 -translate-y-1/2 border-t border-r',
    right: 'left-[-4px] top-1/2 -translate-y-1/2 border-b border-l',
  };

  return (
    <div className={clsx("relative flex items-center justify-center group/tooltip", className)}>
      {children}
      <div 
        className={clsx(
          "absolute z-[100] px-2.5 py-1.5 text-[11px] font-medium leading-none text-zinc-100 bg-zinc-900 dark:bg-zinc-700 rounded-md shadow-xl whitespace-nowrap pointer-events-none opacity-0 group-hover/tooltip:opacity-100 transition-opacity duration-200 ease-out border border-white/10",
          positionClasses[side]
        )}
        style={{ transitionDelay: `${delay}ms` }}
        role="tooltip"
      >
        {content}
        <div 
            className={clsx(
                "absolute w-2 h-2 bg-zinc-900 dark:bg-zinc-700 border-white/10 transform rotate-45",
                arrowClasses[side]
            )}
        />
      </div>
    </div>
  );
};

export default Tooltip;