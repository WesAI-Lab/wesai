
import React, { useState, useRef, useEffect, KeyboardEvent } from 'react';
import { Send, X, Loader2, Video, Plus, MessageSquare, Zap, Brain, Globe, Image as ImageIcon, Upload, Sparkles, File as FileIcon, FileUp } from 'lucide-react';
import { Attachment, AppMode } from '../types';
import { MAX_VIDEO_SIZE_BYTES } from '../constants';
import clsx from 'clsx';

interface InputAreaProps {
  onSend: (text: string, attachments: Attachment[]) => void;
  isLoading: boolean;
  mode: AppMode;
  onSetMode: (mode: AppMode) => void;
}

const InputArea: React.FC<InputAreaProps> = ({ onSend, isLoading, mode, onSetMode }) => {
  const [text, setText] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Auto-resize textarea
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto'; 
      const newHeight = Math.min(textareaRef.current.scrollHeight, 200); 
      textareaRef.current.style.height = `${Math.max(24, newHeight)}px`;
    }
  }, [text]);

  const handleSend = () => {
    if ((!text.trim() && attachments.length === 0) || isLoading) return;
    onSend(text, attachments);
    setText('');
    setAttachments([]);
    setErrorMsg(null);
    if (textareaRef.current) textareaRef.current.style.height = '24px';
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const processFiles = async (files: File[]) => {
    setErrorMsg(null);
    
    // Check file sizes
    const invalidFile = files.find(f => f.type.startsWith('video/') && f.size > MAX_VIDEO_SIZE_BYTES);
    if (invalidFile) {
        setErrorMsg(`Video "${invalidFile.name}" exceeds the 20MB limit.`);
        return;
    }

    const filePromises = files.map(file => {
      return new Promise<Attachment>((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          const base64String = reader.result as string;
          const base64Data = base64String.split(',')[1];
          resolve({
            mimeType: file.type,
            data: base64Data
          });
        };
        reader.readAsDataURL(file);
      });
    });

    try {
      const newAttachments = await Promise.all(filePromises);
      setAttachments(prev => [...prev, ...newAttachments]);
    } catch (error) {
      console.error("Error reading files:", error);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0) return;
    // Fix: Explicitly cast to File[] to prevent 'unknown[]' error
    const files = Array.from(e.target.files) as File[];
    await processFiles(files);
    if (fileInputRef.current) fileInputRef.current.value = '';
    setIsMenuOpen(false);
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
          // Fix: Explicitly cast to File[] to prevent 'unknown[]' error
          const files = Array.from(e.dataTransfer.files) as File[];
          // Filter allowed types based on current mode if strict, 
          // but mostly we accept images/videos generally
          await processFiles(files);
      }
  };

  const acceptTypes = mode === AppMode.IMAGE ? 'image/*' : mode === AppMode.VIDEO ? 'video/*' : 'image/*,video/*';
  const placeholder = mode === AppMode.IMAGE ? "Describe the image you want to generate..." 
                    : mode === AppMode.SEARCH ? "Ask a question to search the web..."
                    : "Ask anything, paste code, or drop files...";

  const canSend = (text.trim().length > 0 || attachments.length > 0) && !isLoading;

  const ModeIcon = {
    [AppMode.CHAT]: MessageSquare,
    [AppMode.THINKING]: Brain,
    [AppMode.SEARCH]: Globe,
    [AppMode.IMAGE]: ImageIcon,
    [AppMode.VIDEO]: Video,
    [AppMode.FAST]: Zap,
    [AppMode.SETTINGS]: MessageSquare 
  }[mode];

  const modeColor = {
    [AppMode.CHAT]: 'text-zinc-500 border-zinc-200 dark:border-zinc-700',
    [AppMode.THINKING]: 'text-teal-500 border-teal-500/30 bg-teal-500/5',
    [AppMode.SEARCH]: 'text-orange-500 border-orange-500/30 bg-orange-500/5',
    [AppMode.IMAGE]: 'text-purple-500 border-purple-500/30 bg-purple-500/5',
    [AppMode.VIDEO]: 'text-pink-500 border-pink-500/30 bg-pink-500/5',
    [AppMode.FAST]: 'text-yellow-500 border-yellow-500/30 bg-yellow-500/5',
    [AppMode.SETTINGS]: 'text-zinc-500'
  }[mode];

  // Dynamic glow ring based on mode
  const focusRingColor = {
      [AppMode.CHAT]: "ring-primary/20 border-primary/40",
      [AppMode.THINKING]: "ring-teal-500/20 border-teal-500/40",
      [AppMode.SEARCH]: "ring-orange-500/20 border-orange-500/40",
      [AppMode.IMAGE]: "ring-purple-500/20 border-purple-500/40",
      [AppMode.VIDEO]: "ring-pink-500/20 border-pink-500/40",
      [AppMode.FAST]: "ring-yellow-500/20 border-yellow-500/40",
      [AppMode.SETTINGS]: "ring-zinc-500/20"
  }[mode];

  return (
    <>
      {/* Image Preview Lightbox */}
      {previewImage && (
        <div 
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/90 backdrop-blur-md animate-in fade-in duration-200"
            onClick={() => setPreviewImage(null)}
        >
            <div className="relative max-w-4xl max-h-[90vh] w-full flex items-center justify-center">
                <button 
                    className="absolute -top-12 right-0 p-2 text-white/70 hover:text-white bg-white/10 hover:bg-white/20 rounded-full transition-colors"
                    onClick={() => setPreviewImage(null)}
                    aria-label="Close preview"
                >
                    <X size={24} />
                </button>
                <img 
                    src={previewImage} 
                    alt="Full preview" 
                    className="max-w-full max-h-[90vh] object-contain rounded-lg shadow-2xl"
                    onClick={(e) => e.stopPropagation()} 
                />
            </div>
        </div>
      )}

      {/* Hidden File Input */}
      <input 
        type="file" 
        ref={fileInputRef}
        onChange={handleFileChange}
        className="hidden"
        accept={acceptTypes}
        multiple
      />

      {/* Floating Input Container - Updated padding for mobile safe area */}
      <div className="w-full px-4 pt-2 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
        <div className="max-w-3xl mx-auto w-full relative">
          
          {/* Error Message */}
          {errorMsg && (
              <div className="absolute -top-14 left-0 right-0 mx-auto w-fit mb-3 p-2.5 rounded-lg bg-red-100 dark:bg-red-900/50 text-red-600 dark:text-red-200 text-xs border border-red-500/20 flex items-center gap-2 animate-in fade-in slide-in-from-bottom-2 shadow-sm z-10">
                  <div className="w-1.5 h-1.5 rounded-full bg-red-500" />
                  {errorMsg}
              </div>
          )}

          {/* Attachment Previews */}
          {attachments.length > 0 && (
            <div className="flex gap-2 mb-3 overflow-x-auto py-1 px-1 custom-scrollbar">
              {attachments.map((att, idx) => (
                <div key={idx} className="relative group flex-shrink-0 animate-in fade-in zoom-in-95 duration-200">
                   <div className="relative w-20 h-20 rounded-xl overflow-hidden border border-zinc-200 dark:border-white/10 shadow-sm bg-zinc-50 dark:bg-[#1a1a1a] flex items-center justify-center group-hover:ring-1 group-hover:ring-primary/30 transition-all">
                      {att.mimeType.startsWith('video/') ? (
                           <div className="flex flex-col items-center gap-1">
                               <Video size={20} className="text-zinc-400" />
                               <span className="text-[9px] font-mono text-zinc-500 uppercase">Video</span>
                           </div>
                      ) : (
                          <div 
                            className="w-full h-full cursor-zoom-in relative"
                            onClick={() => setPreviewImage(`data:${att.mimeType};base64,${att.data}`)}
                          >
                             <img 
                                src={`data:${att.mimeType};base64,${att.data}`} 
                                alt="preview" 
                                className="w-full h-full object-cover opacity-90 group-hover:opacity-100 transition-opacity"
                             />
                          </div>
                      )}

                      {/* Remove Button (Hover) */}
                      <button 
                         onClick={(e) => {
                             e.stopPropagation();
                             setAttachments(prev => prev.filter((_, i) => i !== idx));
                         }}
                         className="absolute top-1 right-1 p-1 bg-black/50 hover:bg-red-500 text-white rounded-full opacity-0 group-hover:opacity-100 transition-all backdrop-blur-sm"
                         aria-label="Remove"
                      >
                          <X size={10} />
                      </button>
                   </div>
                </div>
              ))}
            </div>
          )}

          {/* The Omni-Bar Capsule */}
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
                    ? clsx("ring-2 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.1)] dark:shadow-[0_4px_25px_-5px_rgba(0,0,0,0.3)]", focusRingColor)
                    : "shadow-sm hover:shadow-md hover:border-zinc-300 dark:hover:border-zinc-700"
            )}
          >
              
              {/* Drag & Drop Overlay */}
              {isDragging && (
                  <div className="absolute inset-0 z-50 rounded-[26px] bg-primary/5 dark:bg-primary/10 backdrop-blur-md border-2 border-dashed border-primary flex flex-col items-center justify-center text-primary animate-in fade-in duration-200">
                      <div className="bg-white dark:bg-[#1a1a1a] p-3 rounded-full shadow-lg mb-2">
                        <FileUp size={24} />
                      </div>
                      <span className="text-sm font-semibold text-zinc-900 dark:text-white">Drop to add to context</span>
                  </div>
              )}

              {/* Plus / Mode Menu Trigger */}
              <div className="relative shrink-0 pb-1">
                  <button 
                      id="tour-mode-selector"
                      onClick={() => setIsMenuOpen(!isMenuOpen)}
                      className={clsx(
                          "w-8 h-8 flex items-center justify-center rounded-full transition-all duration-200",
                          isMenuOpen 
                              ? "bg-zinc-100 dark:bg-white/10 text-zinc-900 dark:text-white rotate-45" 
                              : "bg-zinc-50 dark:bg-white/5 hover:bg-zinc-100 dark:hover:bg-white/10 text-zinc-500 dark:text-zinc-400"
                      )}
                      title="Add content or change mode"
                      aria-label="Open menu"
                      aria-expanded={isMenuOpen}
                  >
                      <Plus size={18} />
                  </button>

                  {/* Popover Menu */}
                  {isMenuOpen && (
                      <>
                        <div className="fixed inset-0 z-40" onClick={() => setIsMenuOpen(false)} aria-hidden="true" />
                        <div className="absolute bottom-full left-0 mb-4 w-64 bg-white dark:bg-[#1a1a1a]/95 backdrop-blur-md border border-zinc-200 dark:border-white/10 rounded-2xl shadow-xl z-50 p-2 overflow-hidden animate-in slide-in-from-bottom-2 fade-in duration-200 origin-bottom-left">
                            
                            <button
                                onClick={() => fileInputRef.current?.click()}
                                className="w-full flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-zinc-100 dark:hover:bg-white/10 text-left transition-colors text-sm text-zinc-800 dark:text-zinc-200 group mb-3 border border-transparent hover:border-zinc-200 dark:hover:border-white/5"
                            >
                                <div className="p-2 rounded-lg bg-blue-500/10 text-blue-500 group-hover:bg-blue-500 group-hover:text-white transition-colors">
                                    <Upload size={16} />
                                </div>
                                <div>
                                    <div className="font-medium">Upload Media</div>
                                    <div className="text-[10px] text-zinc-400">Images or Video</div>
                                </div>
                            </button>

                            <div className="px-3 py-1.5 text-[10px] uppercase font-bold text-zinc-400 tracking-wider flex items-center gap-2">
                                <span className="text-[9px]">Select Capability</span>
                                <div className="h-px bg-zinc-100 dark:bg-zinc-800 flex-1" />
                            </div>
                            
                            <div className="grid grid-cols-1 gap-1">
                                {[
                                    { m: AppMode.CHAT, label: 'Chat', icon: MessageSquare, color: 'text-blue-500', desc: 'Standard Gemini 2.5' },
                                    { m: AppMode.THINKING, label: 'Reasoning', icon: Brain, color: 'text-teal-500', desc: 'Complex problem solving' },
                                    { m: AppMode.SEARCH, label: 'Web Search', icon: Globe, color: 'text-orange-500', desc: 'Real-time grounding' },
                                    { m: AppMode.IMAGE, label: 'Imagine', icon: ImageIcon, color: 'text-purple-500', desc: 'Generate visuals' },
                                    { m: AppMode.VIDEO, label: 'Video Analysis', icon: Video, color: 'text-pink-500', desc: 'Visual understanding' },
                                    { m: AppMode.FAST, label: 'Fast', icon: Zap, color: 'text-yellow-500', desc: 'Quick responses' },
                                ].map((opt) => (
                                    <button
                                        key={opt.m}
                                        onClick={() => {
                                            onSetMode(opt.m);
                                            setIsMenuOpen(false);
                                        }}
                                        className={clsx(
                                            "w-full flex items-center gap-3 px-3 py-2 rounded-lg text-left transition-all text-sm group",
                                            mode === opt.m 
                                                ? "bg-zinc-100 dark:bg-white/10 text-zinc-900 dark:text-white font-medium" 
                                                : "hover:bg-zinc-50 dark:hover:bg-white/5 text-zinc-600 dark:text-zinc-400"
                                        )}
                                    >
                                        <div className={clsx("shrink-0 transition-transform group-hover:scale-110", opt.color)}>
                                            <opt.icon size={16} />
                                        </div>
                                        <div className="flex-1">
                                            <div className="flex items-center justify-between">
                                                <span>{opt.label}</span>
                                                {mode === opt.m && <Sparkles size={10} className="text-zinc-400" />}
                                            </div>
                                        </div>
                                    </button>
                                ))}
                            </div>
                        </div>
                      </>
                  )}
              </div>

              {/* Mode Pill (Visible when not standard chat) */}
              {mode !== AppMode.CHAT && (
                  <div className="pb-1.5 animate-in fade-in slide-in-from-left-2 duration-300">
                      <div className={clsx(
                          "flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border select-none whitespace-nowrap",
                          modeColor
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
                            className="ml-1 hover:bg-black/5 dark:hover:bg-white/10 rounded-full p-0.5 transition-colors opacity-60 hover:opacity-100"
                          >
                              <X size={10} />
                          </button>
                      </div>
                  </div>
              )}

              {/* Text Input */}
              <textarea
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

              {/* Send Button */}
              <div className="shrink-0 pb-1 pr-1">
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
                  {isLoading ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} className={canSend ? "ml-0.5" : ""} />}
                </button>
              </div>
          </div>
          
          <div className="text-center mt-3">
              <span className="text-[10px] text-zinc-400 dark:text-zinc-600 font-medium uppercase tracking-wide opacity-70">
                 WesAI Codex v2.2
              </span>
          </div>
        </div>
      </div>
    </>
  );
};

export default InputArea;
