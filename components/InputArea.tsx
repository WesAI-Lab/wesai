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
      // Adjusted min-height to 36px to match button height and reduce bulk
      textareaRef.current.style.height = `${Math.max(36, newHeight)}px`;
    }
  }, [text]);

  const handleSend = () => {
    if ((!text.trim() && attachments.length === 0) || isLoading) return;
    onSend(text, attachments);
    setText('');
    setAttachments([]);
    setErrorMsg(null);
    // Reset height manually after send
    if (textareaRef.current) textareaRef.current.style.height = '36px';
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
    
    // Close menu if it was open to trigger upload
    setIsMenuOpen(false);
  };

  const acceptTypes = mode === AppMode.IMAGE ? 'image/*' : mode === AppMode.VIDEO ? 'video/*' : 'image/*,video/*';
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

      {/* Hidden File Input (Global for component) */}
      <input 
        type="file" 
        ref={fileInputRef}
        onChange={handleFileChange}
        className="hidden"
        accept={acceptTypes}
        multiple
      />

      <div className="w-full border-t border-zinc-200 dark:border-white/10 bg-background/80 backdrop-blur-xl supports-[backdrop-filter]:bg-background/60 p-2 md:p-3 transition-colors duration-300">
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
                          <Video size={24} className="text-gray-400" />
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

          <div className="flex items-end gap-2">
              {/* Plus Button / Menu Trigger */}
              <div className="relative shrink-0">
                  <button 
                      onClick={() => setIsMenuOpen(!isMenuOpen)}
                      className={clsx(
                          "p-2 rounded-xl transition-all duration-200 mb-[1px]",
                          isMenuOpen 
                              ? "bg-zinc-200 dark:bg-white/10 text-zinc-900 dark:text-white rotate-45" 
                              : "bg-secondary hover:bg-zinc-200 dark:hover:bg-white/10 text-zinc-500 dark:text-gray-400 hover:text-zinc-900 dark:hover:text-white"
                      )}
                      aria-label="Add content or change mode"
                      title="Add content or change mode"
                  >
                      <Plus size={20} />
                  </button>

                  {/* Popover Menu */}
                  {isMenuOpen && (
                      <>
                        <div className="fixed inset-0 z-40" onClick={() => setIsMenuOpen(false)} />
                        <div className="absolute bottom-full left-0 mb-3 w-64 bg-surface/90 backdrop-blur-xl border border-zinc-200 dark:border-white/10 rounded-2xl shadow-2xl z-50 p-2 overflow-hidden animate-in slide-in-from-bottom-2 fade-in duration-200 origin-bottom-left">
                            
                            <div className="px-3 py-2 text-[10px] font-bold text-zinc-400 dark:text-zinc-500 uppercase tracking-widest">
                                Actions
                            </div>
                            <button
                                onClick={() => fileInputRef.current?.click()}
                                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 text-left transition-colors text-sm text-zinc-800 dark:text-zinc-200 group"
                            >
                                <div className="p-1.5 rounded-lg bg-blue-500/10 text-blue-500 group-hover:bg-blue-500 group-hover:text-white transition-colors">
                                    <Upload size={16} />
                                </div>
                                <div className="flex flex-col">
                                    <span className="font-medium">Upload Media</span>
                                    <span className="text-[10px] text-zinc-400 dark:text-zinc-500">Attach files to current chat</span>
                                </div>
                            </button>

                            <div className="my-2 border-t border-black/5 dark:border-white/5" />

                            <div className="px-3 py-2 text-[10px] font-bold text-zinc-400 dark:text-zinc-500 uppercase tracking-widest">
                                Modes
                            </div>
                            
                            <div className="max-h-[240px] overflow-y-auto custom-scrollbar space-y-0.5">
                                {[
                                    { m: AppMode.CHAT, label: 'Standard Chat', desc: 'Gemini 2.5 Flash', icon: MessageSquare, color: 'text-blue-500', bg: 'bg-blue-500/10' },
                                    { m: AppMode.FAST, label: 'Fast Response', desc: 'Gemini 2.5 Flash Lite', icon: Zap, color: 'text-yellow-500', bg: 'bg-yellow-500/10' },
                                    { m: AppMode.THINKING, label: 'Deep Reasoning', desc: 'Gemini 3 Pro', icon: Brain, color: 'text-teal-500', bg: 'bg-teal-500/10' },
                                    { m: AppMode.SEARCH, label: 'Web Search', desc: 'Google Search Grounding', icon: Globe, color: 'text-orange-500', bg: 'bg-orange-500/10' },
                                    { m: AppMode.VIDEO, label: 'Video Analysis', desc: 'Vision & Understanding', icon: Video, color: 'text-pink-500', bg: 'bg-pink-500/10' },
                                    { m: AppMode.IMAGE, label: 'Generate Image', desc: 'Text to Image', icon: Image, color: 'text-purple-500', bg: 'bg-purple-500/10' },
                                ].map((opt) => (
                                    <button
                                        key={opt.m}
                                        onClick={() => {
                                            onSetMode(opt.m);
                                            setIsMenuOpen(false);
                                        }}
                                        className={clsx(
                                            "w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-colors text-sm group",
                                            mode === opt.m 
                                                ? "bg-black/5 dark:bg-white/10 text-zinc-900 dark:text-white" 
                                                : "hover:bg-black/5 dark:hover:bg-white/5 text-zinc-600 dark:text-zinc-400"
                                        )}
                                    >
                                        <div className={clsx("p-1.5 rounded-lg transition-colors", opt.bg, opt.color)}>
                                            <opt.icon size={16} />
                                        </div>
                                        <div className="flex flex-col">
                                            <span className="font-medium">{opt.label}</span>
                                            <span className="text-[10px] opacity-70">{opt.desc}</span>
                                        </div>
                                        {mode === opt.m && (
                                            <div className="ml-auto w-1.5 h-1.5 rounded-full bg-current" />
                                        )}
                                    </button>
                                ))}
                            </div>
                        </div>
                      </>
                  )}
              </div>

              {/* Main Input Field */}
              <div className={clsx(
                  "relative flex-1 flex items-end gap-2 bg-secondary/50 rounded-2xl border border-black/5 dark:border-white/5 p-2 transition-all shadow-sm",
                  "focus-within:ring-2 focus-within:bg-secondary/70",
                  focusRingClass
              )}>
                <textarea
                  ref={textareaRef}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder={placeholder}
                  // Adjusted py-1.5 and min-h-[36px] to reduce height further
                  className="w-full bg-transparent border-0 focus:ring-0 text-zinc-900 dark:text-white placeholder-zinc-400 dark:placeholder-gray-500 resize-none py-1.5 min-h-[36px] max-h-[200px] leading-normal"
                  rows={1}
                  disabled={isLoading}
                  autoFocus
                  aria-label="Message input"
                />

                <button
                  onClick={handleSend}
                  disabled={!canSend}
                  className={clsx(
                      "p-2 rounded-xl transition-all duration-300 mb-[1px]",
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