import React, { useState, useRef, useEffect, KeyboardEvent } from 'react';
import { Send, X, Loader2, Video, Eye, Plus, MessageSquare, Zap, Brain, Globe, Image, Upload } from 'lucide-react';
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
  
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Auto-resize textarea
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto'; // Reset to calculate correct scrollHeight
      const newHeight = Math.min(textareaRef.current.scrollHeight, 200); // Max height cap
      // Adjusted min-height to match new design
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
    
    // Check file sizes for video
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
  const placeholder = mode === AppMode.IMAGE 
    ? "Describe image..." 
    : mode === AppMode.VIDEO 
      ? "Upload video & ask..." 
      : mode === AppMode.THINKING
        ? "Ask complex question..."
        : mode === AppMode.SEARCH
          ? "Search the web..."
          : "Message WesAI...";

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
                    className="max-w-full max-h-[90vh] object-contain rounded-lg shadow-2xl animate-in zoom-in-95 duration-200 select-none"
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
              <div className="absolute -top-12 left-0 right-0 mx-auto w-fit mb-3 p-2.5 rounded-lg bg-red-100 dark:bg-red-900/50 text-red-600 dark:text-red-200 text-xs border border-red-500/20 flex items-center gap-2 animate-in slide-in-from-bottom-2 shadow-lg backdrop-blur-md">
                  <div className="w-1.5 h-1.5 rounded-full bg-red-500" />
                  {errorMsg}
              </div>
          )}

          {/* Attachment Previews */}
          {attachments.length > 0 && (
            <div className="flex gap-3 mb-3 overflow-x-auto py-2 px-1 custom-scrollbar">
              {attachments.map((att, idx) => (
                <div key={idx} className="relative group flex-shrink-0 animate-in fade-in zoom-in-95 duration-200">
                  {att.mimeType.startsWith('video/') ? (
                      <div className="h-14 w-14 bg-zinc-800 rounded-xl border border-white/10 flex items-center justify-center cursor-default">
                          <Video size={20} className="text-zinc-400" />
                      </div>
                  ) : (
                      <div 
                        className="relative cursor-zoom-in"
                        onClick={() => setPreviewImage(`data:${att.mimeType};base64,${att.data}`)}
                      >
                          <img 
                            src={`data:${att.mimeType};base64,${att.data}`} 
                            alt="preview" 
                            className="h-14 w-14 object-cover rounded-xl border border-white/10 shadow-sm hover:opacity-90 transition-opacity"
                          />
                      </div>
                  )}
                  
                  <button 
                    onClick={(e) => {
                        e.stopPropagation();
                        setAttachments(prev => prev.filter((_, i) => i !== idx));
                    }}
                    className="absolute -top-1.5 -right-1.5 bg-zinc-800 text-zinc-400 rounded-full p-0.5 opacity-0 group-hover:opacity-100 transition-all shadow border border-white/10 hover:bg-red-500 hover:text-white hover:border-red-500 z-10"
                  >
                    <X size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* The Omni-Bar Capsule */}
          <div className="relative flex items-end gap-2 bg-zinc-100 dark:bg-[#2f2f2f] p-3 rounded-[26px] shadow-sm hover:shadow-md transition-shadow duration-300">
              
              {/* Plus / Mode Menu */}
              <div className="relative shrink-0 pb-1 pl-1">
                  <button 
                      onClick={() => setIsMenuOpen(!isMenuOpen)}
                      className={clsx(
                          "w-8 h-8 flex items-center justify-center rounded-full transition-all duration-200",
                          isMenuOpen 
                              ? "bg-zinc-300 dark:bg-zinc-700 text-zinc-900 dark:text-white rotate-45" 
                              : "bg-zinc-200 dark:bg-transparent hover:bg-zinc-300 dark:hover:bg-zinc-700 text-zinc-500 dark:text-zinc-400"
                      )}
                  >
                      <Plus size={18} />
                  </button>

                  {/* Popover Menu */}
                  {isMenuOpen && (
                      <>
                        <div className="fixed inset-0 z-40" onClick={() => setIsMenuOpen(false)} />
                        <div className="absolute bottom-full left-0 mb-4 w-60 bg-white dark:bg-[#2f2f2f] border border-zinc-200 dark:border-zinc-700 rounded-2xl shadow-xl z-50 p-1.5 overflow-hidden animate-in slide-in-from-bottom-2 fade-in duration-200 origin-bottom-left">
                            
                            <button
                                onClick={() => fileInputRef.current?.click()}
                                className="w-full flex items-center gap-3 px-3 py-2 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-700/50 text-left transition-colors text-sm text-zinc-800 dark:text-zinc-200 group"
                            >
                                <div className="p-1.5 rounded-lg bg-blue-500/10 text-blue-500">
                                    <Upload size={16} />
                                </div>
                                <span className="font-medium">Upload Media</span>
                            </button>

                            <div className="my-1.5 border-t border-zinc-100 dark:border-zinc-700/50" />

                            <div className="px-3 py-1.5 text-[10px] font-bold text-zinc-400 uppercase tracking-wider">
                                Model Mode
                            </div>
                            
                            <div className="space-y-0.5">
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
                                                ? "bg-zinc-100 dark:bg-zinc-700/50 text-zinc-900 dark:text-white" 
                                                : "hover:bg-zinc-100 dark:hover:bg-zinc-700/30 text-zinc-600 dark:text-zinc-400"
                                        )}
                                    >
                                        <opt.icon size={16} className={opt.color} />
                                        <span className="font-medium">{opt.label}</span>
                                        {mode === opt.m && <div className="ml-auto w-1.5 h-1.5 rounded-full bg-current opacity-50" />}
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
                placeholder={placeholder}
                className="w-full bg-transparent border-0 focus:ring-0 text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 dark:placeholder-zinc-500 resize-none py-2.5 min-h-[24px] max-h-[200px] leading-relaxed text-[15px]"
                rows={1}
                disabled={isLoading}
                autoFocus
              />

              {/* Send Button */}
              <div className="shrink-0 pb-1 pr-1">
                <button
                  onClick={handleSend}
                  disabled={!canSend}
                  className={clsx(
                      "w-8 h-8 flex items-center justify-center rounded-full transition-all duration-200",
                      !canSend 
                        ? "bg-zinc-200 dark:bg-zinc-700/50 text-zinc-400 dark:text-zinc-600 cursor-not-allowed" 
                        : "bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 hover:opacity-90 shadow-sm"
                  )}
                >
                  {isLoading ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} className={canSend ? "ml-0.5" : ""} />}
                </button>
              </div>
          </div>
          
          <div className="text-center mt-3">
              <span className="text-[10px] text-zinc-400 dark:text-zinc-600 font-medium tracking-wide">
                 WesAI can make mistakes. Check important info.
              </span>
          </div>
        </div>
      </div>
    </>
  );
};

export default InputArea;