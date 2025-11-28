import React, { memo, useState, useMemo, useRef } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Message, Role, MessageType } from '../types';
import { Copy, Check, Terminal, Download, FileSpreadsheet, Table as TableIcon, AlertTriangle, RefreshCw } from 'lucide-react';
import WesAILogo from './WesAILogo';
import ImagePreview from './ImagePreview';
import Tooltip from './Tooltip';
import clsx from 'clsx';
import { parseCSV } from '../utils/textUtils';

interface ChatMessageProps {
  message: Message;
  userName?: string;
  userAvatar?: string | null;
  onRetry?: (id: string) => void;
}

// Optimization: Static plugin array to prevent ReactMarkdown from re-instantiating plugins on every render
const REMARK_PLUGINS = [remarkGfm];

// Minimal WesAI Icon - Uses the Brand Logo
const WesAIIcon = () => (
    <div className="flex items-center justify-center pt-1 animate-in fade-in duration-500">
       <WesAILogo variant="icon" size="small" />
    </div>
);

// Optimization: Memoize CsvPreview to avoid re-parsing CSV when other parts of the message change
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

// --- Table Wrapper with Copy Functionality ---
// Optimization: Memoize to prevent re-rendering entire table during stream updates unless children change
const TableWrapper = memo(({ children, ...props }: any) => {
    const [isCopied, setIsCopied] = useState(false);
    const tableRef = useRef<HTMLTableElement>(null);

    const handleCopy = async () => {
        const table = tableRef.current as HTMLTableElement | null;
        if (!table) return;

        try {
            const rows = Array.from(table.querySelectorAll('tr'));
            const tsv = rows.map(row => {
                const cells = Array.from(row.querySelectorAll('th, td'));
                return cells.map(cell => (cell as HTMLElement).innerText).join('\t');
            }).join('\n');

            await navigator.clipboard.writeText(tsv);
            setIsCopied(true);
            setTimeout(() => setIsCopied(false), 2000);
        } catch (err) {
            console.error('Failed to copy table!', err);
        }
    };

    return (
        <div className="my-6 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#0d0d0d] shadow-sm overflow-hidden group ring-1 ring-zinc-200 dark:ring-white/5">
            {/* Toolbar */}
            <div className="flex items-center justify-between px-4 py-2.5 bg-zinc-50/80 dark:bg-white/5 border-b border-zinc-200 dark:border-white/5 backdrop-blur-sm">
                <div className="flex items-center gap-2">
                    <div className="p-1 rounded bg-blue-500/10 text-blue-600 dark:text-blue-400">
                        <TableIcon size={14} />
                    </div>
                    <span className="text-xs text-zinc-600 dark:text-zinc-300 font-medium font-sans uppercase tracking-wider">
                        Table
                    </span>
                </div>
                <button 
                    onClick={handleCopy}
                    className="flex items-center gap-1.5 p-1.5 rounded-md hover:bg-zinc-200 dark:hover:bg-white/10 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 transition-all opacity-0 group-hover:opacity-100"
                    title="Copy table data"
                >
                    {isCopied ? (
                        <>
                            <Check size={14} className="text-green-500" />
                            <span className="text-[10px] font-medium text-green-600 dark:text-green-400">Copied</span>
                        </>
                    ) : (
                        <>
                            <Copy size={14} />
                            <span className="text-[10px] font-medium">Copy Table</span>
                        </>
                    )}
                </button>
            </div>

            {/* Table Container */}
            <div className="overflow-x-auto custom-scrollbar">
                <table ref={tableRef} className="min-w-full divide-y divide-zinc-200 dark:divide-zinc-800 text-sm" {...props}>
                    {children}
                </table>
            </div>
        </div>
    );
});

// --- Existing CodeBlock ---
const CodeBlock = memo(({ className, children, ...props }: any) => {
    const [isCopied, setIsCopied] = useState(false);
    const textContent = String(children).replace(/\n$/, '');

    const handleCopy = async () => {
        try {
            await navigator.clipboard.writeText(textContent);
            setIsCopied(true);
            setTimeout(() => setIsCopied(false), 2000);
        } catch (err) {
            console.error('Failed to copy!', err);
        }
    };

    return (
        <div className="relative font-mono text-sm bg-white dark:bg-[#0d0d0d] rounded-xl overflow-hidden border border-zinc-200 dark:border-white/10 my-6 shadow-sm group ring-1 ring-zinc-200 dark:ring-white/5">
            {/* Window Controls Header */}
            <div className="flex items-center justify-between px-4 py-2.5 bg-zinc-50/50 dark:bg-[#1a1a1a] border-b border-zinc-200 dark:border-white/5">
                <div className="flex items-center gap-3">
                    <div className="flex gap-1.5 opacity-60 hover:opacity-100 transition-opacity">
                        <div className="w-2.5 h-2.5 rounded-full bg-red-500/80" />
                        <div className="w-2.5 h-2.5 rounded-full bg-yellow-500/80" />
                        <div className="w-2.5 h-2.5 rounded-full bg-green-500/80" />
                    </div>
                    <span className="text-xs text-zinc-500 font-medium font-sans uppercase tracking-wider opacity-70">
                        {className?.replace('language-', '') || 'Text'}
                    </span>
                </div>
                <Tooltip content={isCopied ? "Copied" : "Copy Code"} side="left">
                    <button 
                        onClick={handleCopy}
                        className="flex items-center gap-1.5 p-1.5 rounded-md hover:bg-zinc-200 dark:hover:bg-white/10 text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 transition-all opacity-0 group-hover:opacity-100"
                    >
                        {isCopied ? <Check size={14} className="text-green-500" /> : <Copy size={14} />}
                    </button>
                </Tooltip>
            </div>
            <div className="p-5 overflow-x-auto custom-scrollbar bg-zinc-50 dark:bg-[#111]">
                <code className={`${className} bg-transparent p-0 block leading-relaxed text-[13px]`} {...props}>
                    {children}
                </code>
            </div>
        </div>
    );
});

