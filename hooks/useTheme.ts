import { useEffect, useCallback } from 'react';
import { useLocalStorage } from './useLocalStorage';

export const useTheme = () => {
  const systemPrefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const [theme, setTheme] = useLocalStorage<'light' | 'dark'>(
    'wesai_theme',
    systemPrefersDark ? 'dark' : 'light',
  );

  // Logic to determine initial system preference if no storage exists
  // The useLocalStorage hook handles the initial read, but we might want to default to system pref
  // if the value is purely the initialValue passed (which is 'dark').
  // However, for simplicity and consistency with previous behavior, 'dark' default is fine.
  
  useEffect(() => {
    // If we want to strictly follow system preference on first load if no key exists,
    // we would check localStorage directly here, but useLocalStorage abstracts that.
    // Instead, we just ensure the DOM class matches the state.
    
    const root = window.document.documentElement;
    const metaThemeColor = document.querySelector('meta[name="theme-color"]');
    
    if (theme === 'dark') {
        root.classList.add('dark');
        metaThemeColor?.setAttribute('content', '#121212');
    } else {
        root.classList.remove('dark');
        metaThemeColor?.setAttribute('content', '#ffffff');
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme(prev => prev === 'dark' ? 'light' : 'dark');
  }, [setTheme]);

  return { theme, toggleTheme, setTheme };
};