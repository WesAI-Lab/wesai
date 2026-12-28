import React, { useState, useRef, useCallback, KeyboardEvent, ClipboardEvent } from 'react';
import { useFileHandler } from './useFileHandler';
import { useDragDrop } from './useDragDrop';
import { useTextareaAutoHeight } from './useTextareaAutoHeight';
import { Attachment, AppMode } from '../types';
import {
    PastedSnippet,
    composeMessageWithPastedSnippets,
    createPastedSnippet,
    shouldCollapsePastedText,
} from '../utils/pastedTextUtils';

interface UseInputControllerProps {
    onSend: (text: string, attachments: Attachment[]) => void;
    onStop?: () => void;
    isLoading: boolean;
    mode: AppMode;
    onSetMode: (mode: AppMode) => void;
}

/**
 * Controller hook for the InputArea component.
 * Encapsulates state management, file handling, collapsible pastes, drag-and-drop, and event handlers.
 */
export const useInputController = ({
    onSend,
    onStop,
    isLoading,
    mode,
    onSetMode
}: UseInputControllerProps) => {
    const [text, setText] = useState('');
    const [pastedSnippets, setPastedSnippets] = useState<PastedSnippet[]>([]);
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
        if ((!text.trim() && attachments.length === 0 && pastedSnippets.length === 0) || isLoading) return;
        const outgoingText = composeMessageWithPastedSnippets(text, pastedSnippets);
        onSend(outgoingText, attachments);
        setText('');
        setPastedSnippets([]);
        clearAttachments();
    }, [text, attachments, pastedSnippets, isLoading, onSend, clearAttachments]);

    const handleStop = useCallback(() => {
        if (onStop) onStop();
    }, [onStop]);

    const handleClearText = useCallback(() => {
        setText('');
        textareaRef.current?.focus();
    }, []);

    const handlePaste = useCallback((e: ClipboardEvent<HTMLTextAreaElement>) => {
        if (isLoading) return;
        const clipboardFiles = e.clipboardData?.files;
        if (clipboardFiles && clipboardFiles.length > 0) return;

        const pastedText = e.clipboardData?.getData('text/plain') || '';
        if (!shouldCollapsePastedText(pastedText)) return;

        e.preventDefault();
        setPastedSnippets((prev) => [...prev, createPastedSnippet(pastedText)]);
    }, [isLoading]);

    const handleRemovePastedSnippet = useCallback((id: string) => {
        setPastedSnippets((prev) => prev.filter((item) => item.id !== id));
    }, []);

    const handleMovePastedInline = useCallback((id: string) => {
        const target = pastedSnippets.find((item) => item.id === id);
        if (!target) return;
        setPastedSnippets((prev) => prev.filter((item) => item.id !== id));
        setText((curr) => (curr.trim() ? `${target.content}\n\n${curr}` : target.content));
        requestAnimationFrame(() => {
            textareaRef.current?.focus();
        });
    }, [pastedSnippets]);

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
        pastedSnippets,
        handlePaste,
        handleRemovePastedSnippet,
        handleMovePastedInline,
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