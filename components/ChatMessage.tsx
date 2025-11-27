import React, { memo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Message, Role, MessageType } from '../types';
import { Copy, Check, Terminal } from 'lucide-react';
import WesAILogo from './WesAILogo';

interface ChatMessageProps {
  message: Message;
  userName?: string;
  userAvatar?: string | null;
}

// Minimal WesAI Icon - Uses the Brand Logo
const WesAIIcon = () => (
    <div className="flex items-center justify-center pt-1">
       <WesAILogo variant="icon" size="small" />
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
        <div className="relative font-mono text-sm bg-zinc-50 dark:bg-[#0d0d0d] rounded-xl overflow-hidden border border-zinc-200 dark:border-white/10 my-6 shadow-sm group">
            <div className="flex items-center justify-between px-4 py-2 bg-zinc-100/80 dark:bg-white/5 border-b border-zinc-200 dark:border-white/5 backdrop-blur-sm">
                <div className="flex items-center gap-2">
                    <Terminal size={14} className="text-zinc-400" />
                    <span className="text-xs text-zinc-500 font-medium font-sans uppercase tracking-wider">
                        {className?.replace('language-', '') || 'Text'}
                    </span>
                </div>
                <button 
                    onClick={handleCopy}
                    className="flex items-center gap-1.5 p-1.5 rounded hover:bg-zinc-200 dark:hover:bg-white/10 text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 transition-all"
                    title="Copy code"
                >
                    {isCopied ? <Check size={14} className="text-green-500" /> : <Copy size={14} />}
                </button>
            </div>
            <div className="p-5 overflow-x-auto custom-scrollbar">
                <code className={`${className} bg-transparent p-0 block`} {...props}>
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
            <code className="font-mono text-[0.85em] bg-zinc-100 dark:bg-white/10 px-1.5 py-0.5 rounded-md text-zinc-800 dark:text-zinc-200 border border-zinc-200 dark:border-white/5" {...props}>
                {children}
            </code>
        )
    },
    table: ({node, ...props}: any) => (
        <div className="overflow-x-auto my-6 rounded-lg border border-zinc-200 dark:border-zinc-700 shadow-sm">
            <table className="min-w-full divide-y divide-zinc-200 dark:divide-zinc-700 text-sm" {...props} />
        </div>
    ),
    thead: ({node, ...props}: any) => <thead className="bg-zinc-50 dark:bg-white/5" {...props} />,
    tbody: ({node, ...props}: any) => <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800 bg-transparent" {...props} />,
    tr: ({node, ...props}: any) => <tr className="hover:bg-zinc-50 dark:hover:bg-white/5 transition-colors" {...props} />,
    th: ({node, ...props}: any) => <th className="px-4 py-3 text-left font-semibold text-zinc-900 dark:text-zinc-100 uppercase tracking-wider text-xs" {...props} />,
    td: ({node, ...props}: any) => <td className="px-4 py-3 whitespace-nowrap text-zinc-700 dark:text-zinc-400" {...props} />,
    a: ({node, ...props}: any) => <a className="text-primary hover:text-primary-hover underline underline-offset-2 decoration-primary/30 hover:decoration-primary" {...props} />,
    ul: ({node, ...props}: any) => <ul className="list-disc pl-5 space-y-2 my-4 marker:text-zinc-400" {...props} />,
    ol: ({node, ...props}: any) => <ol className="list-decimal pl-5 space-y-2 my-4 marker:text-zinc-400" {...props} />,
    p: ({node, ...props}: any) => <p className="leading-7 mb-4 last:mb-0" {...props} />,
    blockquote: ({node, ...props}: any) => <blockquote className="border-l-4 border-zinc-200 dark:border-zinc-700 pl-4 py-2 my-6 italic text-zinc-600 dark:text-zinc-400 bg-zinc-50 dark:bg-white/5 rounded-r-lg" {...props} />,
    hr: ({node, ...props}: any) => <hr className="my-8 border-zinc-200 dark:border-white/10" {...props} />,
    h1: ({node, ...props}: any) => <h1 className="text-2xl font-bold mt-8 mb-4 text-zinc-900 dark:text-zinc-100" {...props} />,
    h2: ({node, ...props}: any) => <h2 className="text-xl font-bold mt-6 mb-3 text-zinc-900 dark:text-zinc-100" {...props} />,
    h3: ({node, ...props}: any) => <h3 className="text-lg font-semibold mt-4 mb-2 text-zinc-900 dark:text-zinc-100" {...props} />,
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
    <div className={`w-full text-[15px] animate-in fade-in slide-in-from-bottom-2 duration-300 ${isUser ? 'py-6' : 'py-2'}`}>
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
           <div className={
               isUser 
               ? "bg-[#f4f4f5] dark:bg-[#2f2f2f] px-6 py-3.5 rounded-2xl rounded-tr-sm text-zinc-800 dark:text-zinc-100 shadow-sm" 
               : "w-full text-zinc-800 dark:text-zinc-100 pl-1 py-1"
           }>
                
                {/* The Content */}
                {isImage ? (
                    <div className="mt-2 group relative inline-block">
                        <img 
                            src={message.content} 
                            alt="Generated content" 
                            className="rounded-xl border border-zinc-200 dark:border-zinc-700 shadow-lg max-w-sm transition-transform group-hover:scale-[1.01]"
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
                    <div className="mt-4 flex flex-wrap gap-3">
                        {message.attachments.map((att, idx) => (
                            <div key={idx} className="relative rounded-xl overflow-hidden border border-zinc-200 dark:border-white/10 shadow-sm group">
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
               <div className="flex items-center gap-2 mt-2 ml-1 opacity-0 hover:opacity-100 transition-opacity">
                   <button 
                       onClick={handleCopyMessage}
                       className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors"
                       aria-label="Copy"
                   >
                       {isCopied ? <Check size={14} className="text-green-500" /> : <Copy size={14} />}
                   </button>
               </div>
           )}
        </div>
      </div>
    </div>
  );
};

export default memo(ChatMessage);