import React, { memo } from 'react';
import { Check, Copy, Download, WrapText, FileCode, Eye, Code2, PanelRightOpen } from 'lucide-react';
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
    isCompact?: boolean;
    canOpenPanel?: boolean;
    viewMode?: 'code' | 'preview';
    onViewChange?: (mode: 'code' | 'preview') => void;
    onOpenPanel?: (mode: 'code' | 'preview') => void;
    isActiveInPanel?: boolean;
}

const CodeToolbar: React.FC<CodeToolbarProps> = ({
    language,
    fileName,
    onCopy,
    onDownload,
    onToggleWrap,
    isWrapped,
    isCopied,
    isPreviewable = false,
    isCompact = false,
    canOpenPanel = true,
    viewMode = 'code',
    onViewChange,
    onOpenPanel,
    isActiveInPanel = false,
}) => (
    <div className="sticky top-0 z-20 relative flex items-center justify-between gap-3 px-3.5 py-2 bg-[#1f1f23] border-b border-white/[0.07] shadow-md select-none min-h-[36px]">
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
        </div>

        {/* View Toggle Tabs (only for previewable artifacts) */}
        {isPreviewable && (onViewChange || onOpenPanel) && (
            <div className="hidden sm:flex items-center bg-black/30 p-0.5 rounded-lg border border-white/[0.08]">
                <button
                    type="button"
                    onClick={() => onViewChange?.('code')}
                    className={clsx(
                        "flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap",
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
                    className={clsx(
                        "flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap",
                        viewMode === 'preview' || isActiveInPanel
                            ? "bg-zinc-700/80 text-[#34d399]"
                            : "text-zinc-400 hover:text-zinc-200"
                    )}
                >
                    <Eye size={12} />
                    <span>Preview</span>
                </button>
            </div>
        )}

        <div className="flex items-center gap-0.5 shrink-0">
            {canOpenPanel && onOpenPanel && (
                <Tooltip content={isActiveInPanel ? "Viewing in panel" : "Open in side panel"} side="left">
                    <button
                        type="button"
                        onClick={() => onOpenPanel(isPreviewable ? 'preview' : 'code')}
                        className={clsx(
                            "flex items-center gap-1 p-1.5 rounded-md transition-colors",
                            isActiveInPanel
                                ? "bg-emerald-500/15 text-[#34d399]"
                                : "hover:bg-white/10 text-zinc-400 hover:text-zinc-100"
                        )}
                        aria-label="Open in side panel"
                    >
                        <PanelRightOpen size={13} />
                    </button>
                </Tooltip>
            )}

            {!isCompact && viewMode === 'code' && (
                <Tooltip content={isWrapped ? "Disable wrapping" : "Wrap text"} side="left">
                    <button
                        type="button"
                        onClick={onToggleWrap}
                        className={clsx(
                            "flex items-center gap-1 p-1.5 rounded-md transition-colors",
                            isWrapped
                                ? "bg-white/15 text-zinc-100"
                                : "hover:bg-white/10 text-zinc-400 hover:text-zinc-100"
                        )}
                        aria-label="Toggle line wrap"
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
                        className="flex items-center gap-1 p-1.5 rounded-md hover:bg-white/10 text-zinc-400 hover:text-zinc-100 transition-colors"
                        aria-label="Download file"
                    >
                        <Download size={13} />
                    </button>
                </Tooltip>
            )}

            <button
                type="button"
                onClick={onCopy}
                className="flex items-center gap-1 px-2 py-1 rounded-md hover:bg-white/10 text-zinc-300 hover:text-white transition-colors text-[11px] font-medium whitespace-nowrap"
                aria-label="Copy code"
            >
                {isCopied ? (
                    <>
                        <Check size={12} className="text-[#34d399]" />
                        <span className="text-[#34d399]">Copied</span>
                    </>
                ) : (
                    <>
                        <Copy size={12} />
                        <span>Copy</span>
                    </>
                )}
            </button>
        </div>
    </div>
);

export default memo(CodeToolbar);
