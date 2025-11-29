import React, { useState, useRef, KeyboardEvent, memo, useCallback } from 'react';
import { Send, X, Square, Video, Plus, MessageSquare, Zap, Brain, Globe, Image as ImageIcon, FileUp } from 'lucide-react';
import { Attachment, AppMode } from '../types';
import Tooltip from './Tooltip';
import clsx from 'clsx';
import { useTextareaAutoHeight } from '../hooks/useTextareaAutoHeight';
import { useFileHandler } from '../hooks/useFileHandler';
import ModeSelector from './ModeSelector';
import AttachmentPreviewList from './AttachmentPreviewList';

interface InputAreaProps {
  onSend: (text: string, attachments: Attachment[]) => void;
  onStop?: () => void;
  isLoading: boolean;
  mode: AppMode;
  onSetMode: (mode: AppMode) => void;
  onPreviewImage: (url: string) => void;
}

const MODE_ICONS = {
  [AppMode.CHAT]: MessageSquare,
  [AppMode.THINKING]: Brain,
  [AppMode.SEARCH]: Globe,
  [AppMode.IMAGE]: ImageIcon,
  [AppMode.VIDEO]: Video,
  [AppMode.FAST]: Zap,
  [AppMode.SETTINGS]: MessageSquare 
};

const MODE_COLORS = {
  [AppMode.CHAT]: 'text-zinc-500 border-zinc-200 dark:border-zinc-700',
  [AppMode.THINKING]: 'text-teal-500 border-teal-500/30 bg-teal-500/5',
  [AppMode.SEARCH]: 'text-orange-500 border-orange-500/30 bg-orange-500/5',
  [AppMode.IMAGE]: 'text-purple-500 border-purple-500/30 bg-purple-500/5',
  [AppMode.VIDEO]: 'text-pink-500 border-pink-500/30 bg-pink-500/5',
  [AppMode.FAST]: 'text-yellow-500 border-yellow-500/30 bg-yellow-500/5',
  [AppMode.SETTINGS]: 'text-zinc-500'
};

const FOCUS_RING_COLORS = {
  [AppMode.CHAT]: "ring-primary/20 border-primary/40",
  [AppMode.THINKING]: "ring-teal-500/20 border-teal-500/40",
  [AppMode.SEARCH]: "ring-orange-500/20 border-orange-500/40",
  [AppMode.IMAGE]: "ring-purple-500/20 border-purple-500/40",
  [AppMode.VIDEO]: "ring-pink-500/20 border-pink-500/40",
  [AppMode.FAST]: "ring-yellow-500/20 border-yellow-500/40",
  [AppMode.SETTINGS]: "ring-zinc-500/20"
};

// 2. Drag Overlay (Memoized)
const DragOverlay = memo(({ isDragging }: { isDragging: boolean }) => {
    if (!isDragging) return null;
    return (
        <div className="absolute inset-0 z-50 rounded-[26px] bg-primary/5 dark:bg-primary/10 backdrop-blur-md border-2 border-dashed border-primary flex flex-col items-center justify-center text-primary animate-in fade-in duration-200">
            <div className="bg-white dark:bg-[#1a1a1a] p-3 rounded-full shadow-lg mb-2">
            <FileUp size={24} />
            </div>
            <span className="text-sm font-semibold text-zinc-900 dark:text-white">Drop to add to context</span>
        </div>
    );
});

// --- Main Component ---

