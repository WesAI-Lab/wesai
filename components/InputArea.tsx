import React, { useState, useRef, useEffect, KeyboardEvent } from 'react';
import { Send, Paperclip, X, Loader2, Video as VideoIcon, UploadCloud } from 'lucide-react';
import { Attachment } from '../types';
import { MAX_VIDEO_SIZE_BYTES } from '../constants';
import clsx from 'clsx';

interface InputAreaProps {
  onSend: (text: string, attachments: Attachment[]) => void;
  isLoading: boolean;
  mode: 'chat' | 'image' | 'video';
}

const InputArea: React.FC<InputAreaProps> = ({ onSend, isLoading, mode }) => {
  const [text, setText] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  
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

  const processFiles = async (files: File[]) => {
    setErrorMsg(null);
    
    // Filter valid types based on mode
    const validFiles = files.filter(f => {
        if (mode === 'video') return f.type.startsWith('video/') || f.type.startsWith('image/');
        return f.type.startsWith('image/');
    });

    if (validFiles.length === 0 && files.length > 0) {
        setErrorMsg(mode === 'video' ? "Please upload video or image files." : "Please upload image files.");
        return;
    }

    // Check sizes for videos
    const invalidVideo = validFiles.find(f => f.type.startsWith('video/') && f.size > MAX_VIDEO_SIZE_BYTES);
    if (invalidVideo) {
        setErrorMsg(`Video "${invalidVideo.name}" exceeds the 20MB limit.`);
        return;
    }

    const filePromises = validFiles.map(file => {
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
    await processFiles(Array.from(e.target.files));
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleDragOver = (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragging(false);
  };

  const handleDrop = async (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragging(false);
      
      if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          await processFiles(Array.from(e.dataTransfer.files));
      }
  };

  const acceptTypes = mode === 'image' ? 'image/*' : mode === 'video' ? 'video/*,image/*' : 'image/*';
  const placeholder = mode === 'image' 
    ? "Describe the image you want to generate..." 
    : mode === 'video' 
      ? "Upload a video or image..." 
      : "Ask WesAI something...";

  return (
    <div className="w-full border-t border-white/10 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 p-4">
      <div className="max-w-4xl mx-auto">
        
        {/* Error Message */}
        {errorMsg && (
            <div className="mb-2 p-2 rounded bg-red-900/30 text-red-400 text-xs border border-red-900/50 flex items-center gap-2 animate-in slide-in-from-bottom-2">
                <X size={14} className="cursor-pointer" onClick={() => setErrorMsg(null)} />
                {errorMsg}
            </div>
        )}

        {/* Attachment Previews */}
        {attachments.length > 0 && (
          <div className="flex gap-3 mb-3 overflow-x-auto py-2 custom-scrollbar px-1">
            {attachments.map((att, idx) => (
              <div key={idx} className="relative group flex-shrink-0 animate-in zoom-in-95 duration-200">
                {att.mimeType.startsWith('video/') ? (
                    <div className="h-16 w-16 bg-black/40 rounded-xl border border-white/10 flex items-center justify-center">
                        <VideoIcon size={24} className="text-gray-400" />
                    </div>
                ) : (
                    <img 
                    src={`data:${att.mimeType};base64,${att.data}`} 
                    alt="preview" 
                    className="h-16 w-16 object-cover rounded-xl border border-white/10 shadow-lg"
                    />
                )}
                
                <button 
                  onClick={() => setAttachments(prev => prev.filter((_, i) => i !== idx))}
                  className="absolute -top-2 -right-2 bg-secondary text-white border border-white/10 rounded-full p-1 opacity-0 group-hover:opacity-100 transition-all hover:bg-red-500 shadow-md"
                  aria-label="Remove attachment"
                >
                  <X size={12} />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Main Input Container with Drag & Drop */}
        <div 
            className={clsx(
                "relative flex items-end gap-2 rounded-2xl border p-2 transition-all duration-200 shadow-lg overflow-hidden",
                isDragging 
                    ? "bg-primary/10 border-primary border-dashed ring-2 ring-primary/20" 
                    : "bg-secondary/50 border-white/5 focus-within:bg-secondary focus-within:border-white/10 focus-within:ring-1 focus-within:ring-white/20"
            )}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
        >
          {/* Drag Overlay Text */}
          {isDragging && (
              <div className="absolute inset-0 flex items-center justify-center bg-background/80 backdrop-blur-sm z-10 pointer-events-none">
                  <div className="flex items-center gap-2 text-primary font-medium">
                      <UploadCloud size={20} className="animate-bounce" />
                      Drop files to attach
                  </div>
              </div>
          )}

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
            className="p-3 text-gray-400 hover:text-white hover:bg-white/10 rounded-xl transition-colors mb-[1px]"
            title={mode === 'video' ? "Attach video or image" : "Attach image"}
            disabled={isLoading}
            aria-label="Attach file"
          >
            {mode === 'video' ? <VideoIcon size={20} /> : <Paperclip size={20} />}
          </button>

          <textarea
            ref={textareaRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            className="w-full bg-transparent border-0 focus:ring-0 text-white placeholder-gray-500 resize-none py-3 min-h-[48px] max-h-[200px]"
            rows={1}
            disabled={isLoading}
            autoFocus
            aria-label="Message input"
          />

          <button
            onClick={handleSend}
            disabled={(!text.trim() && attachments.length === 0) || isLoading}
            className={`p-3 rounded-xl transition-all mb-[1px] ${
              (!text.trim() && attachments.length === 0) || isLoading 
                ? 'bg-white/5 text-gray-500 cursor-not-allowed' 
                : 'bg-primary text-white hover:bg-primary-hover shadow-[0_0_15px_rgba(59,130,246,0.5)]'
            }`}
            aria-label="Send message"
          >
            {isLoading ? <Loader2 size={20} className="animate-spin" /> : <Send size={20} />}
          </button>
        </div>
        <div className="text-center mt-2 flex justify-between items-center px-2">
            <span className="text-xs text-gray-600 hidden md:block">
                Shift + Enter for new line
            </span>
            <span className="text-xs text-gray-500 font-mono mx-auto md:mx-0">
                {mode === 'image' ? 'Gemini 2.5 Flash Image' : mode === 'video' ? 'Gemini 3 Pro Preview' : 'Gemini 2.5 Flash'}
            </span>
        </div>
      </div>
    </div>
  );
};

export default InputArea;