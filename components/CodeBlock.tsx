import React, { memo, useState, useCallback, useMemo, useRef, useEffect } from 'react';
import { Check, Copy, Download, WrapText, FileCode } from 'lucide-react';
import Tooltip from './Tooltip';
import clsx from 'clsx';
import { useClipboard } from '../hooks/useClipboard';

interface CodeBlockProps {
  className?: string;
  children?: React.ReactNode;
}

// Separate toolbar to prevent full code re-renders on hover/click state changes
const CodeToolbar = memo(({ 
    language,
    fileName,
    onCopy, 
    onDownload, 
    onToggleWrap, 
    isWrapped,
    isCopied 
}: {
    language: string, 
    fileName?: string | null,
    onCopy: () => void, 
    onDownload: () => void, 
    onToggleWrap: () => void, 
    isWrapped: boolean,
    isCopied: boolean
}) => (
    <div className="flex items-center justify-between px-4 py-2.5 bg-zinc-50/50 dark:bg-[#1a1a1a] border-b border-zinc-200 dark:border-white/5 select-none">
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
        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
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
));

const CodeBlock: React.FC<CodeBlockProps> = ({ className, children, ...props }) => {
    const { isCopied, copyToClipboard } = useClipboard();
    const [isWrapped, setIsWrapped] = useState(false);
    const codeRef = useRef<HTMLElement>(null);
    
    // Memoize text content to avoid re-calculation on render
    const textContent = useMemo(() => String(children).replace(/\n$/, ''), [children]);
    
    // Parse language and filename from classname (format: language-typescript:utils/api.ts)
    const { language, fileName } = useMemo(() => {
        const rawClass = className?.replace('language-', '') || '';
        
        // Check for colon separation (e.g., typescript:myFile.ts)
        if (rawClass.includes(':')) {
            const [lang, name] = rawClass.split(':');
            return { language: lang, fileName: name };
        }
        
        return { language: rawClass, fileName: null };
    }, [className]);

    const handleCopy = useCallback(() => {
        copyToClipboard(textContent);
    }, [copyToClipboard, textContent]);

    const handleDownload = useCallback(() => {
        try {
            const blob = new Blob([textContent], { type: 'text/plain' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            
            // Heuristic extension mapping
            const extMap: Record<string, string> = {
                javascript: 'js', typescript: 'ts', python: 'py', 
                html: 'html', css: 'css', json: 'json', 
                sql: 'sql', bash: 'sh', shell: 'sh', 
                markdown: 'md', rust: 'rs', go: 'go',
                jsx: 'jsx', tsx: 'tsx', yaml: 'yaml', yml: 'yml'
            };
            
            const fileExt = extMap[language.toLowerCase()] || 'txt';
            const downloadName = fileName || `wesai_snippet_${Date.now()}.${fileExt}`;
            
            a.href = url;
            a.download = downloadName;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        } catch (err) {
            console.error('Failed to download!', err);
        }
    }, [textContent, language, fileName]);

    // Apply Prism highlighting
    useEffect(() => {
        if (codeRef.current && (window as any).Prism) {
            (window as any).Prism.highlightElement(codeRef.current);
        }
    }, [textContent, language]);

    return (
        <div className="relative max-w-full font-mono text-sm bg-white dark:bg-[#1e1e1e] rounded-xl overflow-hidden border border-zinc-200 dark:border-white/10 my-6 shadow-sm group ring-1 ring-zinc-200 dark:ring-white/5">
            <CodeToolbar 
                language={language}
                fileName={fileName}
                onCopy={handleCopy}
                onDownload={handleDownload}
                onToggleWrap={() => setIsWrapped(prev => !prev)}
                isWrapped={isWrapped}
                isCopied={isCopied}
            />
            <div className="p-5 overflow-x-auto custom-scrollbar">
                <pre className={clsx(!isWrapped && "overflow-x-auto")}>
                    <code 
                        ref={codeRef}
                        className={clsx(
                            `language-${language || 'text'}`,
                            "bg-transparent p-0 block leading-relaxed text-[13px] font-mono",
                            isWrapped ? "whitespace-pre-wrap break-words" : "whitespace-pre"
                        )} 
                        {...props}
                    >
                        {textContent}
                    </code>
                </pre>
            </div>
        </div>
    );
};

export default memo(CodeBlock);