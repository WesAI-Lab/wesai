import { useState, useCallback } from 'react';
import { useClipboard } from './useClipboard';
import { getFileExtensionForLanguage } from '../utils/fileUtils';

interface UseCodeBlockProps {
  code: string;
  language: string;
  fileName: string | null;
}

export const useCodeBlock = ({ code, language, fileName }: UseCodeBlockProps) => {
  const { isCopied, copyToClipboard } = useClipboard();
  const [isWrapped, setIsWrapped] = useState(false);
  const [viewMode, setViewMode] = useState<'code' | 'preview'>('code');

  const handleCopy = useCallback(() => {
    copyToClipboard(code);
  }, [code, copyToClipboard]);

  const handleDownload = useCallback(() => {
    try {
      const blob = new Blob([code], { type: 'text/plain' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');

      // Use utility for extension mapping
      const fileExt = getFileExtensionForLanguage(language);
      const downloadName = fileName || `wesai_snippet_${Date.now()}.${fileExt}`;

      a.href = url;
      a.download = downloadName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Failed to download snippet:', err);
    }
  }, [code, language, fileName]);

  const toggleWrap = useCallback(() => {
    setIsWrapped((prev) => !prev);
  }, []);

  return {
    isWrapped,
    viewMode,
    isCopied,
    setViewMode,
    toggleWrap,
    handleCopy,
    handleDownload
  };
};
