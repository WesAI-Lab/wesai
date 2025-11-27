
import React, { useState, useRef, useEffect, KeyboardEvent } from 'react';
import { Send, X, Loader2, Video, Plus, MessageSquare, Zap, Brain, Globe, Image, Upload } from 'lucide-react';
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

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0) return;
    setErrorMsg(null);

    const files: File[] = Array.from(e.target.files);
    
    // Check file sizes
    const invalidFile = files.find(f => f.type.startsWith('video/') && f.size > MAX_VIDEO_SIZE_BYTES);
    if (invalidFile) {
        setErrorMsg(`Video "${invalidFile.name}" exceeds the 20MB limit.`);
        if (fileInputRef.current) fileInputRef.current.value = '';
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
    
    if (fileInputRef.current) fileInputRef.current.value = '';
    setIsMenuOpen(false);
  };

  const acceptTypes = mode === AppMode.IMAGE ? 'image/*' : mode === AppMode.VIDEO ? 'video/*' : 'image/*,video/*';
  const placeholder = "Ask anything...";

  const canSend = (text.trim().length > 0 || attachments.length > 0) && !isLoading;

  return (
    <>
      {/* Image Preview Lightbox */}
      {previewImage && (
        <div 
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/90 backdrop-blur-sm animate-in fade-in duration-200"
            onClick={() => setPreviewImage(null)}
        >
            <div className="relative max-w-4xl max-h-[90vh] w-full flex items-center justify-center">
                <button 
                    className="absolute -top-12 right-0 p-2 text-white/70 hover:text-white bg-white/10 hover:bg-white/20 rounded-full transition-colors"
                    onClick={() => setPreviewImage(null)}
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

      {/* Floating Input Container */}
      <div className="w-full px-4 pb-6 pt-2">
        <div className="max-w-3xl mx-auto w-full relative">
          
          {/* Error Message */}
          {errorMsg && (
              <div className="absolute -top-12 left-0 right-0 mx-auto w-fit mb-3 p-2.5 rounded-lg bg-red-100 dark:bg-red-900/50 text-red-600 dark:text-red-200 text-xs border border-red-500/20 flex items-center gap-2 animate-in fade-in slide-in-from-bottom-2 shadow-sm">
                  <div className="w-1.5 h-1.5 rounded-full bg-red-500" />
                  {errorMsg}
              </div>
          )}

          {/* Attachment Previews */}
          {attachments.length > 0 && (
            <div className="flex gap-2 mb-3 overflow-x-auto py-1 px-1 custom-scrollbar">
              {attachments.map((att, idx) => (
                <div key={idx} className="relative group flex-shrink-0 animate-in fade-in zoom-in-95 duration-200">
                  {att.mimeType.startsWith('video/') ? (
                      <div className="h-20 w-24 bg-zinc-100 dark:bg-zinc-800 rounded-xl border border-zinc-200 dark:border-white/10 flex flex-col items-center justify-center cursor-default shadow-sm overflow-hidden">
                          <Video size={20} className="text-zinc-400 mb-1" />
                          <span className="text-[9px] text-zinc-500 uppercase tracking-wider font-semibold">Video</span>
                      </div>
                  ) : (
                      <div 
                        className="relative cursor-zoom-in group/img h-20 w-20"
                        onClick={() => setPreviewImage(`data:${att.mimeType};base64,${att.data}`)}
                      >
                          <img 
                            src={`data:${att.mimeType};base64,${att.data}`} 
                            alt="preview" 
                            className="h-full w-full object-cover rounded-xl border border-zinc-200 dark:border-white/10 shadow-sm transition-transform group-hover/img:scale-105"
                          />
                      </div>
                  )}
                  
                  <button 
                    onClick={(e) => {
                        e.stopPropagation();
                        setAttachments(prev => prev.filter((_, i) => i !== idx));
                    }}
                    className="absolute -top-2 -right-2 bg-zinc-100 dark:bg-zinc-800 text-zinc-500 hover:text-red-500 rounded-full p-1 opacity-0 group-hover:opacity-100 transition-all shadow-sm border border-zinc-200 dark:border-white/10"
                  >
                    <X size={10} />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* The Omni-Bar Capsule */}
          <div 
            id="tour-input-container"
            className={clsx(
                "relative flex items-end gap-2 p-2 pl-3 rounded-[26px] transition-all duration-300",
                // High contrast background (White vs Dark Gray) for readability
                "bg-white dark:bg-zinc-900",
                // Subtle border definition
                "border border-zinc-200 dark:border-zinc-800",
                // Focus ring - Brand Glow Effect
                isFocused 
                    ? "ring-1 ring-primary/30 border-primary/30 shadow-[0_0_15px_-3px_rgba(59,130,246,0.15)] dark:shadow-[0_0_20px_-5px_rgba(139,92,246,0.2)]" 
                    : "shadow-sm hover:shadow-md"
            )}
          >
              
              {/* Plus / Mode Menu */}
              <div className="relative shrink-0 pb-1.5">
                  <button 
                      id="tour-mode-selector"
                      onClick={() => setIsMenuOpen(!isMenuOpen)}
                      className={clsx(
                          "w-8 h-8 flex items-center justify-center rounded-full transition-all duration-200",
                          isMenuOpen 
                              ? "bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-white rotate-45" 
                              : "bg-zinc-50 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-500 dark:text-zinc-400"
                      )}
                      title="Attach or Change Mode"
                  >
                      <Plus size={18} />
                  </button>

                  {/* Popover Menu */}
                  {isMenuOpen && (
                      <>
                        <div className="fixed inset-0 z-40" onClick={() => setIsMenuOpen(false)} />
                        <div className="absolute bottom-full left-0 mb-4 w-60 bg-white dark:bg-[#1a1a1a] border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-xl z-50 p-2 overflow-hidden animate-in slide-in-from-bottom-2 fade-in duration-200 origin-bottom-left">
                            
                            <button
                                onClick={() => fileInputRef.current?.click()}
                                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800 text-left transition-colors text-sm text-zinc-800 dark:text-zinc-200 group mb-2"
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
                                <div className="h-px bg-zinc-200 dark:bg-zinc-800 flex-1" />
                                <span>Mode</span>
                                <div className="h-px bg-zinc-200 dark:bg-zinc-800 flex-1" />
                            </div>
                            
                            <div className="space-y-1">
                                {[
                                    { m: AppMode.CHAT, label: 'Chat', icon: MessageSquare, color: 'text-blue-500' },
                                    { m: AppMode.THINKING, label: 'Reasoning', icon: Brain, color: 'text-teal-500' },
                                    { m: AppMode.SEARCH, label: 'Search', icon: Globe, color: 'text-orange-500' },
                                    { m: AppMode.IMAGE, label: 'Image', icon: Image, color: 'text-purple-500' },
                                    { m: AppMode.VIDEO, label: 'Video', icon: Video, color: 'text-pink-500' },
                                    { m: AppMode.FAST, label: 'Fast', icon: Zap, color: 'text-yellow-500' },
                                ].map((opt) => (
                                    <button
                                        key={opt.m}
                                        onClick={() => {
                                            onSetMode(opt.m);
                                            setIsMenuOpen(false);
                                        }}
                                        className={clsx(
                                            "w-full flex items-center gap-3 px-3 py-2 rounded-lg text-left transition-colors text-sm",
                                            mode === opt.m 
                                                ? "bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-white font-medium" 
                                                : "hover:bg-zinc-50 dark:hover:bg-zinc-800/50 text-zinc-600 dark:text-zinc-400"
                                        )}
                                    >
                                        <opt.icon size={16} className={opt.color} />
                                        <span>{opt.label}</span>
                                        {mode === opt.m && <div className="ml-auto w-1.5 h-1.5 rounded-full bg-zinc-900 dark:bg-white opacity-50" />}
                                    </button>
                                ))}
                            </div>
                        </div>
                      </>
                  )}
              </div>

              {/* Text Input */}
              <textarea
                ref={textareaRef}
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={handleKeyDown}
                onFocus={() => setIsFocused(true)}
                onBlur={() => setIsFocused(false)}
                placeholder={placeholder}
                className="w-full bg-transparent border-0 focus:ring-0 text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 dark:placeholder-zinc-500 resize-none py-3 min-h-[24px] max-h-[200px] leading-relaxed text-[15px]"
                rows={1}
                disabled={isLoading}
                autoFocus
              />

              {/* Send Button */}
              <div className="shrink-0 pb-1.5 pr-1">
                <button
                  onClick={handleSend}
                  disabled={!canSend}
                  className={clsx(
                      "w-8 h-8 flex items-center justify-center rounded-full transition-all duration-200",
                      !canSend 
                        ? "bg-zinc-100 dark:bg-zinc-800 text-zinc-300 dark:text-zinc-600 cursor-not-allowed" 
                        : "bg-zinc-900 dark:bg-zinc-100 text-white dark:text-black hover:scale-105 active:scale-95 shadow-md hover:shadow-lg"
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
