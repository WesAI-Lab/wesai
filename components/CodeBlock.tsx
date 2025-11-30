
import React, { memo, useState, useCallback, useMemo, useRef, useEffect } from 'react';
import clsx from 'clsx';
import { useClipboard } from '../hooks/useClipboard';
import CodeToolbar from './CodeToolbar';
import ArtifactPreview from './ArtifactPreview';

interface CodeBlockProps {
  className?: string;
  children?: React.ReactNode;
}

const CodeBlock: React.FC<CodeBlockProps> = ({ className, children, ...props }) => {
    const { isCopied, copyToClipboard } = useClipboard();
    const [isWrapped, setIsWrapped] = useState(false);
    const [viewMode, setViewMode] = useState<'code' | 'preview'>('code');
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

    // Determine if the content is renderable (Artifact)
    const isPreviewable = useMemo(() => {
        return ['html', 'svg'].includes(language.toLowerCase());
    }, [language]);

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
                jsx: 'jsx', tsx: 'tsx', yaml: 'yaml', yml: 'yml',
                svg: 'svg'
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
        if (viewMode === 'code' && codeRef.current && (window as any).Prism) {
            (window as any).Prism.highlightElement(codeRef.current);
        }
    }, [textContent, language, viewMode]);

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
                isPreviewable={isPreviewable}
                viewMode={viewMode}
                onViewChange={setViewMode}
            />
            
            {viewMode === 'preview' && isPreviewable ? (
                <ArtifactPreview code={textContent} language={language} />
            ) : (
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
            )}
        </div>
    );
};

export default memo(CodeBlock);
