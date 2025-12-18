
import React, { memo } from 'react';
import ChatStream from './ChatStream';
import InputArea from './InputArea';
import ScrollToBottomButton from './ScrollToBottomButton';
import Tooltip from './Tooltip';
import { RotateCcw } from 'lucide-react';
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
    
    // Management
    onClearThread?: () => void;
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
    onSetMode,
    onClearThread
}) => {
    return (
        <>
            {/* Header / Thread Actions */}
            <div className="absolute top-4 right-4 z-20 flex items-center gap-2">
                {messages.length > 1 && !isLoading && onClearThread && (
                    <Tooltip content="Reset Thread Context" side="left">
                        <button 
                            onClick={onClearThread}
                            className="p-2 rounded-lg bg-white/50 dark:bg-zinc-800/50 backdrop-blur-md border border-zinc-200 dark:border-white/5 text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 transition-all shadow-sm"
                        >
                            <RotateCcw size={16} />
                        </button>
                    </Tooltip>
                )}
            </div>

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
