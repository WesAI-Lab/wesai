import React, { memo, useState, useMemo } from 'react';
import { Message, Role, MessageType, GroundingSource } from '../types';
import clsx from 'clsx';
import AttachmentGrid from './AttachmentGrid';
import MemoizedMarkdown from './MemoizedMarkdown';
import ThinkingIndicator from './ThinkingIndicator';
import { useTypewriter } from '../hooks/useTypewriter';
import EditMessageForm from './EditMessageForm';
import GenerationErrorCard from './GenerationErrorCard';
import MessageActions from './MessageActions';
import WesAIIcon from './WesAIIcon';
import GroundingSources from './GroundingSources';

interface ChatMessageProps {
  message: Message;
  userName?: string;
  userAvatar?: string | null;
  onRetry?: (id: string) => void;
  onEdit?: (id: string, newText: string) => void;
  isStreaming?: boolean;
  onPreviewImage: (url: string) => void;
}

// --- Sub-Component for Content Rendering ---
const MessageContent: React.FC<{
    isImage: boolean;
    content: string;
    displayedContent: string;
    isStreaming: boolean;
    groundingMetadata?: GroundingSource[];
    onPreviewImage: (url: string) => void;
}> = ({ isImage, content, displayedContent, isStreaming, groundingMetadata, onPreviewImage }) => {
    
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

const ChatMessage: React.FC<ChatMessageProps> = ({ 
    message, 
    userName = 'User', 
    userAvatar, 
    onRetry, 
    onEdit, 
    isStreaming = false,
    onPreviewImage
}) => {
  const isUser = message.role === Role.USER;
  const isError = message.type === MessageType.ERROR;
  const isImage = message.type === MessageType.IMAGE;
  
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
      return <GenerationErrorCard message={message} onRetry={onRetry} />;
  }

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
        <div className={`relative max-w-[88%] ${isUser ? 'order-1 w-full flex justify-end' : 'order-2 w-full'} group layer-optimize`}>
           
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
                        "relative transition-all duration-200 will-change-transform",
                        isUser 
                        ? "bg-gradient-to-br from-zinc-100 to-zinc-50 dark:from-[#2a2a2a] dark:to-[#1a1a1a] px-5 py-3.5 rounded-2xl rounded-tr-sm text-zinc-800 dark:text-zinc-100 shadow-sm border border-zinc-200/50 dark:border-white/5 ring-1 ring-inset ring-white/50 dark:ring-white/5 text-left min-w-0" 
                        : "w-full text-zinc-800 dark:text-zinc-100 pl-1 py-1"
                    )}>
                            <MessageContent 
                                isImage={isImage}
                                content={message.content}
                                displayedContent={displayedContent}
                                isStreaming={isStreaming}
                                groundingMetadata={message.groundingMetadata}
                                onPreviewImage={onPreviewImage}
                            />

                            {/* Attachments */}
                            <AttachmentGrid 
                                attachments={message.attachments || []} 
                                onPreview={onPreviewImage} 
                            />
                    </div>

                    {/* Extracted Actions Component */}
                    <MessageActions 
                        content={message.content}
                        isUser={isUser}
                        isError={isError}
                        isStreaming={isStreaming}
                        messageId={message.id}
                        onRetry={onRetry}
                        onEdit={() => setIsEditing(true)}
                    />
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
        prev.message.groundingMetadata?.length === next.message.groundingMetadata?.length &&
        prev.onPreviewImage === next.onPreviewImage
    );
}

export default memo(ChatMessage, arePropsEqual);