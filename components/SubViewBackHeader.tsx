import React from 'react';
import { ChevronLeft } from 'lucide-react';

interface SubViewBackHeaderProps {
  title: string;
  subtitle?: string;
  backLabel?: string;
  onBack: () => void;
}

const SubViewBackHeader: React.FC<SubViewBackHeaderProps> = React.memo(
  ({ title, subtitle, backLabel = 'Overview', onBack }) => (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
      <div>
        <h2 className="text-base font-semibold text-zinc-950 dark:text-[#f3f4f7]">{title}</h2>
        {subtitle && (
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">{subtitle}</p>
        )}
      </div>
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1 min-h-[44px] lg:min-h-0 px-3 py-1.5 lg:px-2.5 lg:py-1 rounded-lg text-xs font-medium text-zinc-600 dark:text-zinc-300 border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap"
      >
        <ChevronLeft size={14} aria-hidden="true" />
        <span>{backLabel}</span>
      </button>
    </div>
  )
);

SubViewBackHeader.displayName = 'SubViewBackHeader';

export default SubViewBackHeader;
