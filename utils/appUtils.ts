import { v4 as uuidv4 } from 'uuid';
import { AppMode, Message, Role, MessageType, Attachment } from '../types';

/**
 * Maps the raw string mode stored in the database/session to the strongly typed AppMode enum.
 * Defaults to AppMode.CHAT if the mode is unrecognized or empty.
 */
export const mapSessionModeToAppMode = (modeString: string | undefined | null): AppMode => {
  const modeMap: Record<string, AppMode> = {
    'chat': AppMode.CHAT,
    'image': AppMode.IMAGE,
    'video': AppMode.VIDEO,
    'thinking': AppMode.THINKING,
    'search': AppMode.SEARCH,
    'fast': AppMode.FAST
  };
  
  return modeMap[modeString || ''] || AppMode.CHAT;
};

/**
 * Converts the AppMode enum back to the string identifier used for storage/logic.
 */
export const mapAppModeToSessionMode = (mode: AppMode): string => {
    switch (mode) {
        case AppMode.IMAGE: return 'image';
        case AppMode.VIDEO: return 'video';
        case AppMode.THINKING: return 'thinking';
        case AppMode.SEARCH: return 'search';
        case AppMode.FAST: return 'fast';
        default: return 'chat';
    }
};

/**
 * Factory function to create standard Message objects.
 * Centralizes UUID generation and timestamping.
 */
export const createMessage = (
    role: Role, 
    content: string, 
    type: MessageType = MessageType.TEXT, 
    attachments?: Attachment[],
    id?: string
): Message => {
    return {
        id: id || uuidv4(),
        role,
        content,
        type,
        timestamp: Date.now(),
        attachments
    };
};