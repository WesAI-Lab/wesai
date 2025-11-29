
import React, { memo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { MarkdownRenderers } from './MarkdownRenderers';

interface MemoizedMarkdownProps {
    content: string;
}

// Static plugin array to maintain referential equality
const REMARK_PLUGINS = [remarkGfm];

const MemoizedMarkdown: React.FC<MemoizedMarkdownProps> = memo(({ content }) => {
    return (
        <ReactMarkdown 
            remarkPlugins={REMARK_PLUGINS} 
            components={MarkdownRenderers}
        >
            {content}
        </ReactMarkdown>
    );
});

export default MemoizedMarkdown;
