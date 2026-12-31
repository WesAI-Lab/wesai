import React, { memo } from 'react';
import { Check, Copy, Download, WrapText, FileCode, Eye, Code2, PanelRightOpen, ChevronDown, ChevronUp, Play } from 'lucide-react';
import Tooltip from './Tooltip';
import clsx from 'clsx';

interface CodeToolbarProps {
    language: string;
    fileName?: string | null;
    onCopy: () => void;
    onDownload: () => void;
    onToggleWrap: () => void;
    isWrapped: boolean;
    isCopied: boolean;
    isPreviewable?: boolean;
    isRunnable?: boolean;
    isCompact?: boolean;
    canOpenPanel?: boolean;
    viewMode?: 'code' | 'preview';
    panelDefaultMode?: 'code' | 'preview';
    onViewChange?: (mode: 'code' | 'preview') => void;
    onOpenPanel?: (mode: 'code' | 'preview') => void;
    onRun?: () => void;
    isActiveInPanel?: boolean;
    isExpandable?: boolean;
    isCollapsed?: boolean;
    onToggleCollapse?: () => void;
    contentId?: string;
    lineCount?: number;
    characterCount?: number;
}

const formatCodeSize = (characters: number): string => {
    if (characters < 1000) return `${characters} chars`;
    return `${(characters / 1000).toFixed(characters >= 10000 ? 0 : 1)}k chars`;
};

const FOCUS_RING_CLASSES = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary';

