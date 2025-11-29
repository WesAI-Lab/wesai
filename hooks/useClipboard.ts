import { useState, useCallback } from 'react';

interface UseClipboardOptions {
  timeout?: number;
}

/**
 * A reusable hook for handling clipboard interactions with feedback state.
 * @param options.timeout Duration in ms to show the "Copied!" state (default: 2000ms)
 */
export const useClipboard = ({ timeout = 2000 }: UseClipboardOptions = {}) => {
  const [isCopied, setIsCopied] = useState(false);

  const copyToClipboard = useCallback(async (text: string) => {
    if (!text) return;

    try {
      await navigator.clipboard.writeText(text);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), timeout);
    } catch (err) {
      console.error('Failed to copy to clipboard:', err);
      // Fallback or error notification logic could go here
    }
  }, [timeout]);

  return { isCopied, copyToClipboard };
};