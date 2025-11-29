import { useState, useEffect, useCallback } from 'react';

export const useTheme = () => {
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');

  // Initialize from storage or system preference
  useEffect(() => {
    const savedTheme = localStorage.getItem('wesai_theme') as 'light' | 'dark' | null;
    const systemPrefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const activeTheme = savedTheme || (systemPrefersDark ? 'dark' : 'light');
    setTheme(activeTheme);
  }, []);

  // Sync with DOM and Storage
  useEffect(() => {
    const root = window.document.documentElement;
    const metaThemeColor = document.querySelector('meta[name="theme-color"]');
    
    if (theme === 'dark') {
        root.classList.add('dark');
        metaThemeColor?.setAttribute('content', '#121212');
    } else {
        root.classList.remove('dark');
        metaThemeColor?.setAttribute('content', '#ffffff');
    }
    localStorage.setItem('wesai_theme', theme);
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme(prev => prev === 'dark' ? 'light' : 'dark');
  }, []);

  return { theme, toggleTheme, setTheme };
};