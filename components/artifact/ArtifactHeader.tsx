import React, { type RefObject } from 'react';
import clsx from 'clsx';
import {
  Check,
  Code2,
  Copy,
  Download,
  Eye,
  FileArchive,
  FileCode,
  FileSpreadsheet,
  FileText,
  GitCompareArrows,
  Globe,
  History,
  LayoutTemplate,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  Pencil,
  Printer,
  RotateCw,
  Save,
  Share2,
  Shapes,
  Sparkles,
  WrapText,
  X,
} from 'lucide-react';
import type { ArtifactItem } from '../../contexts/ArtifactContext';
import type { ArtifactVersion } from '../../services/artifactVersionService';
import type { CachedSharePointer } from '../../services/sharedArtifactService';
import { COMMON_ARTIFACT_EXTENSIONS } from '../../utils/artifactFileUtils';
import Tooltip from '../Tooltip';

interface ArtifactHeaderProps {
  activeArtifact: ArtifactItem;
  subtitleLabel: string;
  isShortViewport: boolean;
  isCompactHeader: boolean;
  isFullHeader: boolean;
  showQuickToolbarActions: boolean;
  effectivePanelWidth: number;
  isOverlayViewport: boolean;
  isEditableArtifact: boolean;
  isPreviewable: boolean;
  isRunnablePreviewArtifact: boolean;
  canShowDiff: boolean;
  canAskAiEdit: boolean;
  canShareArtifact: boolean;
  canExportPdf: boolean;
  viewMode: 'preview' | 'code' | 'diff';
  setViewMode: (mode: 'preview' | 'code' | 'diff') => void;
  isEditing: boolean;
  isRenaming: boolean;
  renameBaseName: string;
  setRenameBaseName: (val: string) => void;
  renameExt: string;
  setRenameExt: (val: string) => void;
  renameError: string | null;
  setRenameError: (err: string | null) => void;
  renameInputRef: RefObject<HTMLInputElement | null>;
  onStartRename: () => void;
  onConfirmInlineRename: (e?: React.FormEvent) => void;
  onCancelRename: () => void;
  onAskWesAIInChat: () => void;
  onToggleEdit: () => void;
  isVersionsOpen: boolean;
  onToggleVersions: () => void;
  activeVersion: ArtifactVersion | null;
  versionsCount: number;
  latestVersionNumber?: number;
  onOpenPublishModal: () => void;
  isShareOpen: boolean;
  onToggleShare: () => void;
  sharePointer: CachedSharePointer | null;
  onOpenSaveModal: () => void;
  isSavingToLibrary: boolean;
  hasUnsavedChanges: boolean;
  onReloadPreview: () => void;
  isWrapped: boolean;
  onToggleWrap: () => void;
  onExportPdf: () => void;
  isCopied: boolean;
  onCopy: () => void;
  onDownload: () => void;
  isMultiFileApp?: boolean;
  isMaximized: boolean;
  onToggleMaximize: () => void;
  isMobileActionsOpen: boolean;
  onToggleMobileActions: () => void;
  mobileActionsButtonRef: RefObject<HTMLButtonElement | null>;
  onClosePanel: () => void;
}

