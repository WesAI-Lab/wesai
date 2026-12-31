import React from 'react';
import { Loader2 } from 'lucide-react';
import { shouldConfirmClearInstruction } from '../../utils/confirmationUtils';
import SubViewBackHeader from '../SubViewBackHeader';

interface MemoryInstructionsPanelProps {
  customInstruction: string;
  isInstructionSaving: boolean;
  onBack: () => void;
  onChange: (value: string) => void;
  onClearRequest: () => void;
  onSave: () => void;
}

const MemoryInstructionsPanel: React.FC<MemoryInstructionsPanelProps> = React.memo(
  ({
    customInstruction,
    isInstructionSaving,
    onBack,
    onChange,
    onClearRequest,
    onSave,
  }) => (
    <div
      role="tabpanel"
      id="memory-panel-instructions"
      aria-labelledby="memory-tab-instructions"
      tabIndex={0}
      className="outline-none"
    >
      <SubViewBackHeader
        title="Instructions for WesAI"
        subtitle="Tell WesAI how you want it to think, format, and respond across every conversation."
        onBack={onBack}
      />

      <div className="rounded-xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-white/10 p-4 sm:p-5">
        <textarea
          value={customInstruction}
          onChange={(e) => onChange(e.target.value)}
          rows={7}
          placeholder='E.g., "Use concise bullet points for long explanations. Prefer TypeScript and Tailwind examples. Be direct and skip fluff."'
          aria-label="Personal instructions"
          className="w-full resize-none bg-transparent text-sm text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 focus:outline-none leading-relaxed"
        />
        <div className="flex items-center justify-between pt-3 border-t border-zinc-100 dark:border-white/5 mt-3">
          <button
            type="button"
            disabled={!shouldConfirmClearInstruction(customInstruction) || isInstructionSaving}
            onClick={onClearRequest}
            className="min-h-[44px] lg:min-h-0 px-2 text-xs font-medium text-zinc-500 hover:text-red-500 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Clear
          </button>
          <button
            type="button"
            onClick={onSave}
            disabled={isInstructionSaving}
            className="inline-flex items-center gap-1.5 min-h-[44px] lg:min-h-0 px-4 py-2 rounded-lg text-xs font-semibold bg-zinc-900 dark:bg-white text-white dark:text-[#020202] hover:opacity-90 transition-opacity whitespace-nowrap"
          >
            {isInstructionSaving && <Loader2 size={13} className="animate-spin" />}
            <span>Save instructions</span>
          </button>
        </div>
      </div>
    </div>
  )
);

MemoryInstructionsPanel.displayName = 'MemoryInstructionsPanel';

export default MemoryInstructionsPanel;
