import React, { memo, useState, useMemo, useRef, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Message, Role, MessageType } from '../types';
import { Copy, Check, AlertTriangle, RefreshCw, Pencil, Save, X, Activity } from 'lucide-react';
import WesAILogo from './WesAILogo';
import ImagePreview from './ImagePreview';
import Tooltip from './Tooltip';
import clsx from 'clsx';
import AttachmentGrid from './AttachmentGrid';
import { MarkdownRenderers } from './MarkdownRenderers';
import ThinkingIndicator from './ThinkingIndicator';
import { useTypewriter } from '../hooks/useTypewriter';
import { useClipboard } from '../hooks/useClipboard';
import { useTextareaAutoHeight } from '../hooks/useTextareaAutoHeight';

interface ChatMessageProps {
  message: Message;
  userName?: string;
  userAvatar?: string | null;
  onRetry?: (id: string) => void;
  onEdit?: (id: string, newText: string) => void;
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

// Internal Edit Form Component
const EditMessageForm = ({ 
    initialContent, 
    onSave, 
    onCancel 
}: { 
    initialContent: string, 
    onSave: (val: string) => void, 
    onCancel: () => void 
}) => {
    const [val, setVal] = useState(initialContent);
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    useTextareaAutoHeight(textareaRef, val);

    return (
        <div className="w-full bg-white dark:bg-[#1a1a1a] rounded-xl border border-primary/50 ring-2 ring-primary/10 p-3 animate-in fade-in zoom-in-95 duration-200">
            <textarea
                ref={textareaRef}
                value={val}
                onChange={(e) => setVal(e.target.value)}
                className="w-full bg-transparent border-none p-0 text-zinc-900 dark:text-zinc-100 resize-none focus:ring-0 text-[15px] leading-relaxed"
                autoFocus
                onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        onSave(val);
                    }
                    if (e.key === 'Escape') onCancel();
                }}
            />
            <div className="flex justify-end gap-2 mt-3 pt-2 border-t border-zinc-100 dark:border-white/5">
                <button 
                    onClick={onCancel}
                    className="px-3 py-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300 bg-zinc-100 dark:bg-white/5 hover:bg-zinc-200 dark:hover:bg-white/10 rounded-lg transition-colors"
                >
                    Cancel
                </button>
                <button 
                    onClick={() => onSave(val)}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-primary hover:bg-primary-hover rounded-lg transition-colors shadow-sm"
                >
                    <Save size={12} />
                    Save & Submit
                </button>
            </div>
        </div>
    );
};

const ChatMessage: React.FC<ChatMessageProps> = ({ 
    message, 
    userName = 'User', 
    userAvatar, 
    onRetry, 
    onEdit, 
    isStreaming = false 
}) => {
  const isUser = message.role === Role.USER;
  const isError = message.type === MessageType.ERROR;
  const isImage = message.type === MessageType.IMAGE;
  
  const { isCopied, copyToClipboard } = useClipboard();
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(false);

  // Format Timestamp
  const formattedTime = useMemo(() => {
      return new Date(message.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }, [message.timestamp]);

  // --- Smooth Streaming Logic (Typewriter Effect) ---
  const displayedContent = useTypewriter(message.content, isStreaming);

  const handleSaveEdit = (newText: string) => {
      if (newText.trim() !== message.content) {
          onEdit?.(message.id, newText);
      }
      setIsEditing(false);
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
        <div className={`relative max-w-[88%] ${isUser ? 'order-1 w-full flex justify-end' : 'order-2 w-full'} group`}>
           
           {/* Message Metadata (Timestamp) */}
           <div className={clsx(
               "absolute -top-5 text-[10px] text-zinc-400 dark:text-zinc-500 opacity-0 group-hover:opacity-100 transition-opacity duration-200 select-none",
               isUser ? "right-1" : "left-1"
           )}>
               {formattedTime}
           </div>

           {isEditing ? (
               <div className="w-full max-w-2xl">
                    <EditMessageForm 
                        initialContent={message.content} 
                        onSave={handleSaveEdit}
                        onCancel={() => setIsEditing(false)}
                    />
               </div>
           ) : (
               <>
                    {/* Message Bubble container */}
                    <div className={clsx(
                        "relative transition-all duration-200",
                        isUser 
                        ? "bg-gradient-to-br from-zinc-100 to-zinc-50 dark:from-[#2a2a2a] dark:to-[#1a1a1a] px-5 py-3.5 rounded-2xl rounded-tr-sm text-zinc-800 dark:text-zinc-100 shadow-sm border border-zinc-200/50 dark:border-white/5 ring-1 ring-inset ring-white/50 dark:ring-white/5 text-left" 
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

                            {/* Attachments */}
                            <AttachmentGrid 
                                attachments={message.attachments || []} 
                                onPreview={setPreviewImage} 
                            />
                            
                            {/* Token Usage Stats */}
                            {!isUser && !isStreaming && message.usage && (
                                <div className="mt-4 pt-2 border-t border-zinc-100 dark:border-white/5 flex items-center gap-3 text-[10px] font-mono text-zinc-400 dark:text-zinc-600 opacity-0 group-hover:opacity-100 transition-opacity select-none">
                                    <Activity size={10} className="text-zinc-400" />
                                    <span>Input: {message.usage.promptTokenCount}</span>
                                    <span className="text-zinc-300 dark:text-zinc-700">|</span>
                                    <span>Output: {message.usage.candidatesTokenCount}</span>
                                    <span className="text-zinc-300 dark:text-zinc-700">|</span>
                                    <span>Total: {message.usage.totalTokenCount}</span>
                                </div>
                            )}
                    </div>

                    {/* Actions Row (User) */}
                    {isUser && onEdit && !isStreaming && (
                        <div className="absolute top-1/2 -left-12 -translate-y-1/2 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                             <Tooltip content="Edit Message" side="top">
                                <button 
                                    onClick={() => setIsEditing(true)}
                                    className="p-2 rounded-full text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors"
                                    aria-label="Edit"
                                >
                                    <Pencil size={14} />
                                </button>
                             </Tooltip>
                        </div>
                    )}

                    {/* Actions Row (AI) */}
                    {!isUser && !isError && displayedContent.length > 0 && (
                        <div className="flex items-center gap-1 mt-1 ml-1 opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity duration-200">
                                <Tooltip content="Copy Response" side="top">
                                    <button 
                                        onClick={() => copyToClipboard(message.content)}
                                        className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors"
                                        aria-label="Copy message"
                                    >
                                        {isCopied ? <Check size={14} className="text-green-500" /> : <Copy size={14} />}
                                    </button>
                                </Tooltip>
                                
                                {onRetry && !isStreaming && (
                                    <Tooltip content="Regenerate" side="top">
                                        <button 
                                            onClick={() => onRetry(message.id)}
                                            className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors"
                                            aria-label="Regenerate response"
                                        >
                                            <RefreshCw size={14} />
                                        </button>
                                    </Tooltip>
                                )}
                        </div>
                    )}
               </>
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
        prev.message.attachments?.length === next.message.attachments?.length &&
        prev.message.usage === next.message.usage
    );
}

export default memo(ChatMessage, arePropsEqual);