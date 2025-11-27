import React, { memo, useState, useMemo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Message, Role, MessageType } from '../types';
import { User, Copy, Check, Bot } from 'lucide-react';

interface ChatMessageProps {
  message: Message;
  userName?: string;
  userAvatar?: string | null;
}

// Minimal WesAI Icon
const WesAIIcon = () => (
    <div className="w-full h-full rounded-full bg-zinc-100 dark:bg-transparent flex items-center justify-center border border-zinc-200 dark:border-zinc-700">
       <Bot size={16} className="text-zinc-900 dark:text-white" />
    </div>
);

const CodeBlock = ({ className, children, ...props }: any) => {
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
        <div className="relative font-mono text-sm bg-zinc-50 dark:bg-[#0d0d0d] rounded-lg overflow-hidden border border-zinc-200 dark:border-white/10 my-4 group text-zinc-800 dark:text-zinc-300">
            <div className="flex items-center justify-between px-3 py-2 bg-zinc-100 dark:bg-white/5 border-b border-zinc-200 dark:border-white/5">
                <span className="text-xs text-zinc-500 font-sans uppercase tracking-wider">
                    {className?.replace('language-', '') || 'Code'}
                </span>
                <button 
                    onClick={handleCopy}
                    className="flex items-center gap-1.5 text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 transition-colors"
                >
                    {isCopied ? <Check size={14} className="text-green-500" /> : <Copy size={14} />}
                </button>
            </div>
            <div className="p-4 overflow-x-auto custom-scrollbar">
                <code className={`${className} bg-transparent p-0`} {...props}>
                    {children}
                </code>
            </div>
        </div>
    );
};

const MarkdownComponents = {
    code({node, inline, className, children, ...props}: any) {
        return !inline ? (
            <CodeBlock className={className} {...props}>{children}</CodeBlock>
        ) : (
            <code className="font-mono text-[0.9em] bg-zinc-100 dark:bg-white/10 px-1.5 py-0.5 rounded text-zinc-900 dark:text-zinc-200" {...props}>
                {children}
            </code>
        )
    },
    table: ({node, ...props}: any) => (
        <div className="overflow-x-auto my-6 rounded-lg border border-zinc-200 dark:border-zinc-700">
            <table className="min-w-full divide-y divide-zinc-200 dark:divide-zinc-700 text-sm" {...props} />
        </div>
    ),
    thead: ({node, ...props}: any) => <thead className="bg-zinc-50 dark:bg-white/5" {...props} />,
    tbody: ({node, ...props}: any) => <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800 bg-transparent" {...props} />,
    tr: ({node, ...props}: any) => <tr className="hover:bg-zinc-50 dark:hover:bg-white/5 transition-colors" {...props} />,
    th: ({node, ...props}: any) => <th className="px-4 py-3 text-left font-semibold text-zinc-900 dark:text-zinc-100 uppercase tracking-wider text-xs" {...props} />,
    td: ({node, ...props}: any) => <td className="px-4 py-3 whitespace-nowrap text-zinc-700 dark:text-zinc-400" {...props} />,
    a: ({node, ...props}: any) => <a className="text-blue-600 dark:text-blue-400 hover:underline" {...props} />,
    ul: ({node, ...props}: any) => <ul className="list-disc pl-4 space-y-1 my-4 marker:text-zinc-400" {...props} />,
    ol: ({node, ...props}: any) => <ol className="list-decimal pl-4 space-y-1 my-4 marker:text-zinc-400" {...props} />,
    p: ({node, ...props}: any) => <p className="leading-7 mb-4 last:mb-0" {...props} />,
    blockquote: ({node, ...props}: any) => <blockquote className="border-l-2 border-zinc-300 dark:border-zinc-600 pl-4 py-1 my-4 italic text-zinc-600 dark:text-zinc-400" {...props} />,
};

const ChatMessage: React.FC<ChatMessageProps> = ({ message, userName = 'User', userAvatar }) => {
  const isUser = message.role === Role.USER;
  const isError = message.type === MessageType.ERROR;
  const isImage = message.type === MessageType.IMAGE;
  const [isCopied, setIsCopied] = useState(false);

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

  return (
    <div 
      className={`group w-full text-[15px] text-zinc-800 dark:text-zinc-100 ${
          isUser ? 'py-5' : 'py-2'
      }`}
    >
      <div className="max-w-3xl mx-auto flex gap-4 md:gap-6 px-4">
        
        {/* Avatar Area */}
        <div className="flex-shrink-0 flex flex-col relative items-end">
            {isUser ? (
                // User Avatar is invisible in layout but preserves space if needed, 
                // currently we just hide it to emulate standard chat docs or keep it for structure.
                // Let's hide user avatar for cleaner look, allowing content to align.
                null
            ) : (
               <div className="w-8 h-8 mt-1">
                   <WesAIIcon />
               </div>
            )}
        </div>

        {/* Content Area */}
        <div className={`relative min-w-0 flex-1 overflow-hidden ${isUser ? 'flex justify-end' : ''}`}>
           {/* Message Bubble container */}
           <div className={`
               ${isUser ? 'bg-zinc-100 dark:bg-[#2f2f2f] px-5 py-3 rounded-3xl max-w-[85%]' : 'w-full'}
           `}>
                
                {/* User Name (Optional, good for context but hidden for cleanliness mostly) */}
                {!isUser && (
                     <div className="flex items-center gap-2 mb-1 opacity-0 h-0 overflow-hidden">
                        <span className="font-semibold text-sm">WesAI</span>
                     </div>
                )}

                {/* The Content */}
                {isImage ? (
                    <div className="mt-2">
                        <img 
                            src={message.content} 
                            alt="Generated content" 
                            className="rounded-xl border border-zinc-200 dark:border-zinc-700 shadow-sm max-w-sm"
                        />
                    </div>
                ) : (
                    <div className={`prose prose-zinc dark:prose-invert max-w-none ${isError ? 'text-red-600 dark:text-red-400' : ''}`}>
                        <ReactMarkdown remarkPlugins={[remarkGfm]} components={MarkdownComponents}>
                            {message.content}
                        </ReactMarkdown>
                    </div>
                )}

                {/* Attachments */}
                {message.attachments && message.attachments.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-2">
                        {message.attachments.map((att, idx) => (
                            <div key={idx} className="relative rounded-lg overflow-hidden border border-zinc-200 dark:border-white/10">
                                {att.mimeType.startsWith('video/') ? (
                                    <video src={`data:${att.mimeType};base64,${att.data}`} controls className="max-w-xs max-h-[200px]" />
                                ) : (
                                    <img src={`data:${att.mimeType};base64,${att.data}`} className="h-20 w-auto rounded-lg" alt="attachment" />
                                )}
                            </div>
                        ))}
                    </div>
                )}
           </div>

           {/* Actions Row (Copy, etc) - Only for AI */}
           {!isUser && !isError && (
               <div className="flex items-center gap-2 mt-2 ml-1 opacity-0 group-hover:opacity-100 transition-opacity">
                   <button 
                       onClick={handleCopyMessage}
                       className="p-1 rounded text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 transition-colors"
                       aria-label="Copy"
                   >
                       {isCopied ? <Check size={14} /> : <Copy size={14} />}
                   </button>
               </div>
           )}
        </div>
      </div>
    </div>
  );
};

export default memo(ChatMessage);