import React, { memo, useMemo, useRef, useEffect, useCallback } from 'react';
import clsx from 'clsx';
import CodeToolbar from './CodeToolbar';
import ArtifactPreview from './ArtifactPreview';
import { useCodeBlock } from '../hooks/useCodeBlock';
import { useArtifact, ArtifactKind } from '../contexts/ArtifactContext';

interface CodeBlockProps {
    className?: string;
    children?: React.ReactNode;
}

const SHELL_OR_TEXT_LANGS = new Set([
    'bash',
    'sh',
    'shell',
    'zsh',
    'fish',
    'console',
    'terminal',
    'cmd',
    'powershell',
    'ps1',
    'bat',
    'text',
    'txt',
    'plaintext',
    'plain',
    'env',
    'log',
    'output',
    'ascii',
]);

const CodeBlock: React.FC<CodeBlockProps> = ({ className, children, ...props }) => {
    const codeRef = useRef<HTMLElement>(null);
    const { activeArtifact, openArtifact } = useArtifact();

    const textContent = useMemo(() => String(children).replace(/\n$/, ''), [children]);

    const { language, fileName } = useMemo(() => {
        const rawClass = className?.replace('language-', '') || '';
        if (rawClass.includes(':')) {
            const [lang, ...rest] = rawClass.split(':');
            return { language: lang.trim(), fileName: rest.join(':').trim() || null };
        }
        return { language: rawClass.trim(), fileName: null };
    }, [className]);

    const lowerLang = language.toLowerCase();

    const artifactKind: ArtifactKind = useMemo(() => {
        const lowerName = fileName?.toLowerCase() || '';
        if (lowerLang === 'svg' || lowerName.endsWith('.svg')) return 'svg';
        if (lowerLang === 'html' || lowerName.endsWith('.html')) return 'html';
        if (lowerLang === 'csv' || lowerName.endsWith('.csv')) return 'csv';
        if (lowerLang === 'md' || lowerLang === 'markdown' || lowerName.endsWith('.md')) return 'markdown';
        return 'code';
    }, [lowerLang, fileName]);

    const nonEmptyLines = useMemo(
        () => textContent.split(/\r?\n/).filter((line) => line.trim().length > 0).length,
        [textContent]
    );

    const isPreviewable =
        artifactKind === 'html' ||
        artifactKind === 'svg' ||
        artifactKind === 'csv' ||
        artifactKind === 'markdown';

    const isShellOrText = SHELL_OR_TEXT_LANGS.has(lowerLang) || !lowerLang;
    const isCompact = isShellOrText && nonEmptyLines <= 6 && !fileName;

    // Only offer "Open in Side Panel" for previewable outputs or substantial code files
    const canOpenPanel =
        isPreviewable ||
        (!isShellOrText && (nonEmptyLines >= 8 || textContent.length >= 300 || (Boolean(fileName) && nonEmptyLines >= 4)));

    const artifactId = useMemo(
        () => `${artifactKind}:${fileName || language}:${textContent.length}:${textContent.slice(0, 64)}`,
        [artifactKind, fileName, language, textContent]
    );

    const isActiveInPanel = activeArtifact?.id === artifactId;

    const handleOpenPanel = useCallback(
        (mode: 'code' | 'preview') => {
            const defaultTitle =
                artifactKind === 'html'
                    ? 'HTML Preview'
                    : artifactKind === 'svg'
                        ? 'SVG Graphic'
                        : artifactKind === 'csv'
                            ? 'CSV Data'
                            : artifactKind === 'markdown'
                                ? 'Markdown Document'
                                : `${(language || 'Code').toUpperCase()} Snippet`;

            openArtifact({
                id: artifactId,
                title: fileName || defaultTitle,
                language: language || (artifactKind === 'code' ? 'text' : artifactKind),
                kind: artifactKind,
                content: textContent,
                fileName,
                initialView: mode,
            });
        },
        [artifactId, artifactKind, fileName, language, openArtifact, textContent]
    );

    const {
        isWrapped,
        viewMode,
        isCopied,
        setViewMode,
        toggleWrap,
        handleCopy,
        handleDownload,
    } = useCodeBlock({ code: textContent, language, fileName });

    // Lightly debounce Prism highlighting so streaming code blocks stay calm without flickering
    useEffect(() => {
        if (viewMode !== 'code' || !codeRef.current || !(window as any).Prism) return;
        const timer = window.setTimeout(() => {
            if (codeRef.current && (window as any).Prism) {
                (window as any).Prism.highlightElement(codeRef.current);
            }
        }, 120);
        return () => window.clearTimeout(timer);
    }, [textContent, language, viewMode]);

    return (
        <div
            className={clsx(
                "relative w-full font-mono text-sm bg-[#141416] rounded-xl border my-4 group transition-colors",
                isActiveInPanel
                    ? "border-emerald-400/60 ring-1 ring-emerald-500/20"
                    : "border-zinc-200/80 dark:border-white/10"
            )}
        >
            <CodeToolbar
                language={language}
                fileName={fileName}
                onCopy={handleCopy}
                onDownload={handleDownload}
                onToggleWrap={toggleWrap}
                isWrapped={isWrapped}
                isCopied={isCopied}
                isPreviewable={isPreviewable}
                isCompact={isCompact}
                canOpenPanel={canOpenPanel}
                viewMode={viewMode}
                onViewChange={setViewMode}
                onOpenPanel={handleOpenPanel}
                isActiveInPanel={isActiveInPanel}
            />

            {viewMode === 'preview' && isPreviewable ? (
                <div className="bg-white dark:bg-[#0e0e10] overflow-hidden rounded-b-xl">
                    <ArtifactPreview code={textContent} language={language} />
                </div>
            ) : (
                <div className="dark-code-surface overflow-x-auto custom-scrollbar bg-[#141416] rounded-b-xl">
                    <pre className={clsx("!bg-transparent !m-0", isCompact ? "!px-3.5 !py-3" : "!p-4", !isWrapped && "overflow-x-auto")}>
                        <code
                            ref={codeRef}
                            className={clsx(
                                `language-${language || 'text'}`,
                                "!bg-transparent !text-[13px] leading-relaxed font-mono text-zinc-100",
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
