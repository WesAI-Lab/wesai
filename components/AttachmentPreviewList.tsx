import React, { memo } from 'react';
import { X, Video } from 'lucide-react';
import Tooltip from './Tooltip';
import { Attachment } from '../types';

interface AttachmentPreviewListProps {
    attachments: Attachment[];
    onRemove: (idx: number) => void;
    onPreview: (data: string) => void;
}

const AttachmentPreviewList = memo(({ 
    attachments, 
    onRemove, 
    onPreview 
}: AttachmentPreviewListProps) => {
    if (attachments.length === 0) return null;
    
    return (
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
                        onClick={() => onPreview(`data:${att.mimeType};base64,${att.data}`)}
                        >
                            <img 
                            src={`data:${att.mimeType};base64,${att.data}`} 
                            alt="preview" 
                            className="w-full h-full object-cover opacity-90 group-hover:opacity-100 transition-opacity"
                            decoding="async"
                            />
                        </div>
                    )}

                    <Tooltip content="Remove" side="top">
                    <button 
                        onClick={(e) => {
                            e.stopPropagation();
                            onRemove(idx);
                        }}
                        className="absolute top-1 right-1 p-1 bg-black/50 hover:bg-red-500 text-white rounded-full opacity-0 group-hover:opacity-100 transition-all backdrop-blur-sm"
                        aria-label="Remove"
                    >
                        <X size={10} />
                    </button>
                    </Tooltip>
                </div>
            </div>
            ))}
        </div>
    );
});

export default AttachmentPreviewList;