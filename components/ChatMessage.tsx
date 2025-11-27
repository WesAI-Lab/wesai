import React, { memo, useState, useMemo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Message, Role, MessageType } from '../types';
import { User, AlertTriangle, Image as ImageIcon, Copy, Check } from 'lucide-react';

interface ChatMessageProps {
  message: Message;
  userName?: string;
  userAvatar?: string | null;
}

// Custom WesAI Brand Icon Component
const WesAIIcon = () => (
  <svg viewBox="0 0 32 32" className="w-5 h-5" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <defs>
      <linearGradient id="wesai-chat-gradient" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#3B82F6" />
        <stop offset="50%" stopColor="#8B5CF6" />
        <stop offset="100%" stopColor="#DB2777" />
      </linearGradient>
    </defs>
    
    {/* AI Brain Block */}
    <rect x="12" y="10" width="8" height="6" rx="1.5" fill="url(#wesai-chat-gradient)" opacity="0.9"/>
    
    {/* Neural Nodes */}
    <circle cx="10" cy="20" r="1.5" fill="url(#wesai-chat-gradient)" opacity="0.7"/>
    <circle cx="16" cy="20" r="2" fill="url(#wesai-chat-gradient)"/>
    <circle cx="22" cy="20" r="1.5" fill="url(#wesai-chat-gradient)" opacity="0.7"/>
    
    {/* Connections */}
    <path d="M11.5 20H14.5M17.5 20H20.5" stroke="url(#wesai-chat-gradient)" strokeWidth="1.5" strokeLinecap="round" opacity="0.8"/>
  </svg>
);

// Internal component to handle Code Block logic (Copy state)
const CodeBlock = ({ className, children, ...props }: any) => {
    const [isCopied, setIsCopied] = useState(false);
    // Extract text content safely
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
        <div className="relative font-mono text-sm bg-zinc-900/90 dark:bg-black/40 rounded-lg overflow-hidden border border-zinc-700/50 dark:border-white/10 my-4 shadow-sm group text-gray-200">
            <div className="flex items-center justify-between px-3 py-1.5 bg-white/5 border-b border-white/5">
                <div className="flex gap-1.5">
                    <div className="w-2.5 h-2.5 rounded-full bg-red-500/20 border border-red-500/50"></div>
                    <div className="w-2.5 h-2.5 rounded-full bg-yellow-500/20 border border-yellow-500/50"></div>
                    <div className="w-2.5 h-2.5 rounded-full bg-green-500/20 border border-green-500/50"></div>
                </div>
                <div className="flex items-center gap-2">
                    <span className="text-xs text-gray-500 font-sans uppercase tracking-wider">
                        {className?.replace('language-', '') || 'Code'}
                    </span>
                    <button 
                        onClick={handleCopy}
                        className="text-gray-500 hover:text-gray-300 transition-colors flex items-center gap-1.5"
                        aria-label="Copy code"
                        title="Copy to clipboard"
                    >
                        {isCopied ? (
                            <>
                                <Check size={12} className="text-green-400" />
                                <span className="text-[10px] text-green-400">Copied</span>
                            </>
                        ) : (
                            <Copy size={14} />
                        )}
                    </button>
                </div>
            </div>
            <div className="p-4 overflow-x-auto custom-scrollbar">
                <code className={`${className} bg-transparent p-0`} {...props}>
                    {children}
                </code>
            </div>
        </div>
    );
};

// Static definition of components to avoid re-renders
const MarkdownComponents = {
    code({node, inline, className, children, ...props}: any) {
        return !inline ? (
            <CodeBlock className={className} {...props}>
                {children}
            </CodeBlock>
        ) : (
            <code className="font-mono text-[0.9em] bg-black/5 dark:bg-white/10 px-1.5 py-0.5 rounded text-blue-600 dark:text-blue-200 border border-black/5 dark:border-white/5" {...props}>
                {children}
            </code>
        )
    },
    // Enhanced Table Styling with Zebra Striping
    table: ({node, ...props}: any) => (
        <div className="overflow-x-auto my-6 rounded-lg border border-zinc-200 dark:border-white/10 shadow-sm custom-scrollbar">
            <table className="min-w-full divide-y divide-zinc-200 dark:divide-white/10 text-sm" {...props} />
        </div>
    ),
    thead: ({node, ...props}: any) => <thead className="bg-zinc-50 dark:bg-white/5" {...props} />,
    tbody: ({node, ...props}: any) => <tbody className="divide-y divide-zinc-100 dark:divide-white/5 bg-transparent [&>tr:nth-child(odd)]:bg-zinc-50/50 dark:[&>tr:nth-child(odd)]:bg-white/[0.02]" {...props} />,
    tr: ({node, ...props}: any) => <tr className="hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors" {...props} />,
    th: ({node, ...props}: any) => <th className="px-4 py-3 text-left font-semibold text-zinc-900 dark:text-gray-200 uppercase tracking-wider text-xs" {...props} />,
    td: ({node, ...props}: any) => <td className="px-4 py-3 whitespace-nowrap text-zinc-700 dark:text-gray-400" {...props} />,
    
    // Standard elements
    a: ({node, ...props}: any) => <a className="text-primary hover:text-primary-hover underline underline-offset-4 decoration-primary/50 hover:decoration-primary transition-colors" {...props} />,
    ul: ({node, ...props}: any) => <ul className="list-disc pl-4 space-y-2 my-4 marker:text-gray-400" {...props} />,
    ol: ({node, ...props}: any) => <ol className="list-decimal pl-4 space-y-2 my-4 marker:text-gray-400" {...props} />,
    p: ({node, ...props}: any) => <p className="leading-7 mb-4 last:mb-0" {...props} />,
    blockquote: ({node, ...props}: any) => <blockquote className="border-l-4 border-primary/30 pl-4 py-1 my-4 italic text-zinc-600 dark:text-gray-400 bg-black/5 dark:bg-white/[0.02] rounded-r-lg" {...props} />,
    hr: ({node, ...props}: any) => <hr className="my-6 border-zinc-200 dark:border-white/10" {...props} />,
};

