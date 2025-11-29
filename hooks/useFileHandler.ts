import React, { useState, useRef, useCallback } from 'react';
import { Attachment } from '../types';
import { processFileAttachments } from '../utils/fileUtils';
import { MAX_VIDEO_SIZE_BYTES } from '../constants';

export const useFileHandler = (initialAttachments: Attachment[] = []) => {
    const [attachments, setAttachments] = useState<Attachment[]>(initialAttachments);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    const handleFiles = useCallback(async (files: File[]) => {
        setErrorMsg(null);
        
        const { attachments: newAttachments, error } = await processFileAttachments(files, MAX_VIDEO_SIZE_BYTES);
        
        if (error) {
            setErrorMsg(error);
            return;
        }

        setAttachments(prev => [...prev, ...newAttachments]);
    }, []);

    const handleFileChange = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
        if (!e.target.files || e.target.files.length === 0) return;
        const files = Array.from(e.target.files) as File[];
        await handleFiles(files);
        if (fileInputRef.current) fileInputRef.current.value = '';
    }, [handleFiles]);

    const handleRemoveAttachment = useCallback((idx: number) => {
        setAttachments(prev => prev.filter((_, i) => i !== idx));
    }, []);

    const clearAttachments = useCallback(() => {
        setAttachments([]);
        setErrorMsg(null);
    }, []);

    const triggerFileUpload = useCallback(() => {
        fileInputRef.current?.click();
    }, []);

    return {
        attachments,
        errorMsg,
        setErrorMsg,
        fileInputRef,
        handleFiles,
        handleFileChange,
        handleRemoveAttachment,
        clearAttachments,
        triggerFileUpload
    };
};