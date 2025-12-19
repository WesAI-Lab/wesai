
import React, { memo, useMemo, useRef, useEffect } from 'react';
import clsx from 'clsx';
import CodeToolbar from './CodeToolbar';
import ArtifactPreview from './ArtifactPreview';
import { useCodeBlock } from '../hooks/useCodeBlock';

interface CodeBlockProps {
  className?: string;
  children?: React.ReactNode;
}

const CodeBlock: React.FC<CodeBlockProps> = ({ className, children, ...props }) => {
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
    // Relaxed Logic: Allow HTML/SVG to render even without explicit filenames
    const isPreviewable = useMemo(() => {
        const lang = language.toLowerCase();
        
        // Direct language match
        if (lang === 'html' || lang === 'svg') return true;
        
        // File extension match (if filename exists)
        if (fileName) {
            const lowerName = fileName.toLowerCase();
            if (lowerName.endsWith('.html') || lowerName.endsWith('.svg')) return true;
            if (lang === 'xml' && lowerName.endsWith('.svg')) return true;
        }

        return false;
    }, [language, fileName]);

    // Lifted logic to hook
    const {
        isWrapped,
        viewMode,
        isCopied,
        setViewMode,
        toggleWrap,
        handleCopy,
        handleDownload
    } = useCodeBlock({ code: textContent, language, fileName });

    // Apply Prism highlighting
    useEffect(() => {
        if (viewMode === 'code' && codeRef.current && (window as any).Prism) {
            (window as any).Prism.highlightElement(codeRef.current);
        }
    }, [textContent, language, viewMode]);

    return (
        <div className="relative w-full font-mono text-sm bg-[#f8f8f8] dark:bg-[#0d0d0d] rounded-lg overflow-hidden border border-zinc-200 dark:border-white/10 my-5 shadow-sm group">
            <CodeToolbar 
                language={language}
                fileName={fileName}
                onCopy={handleCopy}
                onDownload={handleDownload}
                onToggleWrap={toggleWrap}
                isWrapped={isWrapped}
                isCopied={isCopied}
                isPreviewable={isPreviewable}
                viewMode={viewMode}
                onViewChange={setViewMode}
            />
            
            {viewMode === 'preview' && isPreviewable ? (
                <ArtifactPreview code={textContent} language={language} />
            ) : (
                <div className="overflow-x-auto custom-scrollbar bg-transparent">
                    {/* 
                      Note: We use !bg-transparent on the pre tag to let the parent div's background show through.
                      This ensures the toolbar and code area share the exact same background theme.
                    */}
                    <pre className={clsx("!bg-transparent !m-0 !p-4", !isWrapped && "overflow-x-auto")}>
                        <code 
                            ref={codeRef}
                            className={clsx(
                                `language-${language || 'text'}`,
                                "!bg-transparent !text-sm leading-relaxed font-mono",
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