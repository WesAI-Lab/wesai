import React from 'react';
import { Check, Copy, ExternalLink, Link2Off, Share2, X } from 'lucide-react';
import type { CachedSharePointer } from '../../services/sharedArtifactService';

interface ArtifactShareDrawerProps {
  sharePointer: CachedSharePointer | null;
  shareUrl: string;
  shareCopied: boolean;
  isPublishingShare: boolean;
  onClose: () => void;
  onCopyShareUrl: () => void;
  onPublishShare: () => void;
  onRequestRevokeShare: () => void;
}

const ArtifactShareDrawer: React.FC<ArtifactShareDrawerProps> = ({
  sharePointer,
  shareUrl,
  shareCopied,
  isPublishingShare,
  onClose,
  onCopyShareUrl,
  onPublishShare,
  onRequestRevokeShare,
}) => {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 lg:absolute lg:inset-auto lg:right-3 lg:top-3 lg:z-30 lg:p-0">
      <div
        className="fixed inset-0 bg-black/50 backdrop-blur-xs lg:hidden"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-sm lg:w-80 rounded-2xl lg:rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#141418] shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        <div className="px-4 py-3 border-b border-zinc-200 dark:border-white/10 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              Share Read-Only Link
            </h3>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
              Snapshot only · no email or account info included
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share panel"
            className="min-h-[44px] min-w-[44px] lg:min-h-0 lg:min-w-0 flex items-center justify-center p-1 rounded text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
          >
            <X size={16} />
          </button>
        </div>

        <div className="p-4 space-y-3">
          {sharePointer && shareUrl ? (
            <>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  readOnly
                  value={shareUrl}
                  aria-label="Shareable artifact URL"
                  onFocus={(e) => e.currentTarget.select()}
                  className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#0d0d0d] text-xs font-mono text-zinc-700 dark:text-zinc-200 focus:outline-none focus:border-primary"
                />
                <button
                  type="button"
                  onClick={onCopyShareUrl}
                  aria-label="Copy share link"
                  className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors shrink-0"
                >
                  {shareCopied ? <Check size={14} className="text-emerald-500" /> : <Copy size={14} />}
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onPublishShare}
                  disabled={isPublishingShare}
                  className="flex-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-accent-solid hover:opacity-90 disabled:opacity-50 transition-opacity"
                >
                  {isPublishingShare ? 'Updating…' : 'Update Snapshot'}
                </button>
                <a
                  href={shareUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Open shared artifact in a new tab"
                  className="p-1.5 rounded-lg border border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors"
                >
                  <ExternalLink size={14} aria-hidden="true" />
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
                <button
                  type="button"
                  onClick={onRequestRevokeShare}
                  aria-label="Revoke shared link"
                  className="p-1.5 rounded-lg border border-red-500/20 text-red-600 dark:text-red-400 hover:bg-red-500/10 transition-colors"
                >
                  <Link2Off size={14} />
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                Anyone with the generated link can view and download this snapshot without signing in.
              </p>
              <button
                type="button"
                onClick={onPublishShare}
                disabled={isPublishingShare}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-accent-solid hover:opacity-90 disabled:opacity-50 transition-opacity"
              >
                <Share2 size={13} />
                <span>{isPublishingShare ? 'Publishing…' : 'Publish Read-Only Link'}</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default ArtifactShareDrawer;
