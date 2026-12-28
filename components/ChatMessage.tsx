import React, { memo, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { Message, Role, MessageType } from '../types';
import clsx from 'clsx';
import AttachmentGrid from './AttachmentGrid';
import { useTypewriter } from '../hooks/useTypewriter';
import EditMessageForm from './EditMessageForm';
import GenerationErrorCard from './GenerationErrorCard';
import MessageActions from './MessageActions';
import WesAIIcon from './WesAIIcon';
import MessageContent from './MessageContent';
import { useMessageItem } from '../hooks/useMessageItem';
import { formatTextStats, shouldCollapseUserMessage } from '../utils/pastedTextUtils';

interface ChatMessageProps {
  message: Message;
  userName?: string;
  userAvatar?: string | null;
  onRetry?: (id: string) => void;
  onEdit?: (id: string, newText: string) => void;
  isStreaming?: boolean;
  onPreviewImage: (url: string) => void;
}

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
  
  // Lifted editing logic to hook
  const { 
      isEditing, 
      handleStartEdit, 
      handleCancelEdit, 
      handleSaveEdit 
  } = useMessageItem({ 
      id: message.id, 
      initialContent: message.content, 
      onEdit 
  });

  // Format Timestamp
  const formattedTime = useMemo(() => {
      return new Date(message.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }, [message.timestamp]);

  // --- Smooth Streaming Logic (Typewriter Effect) ---
  const displayedContent = useTypewriter(message.content, isStreaming);

  const isCollapsibleUserMessage = isUser && !isImage && shouldCollapseUserMessage(message.content);
  const [isExpanded, setIsExpanded] = useState(false);
  const textStats = useMemo(
      () => (isCollapsibleUserMessage ? formatTextStats(message.content) : ''),
      [isCollapsibleUserMessage, message.content]
  );

  if (isError) {
      return <GenerationErrorCard message={message} onRetry={onRetry} />;
  }

  return (
    <div className={`w-full text-[15px] overflow-x-hidden animate-in fade-in slide-in-from-bottom-2 duration-300 ${isUser ? 'py-4 sm:py-6' : 'py-2'}`}>
      <div className={`max-w-3xl mx-auto flex min-w-0 ${isUser ? 'justify-end' : 'gap-2.5 sm:gap-5'} px-3 sm:px-4`}>
        
        {/* Avatar Area (Only for AI) */}
        {!isUser && (
            <div className="flex-shrink-0 flex flex-col relative items-end pt-0.5">
               <WesAIIcon />
            </div>
        )}

        {/* Content Area */}
        <div className={`relative min-w-0 ${isUser ? 'order-1 max-w-[88%] sm:max-w-[82%] flex justify-end' : 'order-2 flex-1'} group layer-optimize`}>
           
           {/* Message Metadata (Timestamp) */}
           <div className={clsx(
               "absolute -top-5 text-[10px] text-zinc-400 dark:text-zinc-500 opacity-0 group-hover:opacity-100 transition-opacity duration-200 select-none tabular-nums",
               isUser ? "right-1" : "left-1"
           )}>
               {formattedTime}
           </div>

           {isEditing ? (
               <div className="w-full max-w-2xl">
                    <EditMessageForm 
                        initialContent={message.content} 
                        onSave={handleSaveEdit}
                        onCancel={handleCancelEdit}
                    />
               </div>
           ) : (
               <>
                    {/* Message Bubble container */}
                    <div className={clsx(
                        "relative transition-all duration-200 will-change-transform break-words",
                        isUser 
                        ? "bg-gradient-to-br from-zinc-100 to-zinc-50 dark:from-[#2a2a2a] dark:to-[#1a1a1a] px-4 py-3 sm:px-5 sm:py-3.5 rounded-2xl rounded-tr-sm text-zinc-800 dark:text-zinc-100 shadow-sm border border-zinc-200/50 dark:border-white/5 ring-1 ring-inset ring-white/50 dark:ring-white/5 text-left min-w-0 max-w-full" 
                        : "w-full text-zinc-800 dark:text-zinc-100 pl-1 py-1 min-w-0"
                    )}>
                            <div className={clsx(isCollapsibleUserMessage && !isExpanded && "relative max-h-[210px] overflow-hidden")}>
                                <MessageContent 
                                    isImage={isImage}
                                    content={message.content}
                                    displayedContent={displayedContent}
                                    isStreaming={isStreaming}
                                    groundingMetadata={message.groundingMetadata}
                                    onPreviewImage={onPreviewImage}
                                />
                                {isCollapsibleUserMessage && !isExpanded && (
                                    <div
                                        aria-hidden="true"
                                        className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-zinc-50 dark:from-[#1b1b1c] via-zinc-50/85 dark:via-[#1b1b1c]/85 to-transparent"
                                    />
                                )}
                            </div>

                            {/* Attachments */}
                            <AttachmentGrid 
                                attachments={message.attachments || []} 
                                onPreview={onPreviewImage} 
                            />

                            {isCollapsibleUserMessage && (
                                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 mt-2 border-t border-zinc-200/70 dark:border-white/10">
                                    <span className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                                        {textStats}
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => setIsExpanded((prev) => !prev)}
                                        aria-expanded={isExpanded}
                                        className="min-h-[44px] lg:min-h-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors shrink-0"
                                    >
                                        <span>{isExpanded ? 'Show less' : 'Show more'}</span>
                                        {isExpanded ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
                                    </button>
                                </div>
                            )}
                    </div>

                    {/* Extracted Actions Component */}
                    <MessageActions 
                        content={message.content}
                        isUser={isUser}
                        isError={isError}
                        isStreaming={isStreaming}
                        messageId={message.id}
                        onRetry={onRetry}
                        onEdit={handleStartEdit}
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
