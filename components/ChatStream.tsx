import React, { memo } from 'react';
import ChatMessage from './ChatMessage';
import EmptyState from './EmptyState';
import ThinkingIndicator from './ThinkingIndicator';
import { Message, Role, AppMode } from '../types';

interface ChatStreamProps {
    messages: Message[];
    isLoading: boolean;
    error: string | null;
    userName: string;
    userAvatar: string | null;
    currentMode: AppMode;
    onRetry: (id: string) => void;
    onEdit: (id: string, newText: string) => void;
    onPreviewImage: (url: string) => void;
    onAction: (prompt: string) => void;
    scrollRef: React.RefObject<HTMLDivElement>;
    bottomRef: React.RefObject<HTMLDivElement>;
    onScroll: () => void;
}

const ChatStream: React.FC<ChatStreamProps> = ({
    messages,
    isLoading,
    error,
    userName,
    userAvatar,
    currentMode,
    onRetry,
    onEdit,
    onPreviewImage,
    onAction,
    scrollRef,
    bottomRef,
    onScroll
}) => {
    return (
        <div 
            ref={scrollRef}
            onScroll={onScroll}
            className="flex-1 overflow-y-auto custom-scrollbar relative flex flex-col items-center"
        >
            <div className="w-full max-w-3xl flex-1 flex flex-col px-2">
                <div className="h-12" />

                {messages.map((msg, index) => {
                    const isLast = index === messages.length - 1;
                    return (
                        <ChatMessage 
                            key={msg.id} 
                            message={msg} 
                            userName={userName} 
                            userAvatar={userAvatar}
                            onRetry={onRetry}
                            onEdit={onEdit}
                            isStreaming={isLoading && isLast && msg.role === Role.MODEL}
                            onPreviewImage={onPreviewImage}
                        />
                    );
                })}

                {/* Empty State */}
                {!isLoading && messages.length === 1 && currentMode === AppMode.CHAT && (
                    <EmptyState userName={userName} onAction={onAction} />
                )}

                {/* Loader / Thinking Indicator */}
                {isLoading && messages[messages.length-1]?.role === Role.USER && (
                    <div className="py-6 flex justify-center animate-in fade-in duration-300">
                        <ThinkingIndicator />
                    </div>
                )}
                
                {/* Errors */}
                {error && (
                    <div className="mx-4 p-3 bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-300 rounded-lg text-sm text-center my-4 animate-in fade-in slide-in-from-bottom-2">
                        {error}
                    </div>
                )}

                <div ref={bottomRef} className="h-4" />
            </div>
        </div>
    );
};

export default memo(ChatStream);