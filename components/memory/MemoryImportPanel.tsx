import React from 'react';
import clsx from 'clsx';
import { Check, Copy, Loader2, Plus, Upload } from 'lucide-react';
import { IMPORT_MEMORY_PROMPT } from '../../services/memoryService';
import SubViewBackHeader from '../SubViewBackHeader';

interface MemoryImportPanelProps {
  promptCopied: boolean;
  importText: string;
  isImporting: boolean;
  isImportingChats: boolean;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  onBack: () => void;
  onCopyPrompt: () => void;
  onImportTextChange: (value: string) => void;
  onImportMemories: () => void;
  onImportChatsFile: (e: React.ChangeEvent<HTMLInputElement>) => void;
}

const MemoryImportPanel: React.FC<MemoryImportPanelProps> = React.memo(
  ({
    promptCopied,
    importText,
    isImporting,
    isImportingChats,
    fileInputRef,
    onBack,
    onCopyPrompt,
    onImportTextChange,
    onImportMemories,
    onImportChatsFile,
  }) => (
    <div
      role="tabpanel"
      id="memory-panel-import"
      aria-labelledby="memory-tab-import"
      tabIndex={0}
      className="outline-none"
    >
      <SubViewBackHeader title="Import memory to WesAI" onBack={onBack} />

      {/* Step 1: Copy prompt */}
      <div className="mb-7">
        <div className="flex items-center gap-2.5 mb-3">
          <span className="w-6 h-6 rounded-full bg-zinc-200 dark:bg-white/10 text-zinc-700 dark:text-zinc-200 text-xs font-semibold flex items-center justify-center shrink-0">
            1
          </span>
          <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
            Copy this prompt into a chat with your other AI provider
          </p>
        </div>

        <div className="rounded-xl bg-zinc-200/60 dark:bg-[#111114] border border-zinc-200 dark:border-white/10 p-4">
          <p className="text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed whitespace-pre-line max-h-40 overflow-y-auto custom-scrollbar">
            {IMPORT_MEMORY_PROMPT}
          </p>
          <div className="flex justify-end pt-3 mt-3 border-t border-zinc-300/60 dark:border-white/[0.06]">
            <button
              type="button"
              onClick={onCopyPrompt}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-white/10 text-xs font-medium text-zinc-800 dark:text-zinc-100 hover:bg-zinc-50 dark:hover:bg-zinc-700 transition-colors whitespace-nowrap"
            >
              {promptCopied ? (
                <Check size={13} className="text-emerald-500" />
              ) : (
                <Copy size={13} />
              )}
              <span>{promptCopied ? 'Copied' : 'Copy prompt'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Step 2: Paste response */}
      <div className="mb-10">
        <div className="flex items-center gap-2.5 mb-3">
          <span className="w-6 h-6 rounded-full bg-zinc-200 dark:bg-white/10 text-zinc-700 dark:text-zinc-200 text-xs font-semibold flex items-center justify-center shrink-0">
            2
          </span>
          <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
            Paste the response here
          </p>
        </div>

        <div className="rounded-xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-white/10 p-4 focus-within:border-primary transition-colors">
          <textarea
            value={importText}
            onChange={(e) => onImportTextChange(e.target.value)}
            placeholder="Paste your info here..."
            aria-label="Import chat data"
            rows={5}
            className="w-full resize-none bg-transparent text-sm text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 focus:outline-none leading-relaxed"
          />
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-zinc-100 dark:border-white/5 mt-2">
            <span className="text-xs text-zinc-400">
              Bullet points are saved as individual editable memories.
            </span>
            <button
              type="button"
              onClick={onImportMemories}
              disabled={!importText.trim() || isImporting}
              className={clsx(
                'inline-flex items-center justify-center gap-1.5 min-h-[44px] lg:min-h-0 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0',
                importText.trim()
                  ? 'bg-zinc-900 dark:bg-white text-white dark:text-[#020202] hover:opacity-90'
                  : 'bg-zinc-200 dark:bg-white/10 text-zinc-400 cursor-not-allowed'
              )}
            >
              {isImporting ? (
                <Loader2 size={13} className="animate-spin" />
              ) : (
                <Plus size={14} />
              )}
              <span>Add memory</span>
            </button>
          </div>
        </div>
      </div>

      {/* Import chats (.json) */}
      <div className="pt-6 border-t border-zinc-200 dark:border-white/10">
        <h2 className="text-lg font-semibold text-zinc-950 dark:text-white">
          Import chats or memory backup
        </h2>
        <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
          Upload a <code>.json</code> export (ChatGPT chats, WesAI chats, or a WesAI memory backup file).
        </p>

        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          aria-label="Import chat history JSON file"
          onChange={onImportChatsFile}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={isImportingChats}
          className="mt-4 inline-flex items-center gap-2 min-h-[44px] lg:min-h-0 px-4 py-2 rounded-lg text-xs font-semibold bg-zinc-900 dark:bg-white text-white dark:text-[#020202] hover:opacity-90 disabled:opacity-60 transition-opacity whitespace-nowrap"
        >
          {isImportingChats ? (
            <Loader2 size={15} className="animate-spin" />
          ) : (
            <Upload size={15} />
          )}
          <span>{isImportingChats ? 'Importing...' : 'Add .json file'}</span>
        </button>
      </div>
    </div>
  )
);

MemoryImportPanel.displayName = 'MemoryImportPanel';

export default MemoryImportPanel;
