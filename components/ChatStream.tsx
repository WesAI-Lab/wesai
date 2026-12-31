import React, { memo } from 'react';
import ChatMessage from './ChatMessage';
import ThinkingIndicator from './ThinkingIndicator';
import { Message, Role, AppMode } from '../types';
import type { AutoPickedSkillMeta } from '../hooks/useChatHandler';
import type { StreamFallbackNotice } from '../services/geminiService';
import { useWorkspaceLayout } from '../contexts/WorkspaceLayoutContext';
import { useIsCompactNav, useIsMobile, useIsShortViewport } from '../hooks/useIsMobile';
import clsx from 'clsx';

interface ChatStreamProps {
    sessionId?: string;
    messages: Message[];
    isLoading: boolean;
    isRoutingSkill?: boolean;
    error: string | null;
    userName: string;
    userAvatar: string | null;
    currentMode: AppMode;
    onRetry: (id: string) => void;
    onEdit: (id: string, newText: string) => void;
    onDelete?: (id: string) => void;
    onPreviewImage: (url: string) => void;
    onAction: (prompt: string) => void;
    scrollRef: React.RefObject<HTMLDivElement | null>;
    bottomRef: React.RefObject<HTMLDivElement | null>;
    onScroll: () => void;
    autoPickedSkillsByMsgId?: Record<string, AutoPickedSkillMeta>;
    fallbackNoticesByMsgId?: Record<string, StreamFallbackNotice>;
    activeSkillId?: string | null;
    onLockAutoSkill?: (skillId: string) => void;
    onOpenNinjaGame?: () => void;
}

const ChatStream: React.FC<ChatStreamProps> = ({
    sessionId,
    messages,
    isLoading,
    isRoutingSkill = false,
    error,
    userName,
    userAvatar,
    currentMode,
    onRetry,
    onEdit,
    onDelete,
    onPreviewImage,
    onAction,
    scrollRef,
    bottomRef,
    onScroll,
    autoPickedSkillsByMsgId = {},
    fallbackNoticesByMsgId = {},
    activeSkillId = null,
    onLockAutoSkill,
    onOpenNinjaGame,
}) => {
    const { isCompact } = useWorkspaceLayout();
    const isMobile = useIsMobile();
    const isCompactNav = useIsCompactNav();
    const isShortViewport = useIsShortViewport();
    const isAwaitingFirstToken = isLoading && messages[messages.length - 1]?.role === Role.USER;

    return (
        <div 
            ref={scrollRef}
            onScroll={onScroll}
            className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden custom-scrollbar relative flex flex-col items-center"
        >
            <div className="w-full max-w-3xl min-w-0 flex-1 flex flex-col px-1 sm:px-2">
                <div
                    className={clsx(
                        'shrink-0',
                        isMobile
                            ? 'h-[calc(3.5rem+env(safe-area-inset-top))]'
                            : isCompactNav
                              ? 'h-[calc(4rem+env(safe-area-inset-top))]'
                              : isCompact
                                ? 'h-12'
                                : isShortViewport
                                  ? 'h-11'
                                  : 'h-14'
                    )}
                />

                {messages.map((msg, index) => {
                    const isLast = index === messages.length - 1;
                    return (
                        <ChatMessage 
                            key={msg.id} 
                            message={msg} 
                            sessionId={sessionId}
                            userName={userName} 
                            userAvatar={userAvatar}
                            onRetry={onRetry}
                            onEdit={onEdit}
                            onDelete={onDelete}
                            isStreaming={isLoading && isLast && msg.role === Role.MODEL}
                            onPreviewImage={onPreviewImage}
                            autoPickedSkillInfo={autoPickedSkillsByMsgId[msg.id] ?? null}
                            fallbackNotice={fallbackNoticesByMsgId[msg.id] ?? null}
                            activeSkillId={activeSkillId}
                            onLockAutoSkill={onLockAutoSkill}
                            onOpenNinjaGame={onOpenNinjaGame}
                        />
                    );
                })}

                {/* Loader / Thinking Indicator */}
                {isAwaitingFirstToken && (
                    <div className="py-6 flex justify-center animate-in fade-in duration-300">
                        <ThinkingIndicator
                            statusText={isRoutingSkill ? 'Choosing best skill...' : undefined}
                            onOpenGame={onOpenNinjaGame}
                        />
                    </div>
                )}
                
                {/* Errors */}
                {error && (
                    <div role="alert" className="mx-4 p-3 bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-300 rounded-lg text-sm text-center my-4 animate-in fade-in slide-in-from-bottom-2">
                        {error}
                    </div>
                )}

                <div ref={bottomRef} className="h-4" />
                <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
                    {isRoutingSkill ? 'Choosing best skill' : isLoading ? 'Generating response' : ''}
                </div>
            </div>
        </div>
    );
};

export default memo(ChatStream);