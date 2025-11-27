import React, { useState, useRef, useEffect, KeyboardEvent } from 'react';
import { Send, Paperclip, X, Loader2, Video as VideoIcon } from 'lucide-react';
import { Attachment, AppMode } from '../types';
import { MAX_VIDEO_SIZE_BYTES } from '../constants';

interface InputAreaProps {
  onSend: (text: string, attachments: Attachment[]) => void;
  isLoading: boolean;
  mode: AppMode;
}

const InputArea: React.FC<InputAreaProps> = ({ onSend, isLoading, mode }) => {
  const [text, setText] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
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

    const files = Array.from(e.target.files);
    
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
      : "Ask WesAI something...";

  return (
    <div className="w-full border-t border-white/10 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 p-3 md:p-4">
      <div className="max-w-4xl mx-auto">
        
        {/* Error Message */}
        {errorMsg && (
            <div className="mb-2 p-2 rounded bg-red-900/30 text-red-400 text-xs border border-red-900/50">
                {errorMsg}
            </div>
        )}

        {/* Attachment Previews */}
        {attachments.length > 0 && (
          <div className="flex gap-2 mb-2 overflow-x-auto py-2 custom-scrollbar">
            {attachments.map((att, idx) => (
              <div key={idx} className="relative group flex-shrink-0">
                {att.mimeType.startsWith('video/') ? (
                    <div className="h-16 w-16 bg-black/40 rounded-lg border border-white/10 flex items-center justify-center">
                        <VideoIcon size={24} className="text-gray-400" />
                    </div>
                ) : (
                    <img 
                    src={`data:${att.mimeType};base64,${att.data}`} 
                    alt="preview" 
                    className="h-16 w-16 object-cover rounded-lg border border-white/10"
                    />
                )}
                
                <button 
                  onClick={() => setAttachments(prev => prev.filter((_, i) => i !== idx))}
                  className="absolute -top-1 -right-1 bg-red-500 rounded-full p-0.5 opacity-0 group-hover:opacity-100 transition-opacity shadow-sm"
                  aria-label="Remove attachment"
                >
                  <X size={12} className="text-white" />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="relative flex items-end gap-2 bg-secondary/50 rounded-xl border border-white/5 p-2 focus-within:ring-2 focus-within:ring-primary/50 transition-all shadow-lg">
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
            className="p-3 text-gray-400 hover:text-white hover:bg-white/5 rounded-lg transition-colors mb-[1px]"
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
            className="w-full bg-transparent border-0 focus:ring-0 text-white placeholder-gray-500 resize-none py-3 min-h-[48px] max-h-[200px]"
            rows={1}
            disabled={isLoading}
            autoFocus
            aria-label="Message input"
          />

          <button
            onClick={handleSend}
            disabled={(!text.trim() && attachments.length === 0) || isLoading}
            className={`p-3 rounded-lg transition-all mb-[1px] ${
              (!text.trim() && attachments.length === 0) || isLoading 
                ? 'bg-white/5 text-gray-500 cursor-not-allowed' 
                : 'bg-primary text-white hover:bg-primary-hover shadow-[0_0_15px_rgba(59,130,246,0.5)]'
            }`}
            aria-label="Send message"
          >
            {isLoading ? <Loader2 size={20} className="animate-spin" /> : <Send size={20} />}
          </button>
        </div>
        <div className="text-center mt-2">
            <span className="text-xs text-gray-500 font-mono">
                {mode === AppMode.IMAGE ? 'Gemini 2.5 Flash Image Model' : mode === AppMode.VIDEO ? 'Gemini 3 Pro Preview • Video Analysis' : 'Gemini 2.5 Flash • Context aware • Secure'}
            </span>
        </div>
      </div>
    </div>
  );
};

export default InputArea;