const CodeToolbar: React.FC<CodeToolbarProps> = ({
    language,
    fileName,
    onCopy,
    onDownload,
    onToggleWrap,
    isWrapped,
    isCopied,
    isPreviewable = false,
    isRunnable = false,
    isCompact = false,
    canOpenPanel = true,
    viewMode = 'code',
    panelDefaultMode,
    onViewChange,
    onOpenPanel,
    onRun,
    isActiveInPanel = false,
    isExpandable = false,
    isCollapsed = false,
    onToggleCollapse,
    contentId,
    lineCount = 0,
    characterCount = 0,
}) => (
    <div className="sticky top-0 z-20 relative flex items-center justify-between gap-3 px-3.5 py-2 bg-[#0a0a0a]/90 border-b border-white/[0.07] select-none min-h-[36px]">
        <div className="flex items-center gap-2 min-w-0">
            {fileName ? (
                <div className="flex items-center gap-1.5 text-xs text-zinc-200 font-medium font-mono truncate">
                    <FileCode size={13} className="text-zinc-400 shrink-0" />
                    <span className="truncate">{fileName}</span>
                </div>
            ) : (
                <span className="text-xs text-zinc-400 font-medium font-sans">
                    {language ? language.toLowerCase() : 'text'}
                </span>
            )}
            <span className="hidden md:inline text-[10px] text-zinc-400 font-sans tabular-nums whitespace-nowrap">
                <span aria-hidden="true">{lineCount} lines · {formatCodeSize(characterCount)}</span>
                <span className="sr-only">{`${lineCount} lines, ${characterCount} characters`}</span>
            </span>
        </div>

        {/* View Toggle Tabs (only for previewable artifacts) */}
        {isPreviewable && (onViewChange || onOpenPanel) && (
            <div className="hidden sm:flex items-center bg-black/30 p-0.5 rounded-lg border border-white/[0.08]">
                <button
                    type="button"
                    onClick={() => onViewChange?.('code')}
                    aria-pressed={viewMode === 'code' && !isActiveInPanel}
                    className={clsx(
                        "flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap",
                        FOCUS_RING_CLASSES,
                        viewMode === 'code' && !isActiveInPanel
                            ? "bg-zinc-700/80 text-white"
                            : "text-zinc-400 hover:text-zinc-200"
                    )}
                >
                    <Code2 size={12} />
                    <span>Code</span>
                </button>
                <button
                    type="button"
                    onClick={() => onOpenPanel ? onOpenPanel('preview') : onViewChange?.('preview')}
                    aria-pressed={viewMode === 'preview' || isActiveInPanel}
                    className={clsx(
                        "flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap",
                        FOCUS_RING_CLASSES,
                        viewMode === 'preview' || isActiveInPanel
                            ? "bg-primary/15 text-primary"
                            : "text-zinc-400 hover:text-zinc-200"
                    )}
                >
                    <Eye size={12} />
                    <span>Preview</span>
                </button>
            </div>
        )}

        <div className="flex items-center gap-0.5 shrink-0">
            {isExpandable && onToggleCollapse && (
                <Tooltip content={isCollapsed ? 'Expand code' : 'Collapse code'} side="left">
                    <button
                        type="button"
                        onClick={onToggleCollapse}
                        aria-expanded={!isCollapsed}
                        aria-controls={contentId}
                        aria-label={isCollapsed ? 'Expand code' : 'Collapse code'}
                        className={clsx("inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-medium text-zinc-300 hover:text-white hover:bg-white/10 transition-colors whitespace-nowrap", FOCUS_RING_CLASSES)}
                    >
                        {isCollapsed ? <ChevronDown size={13} aria-hidden="true" /> : <ChevronUp size={13} aria-hidden="true" />}
                        <span className="hidden sm:inline">{isCollapsed ? 'Expand' : 'Collapse'}</span>
                    </button>
                </Tooltip>
            )}

            {canOpenPanel && onOpenPanel && (
                <Tooltip content={isActiveInPanel ? "Viewing in panel" : "Open in side panel"} side="left">
                    <button
                        type="button"
                        onClick={() => onOpenPanel(panelDefaultMode || (isPreviewable ? 'preview' : 'code'))}
                        className={clsx(
                            "flex items-center gap-1 p-1.5 rounded-lg transition-colors",
                            FOCUS_RING_CLASSES,
                            isActiveInPanel
                                ? "bg-primary/15 text-primary"
                                : "hover:bg-white/10 text-zinc-400 hover:text-zinc-100"
                        )}
                        aria-label="Open in side panel"
                    >
                        <PanelRightOpen size={13} />
                    </button>
                </Tooltip>
            )}

            {isRunnable && onRun && (
                <Tooltip content="Run in preview panel" side="left">
                    <button
                        type="button"
                        onClick={onRun}
                        className={clsx("flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-medium text-primary hover:bg-primary/15 transition-colors whitespace-nowrap", FOCUS_RING_CLASSES)}
                        aria-label="Run in preview panel"
                    >
                        <Play size={12} fill="currentColor" aria-hidden="true" />
                        <span>Run</span>
                    </button>
                </Tooltip>
            )}

            {!isCompact && viewMode === 'code' && (
                <Tooltip content={isWrapped ? "Disable wrapping" : "Wrap text"} side="left">
                    <button
                        type="button"
                        onClick={onToggleWrap}
                        aria-pressed={isWrapped}
                        className={clsx(
                            "flex items-center gap-1 p-1.5 rounded-lg transition-colors",
                            FOCUS_RING_CLASSES,
                            isWrapped
                                ? "bg-white/15 text-zinc-100"
                                : "hover:bg-white/10 text-zinc-400 hover:text-zinc-100"
                        )}
                        aria-label={isWrapped ? 'Disable line wrap' : 'Enable line wrap'}
                    >
                        <WrapText size={13} />
                    </button>
                </Tooltip>
            )}

            {!isCompact && (
                <Tooltip content="Download" side="left">
                    <button
                        type="button"
                        onClick={onDownload}
                        className={clsx("flex items-center gap-1 p-1.5 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-zinc-100 transition-colors", FOCUS_RING_CLASSES)}
                        aria-label="Download file"
                    >
                        <Download size={13} />
                    </button>
                </Tooltip>
            )}

            <button
                type="button"
                onClick={onCopy}
                className={clsx("flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-white/10 text-zinc-300 hover:text-white transition-colors text-[11px] font-medium whitespace-nowrap", FOCUS_RING_CLASSES)}
                aria-label="Copy code"
            >
                {isCopied ? (
                    <>
                        <Check size={12} className="text-[#34d399]" />
                        <span aria-live="polite" aria-atomic="true" className="text-[#34d399]">Copied</span>
                    </>
                ) : (
                    <>
                        <Copy size={12} />
                        <span aria-live="polite" aria-atomic="true">Copy</span>
                    </>
                )}
            </button>
        </div>
    </div>
);

export default memo(CodeToolbar);
