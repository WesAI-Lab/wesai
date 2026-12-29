import React, { memo, useCallback } from 'react';
import { Copy, Check, RefreshCw, Pencil, PanelRightOpen, Trash2 } from 'lucide-react';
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
  onDelete?: (id: string) => void;
  messageId: string;
}

const MessageActions: React.FC<MessageActionsProps> = ({
  content,
  isUser,
  isError,
  isStreaming,
  onRetry,
  onEdit,
  onDelete,
  messageId
}) => {
  const { isCopied, copyToClipboard } = useClipboard();
  const { openArtifact } = useArtifact();

  const handleOpenAsArtifact = useCallback(() => {
    const headingMatch = content.match(/^#{1,3}\s+(.+)$/m);
    const title = headingMatch
      ? headingMatch[1].replace(/[*_`]/g, '').trim().slice(0, 64)
      : isUser ? 'User Message' : 'Response Document';

    const isCode = content.includes('```') || content.includes('function ') || content.includes('const ') || content.includes('import ') || content.includes('class ');
    const kind = isCode ? 'code' : 'markdown';
    const langMatch = content.match(/```([a-z0-9_-]+)/i);
    const language = langMatch ? langMatch[1] : (isCode ? 'typescript' : 'markdown');

    openArtifact({
      id: `${isUser ? 'user-msg' : 'md-msg'}:${messageId}`,
      title: title || (isUser ? 'User Message' : 'Response Document'),
      language,
      kind,
      content,
      initialView: isCode ? 'code' : 'preview',
      messageId,
    });
  }, [content, messageId, openArtifact, isUser]);

  // If streaming, keep action strip hidden until generation finishes
  if (isStreaming) return null;

  // USER ACTIONS: right-aligned strip below bubble matching model action style
  if (isUser) {
    if (!content && !onEdit && !onDelete) return null;
    return (
      <HoverActionGroup reveal="hover" className="gap-1 mt-1 mr-0.5 justify-end">
        {content && (
          <HoverIconButton
            size="sm"
            tone="neutral"
            tooltip={isCopied ? 'Copied' : 'Copy prompt'}
            tooltipSide="top"
            onClick={() => copyToClipboard(content)}
            aria-label="Copy message"
          >
            {isCopied ? <Check size={14} className="text-emerald-500" aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
          </HoverIconButton>
        )}

        {content && (
          <HoverIconButton
            size="sm"
            tone="neutral"
            tooltip="Open as Artifact"
            tooltipSide="top"
            onClick={handleOpenAsArtifact}
            aria-label="Open prompt in side panel"
          >
            <PanelRightOpen size={14} aria-hidden="true" />
          </HoverIconButton>
        )}

        {onEdit && (
          <HoverIconButton
            size="sm"
            tone="neutral"
            tooltip="Edit message"
            tooltipSide="top"
            onClick={onEdit}
            aria-label="Edit message"
          >
            <Pencil size={14} aria-hidden="true" />
          </HoverIconButton>
        )}

        {onDelete && (
          <HoverIconButton
            size="sm"
            tone="danger"
            tooltip="Delete message"
            tooltipSide="top"
            onClick={() => onDelete(messageId)}
            aria-label="Delete message"
          >
            <Trash2 size={14} aria-hidden="true" />
          </HoverIconButton>
        )}
      </HoverActionGroup>
    );
  }

  // MODEL ACTIONS
  if (isError || !content) {
    if (!onDelete) return null;
    return (
      <HoverActionGroup reveal="hover" className="gap-1 mt-1 ml-1">
        <HoverIconButton
          size="sm"
          tone="danger"
          tooltip="Delete response"
          tooltipSide="top"
          onClick={() => onDelete(messageId)}
          aria-label="Delete AI response"
        >
          <Trash2 size={14} aria-hidden="true" />
        </HoverIconButton>
      </HoverActionGroup>
    );
  }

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
        {isCopied ? <Check size={14} className="text-emerald-500" aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
      </HoverIconButton>

      <HoverIconButton
        size="sm"
        tone="neutral"
        tooltip="Open as Artifact"
        tooltipSide="top"
        onClick={handleOpenAsArtifact}
        aria-label="Open response in side panel"
      >
        <PanelRightOpen size={14} aria-hidden="true" />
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
          <RefreshCw size={14} aria-hidden="true" />
        </HoverIconButton>
      )}

      {onDelete && (
        <HoverIconButton
          size="sm"
          tone="danger"
          tooltip="Delete response"
          tooltipSide="top"
          onClick={() => onDelete(messageId)}
          aria-label="Delete AI response"
        >
          <Trash2 size={14} aria-hidden="true" />
        </HoverIconButton>
      )}
    </HoverActionGroup>
  );
};

export default memo(MessageActions);