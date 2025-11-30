
import React, { memo } from 'react';
import { Check, Copy, Download, WrapText, FileCode, Eye, Code2 } from 'lucide-react';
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
    viewMode?: 'code' | 'preview';
    onViewChange?: (mode: 'code' | 'preview') => void;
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
    viewMode = 'code',
    onViewChange
}) => (
    <div className="flex items-center justify-between px-4 py-2.5 bg-zinc-50/50 dark:bg-[#1a1a1a] border-b border-zinc-200 dark:border-white/5 select-none min-h-[42px]">
        <div className="flex items-center gap-3">
            <div className="flex gap-1.5 opacity-60 hover:opacity-100 transition-opacity">
                <div className="w-2.5 h-2.5 rounded-full bg-red-500/80" />
                <div className="w-2.5 h-2.5 rounded-full bg-yellow-500/80" />
                <div className="w-2.5 h-2.5 rounded-full bg-green-500/80" />
            </div>
            
            {fileName ? (
                <div className="flex items-center gap-2">
                    <span className="text-xs text-zinc-500 font-medium font-sans uppercase tracking-wider opacity-70">
                        {language}
                    </span>
                    <span className="text-zinc-300 dark:text-zinc-700">|</span>
                    <div className="flex items-center gap-1.5 text-xs text-zinc-700 dark:text-zinc-300 font-medium font-mono">
                        <FileCode size={12} className="text-zinc-400" />
                        {fileName}
                    </div>
                </div>
            ) : (
                <span className="text-xs text-zinc-500 font-medium font-sans uppercase tracking-wider opacity-70">
                    {language || 'text'}
                </span>
            )}
        </div>

        {/* View Toggle Tabs */}
        {isPreviewable && onViewChange && (
            <div className="absolute left-1/2 -translate-x-1/2 flex items-center bg-zinc-200/50 dark:bg-black/20 p-0.5 rounded-lg border border-zinc-200 dark:border-white/5">
                 <button 
                    onClick={() => onViewChange('code')}
                    className={clsx(
                        "flex items-center gap-1.5 px-3 py-1 rounded-md text-[10px] font-semibold uppercase tracking-wide transition-all",
                        viewMode === 'code' 
                            ? "bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm" 
                            : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200"
                    )}
                 >
                    <Code2 size={12} />
                    Code
                 </button>
                 <button 
                    onClick={() => onViewChange('preview')}
                    className={clsx(
                        "flex items-center gap-1.5 px-3 py-1 rounded-md text-[10px] font-semibold uppercase tracking-wide transition-all",
                        viewMode === 'preview' 
                            ? "bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm" 
                            : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200"
                    )}
                 >
                    <Eye size={12} />
                    Preview
                 </button>
            </div>
        )}

        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
            {viewMode === 'code' && (
                <Tooltip content={isWrapped ? "Disable Wrapping" : "Wrap Text"} side="left">
                    <button 
                        onClick={onToggleWrap}
                        className={clsx(
                            "flex items-center gap-1.5 p-1.5 rounded-md transition-all",
                            isWrapped 
                                ? "bg-blue-500/10 text-blue-600 dark:text-blue-400" 
                                : "hover:bg-zinc-200 dark:hover:bg-white/10 text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
                        )}
                    >
                        <WrapText size={14} />
                    </button>
                </Tooltip>
            )}

            <Tooltip content="Download File" side="left">
                    <button 
                    onClick={onDownload}
                    className="flex items-center gap-1.5 p-1.5 rounded-md hover:bg-zinc-200 dark:hover:bg-white/10 text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 transition-all"
                >
                    <Download size={14} />
                </button>
            </Tooltip>
            
            <div className="w-px h-3 bg-zinc-300 dark:bg-white/10 mx-1" />

            <Tooltip content={isCopied ? "Copied" : "Copy Code"} side="left">
                <button 
                    onClick={onCopy}
                    className="flex items-center gap-1.5 p-1.5 rounded-md hover:bg-zinc-200 dark:hover:bg-white/10 text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 transition-all"
                >
                    {isCopied ? <Check size={14} className="text-green-500" /> : <Copy size={14} />}
                </button>
            </Tooltip>
        </div>
    </div>
);

export default memo(CodeToolbar);