const InputArea: React.FC<InputAreaProps> = ({ 
    onSend, 
    onStop, 
    isLoading, 
    mode, 
    onSetMode,
    onPreviewImage 
}) => {
  const [text, setText] = useState('');
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  
  // Custom Hook for File Handling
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
  
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  useTextareaAutoHeight(textareaRef, text);

  const handleSend = () => {
    if ((!text.trim() && attachments.length === 0) || isLoading) return;
    onSend(text, attachments);
    setText('');
    clearAttachments();
  };

  const handleStop = () => {
    if (onStop) onStop();
  };

  const handleClearText = () => {
    setText('');
    textareaRef.current?.focus();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter') {
        if (!e.shiftKey || (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            handleSend();
        }
    }
  };

  // Drag and Drop Handlers
  const handleDragOver = (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDragging(false);
  };

  const handleDrop = async (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDragging(false);

      if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          const files = Array.from(e.dataTransfer.files) as File[];
          await handleFiles(files);
      }
  };
  
  // Handlers for Sub-Components
  const handleUploadClick = useCallback(() => {
      triggerFileUpload();
  }, [triggerFileUpload]);
  
  const handleCloseMenu = useCallback(() => setIsMenuOpen(false), []);

  const acceptTypes = mode === AppMode.IMAGE ? 'image/*' : mode === AppMode.VIDEO ? 'video/*' : 'image/*,video/*';
  const placeholder = mode === AppMode.IMAGE ? "Describe the image you want to generate..." 
                    : mode === AppMode.SEARCH ? "Ask a question to search the web..."
                    : "Ask anything, paste code, or drop files...";

  const canSend = (text.trim().length > 0 || attachments.length > 0) && !isLoading;

  const ModeIcon = MODE_ICONS[mode];
  const activeModeColor = MODE_COLORS[mode];
  const activeFocusRing = FOCUS_RING_COLORS[mode];

  return (
    <>
      <input 
        type="file" 
        ref={fileInputRef}
        onChange={handleFileChange}
        className="hidden"
        accept={acceptTypes}
        multiple
      />

      <div className="w-full px-4 pt-2 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
        <div className="max-w-3xl mx-auto w-full relative">
          
          {errorMsg && (
              <div className="absolute -top-14 left-0 right-0 mx-auto w-fit mb-3 p-2.5 rounded-lg bg-red-100 dark:bg-red-900/50 text-red-600 dark:text-red-200 text-xs border border-red-500/20 flex items-center gap-2 animate-in fade-in slide-in-from-bottom-2 shadow-sm z-10">
                  <div className="w-1.5 h-1.5 rounded-full bg-red-500" />
                  {errorMsg}
                  <button onClick={() => setErrorMsg(null)} className="ml-1 text-red-500/70 hover:text-red-500">
                      <X size={10} />
                  </button>
              </div>
          )}

          <AttachmentPreviewList 
            attachments={attachments}
            onPreview={onPreviewImage}
            onRemove={handleRemoveAttachment}
          />

          <div 
            id="tour-input-container"
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={clsx(
                "relative flex items-end gap-2 p-1.5 pl-3 rounded-[26px] transition-all duration-300",
                "bg-white dark:bg-zinc-900/90 backdrop-blur-xl",
                "border border-zinc-200 dark:border-white/10",
                isFocused 
                    ? clsx("ring-2 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.1)] dark:shadow-[0_4px_25px_-5px_rgba(0,0,0,0.3)]", activeFocusRing)
                    : "shadow-sm hover:shadow-md hover:border-zinc-300 dark:hover:border-zinc-700"
            )}
          >
              
              <DragOverlay isDragging={isDragging} />

              <div className="relative shrink-0 pb-1">
                  <Tooltip content="Attachments & Modes" side="top">
                    <button 
                        id="tour-mode-selector"
                        onClick={() => setIsMenuOpen(!isMenuOpen)}
                        className={clsx(
                            "w-8 h-8 flex items-center justify-center rounded-full transition-all duration-200",
                            isMenuOpen 
                                ? "bg-zinc-100 dark:bg-white/10 text-zinc-900 dark:text-white rotate-45" 
                                : "bg-zinc-50 dark:bg-white/5 hover:bg-zinc-100 dark:hover:bg-white/10 text-zinc-500 dark:text-zinc-400"
                        )}
                        aria-label="Open menu"
                        aria-expanded={isMenuOpen}
                    >
                        <Plus size={18} />
                    </button>
                  </Tooltip>

                  <ModeSelector 
                    isOpen={isMenuOpen}
                    currentMode={mode}
                    onClose={handleCloseMenu}
                    onSetMode={onSetMode}
                    onUploadClick={handleUploadClick}
                  />
              </div>

              {mode !== AppMode.CHAT && (
                  <div className="pb-1.5 animate-in fade-in slide-in-from-left-2 duration-300">
                      <Tooltip content="Reset to Chat Mode" side="top">
                        <div className={clsx(
                            "flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border select-none whitespace-nowrap cursor-default",
                            activeModeColor
                        )}>
                            <ModeIcon size={12} />
                            <span>
                                {mode === AppMode.THINKING ? 'Reasoning' : 
                                mode === AppMode.SEARCH ? 'Search' :
                                mode === AppMode.IMAGE ? 'Image' :
                                mode === AppMode.VIDEO ? 'Video' :
                                mode === AppMode.FAST ? 'Fast' : 'Chat'}
                            </span>
                            <button 
                                onClick={() => onSetMode(AppMode.CHAT)}
                                className="ml-1 hover:bg-black/5 dark:hover:bg-white/10 rounded-full p-0.5 transition-colors opacity-60 hover:opacity-100 cursor-pointer"
                            >
                                <X size={10} />
                            </button>
                        </div>
                      </Tooltip>
                  </div>
              )}

              <textarea
                id="wesai-message-input"
                ref={textareaRef}
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={handleKeyDown}
                onFocus={() => setIsFocused(true)}
                onBlur={() => setIsFocused(false)}
                placeholder={placeholder}
                className="w-full bg-transparent border-0 focus:ring-0 text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 dark:placeholder-zinc-500 resize-none py-2 min-h-[24px] max-h-[200px] leading-relaxed text-[15px]"
                rows={1}
                disabled={isLoading}
                autoFocus
                aria-label="Message input"
              />

              <div className="shrink-0 pb-1 pr-1 flex items-center gap-2">
                {/* Clear Button - Only visible when text exists and not loading */}
                {text.length > 0 && !isLoading && (
                    <Tooltip content="Clear" side="top">
                        <button
                            onClick={handleClearText}
                            className="w-6 h-6 flex items-center justify-center rounded-full text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors animate-in fade-in zoom-in-90 duration-200"
                            aria-label="Clear input"
                        >
                            <X size={14} />
                        </button>
                    </Tooltip>
                )}

                {isLoading ? (
                    <Tooltip content="Stop Generation" side="top">
                        <button
                            onClick={handleStop}
                            className="w-8 h-8 flex items-center justify-center rounded-full bg-red-500/10 hover:bg-red-500/20 text-red-500 border border-red-500/30 transition-all duration-300 hover:scale-105 active:scale-95 animate-in fade-in zoom-in-90"
                            aria-label="Stop generation"
                        >
                            <Square size={12} fill="currentColor" />
                        </button>
                    </Tooltip>
                ) : (
                    <Tooltip content={canSend ? "Send Message" : "Type to Send"} side="top">
                        <button
                        onClick={handleSend}
                        disabled={!canSend}
                        aria-label="Send message"
                        className={clsx(
                            "w-8 h-8 flex items-center justify-center rounded-full transition-all duration-300",
                            !canSend 
                                ? "bg-zinc-100 dark:bg-zinc-800 text-zinc-300 dark:text-zinc-600 cursor-not-allowed" 
                                : "bg-gradient-to-br from-zinc-900 to-black dark:from-white dark:to-zinc-200 text-white dark:text-black hover:scale-105 active:scale-95 shadow-md hover:shadow-lg"
                        )}
                        >
                        <Send size={16} className={canSend ? "ml-0.5" : ""} />
                        </button>
                    </Tooltip>
                )}
              </div>
          </div>
          
          <div className="text-center mt-3">
              <span className="text-[10px] text-zinc-400 dark:text-zinc-600 font-medium uppercase tracking-wide opacity-70">
                 WesAI Codex v2.3 Velocity
              </span>
          </div>
        </div>
      </div>
    </>
  );
};

export default memo(InputArea);