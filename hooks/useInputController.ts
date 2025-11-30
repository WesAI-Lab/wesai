import { useState, useRef, useCallback, KeyboardEvent } from 'react';
import { useFileHandler } from './useFileHandler';
import { useDragDrop } from './useDragDrop';
import { useTextareaAutoHeight } from './useTextareaAutoHeight';
import { Attachment, AppMode } from '../types';

interface UseInputControllerProps {
    onSend: (text: string, attachments: Attachment[]) => void;
    onStop?: () => void;
    isLoading: boolean;
    mode: AppMode;
    onSetMode: (mode: AppMode) => void;
}

/**
 * Controller hook for the InputArea component.
 * Encapsulates state management, file handling, drag-and-drop, and event handlers.
 */
export const useInputController = ({
    onSend,
    onStop,
    isLoading,
    mode,
    onSetMode
}: UseInputControllerProps) => {
    const [text, setText] = useState('');
    const [isMenuOpen, setIsMenuOpen] = useState(false);
    const [isFocused, setIsFocused] = useState(false);

    // File Handling
    const {
        attachments,
        errorMsg,
        setErrorMsg,
        fileInputRef,
        handleFiles,
        handleFileChange,
        handleRemoveAttachment,
        clearAttachments,
        triggerFileUpload
    } = useFileHandler();

    // Drag & Drop
    const { isDragging, dragHandlers } = useDragDrop({
        onFilesDropped: handleFiles
    });

    // Textarea Auto-Height
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    useTextareaAutoHeight(textareaRef, text);

    // Actions
    const handleSend = useCallback(() => {
        if ((!text.trim() && attachments.length === 0) || isLoading) return;
        onSend(text, attachments);
        setText('');
        clearAttachments();
    }, [text, attachments, isLoading, onSend, clearAttachments]);

    const handleStop = useCallback(() => {
        if (onStop) onStop();
    }, [onStop]);

    const handleClearText = useCallback(() => {
        setText('');
        textareaRef.current?.focus();
    }, []);

    const handleKeyDown = useCallback((e: KeyboardEvent<HTMLTextAreaElement>) => {
        if (e.key === 'Enter') {
            if (!e.shiftKey || (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                handleSend();
            }
        }
    }, [handleSend]);

    const handleUploadClick = useCallback(() => {
        triggerFileUpload();
    }, [triggerFileUpload]);

    const handleCloseMenu = useCallback(() => setIsMenuOpen(false), []);

    return {
        text, setText,
        isMenuOpen, setIsMenuOpen,
        isFocused, setIsFocused,
        attachments,
        errorMsg, setErrorMsg,
        fileInputRef,
        handleFileChange,
        handleRemoveAttachment,
        isDragging, dragHandlers,
        textareaRef,
        handleSend,
        handleStop,
        handleClearText,
        handleKeyDown,
        handleUploadClick,
        handleCloseMenu
    };
};