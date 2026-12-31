import React from 'react';
import { History, Save } from 'lucide-react';

interface ArtifactVersionBarProps {
  versionNote: string;
  isDirty: boolean;
  isPreviewable: boolean;
  isSavingVersion: boolean;
  hasUnsavedVersionChanges: boolean;
  onVersionNoteChange: (note: string) => void;
  onPreviewDraft: () => void;
  onSaveVersion: () => void;
  onOpenSaveModal: () => void;
}

const ArtifactVersionBar: React.FC<ArtifactVersionBarProps> = ({
  versionNote,
  isDirty,
  isPreviewable,
  isSavingVersion,
  hasUnsavedVersionChanges,
  onVersionNoteChange,
  onPreviewDraft,
  onSaveVersion,
  onOpenSaveModal,
}) => {
  return (
    <div className="px-3 sm:px-4 py-2 border-b border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#141416] flex flex-wrap items-center gap-2 shrink-0">
      <input
        type="text"
        value={versionNote}
        onChange={(e) => onVersionNoteChange(e.target.value)}
        placeholder="Optional version note (e.g. Updated header layout)"
        maxLength={120}
        aria-label="Version note"
        className="flex-1 min-w-[160px] px-2.5 py-1 rounded-md border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#0d0d0d] text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-primary"
      />
      {isDirty && (
        <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400 whitespace-nowrap">
          Unsaved changes
        </span>
      )}
      {isPreviewable && (
        <button
          type="button"
          onClick={onPreviewDraft}
          className="px-2.5 py-1 rounded-md text-xs font-medium border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200/60 dark:hover:bg-white/10 transition-colors whitespace-nowrap"
        >
          Preview
        </button>
      )}
      <button
        type="button"
        onClick={onSaveVersion}
        disabled={isSavingVersion || !hasUnsavedVersionChanges}
        title={!hasUnsavedVersionChanges ? 'No changes to save' : undefined}
        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold bg-accent-solid hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-opacity whitespace-nowrap"
      >
        <History size={12} />
        <span>{isSavingVersion ? 'Saving…' : 'Save Version'}</span>
      </button>
      <button
        type="button"
        onClick={onOpenSaveModal}
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border border-primary/35 bg-primary/15 text-accent-ink hover:bg-primary/25 transition-colors whitespace-nowrap"
      >
        <Save size={12} />
        <span>Save As…</span>
      </button>
    </div>
  );
};

export default React.memo(ArtifactVersionBar);
