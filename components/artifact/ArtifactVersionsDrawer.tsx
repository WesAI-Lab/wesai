import React from 'react';
import clsx from 'clsx';
import { RotateCcw, Trash2, X } from 'lucide-react';
import type { ArtifactVersion } from '../../services/artifactVersionService';

interface ArtifactVersionsDrawerProps {
  versions: ArtifactVersion[];
  activeVersionId: string | null;
  onClose: () => void;
  onRestoreVersion: (ver: ArtifactVersion) => void;
  onRequestDeleteVersion: (ver: ArtifactVersion) => void;
}

const ArtifactVersionsDrawer: React.FC<ArtifactVersionsDrawerProps> = ({
  versions,
  activeVersionId,
  onClose,
  onRestoreVersion,
  onRequestDeleteVersion,
}) => {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 lg:absolute lg:inset-auto lg:right-3 lg:top-3 lg:z-30 lg:p-0">
      <div
        className="fixed inset-0 bg-black/50 backdrop-blur-xs lg:hidden"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-sm max-h-[85vh] lg:w-80 lg:max-h-[calc(100%-1.5rem)] flex flex-col rounded-2xl lg:rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#141418] shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        <div className="px-4 py-3 border-b border-zinc-200 dark:border-white/10 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              Version History
            </h3>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
              Synced to Firestore with local cache
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close version history"
            className="min-h-[44px] min-w-[44px] lg:min-h-0 lg:min-w-0 flex items-center justify-center p-1 rounded text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
          >
            <X size={16} />
          </button>
        </div>

        <div className="overflow-y-auto divide-y divide-zinc-200/70 dark:divide-white/[0.06] custom-scrollbar">
          {versions.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-zinc-500 dark:text-zinc-400">
              No saved versions yet. Click <strong>Edit</strong> and save changes to create a snapshot.
            </div>
          ) : (
            versions.map((ver) => {
              const isCurrent = activeVersionId === ver.id;
              return (
                <div
                  key={ver.id}
                  className={clsx('px-4 py-3 space-y-1.5', isCurrent && 'bg-primary/10')}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-mono text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                        v{ver.versionNumber}
                      </span>
                      {ver.label && (
                        <span className="text-xs text-zinc-600 dark:text-zinc-300 truncate">
                          {ver.label}
                        </span>
                      )}
                    </div>
                    <span className="text-[10px] font-mono tabular-nums text-zinc-400 shrink-0">
                      {(ver.content.length / 1000).toFixed(1)}k
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-zinc-400">
                      {new Date(ver.createdAt).toLocaleString()}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onRestoreVersion(ver)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium text-accent-ink hover:bg-primary/10 transition-colors"
                      >
                        <RotateCcw size={11} />
                        <span>{isCurrent ? 'Active' : 'Restore'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onRequestDeleteVersion(ver)}
                        aria-label={`Delete version v${ver.versionNumber}`}
                        className="p-1 rounded text-zinc-400 hover:text-red-500 hover:bg-red-500/10 transition-colors"
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};

export default ArtifactVersionsDrawer;
