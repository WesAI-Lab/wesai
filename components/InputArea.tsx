import React, { useState, useRef, useEffect, KeyboardEvent } from 'react';
import { Send, Paperclip, X, Loader2, Video as VideoIcon, Eye } from 'lucide-react';
import { Attachment, AppMode } from '../types';
import { MAX_VIDEO_SIZE_BYTES } from '../constants';
import clsx from 'clsx';

interface InputAreaProps {
  onSend: (text: string, attachments: Attachment[]) => void;
  isLoading: boolean;
  mode: AppMode;
}

const InputArea: React.FC<InputAreaProps> = ({ onSend, isLoading, mode }) => {
  const [text, setText] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Auto-resize textarea
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto'; // Reset to calculate correct scrollHeight
      const newHeight = Math.min(textareaRef.current.scrollHeight, 200); // Max height cap
      textareaRef.current.style.height = `${Math.max(48, newHeight)}px`;
    }
  }, [text]);

  const handleSend = () => {
    if ((!text.trim() && attachments.length === 0) || isLoading) return;
    onSend(text, attachments);
    setText('');
    setAttachments([]);
    setErrorMsg(null);
    // Reset height manually after send
    if (textareaRef.current) textareaRef.current.style.height = '48px';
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

    // Optimization: Process all files in parallel and update state ONCE.
    const filePromises = files.map(file => {
      return new Promise<Attachment>((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          const base64String = reader.result as string;
          // Extract base64 data part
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
    
    // Reset input so same file can be selected again
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const acceptTypes = mode === AppMode.IMAGE ? 'image/*' : mode === AppMode.VIDEO ? 'video/*' : 'image/*';
  const placeholder = mode === AppMode.IMAGE 
    ? "Describe the image you want to generate..." 
    : mode === AppMode.VIDEO 
      ? "Upload a video and ask questions about it..." 
      : mode === AppMode.THINKING
        ? "Ask a complex question requiring deep reasoning..."
        : mode === AppMode.SEARCH
          ? "Ask a question to search the web..."
          : mode === AppMode.FAST
            ? "Ask for a quick answer..."
            : "Ask WesAI something...";

  const canSend = (text.trim().length > 0 || attachments.length > 0) && !isLoading;

  // Dynamic Ring Color based on Mode
  const focusRingClass = mode === AppMode.IMAGE 
    ? 'focus-within:ring-purple-500/30 focus-within:border-purple-500/30' 
    : mode === AppMode.VIDEO 
        ? 'focus-within:ring-pink-500/30 focus-within:border-pink-500/30'
        : mode === AppMode.THINKING
            ? 'focus-within:ring-teal-500/30 focus-within:border-teal-500/30'
            : mode === AppMode.SEARCH
              ? 'focus-within:ring-orange-500/30 focus-within:border-orange-500/30'
              : mode === AppMode.FAST
                ? 'focus-within:ring-yellow-500/30 focus-within:border-yellow-500/30'
                : 'focus-within:ring-primary/30 focus-within:border-primary/30';

  return (
    <>
      {/* Image Preview Lightbox */}
      {previewImage && (
        <div 
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200"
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

      <div className="w-full border-t border-zinc-200 dark:border-white/10 bg-background/80 backdrop-blur-xl supports-[backdrop-filter]:bg-background/60 p-3 md:p-4 transition-colors duration-300">
        <div className="max-w-4xl mx-auto">
          
          {/* Error Message */}
          {errorMsg && (
              <div className="mb-3 p-2.5 rounded-lg bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-300 text-xs border border-red-500/30 flex items-center gap-2 animate-in slide-in-from-bottom-2">
                  <div className="w-1.5 h-1.5 rounded-full bg-red-500" />
                  {errorMsg}
              </div>
          )}

          {/* Attachment Previews */}
          {attachments.length > 0 && (
            <div className="flex gap-2 mb-3 overflow-x-auto py-2 custom-scrollbar">
              {attachments.map((att, idx) => (
                <div key={idx} className="relative group flex-shrink-0 animate-in fade-in zoom-in-95 duration-200">
                  {att.mimeType.startsWith('video/') ? (
                      <div className="h-16 w-16 bg-black/40 rounded-xl border border-white/10 flex items-center justify-center cursor-default">
                          <VideoIcon size={24} className="text-gray-400" />
                      </div>
                  ) : (
                      <div 
                        className="relative cursor-zoom-in"
                        onClick={() => setPreviewImage(`data:${att.mimeType};base64,${att.data}`)}
                      >
                          <img 
                            src={`data:${att.mimeType};base64,${att.data}`} 
                            alt="preview" 
                            className="h-16 w-16 object-cover rounded-xl border border-zinc-200 dark:border-white/10 shadow-sm hover:opacity-90 transition-opacity"
                          />
                          <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-black/20 rounded-xl pointer-events-none">
                                <Eye size={16} className="text-white drop-shadow-md" />
                          </div>
                      </div>
                  )}
                  
                  <button 
                    onClick={(e) => {
                        e.stopPropagation();
                        setAttachments(prev => prev.filter((_, i) => i !== idx));
                    }}
                    className="absolute -top-2 -right-2 bg-secondary text-zinc-500 dark:text-white rounded-full p-1 opacity-0 group-hover:opacity-100 transition-all shadow-lg border border-zinc-200 dark:border-white/10 hover:bg-red-500 hover:text-white z-10"
                    aria-label="Remove attachment"
                  >
                    <X size={10} />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className={clsx(
              "relative flex items-end gap-2 bg-secondary/50 rounded-2xl border border-black/5 dark:border-white/5 p-2 transition-all shadow-sm",
              "focus-within:ring-2 focus-within:bg-secondary/70",
              focusRingClass
          )}>
            <input 
              type="file" 
              ref={fileInputRef}
              onChange={handleFileChange}
              className="hidden"
              accept={acceptTypes}
              multiple
            />
            
            <button 
              onClick={() => fileInputRef.current?.click()}
              className="p-3 text-zinc-400 dark:text-gray-400 hover:text-zinc-800 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/5 rounded-xl transition-colors mb-[1px]"
              title={mode === AppMode.VIDEO ? "Attach video" : "Attach image"}
              disabled={isLoading}
              aria-label="Attach file"
            >
              {mode === AppMode.VIDEO ? <VideoIcon size={20} /> : <Paperclip size={20} />}
            </button>

            <textarea
              ref={textareaRef}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={placeholder}
              className="w-full bg-transparent border-0 focus:ring-0 text-zinc-900 dark:text-white placeholder-zinc-400 dark:placeholder-gray-500 resize-none py-3 min-h-[48px] max-h-[200px] leading-relaxed"
              rows={1}
              disabled={isLoading}
              autoFocus
              aria-label="Message input"
            />

            <button
              onClick={handleSend}
              disabled={!canSend}
              className={clsx(
                  "p-3 rounded-xl transition-all duration-300 mb-[1px]",
                  !canSend ? "bg-transparent text-zinc-400 dark:text-gray-600 cursor-not-allowed" : 
                  mode === AppMode.IMAGE ? "bg-purple-600 text-white hover:bg-purple-700 shadow-[0_0_15px_rgba(147,51,234,0.3)]" :
                  mode === AppMode.VIDEO ? "bg-pink-600 text-white hover:bg-pink-700 shadow-[0_0_15px_rgba(236,72,153,0.3)]" :
                  mode === AppMode.THINKING ? "bg-teal-600 text-white hover:bg-teal-700 shadow-[0_0_15px_rgba(20,184,166,0.3)]" :
                  mode === AppMode.SEARCH ? "bg-orange-600 text-white hover:bg-orange-700 shadow-[0_0_15px_rgba(234,88,12,0.3)]" :
                  mode === AppMode.FAST ? "bg-yellow-600 text-white hover:bg-yellow-700 shadow-[0_0_15px_rgba(202,138,4,0.3)]" :
                  "bg-primary text-white hover:bg-primary-hover shadow-[0_0_15px_rgba(59,130,246,0.3)]",
                  canSend && "hover:shadow-lg transform active:scale-95"
              )}
              aria-label="Send message"
            >
              {isLoading ? <Loader2 size={20} className="animate-spin" /> : <Send size={20} />}
            </button>
          </div>
          <div className="text-center mt-2.5">
              <span className={clsx(
                  "text-[10px] uppercase tracking-widest font-medium opacity-70 transition-colors",
                  mode === AppMode.IMAGE ? "text-purple-500/70" :
                  mode === AppMode.VIDEO ? "text-pink-500/70" :
                  mode === AppMode.THINKING ? "text-teal-500/70" :
                  mode === AppMode.SEARCH ? "text-orange-500/70" :
                  mode === AppMode.FAST ? "text-yellow-500/70" :
                  "text-zinc-400 dark:text-gray-600"
              )}>
                  {mode === AppMode.IMAGE ? 'Gemini 2.5 Flash Image' : 
                   mode === AppMode.VIDEO ? 'Gemini 3 Pro Video Analysis' : 
                   mode === AppMode.THINKING ? 'Gemini 3 Pro • Reasoning' :
                   mode === AppMode.SEARCH ? 'Gemini 2.5 Flash • Search' :
                   mode === AppMode.FAST ? 'Gemini 2.5 Flash Lite' :
                   'Gemini 2.5 Flash • Secure'}
              </span>
          </div>
        </div>
      </div>
    </>
  );
};

export default InputArea;