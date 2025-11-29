import React, { memo } from 'react';
import { Attachment } from '../types';

interface AttachmentGridProps {
    attachments: Attachment[];
    onPreview: (src: string) => void;
}

const AttachmentGrid: React.FC<AttachmentGridProps> = ({ attachments, onPreview }) => {
    if (!attachments || attachments.length === 0) return null;

    return (
        <div className="mt-4 flex flex-wrap gap-3">
            {attachments.map((att, idx) => (
                <div 
                    key={idx} 
                    className="relative rounded-xl overflow-hidden border border-zinc-200 dark:border-white/10 shadow-sm group bg-black/5 dark:bg-white/5 cursor-pointer gpu-accelerated"
                    onClick={() => !att.mimeType.startsWith('video/') && onPreview(`data:${att.mimeType};base64,${att.data}`)}
                >
                    {att.mimeType.startsWith('video/') ? (
                        <video 
                            src={`data:${att.mimeType};base64,${att.data}`} 
                            controls 
                            className="max-w-xs max-h-[200px]" 
                            preload="metadata"
                        />
                    ) : (
                        <img 
                            src={`data:${att.mimeType};base64,${att.data}`} 
                            className="h-24 w-auto object-cover group-hover:scale-105 transition-transform duration-500" 
                            alt="attachment" 
                            loading="lazy"
                            decoding="async"
                        />
                    )}
                </div>
            ))}
        </div>
    );
};

export default memo(AttachmentGrid);