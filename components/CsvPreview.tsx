import React, { memo, useMemo, useCallback } from 'react';
import { FileSpreadsheet, Download, Check, Copy, PanelRightOpen } from 'lucide-react';
import clsx from 'clsx';
import Tooltip from './Tooltip';
import { parseCSV } from '../utils/textUtils';
import { useClipboard } from '../hooks/useClipboard';
import { useArtifact } from '../contexts/ArtifactContext';

const CsvPreview = memo(({ content }: { content: string }) => {
    const { isCopied, copyToClipboard } = useClipboard();
    const { activeArtifact, openArtifact } = useArtifact();
    
    // Memoize data parsing to prevent expensive re-calculation on every render
    const data = useMemo(() => parseCSV(content), [content]);
    
    const headers = data.length > 0 ? data[0] : [];
    const body = data.length > 1 ? data.slice(1) : [];

    const artifactId = useMemo(
        () => `csv:${content.length}:${content.slice(0, 64)}`,
        [content]
    );
    const isActiveInPanel = activeArtifact?.id === artifactId;

    const handleOpenPanel = useCallback(() => {
        openArtifact({
            id: artifactId,
            title: 'CSV Data Preview',
            language: 'csv',
            kind: 'csv',
            content,
            initialView: 'preview',
        });
    }, [artifactId, content, openArtifact]);

    const handleCopy = () => {
        copyToClipboard(content);
    };

    const handleDownload = () => {
        const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.setAttribute('download', `data_export_${Date.now()}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    };

    return (
        <div
            className={clsx(
                "my-6 rounded-xl border bg-white dark:bg-[#0d0d0d] shadow-sm overflow-hidden group transition-colors",
                isActiveInPanel
                    ? "border-emerald-500/60 dark:border-emerald-400/50 ring-1 ring-emerald-500/20"
                    : "border-zinc-200 dark:border-white/10"
            )}
        >
            {/* Toolbar */}
            <div className="flex items-center justify-between px-4 py-2.5 bg-zinc-50/80 dark:bg-white/5 border-b border-zinc-200 dark:border-white/5 backdrop-blur-sm">
                <div className="flex items-center gap-2">
                    <div className="p-1 rounded bg-green-500/10 text-green-600 dark:text-green-400">
                        <FileSpreadsheet size={14} />
                    </div>
                    <span className="text-xs text-zinc-600 dark:text-zinc-300 font-medium font-sans uppercase tracking-wider">
                        CSV Data Preview
                    </span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-zinc-200 dark:bg-zinc-800 text-zinc-500">
                        {Math.max(0, data.length - 1)} rows
                    </span>
                </div>
                <div className="flex items-center gap-1">
                    <Tooltip content={isActiveInPanel ? "Viewing in Panel" : "Open in Side Panel"} side="top">
                        <button
                            type="button"
                            onClick={handleOpenPanel}
                            className={clsx(
                                "flex items-center gap-1.5 px-2 py-1 rounded transition-all text-xs font-medium",
                                isActiveInPanel
                                    ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                                    : "hover:bg-zinc-200 dark:hover:bg-white/10 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
                            )}
                            aria-label="Open CSV in side panel"
                        >
                            <PanelRightOpen size={13} />
                            <span className="hidden sm:inline">Panel</span>
                        </button>
                    </Tooltip>
                    <div className="w-px h-3 bg-zinc-300 dark:bg-zinc-700 mx-1" />
                    <Tooltip content="Download CSV" side="top">
                        <button 
                            type="button"
                            onClick={handleDownload}
                            className="flex items-center gap-1.5 px-2 py-1 rounded hover:bg-zinc-200 dark:hover:bg-white/10 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 transition-all text-xs font-medium"
                        >
                            <Download size={13} />
                            <span>Export</span>
                        </button>
                    </Tooltip>
                    <div className="w-px h-3 bg-zinc-300 dark:bg-zinc-700 mx-1" />
                    <Tooltip content="Copy Raw CSV" side="top">
                        <button 
                            type="button"
                            onClick={handleCopy}
                            className="p-1.5 rounded hover:bg-zinc-200 dark:hover:bg-white/10 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 transition-all"
                        >
                            {isCopied ? <Check size={14} className="text-green-500" /> : <Copy size={14} />}
                        </button>
                    </Tooltip>
                </div>
            </div>

            {/* Table Container */}
            <div className="overflow-x-auto custom-scrollbar max-h-[400px]" role="region" aria-label="Scrollable CSV preview" tabIndex={0}>
                <table className="min-w-full text-left text-sm whitespace-nowrap">
                    <caption className="sr-only">CSV data preview</caption>
                    <thead className="bg-zinc-50 dark:bg-white/5 sticky top-0 z-10 shadow-sm">
                        <tr>
                            {headers.map((header, i) => (
                                <th key={i} scope="col" className="px-4 py-2 font-semibold text-zinc-900 dark:text-zinc-100 text-xs uppercase tracking-wide border-b border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#1a1a1a]">
                                    {header}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 dark:divide-white/5 font-mono text-[13px]">
                        {body.length === 0 ? (
                            <tr>
                                <td
                                    colSpan={Math.max(1, headers.length)}
                                    className="px-4 py-6 text-center font-sans text-xs text-zinc-500 dark:text-zinc-400"
                                >
                                    No data rows to display.
                                </td>
                            </tr>
                        ) : (
                            body.map((row, i) => (
                                <tr key={i} className="hover:bg-zinc-50/50 dark:hover:bg-white/5 transition-colors">
                                    {row.map((cell, j) => (
                                        <td key={j} className="px-4 py-2 text-zinc-600 dark:text-zinc-400 border-r border-zinc-100 dark:border-white/5 last:border-0">
                                            {cell}
                                        </td>
                                    ))}
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </div>
        </div>
    );
});

export default CsvPreview;