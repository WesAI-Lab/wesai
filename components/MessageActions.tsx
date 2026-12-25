import React, { memo, useCallback } from 'react';
import { Copy, Check, RefreshCw, Pencil, PanelRightOpen } from 'lucide-react';
import { HoverActionGroup, HoverIconButton } from './HoverActions';
import { useClipboard } from '../hooks/useClipboard';
import { useArtifact } from '../contexts/ArtifactContext';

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
  const { openArtifact } = useArtifact();

  const handleOpenAsDoc = useCallback(() => {
    const headingMatch = content.match(/^#{1,3}\s+(.+)$/m);
    const title = headingMatch
      ? headingMatch[1].replace(/[*_`]/g, '').trim().slice(0, 64)
      : 'Response Document';

    openArtifact({
      id: `md-msg:${messageId}`,
      title: title || 'Response Document',
      language: 'markdown',
      kind: 'markdown',
      content,
      initialView: 'preview',
    });
  }, [content, messageId, openArtifact]);

  // If streaming or error (unless user), generally show nothing or limited options
  if (isStreaming) return null;

  // USER ACTIONS
  if (isUser) {
    if (!onEdit) return null;
    return (
      <div className="absolute top-1/2 -left-12 -translate-y-1/2 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-150">
        <HoverIconButton
          size="md"
          tone="neutral"
          tooltip="Edit Message"
          tooltipSide="top"
          onClick={onEdit}
          aria-label="Edit"
          className="rounded-full"
        >
          <Pencil size={14} />
        </HoverIconButton>
      </div>
    );
  }

  // MODEL ACTIONS
  if (isError || !content) return null;

  return (
    <HoverActionGroup reveal="hover" className="gap-1 mt-1 ml-1">
      <HoverIconButton
        size="sm"
        tone="neutral"
        tooltip={isCopied ? 'Copied' : 'Copy Response'}
        tooltipSide="top"
        onClick={() => copyToClipboard(content)}
        aria-label="Copy message"
      >
        {isCopied ? <Check size={14} className="text-emerald-500" /> : <Copy size={14} />}
      </HoverIconButton>

      <HoverIconButton
        size="sm"
        tone="neutral"
        tooltip="Open as Doc / PDF"
        tooltipSide="top"
        onClick={handleOpenAsDoc}
        aria-label="Open response in side panel"
      >
        <PanelRightOpen size={14} />
      </HoverIconButton>

      {onRetry && (
        <HoverIconButton
          size="sm"
          tone="neutral"
          tooltip="Regenerate"
          tooltipSide="top"
          onClick={() => onRetry(messageId)}
          aria-label="Regenerate response"
        >
          <RefreshCw size={14} />
        </HoverIconButton>
      )}
    </HoverActionGroup>
  );
};

export default memo(MessageActions);