const ChatMessage: React.FC<ChatMessageProps> = ({ message, userName = 'User', userAvatar }) => {
  const isUser = message.role === Role.USER;
  const isError = message.type === MessageType.ERROR;
  const isImage = message.type === MessageType.IMAGE;

  // Format Time
  const formattedTime = useMemo(() => {
    if (!message.timestamp) return '';
    return new Date(message.timestamp).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }, [message.timestamp]);

  // State for message copy feedback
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
      className={`flex w-full p-4 md:p-6 border-b border-black/5 dark:border-white/5 ${isUser ? 'bg-transparent' : 'bg-black/5 dark:bg-white/5'}`}
      role="article"
      aria-label={`Message from ${isUser ? userName : 'WesAI'}`}
    >
      <div className="flex gap-3 md:gap-5 max-w-4xl mx-auto w-full group">
        <div className={`flex-shrink-0 w-8 h-8 rounded-lg flex items-center justify-center border border-black/5 dark:border-white/5 shadow-sm overflow-hidden mt-0.5 ${
          isUser 
            ? 'bg-secondary text-gray-500 dark:text-gray-300' 
            : isError 
              ? 'bg-red-100 dark:bg-red-900/50 text-red-600 dark:text-red-400 border-red-500/30' 
              : 'bg-surface' // WesAI specific styling
        }`}>
          {isUser ? (
            userAvatar ? (
                <img src={userAvatar} alt="User Avatar" className="w-full h-full object-cover" />
            ) : (
                <User size={18} />
            )
          ) : isError ? (
            <AlertTriangle size={18} />
          ) : (
            <WesAIIcon />
          )}
        </div>

        <div className="flex-1 overflow-hidden min-w-0">
          <div className="flex items-center justify-between mb-1.5">
              <div className="flex items-center gap-2.5">
                <span className="font-semibold text-sm text-zinc-900 dark:text-zinc-200 select-none">
                    {isUser ? userName : 'WesAI'}
                </span>
                <span className="text-[10px] text-zinc-400 dark:text-zinc-500 font-medium select-none">
                    {formattedTime}
                </span>
              </div>
              
              {/* Copy Button for AI Messages */}
              {!isUser && !isError && !isImage && (
                <button 
                    onClick={handleCopyMessage}
                    className="opacity-0 group-hover:opacity-100 transition-all duration-200 p-1.5 rounded-md text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-black/5 dark:hover:bg-white/10"
                    title="Copy response"
                    aria-label="Copy response text"
                >
                    {isCopied ? <Check size={14} className="text-green-500 dark:text-green-400" /> : <Copy size={14} />}
                </button>
              )}
          </div>
          
          {isImage ? (
             <div className="mt-2">
                <div className="relative group inline-block rounded-xl overflow-hidden border border-zinc-200 dark:border-white/10 bg-zinc-100 dark:bg-black/20">
                    <img 
                        src={message.content} 
                        alt="Generated content" 
                        className="max-w-full md:max-w-md h-auto"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end p-4">
                        <span className="text-white text-xs font-mono flex items-center"><ImageIcon size={14} className="inline mr-2"/>Generated with Gemini</span>
                    </div>
                </div>
             </div>
          ) : (
            <div className={`prose prose-zinc dark:prose-invert max-w-none ${isError ? 'text-red-600 dark:text-red-400' : 'text-zinc-800 dark:text-gray-200'} break-words leading-relaxed`}>
                <ReactMarkdown 
                    remarkPlugins={[remarkGfm]}
                    components={MarkdownComponents}
                >
                {message.content}
                </ReactMarkdown>
            </div>
          )}
          
          {/* Display User Attachments if any */}
          {message.attachments && message.attachments.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2 pb-2">
                {message.attachments.map((att, idx) => (
                    att.mimeType.startsWith('video/') ? (
                        <div key={idx} className="relative rounded-lg overflow-hidden border border-zinc-200 dark:border-white/10">
                            <video 
                                src={`data:${att.mimeType};base64,${att.data}`}
                                controls
                                className="max-w-full md:max-w-sm max-h-[300px] bg-black"
                            />
                        </div>
                    ) : (
                        <div key={idx} className="group relative">
                            <img 
                                src={`data:${att.mimeType};base64,${att.data}`} 
                                className="h-20 w-20 object-cover rounded-md border border-zinc-200 dark:border-white/10 hover:h-48 hover:w-auto transition-all duration-300 shadow-sm z-0 hover:z-10" 
                                alt="attachment" 
                            />
                        </div>
                    )
                ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default memo(ChatMessage);