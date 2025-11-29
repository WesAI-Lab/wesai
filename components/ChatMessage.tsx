import React, { memo, useState, useEffect, useRef } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Message, Role, MessageType } from '../types';
import { Copy, Check, AlertTriangle, RefreshCw } from 'lucide-react';
import WesAILogo from './WesAILogo';
import ImagePreview from './ImagePreview';
import Tooltip from './Tooltip';
import clsx from 'clsx';
import AttachmentGrid from './AttachmentGrid';
import { MarkdownRenderers } from './MarkdownRenderers';
import ThinkingIndicator from './ThinkingIndicator';

interface ChatMessageProps {
  message: Message;
  userName?: string;
  userAvatar?: string | null;
  onRetry?: (id: string) => void;
  isStreaming?: boolean;
}

// Optimization: Static plugin array
const REMARK_PLUGINS = [remarkGfm];

// Internal Memoized Component for Markdown to prevent re-parsing on parent state changes
const MemoizedMarkdown = memo(({ content }: { content: string }) => (
    <ReactMarkdown remarkPlugins={REMARK_PLUGINS} components={MarkdownRenderers}>
        {content}
    </ReactMarkdown>
));

// Minimal WesAI Icon
const WesAIIcon = () => (
    <div className="flex items-center justify-center pt-1 animate-in fade-in duration-500">
       <WesAILogo variant="icon" size="small" />
    </div>
);

