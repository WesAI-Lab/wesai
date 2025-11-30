import React, { memo } from 'react';
import clsx from 'clsx';
import { GroundingSource } from '../types';
import MemoizedMarkdown from './MemoizedMarkdown';
import ThinkingIndicator from './ThinkingIndicator';
import GroundingSources from './GroundingSources';

interface MessageContentProps {
    isImage: boolean;
    content: string;
    displayedContent: string;
    isStreaming: boolean;
    groundingMetadata?: GroundingSource[];
    onPreviewImage: (url: string) => void;
}

const MessageContent: React.FC<MessageContentProps> = ({ 
    isImage, 
    content, 
    displayedContent, 
    isStreaming, 
    groundingMetadata, 
    onPreviewImage 
}) => {
    
    if (isImage) {
        return (
            <div className="mt-2 group relative inline-block cursor-zoom-in" onClick={() => onPreviewImage(content)}>
                <img 
                    src={content} 
                    alt="Generated content" 
                    className="rounded-xl border border-zinc-200 dark:border-zinc-700 shadow-lg max-w-sm transition-transform group-hover:scale-[1.01]"
                    loading="lazy"
                    decoding="async"
                />
            </div>
        );
    }

    return (
        <div className="flex flex-col">
            <div className={clsx(
                "prose prose-zinc dark:prose-invert max-w-none prose-p:leading-7 prose-pre:my-0 min-h-[1.5em]",
                // We use the blinking cursor only if we have content and are streaming
                isStreaming && displayedContent.length > 0 && "blinking-cursor"
            )}>
                {/* Show Thinking Indicator if streaming but no content yet */}
                {isStreaming && (!displayedContent || displayedContent.length === 0) ? (
                    <ThinkingIndicator />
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