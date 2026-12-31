import React, { memo, useMemo, useRef, useEffect, useCallback, useId, useState } from 'react';
import clsx from 'clsx';
import CodeToolbar from './CodeToolbar';
import ArtifactPreview from './ArtifactPreview';
import { useCodeBlock } from '../hooks/useCodeBlock';
import { useArtifact, ArtifactKind } from '../contexts/ArtifactContext';
import { useMessageProvenance } from '../contexts/MessageProvenanceContext';
import { hashArtifactContent } from '../utils/artifactVersionUtils';
import { isArtifactManifest, isPreviewableArtifact, isRunnableLanguage } from '../utils/sandboxUtils';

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
    const hasAutoCollapsedRef = useRef(false);
    const contentId = `code-block-${useId().replace(/:/g, '')}`;
    const { activeArtifact, openArtifact } = useArtifact();
    const { sessionId, messageId } = useMessageProvenance();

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

    const isRunnable = useMemo(
        () =>
            isRunnableLanguage(language, fileName) ||
            ((lowerLang === 'json' || !lowerLang) && isArtifactManifest(textContent, language, fileName)),
        [language, fileName, lowerLang, textContent]
    );

    const isShellOrText = SHELL_OR_TEXT_LANGS.has(lowerLang) || !lowerLang;
    const isCompact = isShellOrText && nonEmptyLines <= 6 && !fileName;
    const isExpandable = nonEmptyLines >= 12 || textContent.length >= 720 || Boolean(fileName && nonEmptyLines >= 8);
    const [isCollapsed, setIsCollapsed] = useState(() => isExpandable);

    useEffect(() => {
        if (!isExpandable || hasAutoCollapsedRef.current) return;
        const contentRegion = document.getElementById(contentId);
        if (contentRegion?.contains(document.activeElement)) {
            hasAutoCollapsedRef.current = true;
            return;
        }
        hasAutoCollapsedRef.current = true;
        setIsCollapsed(true);
    }, [contentId, isExpandable]);

    // Offer "Open in Side Panel" for previewable/runnable outputs or substantial code files
    const canOpenPanel =
        isPreviewable ||
        isRunnable ||
        (!isShellOrText && (nonEmptyLines >= 8 || textContent.length >= 300 || (Boolean(fileName) && nonEmptyLines >= 4)));

    const isPanelPreviewDefault = useMemo(
        () => isPreviewable || isPreviewableArtifact(textContent, language, fileName, artifactKind),
        [isPreviewable, textContent, language, fileName, artifactKind]
    );

    const artifactId = useMemo(
        () =>
            `${artifactKind}:${fileName || language}:${messageId || 'msg'}:${textContent.length}:${hashArtifactContent(textContent)}`,
        [artifactKind, fileName, language, messageId, textContent]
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
                sessionId,
                messageId,
            });
        },
        [artifactId, artifactKind, fileName, language, messageId, openArtifact, sessionId, textContent]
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

    const handleViewChange = useCallback((mode: 'code' | 'preview') => {
        setIsCollapsed(false);
        setViewMode(mode);
    }, [setViewMode]);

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
                "relative w-full font-mono text-sm bg-[#111114] rounded-xl border my-4 group transition-colors",
                isActiveInPanel
                    ? "border-primary/60 ring-1 ring-primary/20"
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
                isRunnable={isRunnable}
                isCompact={isCompact}
                canOpenPanel={canOpenPanel}
                viewMode={viewMode}
                panelDefaultMode={isPanelPreviewDefault ? 'preview' : 'code'}
                onViewChange={handleViewChange}
                onOpenPanel={handleOpenPanel}
                onRun={isRunnable ? () => handleOpenPanel('preview') : undefined}
                isActiveInPanel={isActiveInPanel}
                isExpandable={isExpandable}
                isCollapsed={isCollapsed}
                onToggleCollapse={() => setIsCollapsed((previous) => !previous)}
                contentId={contentId}
                lineCount={nonEmptyLines}
                characterCount={textContent.length}
            />

            <div
                id={contentId}
                hidden={isCollapsed}
            >
                {!isCollapsed && (viewMode === 'preview' && isPreviewable ? (
                        <div className="bg-white dark:bg-[#0e0e10] overflow-hidden rounded-b-xl">
                            <ArtifactPreview code={textContent} language={language} />
                        </div>
                    ) : (
                        <div
                            className="dark-code-surface overflow-x-auto custom-scrollbar bg-[#111114] rounded-b-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary"
                            role="region"
                            tabIndex={0}
                            aria-label="Scrollable code content"
                        >
                            <pre className={clsx("!bg-transparent !m-0", isCompact ? "!px-3.5 !py-3" : "!p-4")}>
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
                    ))}
            </div>
        </div>
    );
};

export default memo(CodeBlock);
