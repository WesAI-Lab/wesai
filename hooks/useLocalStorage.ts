import { useState, useCallback, useEffect, useRef } from 'react';

/**
 * A robust hook for using LocalStorage with SSR safety and type support.
 * 
 * @param key The key to store data under
 * @param initialValue The initial value to use if no data exists
 * @returns [storedValue, setValue] pair
 */
export function useLocalStorage<T>(key: string, initialValue: T) {
  // State to store our value
  // Pass initial state function to useState so logic is only executed once
  const [storedValue, setStoredValue] = useState<T>(() => {
    if (typeof window === 'undefined') {
      return initialValue;
    }
    try {
      const item = window.localStorage.getItem(key);
      return item ? JSON.parse(item) : initialValue;
    } catch (error) {
      console.warn(`Error reading localStorage key "${key}":`, error);
      return initialValue;
    }
  });
  const storedValueRef = useRef<T>(storedValue);
  storedValueRef.current = storedValue;

  // Return a wrapped version of useState's setter function that ...
  // ... persists the new value to localStorage.
  const setValue = useCallback((value: T | ((val: T) => T)) => {
    try {
      const valueToStore = value instanceof Function ? value(storedValueRef.current) : value;
      storedValueRef.current = valueToStore;
      setStoredValue(valueToStore);

      if (typeof window !== 'undefined') {
        window.localStorage.setItem(key, JSON.stringify(valueToStore));
      }
    } catch (error) {
      console.warn(`Error setting localStorage key "${key}":`, error);
    }
  }, [key]);

  // Sync across tabs
  useEffect(() => {
      const handleStorageChange = (e: StorageEvent) => {
          if (e.key === key && e.newValue) {
              try {
                  setStoredValue(JSON.parse(e.newValue));
              } catch (err) {
                  // ignore parse error
              }
          }
      };

      window.addEventListener('storage', handleStorageChange);
      return () => window.removeEventListener('storage', handleStorageChange);
  }, [key]);

  return [storedValue, setValue] as const;
}