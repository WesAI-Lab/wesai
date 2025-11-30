import React, { memo } from 'react';
import ChatStream from './ChatStream';
import InputArea from './InputArea';
import ScrollToBottomButton from './ScrollToBottomButton';
import { Message, AppMode, Attachment } from '../types';

interface ChatInterfaceProps {
    // Stream Props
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
    
    // Scroll Props
    scrollRef: React.RefObject<HTMLDivElement>;
    bottomRef: React.RefObject<HTMLDivElement>;
    onScroll: () => void;
    showScrollButton: boolean;
    onScrollToBottom: () => void;

    // Input Props
    onSend: (text: string, attachments: Attachment[]) => void;
    onStop: () => void;
    onSetMode: (mode: AppMode) => void;
}

const ChatInterface: React.FC<ChatInterfaceProps> = ({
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
    onScroll,
    showScrollButton,
    onScrollToBottom,
    onSend,
    onStop,
    onSetMode
}) => {
    return (
        <>
            {/* Main Chat Stream */}
            <ChatStream 
                messages={messages}
                isLoading={isLoading}
                error={error}
                userName={userName}
                userAvatar={userAvatar}
                currentMode={currentMode}
                onRetry={onRetry}
                onEdit={onEdit}
                onPreviewImage={onPreviewImage}
                onAction={onAction}
                scrollRef={scrollRef}
                bottomRef={bottomRef}
                onScroll={onScroll}
            />

            {/* Scroll to Bottom Button */}
            {showScrollButton && (
                <ScrollToBottomButton onClick={onScrollToBottom} />
            )}

            {/* Input Area */}
            <div className="w-full bg-gradient-to-t from-white dark:from-[#212121] via-white/80 dark:via-[#212121]/80 to-transparent pt-10">
                <InputArea 
                    onSend={onSend} 
                    onStop={onStop}
                    isLoading={isLoading} 
                    mode={currentMode}
                    onSetMode={onSetMode}
                    onPreviewImage={onPreviewImage}
                />
            </div>
        </>
    );
};

export default memo(ChatInterface);