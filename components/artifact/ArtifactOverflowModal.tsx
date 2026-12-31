import React from 'react';
import clsx from 'clsx';
import {
  Check,
  Copy,
  Download,
  FileArchive,
  FileCode,
  History,
  LayoutTemplate,
  Maximize2,
  Minimize2,
  Pencil,
  Printer,
  RotateCw,
  Save,
  Share2,
  Sparkles,
  WrapText,
  X,
} from 'lucide-react';
import type { ArtifactItem } from '../../contexts/ArtifactContext';
import type { ArtifactVersion } from '../../services/artifactVersionService';
import type { CachedSharePointer } from '../../services/sharedArtifactService';

interface ArtifactOverflowModalProps {
  activeArtifact: ArtifactItem;
  canAskAiEdit: boolean;
  isEditableArtifact: boolean;
  isEditing: boolean;
  activeVersion: ArtifactVersion | null;
  versionsCount: number;
  latestVersionNumber?: number;
  canShareArtifact: boolean;
  sharePointer: CachedSharePointer | null;
  isSavingToLibrary: boolean;
  viewMode: 'preview' | 'code' | 'diff';
  isRunnablePreviewArtifact: boolean;
  isWrapped: boolean;
  canExportPdf: boolean;
  isCopied: boolean;
  isMultiFileApp?: boolean;
  isOverlayViewport: boolean;
  isMaximized: boolean;
  onClose: () => void;
  onAskWesAIInChat: () => void;
  onToggleEdit: () => void;
  onStartRename: () => void;
  onOpenVersions: () => void;
  onOpenPublishModal: () => void;
  onOpenShare: () => void;
  onOpenSaveModal: () => void;
  onReloadPreview: () => void;
  onToggleWrap: () => void;
  onExportPdf: () => void;
  onCopy: () => void;
  onDownload: () => void;
  onToggleMaximize: () => void;
}