const MarkdownComponents = {
    code({node, inline, className, children, ...props}: any) {
        const match = /language-(\w+)/.exec(className || '');
        const lang = match ? match[1] : '';

        // Intercept CSV blocks
        if (!inline && lang === 'csv') {
             return <CsvPreview content={String(children).replace(/\n$/, '')} />;
        }

        return !inline ? (
            <CodeBlock className={className} {...props}>{children}</CodeBlock>
        ) : (
            <code className="font-mono text-[0.85em] bg-zinc-100 dark:bg-white/10 px-1.5 py-0.5 rounded-md text-zinc-800 dark:text-zinc-200 border border-zinc-200 dark:border-white/5" {...props}>
                {children}
            </code>
        )
    },
    table: ({node, ...props}: any) => <TableWrapper {...props} />,
    thead: ({node, ...props}: any) => <thead className="bg-zinc-50 dark:bg-white/5" {...props} />,
    tbody: ({node, ...props}: any) => <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800 bg-transparent" {...props} />,
    tr: ({node, ...props}: any) => <tr className="hover:bg-zinc-50 dark:hover:bg-white/5 transition-colors" {...props} />,
    th: ({node, ...props}: any) => <th className="px-4 py-3 text-left font-semibold text-zinc-900 dark:text-zinc-100 uppercase tracking-wider text-xs" {...props} />,
    td: ({node, ...props}: any) => <td className="px-4 py-3 text-zinc-700 dark:text-zinc-300 border-r border-zinc-200 dark:border-white/5 last:border-0" {...props} />,
    a: ({node, ...props}: any) => <a className="text-primary hover:text-primary-hover underline underline-offset-4 decoration-primary/30 hover:decoration-primary transition-all font-medium break-all" target="_blank" rel="noopener noreferrer" {...props} />,
    ul: ({node, ...props}: any) => <ul className="list-disc pl-5 space-y-2 my-4 marker:text-zinc-400" {...props} />,
    ol: ({node, ...props}: any) => <ol className="list-decimal pl-5 space-y-2 my-4 marker:text-zinc-400" {...props} />,
    p: ({node, ...props}: any) => <p className="leading-7 mb-4 last:mb-0" {...props} />,
    blockquote: ({node, ...props}: any) => <blockquote className="border-l-4 border-primary/50 pl-5 py-3 my-6 italic text-zinc-700 dark:text-zinc-300 bg-zinc-50/50 dark:bg-white/5 rounded-r-lg shadow-sm" {...props} />,
    hr: ({node, ...props}: any) => <hr className="my-8 border-zinc-200 dark:border-white/10" {...props} />,
    h1: ({node, ...props}: any) => <h1 className="text-3xl font-bold mt-10 mb-6 text-zinc-900 dark:text-zinc-50 tracking-tight" {...props} />,
    h2: ({node, ...props}: any) => <h2 className="text-2xl font-semibold mt-8 mb-4 text-zinc-900 dark:text-zinc-100 tracking-tight border-b border-zinc-100 dark:border-white/5 pb-2" {...props} />,
    h3: ({node, ...props}: any) => <h3 className="text-lg font-semibold mt-6 mb-3 text-zinc-900 dark:text-zinc-100" {...props} />,
};

