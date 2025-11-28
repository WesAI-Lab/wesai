import React, { memo, useState, useMemo } from 'react';
import { FileSpreadsheet, Download, Check, Copy } from 'lucide-react';
import Tooltip from './Tooltip';
import { parseCSV } from '../utils/textUtils';

const CsvPreview = memo(({ content }: { content: string }) => {
    const [isCopied, setIsCopied] = useState(false);
    
    const data = useMemo(() => parseCSV(content), [content]);
    const headers = data.length > 0 ? data[0] : [];
    const body = data.length > 1 ? data.slice(1) : [];

    const handleCopy = async () => {
        try {
            await navigator.clipboard.writeText(content);
            setIsCopied(true);
            setTimeout(() => setIsCopied(false), 2000);
        } catch (err) {
            console.error('Failed to copy!', err);
        }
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
        <div className="my-6 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#0d0d0d] shadow-sm overflow-hidden group">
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
                        {data.length - 1} rows
                    </span>
                </div>
                <div className="flex items-center gap-1">
                    <Tooltip content="Download CSV" side="top">
                        <button 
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
                            onClick={handleCopy}
                            className="p-1.5 rounded hover:bg-zinc-200 dark:hover:bg-white/10 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 transition-all"
                        >
                            {isCopied ? <Check size={14} className="text-green-500" /> : <Copy size={14} />}
                        </button>
                    </Tooltip>
                </div>
            </div>

            {/* Table Container */}
            <div className="overflow-x-auto custom-scrollbar max-h-[400px]">
                <table className="min-w-full text-left text-sm whitespace-nowrap">
                    <thead className="bg-zinc-50 dark:bg-white/5 sticky top-0 z-10 shadow-sm">
                        <tr>
                            {headers.map((header, i) => (
                                <th key={i} className="px-4 py-2 font-semibold text-zinc-900 dark:text-zinc-100 text-xs uppercase tracking-wide border-b border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#1a1a1a]">
                                    {header}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 dark:divide-white/5 font-mono text-[13px]">
                        {body.map((row, i) => (
                            <tr key={i} className="hover:bg-zinc-50/50 dark:hover:bg-white/5 transition-colors">
                                {row.map((cell, j) => (
                                    <td key={j} className="px-4 py-2 text-zinc-600 dark:text-zinc-400 border-r border-zinc-100 dark:border-white/5 last:border-0">
                                        {cell}
                                    </td>
                                ))}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
});

export default CsvPreview;