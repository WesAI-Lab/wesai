import { useState, useCallback } from 'react';

interface UseMessageItemProps {
  id: string;
  initialContent: string;
  onEdit?: (id: string, newText: string) => void;
}

export const useMessageItem = ({ id, initialContent, onEdit }: UseMessageItemProps) => {
  const [isEditing, setIsEditing] = useState(false);

  const handleStartEdit = useCallback(() => {
    setIsEditing(true);
  }, []);

  const handleCancelEdit = useCallback(() => {
    setIsEditing(false);
  }, []);

  const handleSaveEdit = useCallback((newText: string) => {
    if (newText.trim() !== initialContent) {
      onEdit?.(id, newText);
    }
    setIsEditing(false);
  }, [id, initialContent, onEdit]);

  return {
    isEditing,
    handleStartEdit,
    handleCancelEdit,
    handleSaveEdit
  };
};