const ChatMessage: React.FC<ChatMessageProps> = ({ message, userName = 'User', userAvatar, onRetry }) => {
  const isUser = message.role === Role.USER;
  const isError = message.type === MessageType.ERROR;
  const isImage = message.type === MessageType.IMAGE;
  const [isCopied, setIsCopied] = useState(false);
  const [previewImage, setPreviewImage] = useState<string | null>(null);

  const handleCopyMessage = async () => {
    if (!message.content) return;
    try {
      await navigator.clipboard.writeText(message.content);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2000);
    } catch (err) {
      console.error('Failed to copy message:', err);
    }
  };

  if (isError) {
      return (
          <div className="w-full py-4 animate-in fade-in slide-in-from-bottom-2">
               <div className="max-w-3xl mx-auto px-4 flex gap-4">
                   <div className="flex-shrink-0 mt-1 text-red-500 dark:text-red-400">
                       <div className="p-2 bg-red-50 dark:bg-red-900/20 rounded-full border border-red-100 dark:border-red-900/30">
                          <AlertTriangle size={20} />
                       </div>
                   </div>
                   <div className="flex-1 max-w-[85%]">
                       <div className="bg-white dark:bg-[#1a1a1a] border border-red-200 dark:border-red-900/30 rounded-2xl rounded-tl-none p-5 shadow-sm">
                           <h3 className="text-red-600 dark:text-red-400 font-semibold mb-2 flex items-center gap-2 text-sm uppercase tracking-wide">
                               Generation Error
                           </h3>
                           <p className="text-zinc-700 dark:text-zinc-300 text-sm leading-relaxed mb-4">
                               {message.content.replace('**System Alert:** ', '')}
                           </p>
                           {onRetry && (
                               <button 
                                   onClick={() => onRetry(message.id)}
                                   className="flex items-center gap-2 px-4 py-2 bg-zinc-100 dark:bg-white/5 hover:bg-zinc-200 dark:hover:bg-white/10 text-zinc-900 dark:text-zinc-100 rounded-lg text-sm font-medium transition-colors border border-zinc-200 dark:border-white/5"
                               >
                                   <RefreshCw size={14} />
                                   Try Again
                               </button>
                           )}
                       </div>
                   </div>
               </div>
          </div>
      );
  }

  return (
    <div className={`w-full text-[15px] animate-in fade-in slide-in-from-bottom-2 duration-300 ${isUser ? 'py-6' : 'py-2'}`}>
      <ImagePreview 
         src={previewImage} 
         onClose={() => setPreviewImage(null)} 
         alt="Content Preview" 
      />

      <div className={`max-w-3xl mx-auto flex ${isUser ? 'justify-end' : 'gap-5'} px-4`}>
        
        {/* Avatar Area (Only for AI) */}
        {!isUser && (
            <div className="flex-shrink-0 flex flex-col relative items-end">
               <WesAIIcon />
            </div>
        )}

        {/* Content Area */}
        <div className={`relative max-w-[88%] ${isUser ? 'order-1' : 'order-2'}`}>
           {/* Message Bubble container */}
           <div className={clsx(
               "relative transition-all duration-200",
               isUser 
               ? "bg-gradient-to-br from-zinc-100 to-zinc-50 dark:from-[#2a2a2a] dark:to-[#1a1a1a] px-5 py-3.5 rounded-2xl rounded-tr-sm text-zinc-800 dark:text-zinc-100 shadow-sm border border-zinc-200/50 dark:border-white/5 ring-1 ring-inset ring-white/50 dark:ring-white/5" 
               : "w-full text-zinc-800 dark:text-zinc-100 pl-1 py-1"
           )}>
                
                {/* The Content */}
                {isImage ? (
                    <div className="mt-2 group relative inline-block cursor-zoom-in" onClick={() => setPreviewImage(message.content)}>
                        <img 
                            src={message.content} 
                            alt="Generated content" 
                            className="rounded-xl border border-zinc-200 dark:border-zinc-700 shadow-lg max-w-sm transition-transform group-hover:scale-[1.01]"
                        />
                    </div>
                ) : (
                    <div className="prose prose-zinc dark:prose-invert max-w-none prose-p:leading-7 prose-pre:my-0">
                        <ReactMarkdown remarkPlugins={REMARK_PLUGINS} components={MarkdownComponents}>
                            {message.content}
                        </ReactMarkdown>
                    </div>
                )}

                {/* Attachments */}
                {message.attachments && message.attachments.length > 0 && (
                    <div className="mt-4 flex flex-wrap gap-3">
                        {message.attachments.map((att, idx) => (
                            <div 
                                key={idx} 
                                className="relative rounded-xl overflow-hidden border border-zinc-200 dark:border-white/10 shadow-sm group bg-black/5 dark:bg-white/5 cursor-pointer"
                                onClick={() => !att.mimeType.startsWith('video/') && setPreviewImage(`data:${att.mimeType};base64,${att.data}`)}
                            >
                                {att.mimeType.startsWith('video/') ? (
                                    <video src={`data:${att.mimeType};base64,${att.data}`} controls className="max-w-xs max-h-[200px]" />
                                ) : (
                                    <img src={`data:${att.mimeType};base64,${att.data}`} className="h-24 w-auto object-cover group-hover:scale-105 transition-transform duration-500" alt="attachment" />
                                )}
                            </div>
                        ))}
                    </div>
                )}
           </div>

           {/* Actions Row (Copy, etc) - Only for AI */}
           {!isUser && !isError && (
               <div className="flex items-center gap-2 mt-2 ml-1 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                    <Tooltip content="Copy Response" side="top">
                        <button 
                            onClick={handleCopyMessage}
                            className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors"
                            aria-label="Copy message"
                        >
                            {isCopied ? <Check size={14} className="text-green-500" /> : <Copy size={14} />}
                        </button>
                   </Tooltip>
               </div>
           )}
        </div>
      </div>
    </div>
  );
};

export default memo(ChatMessage);