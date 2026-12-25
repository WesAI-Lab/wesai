import React, { useState, useEffect, useRef, useCallback } from 'react';
import { resizeImage } from '../utils/imageUtils';
import { saveCustomInstructionToCloud } from '../services/authService';

interface UseUserSettingsProps {
  onUpdateAvatar: (avatar: string | null) => void;
  isOpen: boolean;
}

export const useUserSettings = ({ onUpdateAvatar, isOpen }: UseUserSettingsProps) => {
  // Custom Instruction State
  const [customInstruction, setCustomInstruction] = useState('');
  const [savedInstruction, setSavedInstruction] = useState('');
  const [isSavingInstruction, setIsSavingInstruction] = useState(false);

  // Avatar Upload State
  const [isAvatarUploading, setIsAvatarUploading] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      const stored = localStorage.getItem('wesai_custom_instruction') || '';
      setCustomInstruction(stored);
      setSavedInstruction(stored);
      setAvatarError(null);
    }
  }, [isOpen]);

  const isInstructionSaved =
    savedInstruction.length > 0 && customInstruction.trim() === savedInstruction;
  const hasUnsavedInstructionChanges = customInstruction.trim() !== savedInstruction;

  // Custom Instruction Handlers
  const handleSaveInstruction = useCallback(async () => {
    const trimmed = customInstruction.trim();
    if (!trimmed) return;
    setIsSavingInstruction(true);
    try {
      localStorage.setItem('wesai_custom_instruction', trimmed);
      setCustomInstruction(trimmed);
      setSavedInstruction(trimmed);
      await saveCustomInstructionToCloud(trimmed);
    } catch (err) {
      console.warn('Failed to sync custom instruction to Firestore:', err);
    } finally {
      setIsSavingInstruction(false);
    }
  }, [customInstruction]);

  const handleClearInstruction = useCallback(async () => {
    setIsSavingInstruction(true);
    try {
      localStorage.removeItem('wesai_custom_instruction');
      setCustomInstruction('');
      setSavedInstruction('');
      await saveCustomInstructionToCloud('');
    } catch (err) {
      console.warn('Failed to clear custom instruction in Firestore:', err);
    } finally {
      setIsSavingInstruction(false);
    }
  }, []);

  // Avatar Handlers
  const handleAvatarSelect = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setAvatarError('Please choose an image file (PNG, JPG, or WebP).');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setAvatarError('Image must be smaller than 5 MB.');
      return;
    }

    setAvatarError(null);
    setIsAvatarUploading(true);
    try {
      const dataUrl = await resizeImage(file, 256, 256, 0.85);
      onUpdateAvatar(dataUrl);
    } catch (err) {
      console.error('Failed to process avatar', err);
      setAvatarError('Could not process that image. Please try another file.');
    } finally {
      setIsAvatarUploading(false);
    }
  }, [onUpdateAvatar]);

  const triggerAvatarUpload = useCallback(() => {
    if (!isAvatarUploading && fileInputRef.current) {
      fileInputRef.current.click();
    }
  }, [isAvatarUploading]);

  return {
    customInstruction,
    setCustomInstruction,
    savedInstruction,
    isInstructionSaved,
    hasUnsavedInstructionChanges,
    isSavingInstruction,
    handleSaveInstruction,
    handleClearInstruction,
    isAvatarUploading,
    avatarError,
    handleAvatarSelect,
    triggerAvatarUpload,
    fileInputRef
  };
};