const ArtifactHeader: React.FC<ArtifactHeaderProps> = ({
  activeArtifact,
  subtitleLabel,
  isShortViewport,
  isCompactHeader,
  isFullHeader,
  showQuickToolbarActions,
  effectivePanelWidth,
  isOverlayViewport,
  isEditableArtifact,
  isPreviewable,
  isRunnablePreviewArtifact,
  canShowDiff,
  canAskAiEdit,
  canShareArtifact,
  canExportPdf,
  viewMode,
  setViewMode,
  isEditing,
  isRenaming,
  renameBaseName,
  setRenameBaseName,
  renameExt,
  setRenameExt,
  renameError,
  setRenameError,
  renameInputRef,
  onStartRename,
  onConfirmInlineRename,
  onCancelRename,
  onAskWesAIInChat,
  onToggleEdit,
  isVersionsOpen,
  onToggleVersions,
  activeVersion,
  versionsCount,
  latestVersionNumber,
  onOpenPublishModal,
  isShareOpen,
  onToggleShare,
  sharePointer,
  onOpenSaveModal,
  isSavingToLibrary,
  hasUnsavedChanges,
  onReloadPreview,
  isWrapped,
  onToggleWrap,
  onExportPdf,
  isCopied,
  onCopy,
  onDownload,
  isMultiFileApp = false,
  isMaximized,
  onToggleMaximize,
  isMobileActionsOpen,
  onToggleMobileActions,
  mobileActionsButtonRef,
  onClosePanel,
}) => {
  const KindIcon =
    activeArtifact.kind === 'html'
      ? Globe
      : activeArtifact.kind === 'svg'
        ? Shapes
        : activeArtifact.kind === 'csv'
          ? FileSpreadsheet
          : activeArtifact.kind === 'markdown' || activeArtifact.kind === 'pdf'
            ? FileText
            : FileCode;

  const kindColor =
    activeArtifact.kind === 'csv'
      ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
      : activeArtifact.kind === 'svg' || activeArtifact.kind === 'markdown'
        ? 'bg-cyan-500/10 text-cyan-600 dark:text-cyan-400'
        : activeArtifact.kind === 'pdf'
          ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
          : 'bg-zinc-200/70 dark:bg-white/10 text-zinc-700 dark:text-zinc-200';

  return (
    <header
      className={clsx(
        'flex items-center justify-between gap-2 px-3 sm:px-4 border-b border-zinc-200 dark:border-white/10 bg-zinc-50/80 dark:bg-[#111111] shrink-0 select-none',
        isShortViewport ? 'min-h-[48px]' : 'min-h-[56px]'
      )}
    >
      <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1">
        <div className={clsx('p-1.5 rounded-lg shrink-0', kindColor)}>
          <KindIcon size={16} />
        </div>
        {isRenaming && isEditableArtifact ? (
          <form onSubmit={onConfirmInlineRename} className="flex flex-col min-w-0 flex-1 max-w-sm">
            <div className="flex items-center gap-1 min-w-0">
              <input
                ref={renameInputRef}
                type="text"
                value={renameBaseName}
                onChange={(e) => {
                  setRenameBaseName(e.target.value);
                  if (renameError) setRenameError(null);
                }}
                aria-label="Artifact base filename"
                placeholder="filename"
                maxLength={140}
                className="min-w-0 flex-1 px-2 py-1 rounded-md border border-primary/50 bg-white dark:bg-[#0d0d0f] text-xs font-mono text-zinc-900 dark:text-zinc-100 focus:outline-none"
              />
              <span className="text-xs font-mono text-zinc-400 shrink-0">.</span>
              <input
                type="text"
                list="header-rename-ext-options"
                value={renameExt}
                onChange={(e) => {
                  setRenameExt(e.target.value.replace(/^\.+/, ''));
                  if (renameError) setRenameError(null);
                }}
                aria-label="Artifact file extension"
                placeholder="ext"
                maxLength={16}
                className="w-16 shrink-0 px-1.5 py-1 rounded-md border border-primary/50 bg-white dark:bg-[#0d0d0f] text-xs font-mono text-zinc-900 dark:text-zinc-100 focus:outline-none"
              />
              <datalist id="header-rename-ext-options">
                {COMMON_ARTIFACT_EXTENSIONS.map((item) => (
                  <option key={item.ext} value={item.ext} />
                ))}
              </datalist>
              <button
                type="submit"
                aria-label="Apply rename"
                className="p-1 rounded-md bg-accent-solid hover:opacity-90 shrink-0"
              >
                <Check size={12} />
              </button>
              <button
                type="button"
                onClick={onCancelRename}
                aria-label="Cancel rename"
                className="p-1 rounded-md text-zinc-500 hover:bg-zinc-200/70 dark:hover:bg-white/10 shrink-0"
              >
                <X size={12} />
              </button>
            </div>
            {renameError && (
              <span className="text-[10px] text-red-500 mt-0.5 truncate" role="alert">
                {renameError}
              </span>
            )}
          </form>
        ) : (
          <div className="min-w-0 group/rename">
            <div className="flex items-center gap-1 min-w-0">
              {isEditableArtifact ? (
                <button
                  type="button"
                  onClick={onStartRename}
                  title="Click to rename file & extension"
                  className="flex items-center gap-1 min-w-0 text-left rounded px-0.5 -mx-0.5 hover:bg-zinc-200/60 dark:hover:bg-white/10 transition-colors"
                >
                  <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate leading-tight">
                    {activeArtifact.fileName || activeArtifact.title}
                  </h2>
                  <Pencil
                    size={11}
                    aria-hidden="true"
                    className="text-zinc-400 opacity-0 group-hover/rename:opacity-100 transition-opacity shrink-0"
                  />
                </button>
              ) : (
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate leading-tight">
                  {activeArtifact.title}
                </h2>
              )}
            </div>
            <p className="text-[11px] text-zinc-600 dark:text-zinc-400 uppercase tracking-wider font-medium leading-tight truncate">
              {subtitleLabel}
            </p>
          </div>
        )}
      </div>

      <div className="flex items-center gap-1 shrink-0 min-w-0">
        {/* View Mode Toggle (Preview | Code | Diff) — hidden during inline rename in compact mode */}
        {(isPreviewable || canShowDiff) && !(isCompactHeader && isRenaming) && (
          <div className="flex items-center bg-zinc-200/70 dark:bg-white/5 p-0.5 rounded-lg border border-zinc-200 dark:border-white/10 mr-0.5 shrink-0">
            {isPreviewable && (
              <Tooltip content={!isFullHeader ? 'Preview' : ''} side="bottom">
                <button
                  type="button"
                  onClick={() => setViewMode('preview')}
                  aria-label="Preview mode"
                  aria-pressed={viewMode === 'preview'}
                  className={clsx(
                    'flex items-center justify-center gap-1 rounded-md text-[11px] font-semibold transition-all whitespace-nowrap',
                    isFullHeader
                      ? 'px-2.5 py-1'
                      : isCompactHeader
                        ? 'px-2 min-h-[34px] min-w-[34px]'
                        : 'px-2 py-1',
                    viewMode === 'preview'
                      ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                  )}
                >
                  <Eye size={isCompactHeader ? 14 : 12} aria-hidden="true" />
                  {isFullHeader && <span>Preview</span>}
                </button>
              </Tooltip>
            )}
            <Tooltip content={!isFullHeader ? 'Code' : ''} side="bottom">
              <button
                type="button"
                onClick={() => setViewMode('code')}
                aria-label="Code mode"
                aria-pressed={viewMode === 'code'}
                className={clsx(
                  'flex items-center justify-center gap-1 rounded-md text-[11px] font-semibold transition-all whitespace-nowrap',
                  isFullHeader
                    ? 'px-2.5 py-1'
                    : isCompactHeader
                      ? 'px-2 min-h-[34px] min-w-[34px]'
                      : 'px-2 py-1',
                  viewMode === 'code'
                    ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                )}
              >
                <Code2 size={isCompactHeader ? 14 : 12} aria-hidden="true" />
                {isFullHeader && <span>Code</span>}
              </button>
            </Tooltip>
            {canShowDiff && (
              <Tooltip content={!isFullHeader ? 'Diff' : ''} side="bottom">
                <button
                  type="button"
                  onClick={() => setViewMode('diff')}
                  aria-label="Compare changes diff"
                  aria-pressed={viewMode === 'diff'}
                  className={clsx(
                    'flex items-center justify-center gap-1 rounded-md text-[11px] font-semibold transition-all whitespace-nowrap',
                    isFullHeader
                      ? 'px-2.5 py-1'
                      : isCompactHeader
                        ? 'px-2 min-h-[34px] min-w-[34px]'
                        : 'px-2 py-1',
                    viewMode === 'diff'
                      ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                  )}
                >
                  <GitCompareArrows size={isCompactHeader ? 14 : 12} aria-hidden="true" />
                  {isFullHeader && <span>Diff</span>}
                </button>
              </Tooltip>
            )}
          </div>
        )}

        {/* Primary Quick Actions (Balanced 500-779px & Full >=780px) */}
        {showQuickToolbarActions && (
          <div className="flex items-center gap-1 shrink-0 py-0.5">
            {isFullHeader && canAskAiEdit && (
              <Tooltip content="Ask WesAI in main chat (artifact attached)" side="bottom">
                <button
                  type="button"
                  onClick={onAskWesAIInChat}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/70 dark:hover:bg-white/10 whitespace-nowrap shrink-0"
                  aria-label="Ask WesAI in chat about this artifact"
                >
                  <Sparkles size={12} />
                  <span>Ask WesAI</span>
                </button>
              </Tooltip>
            )}

            {isEditableArtifact && (
              <Tooltip content={isEditing ? 'Exit Editor' : 'Edit Source'} side="bottom">
                <button
                  type="button"
                  onClick={onToggleEdit}
                  className={clsx(
                    'flex items-center justify-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors border whitespace-nowrap shrink-0',
                    isEditing
                      ? 'bg-primary/15 border-primary/30 text-accent-ink'
                      : 'border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-white/10'
                  )}
                  aria-label={isEditing ? 'Exit source editor' : 'Edit artifact source'}
                  aria-pressed={isEditing}
                >
                  <Pencil size={12} />
                  {(isFullHeader || effectivePanelWidth >= 600) && (
                    <span>{isEditing ? 'Editing' : 'Edit'}</span>
                  )}
                </button>
              </Tooltip>
            )}

            {isFullHeader && isEditableArtifact && (
              <Tooltip content="Version History" side="bottom">
                <button
                  type="button"
                  onClick={onToggleVersions}
                  className={clsx(
                    'flex items-center justify-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors border tabular-nums whitespace-nowrap shrink-0',
                    isVersionsOpen
                      ? 'bg-zinc-900 dark:bg-white text-white dark:text-[#020202] border-transparent'
                      : 'border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-white/10'
                  )}
                  aria-label="Toggle version history"
                  aria-expanded={isVersionsOpen}
                >
                  <History size={12} />
                  <span>
                    {activeVersion
                      ? `v${activeVersion.versionNumber}`
                      : versionsCount > 0 && latestVersionNumber !== undefined
                        ? `v${latestVersionNumber}`
                        : 'History'}
                  </span>
                </button>
              </Tooltip>
            )}

            {isFullHeader && isEditableArtifact && (
              <Tooltip content="Publish as Template" side="bottom">
                <button
                  type="button"
                  onClick={onOpenPublishModal}
                  className="flex items-center justify-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors border border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-white/10 whitespace-nowrap shrink-0"
                  aria-label="Publish artifact as template"
                >
                  <LayoutTemplate size={12} />
                  <span className="hidden xl:inline">Template</span>
                </button>
              </Tooltip>
            )}

            {isFullHeader && canShareArtifact && (
              <Tooltip content={sharePointer ? 'Manage Shared Link' : 'Share Read-Only Link'} side="bottom">
                <button
                  type="button"
                  onClick={onToggleShare}
                  className={clsx(
                    'flex items-center justify-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors border whitespace-nowrap shrink-0',
                    isShareOpen
                      ? 'bg-zinc-900 dark:bg-white text-white dark:text-[#020202] border-transparent'
                      : sharePointer
                        ? 'bg-primary/15 border-primary/30 text-accent-ink'
                        : 'border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-white/10'
                  )}
                  aria-label="Share artifact"
                  aria-expanded={isShareOpen}
                >
                  <Share2 size={12} />
                  <span>{sharePointer ? 'Shared' : 'Share'}</span>
                </button>
              </Tooltip>
            )}

            {isEditableArtifact && (
              <Tooltip
                content={
                  activeArtifact.privateArtifactId
                    ? 'Saved as Private Artifact — click to save a new version'
                    : 'Save to Private Artifacts (persists if chat is deleted)'
                }
                side="bottom"
              >
                <button
                  type="button"
                  onClick={onOpenSaveModal}
                  disabled={isSavingToLibrary}
                  className={clsx(
                    'flex items-center justify-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors border whitespace-nowrap shrink-0',
                    hasUnsavedChanges
                      ? 'bg-primary/20 text-accent-ink border-primary/35 hover:bg-primary/30'
                      : activeArtifact.privateArtifactId
                        ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/25 hover:bg-emerald-500/20'
                        : 'border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-white/10'
                  )}
                  aria-label="Save artifact to private library"
                >
                  <Save size={12} />
                  {(isFullHeader || effectivePanelWidth >= 600) && (
                    <span>
                      {isSavingToLibrary
                        ? 'Saving…'
                        : activeArtifact.privateArtifactId
                          ? 'Saved'
                          : 'Save'}
                    </span>
                  )}
                </button>
              </Tooltip>
            )}

            {isFullHeader && viewMode === 'preview' && isRunnablePreviewArtifact && (
              <Tooltip content="Reload Preview" side="bottom">
                <button
                  type="button"
                  onClick={onReloadPreview}
                  className="p-1.5 flex items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors shrink-0"
                  aria-label="Reload preview"
                >
                  <RotateCw size={15} />
                </button>
              </Tooltip>
            )}

            {isFullHeader && viewMode === 'code' && !isEditing && activeArtifact.kind !== 'pdf' && (
              <Tooltip content={isWrapped ? 'Disable Wrapping' : 'Wrap Lines'} side="bottom">
                <button
                  type="button"
                  onClick={onToggleWrap}
                  className={clsx(
                    'p-1.5 flex items-center justify-center rounded-lg transition-colors shrink-0',
                    isWrapped
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                      : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10'
                  )}
                  aria-label="Toggle line wrap"
                >
                  <WrapText size={15} />
                </button>
              </Tooltip>
            )}

            {isFullHeader && canExportPdf && (
              <Tooltip content="Save / Print as PDF" side="bottom">
                <button
                  type="button"
                  onClick={onExportPdf}
                  className="p-1.5 flex items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors shrink-0"
                  aria-label="Export as PDF"
                >
                  <Printer size={15} />
                </button>
              </Tooltip>
            )}

            {activeArtifact.kind !== 'pdf' && (
              <Tooltip content={isCopied ? 'Copied' : 'Copy'} side="bottom">
                <button
                  type="button"
                  onClick={onCopy}
                  className="p-1.5 flex items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors shrink-0"
                  aria-label="Copy content"
                >
                  {isCopied ? <Check size={15} className="text-emerald-500" /> : <Copy size={15} />}
                </button>
              </Tooltip>
            )}

            <Tooltip content={isMultiFileApp ? 'Download ZIP' : 'Download'} side="bottom">
              <button
                type="button"
                onClick={onDownload}
                className="p-1.5 flex items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors shrink-0"
                aria-label={isMultiFileApp ? 'Download project ZIP' : 'Download file'}
              >
                {isMultiFileApp ? <FileArchive size={15} /> : <Download size={15} />}
              </button>
            </Tooltip>

            {!isOverlayViewport && (
              <Tooltip content={isMaximized ? 'Restore Split View' : 'Expand Panel'} side="bottom">
                <button
                  type="button"
                  onClick={onToggleMaximize}
                  className="flex p-1.5 items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors shrink-0"
                  aria-label={isMaximized ? 'Restore panel size' : 'Maximize panel'}
                >
                  {isMaximized ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
                </button>
              </Tooltip>
            )}
          </div>
        )}

        {/* Compact Header 1-Tap Edit Button */}
        {isCompactHeader && isEditableArtifact && !isRenaming && (
          <Tooltip content={isEditing ? 'Exit Editor' : 'Edit Source'} side="bottom">
            <button
              type="button"
              onClick={onToggleEdit}
              aria-label={isEditing ? 'Exit source editor' : 'Edit artifact source'}
              aria-pressed={isEditing}
              className={clsx(
                'min-h-[38px] min-w-[38px] p-1.5 flex items-center justify-center rounded-lg border transition-colors shrink-0',
                isEditing
                  ? 'bg-primary/15 border-primary/30 text-accent-ink'
                  : 'border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/70 dark:hover:bg-white/10'
              )}
            >
              <Pencil size={14} aria-hidden="true" />
            </button>
          </Tooltip>
        )}

        {/* Overflow Actions Trigger Button */}
        {!isFullHeader && (
          <Tooltip content={isCompactHeader ? 'Artifact actions' : 'More actions'} side="bottom">
            <button
              ref={mobileActionsButtonRef}
              type="button"
              onClick={onToggleMobileActions}
              aria-label="More artifact actions"
              aria-haspopup="dialog"
              aria-expanded={isMobileActionsOpen}
              className={clsx(
                'flex items-center justify-center rounded-lg border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors shrink-0',
                isCompactHeader ? 'min-h-[38px] min-w-[38px] p-1.5' : 'p-1.5'
              )}
            >
              <MoreHorizontal size={15} aria-hidden="true" />
            </button>
          </Tooltip>
        )}

        <div className="w-px h-4 bg-zinc-200 dark:bg-white/10 mx-0.5 shrink-0" />

        {/* Close button */}
        <Tooltip content="Close (Esc)" side="bottom">
          <button
            type="button"
            onClick={onClosePanel}
            className={clsx(
              'p-1.5 flex items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary',
              isCompactHeader && 'min-h-[40px] min-w-[40px]'
            )}
            aria-label="Close preview panel"
          >
            <X size={16} />
          </button>
        </Tooltip>
      </div>
    </header>
  );
};

export default ArtifactHeader;
