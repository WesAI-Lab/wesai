import React, { useState, useEffect, useRef, useCallback } from 'react';
import { resizeImage } from '../utils/imageUtils';

interface UseUserSettingsProps {
  onUpdateAvatar: (avatar: string | null) => void;
  isOpen: boolean;
}

export const useUserSettings = ({ onUpdateAvatar, isOpen }: UseUserSettingsProps) => {
  // API Key State
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [isKeySaved, setIsKeySaved] = useState(false);

  // Custom Instruction State
  const [customInstruction, setCustomInstruction] = useState('');
  const [isInstructionSaved, setIsInstructionSaved] = useState(false);

  // Avatar Upload State
  const [isAvatarUploading, setIsAvatarUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
        // Load API Key
        const savedKey = localStorage.getItem('wesai_custom_api_key');
        if (savedKey) {
            setApiKeyInput(savedKey);
            setIsKeySaved(true);
        } else {
            setApiKeyInput('');
            setIsKeySaved(false);
        }

        // Load Custom Instructions
        const savedInstruction = localStorage.getItem('wesai_custom_instruction');
        if (savedInstruction) {
            setCustomInstruction(savedInstruction);
            setIsInstructionSaved(true);
        } else {
            setCustomInstruction('');
            setIsInstructionSaved(false);
        }
    }
  }, [isOpen]);

  // API Key Handlers
  const handleSaveKey = useCallback(() => {
    if (!apiKeyInput.trim()) return;
    localStorage.setItem('wesai_custom_api_key', apiKeyInput.trim());
    setIsKeySaved(true);
  }, [apiKeyInput]);

  const handleClearKey = useCallback(() => {
    localStorage.removeItem('wesai_custom_api_key');
    setApiKeyInput('');
    setIsKeySaved(false);
  }, []);

  // Custom Instruction Handlers
  const handleSaveInstruction = useCallback(() => {
    if (!customInstruction.trim()) return;
    localStorage.setItem('wesai_custom_instruction', customInstruction.trim());
    setIsInstructionSaved(true);
  }, [customInstruction]);

  const handleClearInstruction = useCallback(() => {
    localStorage.removeItem('wesai_custom_instruction');
    setCustomInstruction('');
    setIsInstructionSaved(false);
  }, []);

  // Avatar Handlers
  const handleAvatarSelect = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
        setIsAvatarUploading(true);
        try {
            const file = e.target.files[0];
            const dataUrl = await resizeImage(file, 150, 150);
            onUpdateAvatar(dataUrl);
        } catch (err) {
            console.error("Failed to process avatar", err);
        } finally {
            setIsAvatarUploading(false);
        }
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  }, [onUpdateAvatar]);

  const triggerAvatarUpload = useCallback(() => {
    if (!isAvatarUploading && fileInputRef.current) {
      fileInputRef.current.click();
    }
  }, [isAvatarUploading]);

  return {
    apiKeyInput,
    setApiKeyInput,
    isKeySaved,
    setIsKeySaved,
    handleSaveKey,
    handleClearKey,
    customInstruction,
    setCustomInstruction,
    isInstructionSaved,
    setIsInstructionSaved,
    handleSaveInstruction,
    handleClearInstruction,
    isAvatarUploading,
    handleAvatarSelect,
    triggerAvatarUpload,
    fileInputRef
  };
};