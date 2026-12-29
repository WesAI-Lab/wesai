import { useEffect } from 'react';
import { AppMode } from '../types';

interface KeyboardShortcutOptions {
  onNewSession: () => void;
  onToggleSettings: () => void;
  onSetMode: (mode: AppMode) => void;
  onNavigateSession: (direction: 'next' | 'prev') => void;
  onToggleSidebar: () => void;
  onFocusInput: () => void;
  onToggleNinjaGame?: () => void;
}

export const useKeyboardShortcuts = ({
  onNewSession,
  onToggleSettings,
  onSetMode,
  onNavigateSession,
  onToggleSidebar,
  onFocusInput,
  onToggleNinjaGame,
}: KeyboardShortcutOptions) => {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Focus Input: Cmd/Ctrl + K
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onFocusInput();
        return;
      }

      // Settings: Cmd/Ctrl + Shift + S
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 's') {
         e.preventDefault();
         onToggleSettings();
         return;
      }

      // New Session: Cmd/Ctrl + Shift + N
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        onNewSession();
        return;
      }
      
      // Toggle Sidebar: Cmd/Ctrl + \ or /
      if ((e.metaKey || e.ctrlKey) && (e.key === '\\' || e.key === '/')) {
        e.preventDefault();
        onToggleSidebar();
        return;
      }

      // --- Context Sensitive Shortcuts ---
      
      const target = e.target as HTMLElement;
      const isInput = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable;

      // Ignore the following if user is typing
      if (isInput) return;

      // Mode Switching: Alt + [1-6]
      if (e.altKey) {
        switch(e.key) {
            case '1': e.preventDefault(); onSetMode(AppMode.CHAT); break;
            case '2': e.preventDefault(); onSetMode(AppMode.THINKING); break;
            case '3': e.preventDefault(); onSetMode(AppMode.IMAGE); break;
            case '4': e.preventDefault(); onSetMode(AppMode.VIDEO); break;
            case '5': e.preventDefault(); onSetMode(AppMode.SEARCH); break;
            case '6': e.preventDefault(); onSetMode(AppMode.FAST); break;
        }
      }

      // Session Navigation: Alt + Up/Down
      if (e.altKey) {
        if (e.key === 'ArrowUp') {
            e.preventDefault();
            onNavigateSession('prev');
        } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            onNavigateSession('next');
        } else if (onToggleNinjaGame && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.code === 'KeyG') {
            e.preventDefault();
            onToggleNinjaGame();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onNewSession, onToggleSettings, onSetMode, onNavigateSession, onToggleSidebar, onFocusInput, onToggleNinjaGame]);
};