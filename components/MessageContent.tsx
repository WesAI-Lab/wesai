
import React, { memo, useEffect, useRef } from 'react';
import clsx from 'clsx';
import { GroundingSource } from '../types';
import MemoizedMarkdown from './MemoizedMarkdown';
import ThinkingIndicator from './ThinkingIndicator';
import GroundingSources from './GroundingSources';
import { useArtifact } from '../contexts/ArtifactContext';
import { useMessageProvenance } from '../contexts/MessageProvenanceContext';
import { extractPrimaryPreviewableArtifact } from '../utils/artifactExtractor';

interface MessageContentProps {
    isImage: boolean;
    content: string;
    displayedContent: string;
    isStreaming: boolean;
    groundingMetadata?: GroundingSource[];
    onPreviewImage: (url: string) => void;
    onOpenNinjaGame?: () => void;
}

const MessageContent: React.FC<MessageContentProps> = ({ 
    isImage, 
    content, 
    displayedContent, 
    isStreaming, 
    groundingMetadata, 
    onPreviewImage,
    onOpenNinjaGame,
}) => {
    const { openArtifact, autoOpenArtifacts } = useArtifact();
    const { sessionId, messageId } = useMessageProvenance();
    const wasStreamingRef = useRef(isStreaming);

    useEffect(() => {
        if (isStreaming) {
            wasStreamingRef.current = true;
            return;
        }
        if (wasStreamingRef.current) {
            wasStreamingRef.current = false;
            if (autoOpenArtifacts && !isImage && content) {
                const artifact = extractPrimaryPreviewableArtifact(content, {
                    sessionId,
                    messageId,
                });
                if (artifact) {
                    openArtifact(artifact);
                }
            }
        }
    }, [isStreaming, autoOpenArtifacts, isImage, content, openArtifact, sessionId, messageId]);
    
    if (isImage) {
        return (
            <button type="button" aria-label="Preview generated image" className="mt-2 group relative inline-block max-w-full cursor-zoom-in" onClick={() => onPreviewImage(content)}>
                <img 
                    src={content} 
                    alt="AI-generated image preview" 
                    className="rounded-xl border border-zinc-200 dark:border-zinc-700 shadow-lg w-full max-w-sm h-auto transition-transform group-hover:scale-[1.01]"
                    loading="lazy"
                    decoding="async"
                />
            </button>
        );
    }

    return (
        <div className="flex flex-col w-full min-w-0">
            <div className={clsx(
                "prose prose-zinc dark:prose-invert max-w-none w-full",
                // Typography Tweaks for Cleaner Output
                "prose-p:leading-7 prose-p:mb-4", 
                "prose-pre:my-0 prose-pre:bg-transparent prose-pre:p-0", // Remove default pre styling so CodeBlock controls it
                "prose-code:before:content-none prose-code:after:content-none", // Remove backticks from inline code
                "prose-headings:font-semibold prose-headings:tracking-tight",
                "prose-ul:my-4 prose-ol:my-4",
                "prose-li:my-0.5",
                "prose-img:rounded-lg prose-img:shadow-sm",
                // Blinking cursor for streaming
                isStreaming && displayedContent.length > 0 && "blinking-cursor"
            )}>
                {/* Show Thinking Indicator if streaming but no content yet */}
                {isStreaming && (!displayedContent || displayedContent.length === 0) ? (
                    <ThinkingIndicator onOpenGame={onOpenNinjaGame} />
                ) : (
                    <MemoizedMarkdown content={displayedContent} />
                )}
            </div>

            {/* Native Search Grounding UI */}
            {groundingMetadata && groundingMetadata.length > 0 && (
                <GroundingSources sources={groundingMetadata} />
            )}
        </div>
    );
};

export default memo(MessageContent);
