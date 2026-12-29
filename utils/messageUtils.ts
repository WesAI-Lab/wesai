import { Message, Role } from '../types';

export interface RemoveUserMessageResult {
  nextMessages: Message[];
  removedReply: boolean;
  removedCount: number;
}

/**
 * Removes a user message by ID and, if the immediately following message is a
 * model/assistant reply (not another user prompt), removes that single paired
 * reply as well while keeping earlier and later turns intact.
 */
export function removeUserMessageWithReply(
  messages: Message[],
  messageId: string
): RemoveUserMessageResult {
  const targetIndex = messages.findIndex((m) => m.id === messageId);
  if (targetIndex === -1 || messages[targetIndex].role !== Role.USER) {
    return { nextMessages: messages, removedReply: false, removedCount: 0 };
  }

  const nextMsg = messages[targetIndex + 1];
  const hasPairedReply = Boolean(nextMsg && nextMsg.role === Role.MODEL);
  const removedCount = hasPairedReply ? 2 : 1;
  const nextMessages = [
    ...messages.slice(0, targetIndex),
    ...messages.slice(targetIndex + removedCount),
  ];

  return { nextMessages, removedReply: hasPairedReply, removedCount };
}

/**
 * Returns true if deleting the given user message would also remove its
 * immediately following assistant reply.
 */
export function hasPairedModelReply(messages: Message[], messageId: string): boolean {
  const targetIndex = messages.findIndex((m) => m.id === messageId);
  if (targetIndex === -1 || messages[targetIndex].role !== Role.USER) return false;
  return Boolean(messages[targetIndex + 1] && messages[targetIndex + 1].role === Role.MODEL);
}

/**
 * Removes a single model/assistant message by ID while preserving the user's
 * prompt above it and all subsequent turns in the conversation.
 */
export function removeSingleModelMessage(
  messages: Message[],
  messageId: string
): RemoveUserMessageResult {
  const targetIndex = messages.findIndex((m) => m.id === messageId);
  if (targetIndex === -1 || messages[targetIndex].role !== Role.MODEL) {
    return { nextMessages: messages, removedReply: false, removedCount: 0 };
  }

  const nextMessages = [
    ...messages.slice(0, targetIndex),
    ...messages.slice(targetIndex + 1),
  ];

  return { nextMessages, removedReply: false, removedCount: 1 };
}
