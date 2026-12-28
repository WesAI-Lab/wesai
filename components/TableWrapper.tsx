import React, { memo, useRef } from 'react';
import { Check, Copy, Table as TableIcon } from 'lucide-react';
import Tooltip from './Tooltip';
import { useClipboard } from '../hooks/useClipboard';

interface TableWrapperProps {
  children: React.ReactNode;
}

const TableWrapper: React.FC<TableWrapperProps> = ({ children, ...props }) => {
    const { isCopied, copyToClipboard } = useClipboard();
    const tableRef = useRef<HTMLTableElement>(null);

    const handleCopy = () => {
        const table = tableRef.current as HTMLTableElement | null;
        if (!table) return;

        try {
            const rows = Array.from(table.querySelectorAll('tr'));
            const tsv = rows.map(row => {
                const cells = Array.from(row.querySelectorAll('th, td'));
                return cells.map(cell => (cell as HTMLElement).innerText).join('\t');
            }).join('\n');

            copyToClipboard(tsv);
        } catch (err) {
            console.error('Failed to copy table!', err);
        }
    };

    return (
        <div className="my-6 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#0d0d0d] shadow-md dark:shadow-black/20 overflow-hidden group ring-1 ring-zinc-200 dark:ring-white/5">
            <div className="flex items-center justify-between px-4 py-2.5 bg-zinc-50/80 dark:bg-white/5 border-b border-zinc-200 dark:border-white/5 backdrop-blur-sm">
                <div className="flex items-center gap-2">
                    <div className="p-1 rounded bg-blue-500/10 text-blue-600 dark:text-blue-400">
                        <TableIcon size={14} />
                    </div>
                    <span className="text-xs text-zinc-600 dark:text-zinc-300 font-medium font-sans uppercase tracking-wider">
                        Table
                    </span>
                </div>
                
                <Tooltip content={isCopied ? "Copied" : "Copy as TSV"} side="left">
                    <button 
                        type="button"
                        onClick={handleCopy}
                        aria-label={isCopied ? "Table copied" : "Copy table as TSV"}
                        className="min-h-[40px] min-w-[40px] lg:min-h-[30px] lg:min-w-[30px] flex items-center justify-center rounded-md hover:bg-zinc-200 dark:hover:bg-white/10 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 transition-all opacity-100 lg:opacity-0 lg:group-hover:opacity-100 focus-visible:opacity-100"
                    >
                        {isCopied ? (
                            <Check size={14} className="text-green-500" />
                        ) : (
                            <Copy size={14} />
                        )}
                    </button>
                </Tooltip>
            </div>
            <div className="overflow-x-auto custom-scrollbar" role="region" aria-label="Scrollable Markdown table" tabIndex={0}>
                <table ref={tableRef} className="min-w-full divide-y divide-zinc-200 dark:divide-zinc-800 text-sm" {...props}>
                    <caption className="sr-only">Markdown table</caption>
                    {children}
                </table>
            </div>
        </div>
    );
};

export default memo(TableWrapper);