import React, { memo } from 'react';
import { Copy, Check, RefreshCw, Pencil } from 'lucide-react';
import Tooltip from './Tooltip';
import { useClipboard } from '../hooks/useClipboard';

interface MessageActionsProps {
  content: string;
  isUser: boolean;
  isError: boolean;
  isStreaming: boolean;
  onRetry?: (id: string) => void;
  onEdit?: () => void;
  messageId: string;
}

const MessageActions: React.FC<MessageActionsProps> = ({
  content,
  isUser,
  isError,
  isStreaming,
  onRetry,
  onEdit,
  messageId
}) => {
  const { isCopied, copyToClipboard } = useClipboard();

  // If streaming or error (unless user), generally show nothing or limited options
  if (isStreaming) return null;

  // USER ACTIONS
  if (isUser) {
    if (!onEdit) return null;
    return (
      <div className="absolute top-1/2 -left-12 -translate-y-1/2 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
        <Tooltip content="Edit Message" side="top">
          <button 
            onClick={onEdit}
            className="p-2 rounded-full text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors"
            aria-label="Edit"
          >
            <Pencil size={14} />
          </button>
        </Tooltip>
      </div>
    );
  }

  // MODEL ACTIONS
  if (isError || !content) return null;

  return (
    <div className="flex items-center gap-1 mt-1 ml-1 opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity duration-200">
      <Tooltip content="Copy Response" side="top">
        <button 
          onClick={() => copyToClipboard(content)}
          className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors"
          aria-label="Copy message"
        >
          {isCopied ? <Check size={14} className="text-green-500" /> : <Copy size={14} />}
        </button>
      </Tooltip>
      
      {onRetry && (
        <Tooltip content="Regenerate" side="top">
          <button 
            onClick={() => onRetry(messageId)}
            className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors"
            aria-label="Regenerate response"
          >
            <RefreshCw size={14} />
          </button>
        </Tooltip>
      )}
    </div>
  );
};

export default memo(MessageActions);