const ArtifactOverflowModal = React.forwardRef<HTMLDivElement, ArtifactOverflowModalProps>(
  (
    {
      activeArtifact,
      canAskAiEdit,
      isEditableArtifact,
      isEditing,
      activeVersion,
      versionsCount,
      latestVersionNumber,
      canShareArtifact,
      sharePointer,
      isSavingToLibrary,
      viewMode,
      isRunnablePreviewArtifact,
      isWrapped,
      canExportPdf,
      isCopied,
      isMultiFileApp = false,
      isOverlayViewport,
      isMaximized,
      onClose,
      onAskWesAIInChat,
      onToggleEdit,
      onStartRename,
      onOpenVersions,
      onOpenPublishModal,
      onOpenShare,
      onOpenSaveModal,
      onReloadPreview,
      onToggleWrap,
      onExportPdf,
      onCopy,
      onDownload,
      onToggleMaximize,
    },
    ref
  ) => {
    return (
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="mobile-artifact-actions-title"
        className="fixed inset-0 z-[95] flex items-center justify-center p-4 outline-none"
      >
        <div
          className="fixed inset-0 bg-black/50 backdrop-blur-xs transition-opacity"
          onClick={onClose}
          aria-hidden="true"
        />
        <div className="relative z-10 w-full max-w-sm max-h-[88dvh] flex flex-col rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#141418] shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
          <div className="shrink-0 flex items-center justify-between gap-3 px-4 py-3 border-b border-zinc-200 dark:border-white/10">
            <div className="min-w-0">
              <h3 id="mobile-artifact-actions-title" className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                Artifact Actions
              </h3>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                {activeArtifact.title}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close actions menu"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors"
            >
              <X size={16} />
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-2 space-y-1 custom-scrollbar">
            {canAskAiEdit && (
              <button
                type="button"
                onClick={onAskWesAIInChat}
                className="w-full min-h-[44px] flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium text-left text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/5 active:bg-zinc-200 dark:active:bg-white/10 transition-colors"
              >
                <div className="p-2 rounded-lg bg-primary/10 text-accent-ink shrink-0">
                  <Sparkles size={16} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-zinc-900 dark:text-white truncate">
                    Ask WesAI in Chat
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                    Focus main chat with this file and console attached
                  </div>
                </div>
              </button>
            )}

            {isEditableArtifact && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onToggleEdit();
                }}
                className={clsx(
                  'w-full min-h-[44px] flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium text-left transition-colors',
                  isEditing
                    ? 'bg-primary/15 text-accent-ink font-semibold'
                    : 'text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/5 active:bg-zinc-200 dark:active:bg-white/10'
                )}
              >
                <div className="p-2 rounded-lg bg-zinc-100 dark:bg-white/5 text-zinc-600 dark:text-zinc-300 shrink-0">
                  <Pencil size={16} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-zinc-900 dark:text-white truncate">
                    {isEditing ? 'Exit Source Editor' : 'Edit Source'}
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                    Manually edit code or document content
                  </div>
                </div>
              </button>
            )}

            {isEditableArtifact && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onStartRename();
                }}
                className="w-full min-h-[44px] flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium text-left text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/5 active:bg-zinc-200 dark:active:bg-white/10 transition-colors"
              >
                <div className="p-2 rounded-lg bg-zinc-100 dark:bg-white/5 text-zinc-600 dark:text-zinc-300 shrink-0">
                  <FileCode size={16} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-zinc-900 dark:text-white truncate">
                    Rename File & Extension
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                    Change name or file type (.md, .py, .html, etc.)
                  </div>
                </div>
              </button>
            )}

            {isEditableArtifact && (
              <button
                type="button"
                onClick={onOpenVersions}
                className="w-full min-h-[44px] flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium text-left text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/5 active:bg-zinc-200 dark:active:bg-white/10 transition-colors"
              >
                <div className="p-2 rounded-lg bg-zinc-100 dark:bg-white/5 text-zinc-600 dark:text-zinc-300 shrink-0">
                  <History size={16} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-zinc-900 dark:text-white truncate">
                    Version History (
                    {activeVersion
                      ? `v${activeVersion.versionNumber}`
                      : versionsCount > 0 && latestVersionNumber !== undefined
                        ? `v${latestVersionNumber}`
                        : 'History'}
                    )
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                    Browse, diff, or restore saved snapshots
                  </div>
                </div>
              </button>
            )}

            {isEditableArtifact && (
              <button
                type="button"
                onClick={onOpenPublishModal}
                className="w-full min-h-[44px] flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium text-left text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/5 active:bg-zinc-200 dark:active:bg-white/10 transition-colors"
              >
                <div className="p-2 rounded-lg bg-zinc-100 dark:bg-white/5 text-zinc-600 dark:text-zinc-300 shrink-0">
                  <LayoutTemplate size={16} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-zinc-900 dark:text-white truncate">
                    Publish as Template
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                    Save privately or share to Community gallery
                  </div>
                </div>
              </button>
            )}

            {canShareArtifact && (
              <button
                type="button"
                onClick={onOpenShare}
                className="w-full min-h-[44px] flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium text-left text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/5 active:bg-zinc-200 dark:active:bg-white/10 transition-colors"
              >
                <div className="p-2 rounded-lg bg-zinc-100 dark:bg-white/5 text-zinc-600 dark:text-zinc-300 shrink-0">
                  <Share2 size={16} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-zinc-900 dark:text-white truncate">
                    {sharePointer ? 'Manage Shared Link' : 'Share Read-Only Link'}
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                    Create a public snapshot link
                  </div>
                </div>
              </button>
            )}

            {isEditableArtifact && (
              <button
                type="button"
                onClick={onOpenSaveModal}
                disabled={isSavingToLibrary}
                className="w-full min-h-[44px] flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium text-left text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/5 active:bg-zinc-200 dark:active:bg-white/10 transition-colors"
              >
                <div className="p-2 rounded-lg bg-primary/10 text-accent-ink shrink-0">
                  <Save size={16} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-zinc-900 dark:text-white truncate">
                    {isSavingToLibrary ? 'Saving to Library…' : 'Save to Library'}
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                    Edit name, extension, and save version
                  </div>
                </div>
              </button>
            )}

            {viewMode === 'preview' && isRunnablePreviewArtifact && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onReloadPreview();
                }}
                className="w-full min-h-[44px] flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium text-left text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/5 active:bg-zinc-200 dark:active:bg-white/10 transition-colors"
              >
                <div className="p-2 rounded-lg bg-zinc-100 dark:bg-white/5 text-zinc-600 dark:text-zinc-300 shrink-0">
                  <RotateCw size={16} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-zinc-900 dark:text-white truncate">
                    Reload Preview
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                    Rerun preview and clear console logs
                  </div>
                </div>
              </button>
            )}

            {viewMode === 'code' && !isEditing && activeArtifact.kind !== 'pdf' && (
              <button
                type="button"
                onClick={onToggleWrap}
                className="w-full min-h-[44px] flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium text-left text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/5 active:bg-zinc-200 dark:active:bg-white/10 transition-colors"
              >
                <div
                  className={clsx(
                    'p-2 rounded-lg shrink-0',
                    isWrapped
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                      : 'bg-zinc-100 dark:bg-white/5 text-zinc-600 dark:text-zinc-300'
                  )}
                >
                  <WrapText size={16} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-zinc-900 dark:text-white truncate">
                    {isWrapped ? 'Disable Line Wrapping' : 'Wrap Lines'}
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                    Toggle horizontal scrolling or wrapping
                  </div>
                </div>
              </button>
            )}

            {canExportPdf && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onExportPdf();
                }}
                className="w-full min-h-[44px] flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium text-left text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/5 active:bg-zinc-200 dark:active:bg-white/10 transition-colors"
              >
                <div className="p-2 rounded-lg bg-zinc-100 dark:bg-white/5 text-zinc-600 dark:text-zinc-300 shrink-0">
                  <Printer size={16} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-zinc-900 dark:text-white truncate">
                    Save / Print as PDF
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                    Generate print-ready document
                  </div>
                </div>
              </button>
            )}

            {activeArtifact.kind !== 'pdf' && (
              <button
                type="button"
                onClick={onCopy}
                className="w-full min-h-[44px] flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium text-left text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/5 active:bg-zinc-200 dark:active:bg-white/10 transition-colors"
              >
                <div className="p-2 rounded-lg bg-zinc-100 dark:bg-white/5 text-zinc-600 dark:text-zinc-300 shrink-0">
                  {isCopied ? <Check size={16} className="text-emerald-500" /> : <Copy size={16} />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-zinc-900 dark:text-white truncate">
                    {isCopied ? 'Copied to Clipboard!' : 'Copy Content'}
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                    Copy markdown or code to clipboard
                  </div>
                </div>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                onClose();
                onDownload();
              }}
              className="w-full min-h-[44px] flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium text-left text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/5 active:bg-zinc-200 dark:active:bg-white/10 transition-colors"
            >
              <div className="p-2 rounded-lg bg-zinc-100 dark:bg-white/5 text-zinc-600 dark:text-zinc-300 shrink-0">
                {isMultiFileApp ? <FileArchive size={16} /> : <Download size={16} />}
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-zinc-900 dark:text-white truncate">
                  {isMultiFileApp ? 'Download Project ZIP' : 'Download File'}
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                  {isMultiFileApp
                    ? 'Export runnable multi-file React app (.zip)'
                    : 'Save to your local device'}
                </div>
              </div>
            </button>

            {!isOverlayViewport && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onToggleMaximize();
                }}
                className="w-full min-h-[44px] flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium text-left text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/5 active:bg-zinc-200 dark:active:bg-white/10 transition-colors"
              >
                <div className="p-2 rounded-lg bg-zinc-100 dark:bg-white/5 text-zinc-600 dark:text-zinc-300 shrink-0">
                  {isMaximized ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-zinc-900 dark:text-white truncate">
                    {isMaximized ? 'Restore Split View' : 'Expand Panel'}
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                    {isMaximized
                      ? 'Return to side-by-side split view'
                      : 'Open full-screen preview with full toolbar'}
                  </div>
                </div>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }
);

ArtifactOverflowModal.displayName = 'ArtifactOverflowModal';

export default ArtifactOverflowModal;
