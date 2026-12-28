import React, { memo, useState, useCallback } from 'react';
import ChatStream from './ChatStream';
import EmptyState from './EmptyState';
import InputArea from './InputArea';
import MemorySuggestionBar from './MemorySuggestionBar';
import ScrollToBottomButton from './ScrollToBottomButton';
import Tooltip from './Tooltip';
import { RotateCcw } from 'lucide-react';
import { Message, AppMode, Attachment, Skill } from '../types';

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

  // Post-chat Memory Suggestions
  memorySuggestions?: string[];
  onSaveMemorySuggestion?: (index: number) => void;
  onSaveAllMemorySuggestions?: () => void;
  onDismissMemorySuggestion?: (index: number) => void;
  onDismissAllMemorySuggestions?: () => void;

  // Built-in Template Library & Decisions Evaluator
  onOpenTemplates?: () => void;
  onOpenDecisions?: () => void;
  onOpenSkills?: () => void;

  // WesAI Skills
  customSkills?: Skill[];
  defaultSkillId?: string | null;
  activeSkillId?: string | null;
  isLoadingSkills?: boolean;
  onSelectSessionSkill?: (skillId: string | null) => Promise<void>;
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
  onClearThread,
  memorySuggestions = [],
  onSaveMemorySuggestion,
  onSaveAllMemorySuggestions,
  onDismissMemorySuggestion,
  onDismissAllMemorySuggestions,
  onOpenTemplates,
  onOpenDecisions,
  onOpenSkills,
  customSkills,
  defaultSkillId,
  activeSkillId,
  isLoadingSkills,
  onSelectSessionSkill,
}) => {
  const [prefill, setPrefill] = useState<{ text: string; seq: number } | null>(null);
  const handlePrefill = useCallback((text: string) => {
    setPrefill((prev) => ({ text, seq: (prev?.seq ?? 0) + 1 }));
  }, []);

  const isEmptyState = !isLoading && messages.length <= 1 && currentMode !== AppMode.LIVE;

  return (
    <>
      <h1 className="sr-only">WesAI Chat</h1>
      {/* Header / Thread Actions */}
      <div className="absolute top-4 right-4 z-20 flex items-center gap-2">
        {messages.length > 1 && !isLoading && onClearThread && (
          <Tooltip content="Reset Thread Context" side="left">
            <button
              onClick={onClearThread}
              aria-label="Reset thread context"
              className="p-2 rounded-lg bg-white/50 dark:bg-zinc-800/50 backdrop-blur-md border border-zinc-200 dark:border-white/5 text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 transition-all shadow-sm"
            >
              <RotateCcw size={16} />
            </button>
          </Tooltip>
        )}
      </div>

      {isEmptyState ? (
        <EmptyState
          mode={currentMode}
          isLoading={isLoading}
          onSend={onSend}
          onStop={onStop}
          onSetMode={onSetMode}
          onPreviewImage={onPreviewImage}
          onPrefill={handlePrefill}
          prefill={prefill}
          onOpenTemplates={onOpenTemplates}
          onOpenDecisions={onOpenDecisions}
          onOpenSkills={onOpenSkills}
          customSkills={customSkills}
          defaultSkillId={defaultSkillId}
          activeSkillId={activeSkillId}
          isLoadingSkills={isLoadingSkills}
          onSelectSkill={onSelectSessionSkill}
          onClearThread={onClearThread}
        />
      ) : (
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
          {showScrollButton && <ScrollToBottomButton onClick={onScrollToBottom} />}

          {/* Input Area */}
          <div className="w-full bg-gradient-to-t from-[#f3f4f7] dark:from-[#020202] via-[#f3f4f7]/85 dark:via-[#020202]/85 to-transparent pt-6">
            {memorySuggestions.length > 0 &&
              onSaveMemorySuggestion &&
              onSaveAllMemorySuggestions &&
              onDismissMemorySuggestion &&
              onDismissAllMemorySuggestions && (
                <MemorySuggestionBar
                  suggestions={memorySuggestions}
                  onSave={onSaveMemorySuggestion}
                  onSaveAll={onSaveAllMemorySuggestions}
                  onDismissItem={onDismissMemorySuggestion}
                  onDismissAll={onDismissAllMemorySuggestions}
                />
              )}
            <InputArea
              onSend={onSend}
              onStop={onStop}
              isLoading={isLoading}
              mode={currentMode}
              onSetMode={onSetMode}
              onPreviewImage={onPreviewImage}
              prefill={prefill}
              onOpenTemplates={onOpenTemplates}
              onOpenDecisions={onOpenDecisions}
              onOpenSkills={onOpenSkills}
              customSkills={customSkills}
              defaultSkillId={defaultSkillId}
              activeSkillId={activeSkillId}
              isLoadingSkills={isLoadingSkills}
              onSelectSkill={onSelectSessionSkill}
              onClearThread={onClearThread}
            />
          </div>
        </>
      )}
    </>
  );
};

export default memo(ChatInterface);
