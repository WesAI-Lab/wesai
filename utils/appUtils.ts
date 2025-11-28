import { AppMode } from '../types';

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