const ChatMessage: React.FC<ChatMessageProps> = ({ message, userName = 'User', userAvatar, onRetry, isStreaming = false }) => {
  const isUser = message.role === Role.USER;
  const isError = message.type === MessageType.ERROR;
  const isImage = message.type === MessageType.IMAGE;
  const [isCopied, setIsCopied] = useState(false);
  const [previewImage, setPreviewImage] = useState<string | null>(null);

  // --- Smooth Streaming Logic (Typewriter Effect) ---
  const [displayedContent, setDisplayedContent] = useState(message.content);
  const contentRef = useRef(message.content);
  const lastMessageIdRef = useRef(message.id);

  // Keep ref in sync for the animation loop
  useEffect(() => {
    contentRef.current = message.content;
  }, [message.content]);

  useEffect(() => {
    // Immediate update if not streaming or if the message identity changed (new message)
    if (!isStreaming || message.id !== lastMessageIdRef.current) {
        setDisplayedContent(message.content);
        lastMessageIdRef.current = message.id;
        return;
    }

    let animationFrameId: number;
    
    const animate = () => {
      setDisplayedContent(prev => {
        const target = contentRef.current;
        
        // If caught up (or target shrank due to some reset), stop interpolating
        if (prev.length >= target.length) {
            return prev.length > target.length ? target : prev;
        }
        
        // Proportional speed control: 
        // Catch up 10% of the remaining distance per frame, but at least 1 char.
        // This creates a fast-then-slow natural typing effect that keeps up with large data bursts.
        const delta = target.length - prev.length;
        const chunk = Math.max(1, Math.ceil(delta / 12)); 
        
        return target.substring(0, prev.length + chunk);
      });
      animationFrameId = requestAnimationFrame(animate);
    };

    animationFrameId = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(animationFrameId);
  }, [isStreaming, message.id]); // Dependencies: only restart if streaming toggles or message changes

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

  if (isError) {
      return (
          <div className="w-full py-4 animate-in fade-in slide-in-from-bottom-2">
               <div className="max-w-3xl mx-auto px-4 flex gap-4">
                   <div className="flex-shrink-0 mt-1 text-red-500 dark:text-red-400">
                       <div className="p-2 bg-red-50 dark:bg-red-900/20 rounded-full border border-red-100 dark:border-red-900/30">
                          <AlertTriangle size={20} />
                       </div>
                   </div>
                   <div className="flex-1 max-w-[85%]">
                       <div className="bg-white dark:bg-[#1a1a1a] border border-red-200 dark:border-red-900/30 rounded-2xl rounded-tl-none p-5 shadow-sm">
                           <h3 className="text-red-600 dark:text-red-400 font-semibold mb-2 flex items-center gap-2 text-sm uppercase tracking-wide">
                               Generation Error
                           </h3>
                           <p className="text-zinc-700 dark:text-zinc-300 text-sm leading-relaxed mb-4">
                               {message.content.replace('**System Alert:** ', '')}
                           </p>
                           {onRetry && (
                               <button 
                                   onClick={() => onRetry(message.id)}
                                   className="flex items-center gap-2 px-4 py-2 bg-zinc-100 dark:bg-white/5 hover:bg-zinc-200 dark:hover:bg-white/10 text-zinc-900 dark:text-zinc-100 rounded-lg text-sm font-medium transition-colors border border-zinc-200 dark:border-white/5"
                               >
                                   <RefreshCw size={14} />
                                   Try Again
                               </button>
                           )}
                       </div>
                   </div>
               </div>
          </div>
      );
  }

  return (
    <div className={`w-full text-[15px] animate-in fade-in slide-in-from-bottom-2 duration-300 ${isUser ? 'py-6' : 'py-2'}`}>
      <ImagePreview 
         src={previewImage} 
         onClose={() => setPreviewImage(null)} 
         alt="Content Preview" 
      />

      <div className={`max-w-3xl mx-auto flex ${isUser ? 'justify-end' : 'gap-5'} px-4`}>
        
        {/* Avatar Area (Only for AI) */}
        {!isUser && (
            <div className="flex-shrink-0 flex flex-col relative items-end">
               <WesAIIcon />
            </div>
        )}

        {/* Content Area */}
        <div className={`relative max-w-[88%] ${isUser ? 'order-1' : 'order-2'} group`}>
           {/* Message Bubble container */}
           <div className={clsx(
               "relative transition-all duration-200",
               isUser 
               ? "bg-gradient-to-br from-zinc-100 to-zinc-50 dark:from-[#2a2a2a] dark:to-[#1a1a1a] px-5 py-3.5 rounded-2xl rounded-tr-sm text-zinc-800 dark:text-zinc-100 shadow-sm border border-zinc-200/50 dark:border-white/5 ring-1 ring-inset ring-white/50 dark:ring-white/5" 
               : "w-full text-zinc-800 dark:text-zinc-100 pl-1 py-1"
           )}>
                
                {/* The Content */}
                {isImage ? (
                    <div className="mt-2 group relative inline-block cursor-zoom-in" onClick={() => setPreviewImage(message.content)}>
                        <img 
                            src={message.content} 
                            alt="Generated content" 
                            className="rounded-xl border border-zinc-200 dark:border-zinc-700 shadow-lg max-w-sm transition-transform group-hover:scale-[1.01]"
                            loading="lazy"
                            decoding="async"
                        />
                    </div>
                ) : (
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
                )}

                {/* Attachments (Componentized) */}
                <AttachmentGrid 
                    attachments={message.attachments || []} 
                    onPreview={setPreviewImage} 
                />
           </div>

           {/* Actions Row (Copy, etc) - Only for AI - Show only if not empty */}
           {!isUser && !isError && displayedContent.length > 0 && (
               <div className="flex items-center gap-2 mt-2 ml-1 opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity duration-200">
                    <Tooltip content="Copy Response" side="top">
                        <button 
                            onClick={handleCopyMessage}
                            className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors"
                            aria-label="Copy message"
                        >
                            {isCopied ? <Check size={14} className="text-green-500" /> : <Copy size={14} />}
                        </button>
                   </Tooltip>
               </div>
           )}
        </div>
      </div>
    </div>
  );
};

// Strict comparison to prevent re-renders of history during streaming
function arePropsEqual(prev: ChatMessageProps, next: ChatMessageProps) {
    return (
        prev.message.id === next.message.id &&
        prev.message.content === next.message.content &&
        prev.message.type === next.message.type &&
        prev.isStreaming === next.isStreaming &&
        prev.userName === next.userName &&
        prev.userAvatar === next.userAvatar &&
        // Deep compare attachments if necessary, but length check is usually sufficient for chat
        prev.message.attachments?.length === next.message.attachments?.length
    );
}

export default memo(ChatMessage, arePropsEqual);