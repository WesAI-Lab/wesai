import React, { useState, useEffect, useRef, useCallback } from 'react';
import { resizeImage } from '../utils/imageUtils';

interface UseUserSettingsProps {
  onUpdateAvatar: (avatar: string | null) => void;
  isOpen: boolean;
}

export const useUserSettings = ({ onUpdateAvatar, isOpen }: UseUserSettingsProps) => {
  // Protocol State
  const [isProtocolActive, setIsProtocolActive] = useState(false);
  const [isCheckingProtocol, setIsCheckingProtocol] = useState(false);
  const [isAIStudioAvailable, setIsAIStudioAvailable] = useState(false);

  // Custom Instruction State
  const [customInstruction, setCustomInstruction] = useState('');
  const [isInstructionSaved, setIsInstructionSaved] = useState(false);

  // Avatar Upload State
  const [isAvatarUploading, setIsAvatarUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setIsAIStudioAvailable(!!(window as any).aistudio);
  }, []);

  const checkProtocolStatus = useCallback(async () => {
    // Use type casting on the window object to access the environment-provided aistudio protocol safely
    const aistudio = (window as any).aistudio;
    if (aistudio) {
      setIsCheckingProtocol(true);
      try {
        const hasKey = await aistudio.hasSelectedApiKey();
        setIsProtocolActive(hasKey);
      } catch (err) {
        console.error("Protocol check failed:", err);
      }
      setIsCheckingProtocol(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
        checkProtocolStatus();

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
  }, [isOpen, checkProtocolStatus]);

  // Protocol Handlers
  const handleConnectProtocol = useCallback(async () => {
    // Use type casting on the window object to access the environment-provided aistudio protocol safely
    const aistudio = (window as any).aistudio;
    if (aistudio) {
      try {
        await aistudio.openSelectKey();
        // Assume success as per instructions to avoid race conditions
        setIsProtocolActive(true);
      } catch (err) {
        console.error("Protocol connection failed:", err);
      }
    }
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
    isProtocolActive,
    isCheckingProtocol,
    isAIStudioAvailable,
    handleConnectProtocol,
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