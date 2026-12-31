import React, { useState, useEffect, useRef, useCallback } from 'react';
import { resizeAvatarDataUrl } from '../utils/imageUtils';
import {
  getCachedCustomInstruction,
  persistCustomInstructionCache,
  saveCustomInstructionToCloud,
} from '../services/authService';

interface UseUserSettingsProps {
  userId?: string | null;
  onUpdateAvatar: (avatar: string | null) => void | Promise<void>;
  isOpen: boolean;
}

export const useUserSettings = ({ userId, onUpdateAvatar, isOpen }: UseUserSettingsProps) => {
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
      const stored = getCachedCustomInstruction(userId);
      setCustomInstruction(stored);
      setSavedInstruction(stored);
      setAvatarError(null);
    }
  }, [isOpen, userId]);

  const isInstructionSaved =
    savedInstruction.length > 0 && customInstruction.trim() === savedInstruction;
  const hasUnsavedInstructionChanges = customInstruction.trim() !== savedInstruction;

  // Custom Instruction Handlers
  const handleSaveInstruction = useCallback(async () => {
    const trimmed = customInstruction.trim();
    if (!trimmed) return;
    setIsSavingInstruction(true);
    try {
      persistCustomInstructionCache(trimmed, userId);
      setCustomInstruction(trimmed);
      setSavedInstruction(trimmed);
      await saveCustomInstructionToCloud(trimmed);
    } catch (err) {
      console.warn('Failed to sync custom instruction to Firestore:', err);
    } finally {
      setIsSavingInstruction(false);
    }
  }, [customInstruction, userId]);

  const handleClearInstruction = useCallback(async () => {
    setIsSavingInstruction(true);
    try {
      persistCustomInstructionCache('', userId);
      setCustomInstruction('');
      setSavedInstruction('');
      await saveCustomInstructionToCloud('');
    } catch (err) {
      console.warn('Failed to clear custom instruction in Firestore:', err);
    } finally {
      setIsSavingInstruction(false);
    }
  }, [userId]);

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
      const dataUrl = await resizeAvatarDataUrl(file);
      await onUpdateAvatar(dataUrl);
    } catch (err) {
      console.error('Failed to process or sync avatar', err);
      setAvatarError('Could not save that photo. Please try a smaller PNG, JPG, or WebP.');
    } finally {
      setIsAvatarUploading(false);
    }
  }, [onUpdateAvatar]);

  const handleResetAvatar = useCallback(async () => {
    setAvatarError(null);
    setIsAvatarUploading(true);
    try {
      await onUpdateAvatar(null);
    } catch (err) {
      console.error('Failed to reset avatar', err);
      setAvatarError('Could not reset profile photo right now.');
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
    handleResetAvatar,
    triggerAvatarUpload,
    fileInputRef
  };
};