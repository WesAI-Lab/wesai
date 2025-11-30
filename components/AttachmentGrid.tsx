import React, { memo } from 'react';
import { Attachment } from '../types';
import { FileText, FileSpreadsheet, FileJson, FileCode, PlayCircle } from 'lucide-react';

interface AttachmentGridProps {
    attachments: Attachment[];
    onPreview: (src: string) => void;
}

const getFileIcon = (mimeType: string, fileName?: string) => {
    if (mimeType.includes('pdf')) return { icon: FileText, color: 'text-red-500 bg-red-500/10 border-red-500/20' };
    if (mimeType.includes('csv') || mimeType.includes('sheet')) return { icon: FileSpreadsheet, color: 'text-green-500 bg-green-500/10 border-green-500/20' };
    if (mimeType.includes('json')) return { icon: FileJson, color: 'text-amber-500 bg-amber-500/10 border-amber-500/20' };
    if (fileName && /\.(js|ts|tsx|jsx|py|html|css)$/.test(fileName)) return { icon: FileCode, color: 'text-blue-500 bg-blue-500/10 border-blue-500/20' };
    return { icon: FileText, color: 'text-zinc-500 bg-zinc-500/10 border-zinc-500/20' };
};

const AttachmentGrid: React.FC<AttachmentGridProps> = ({ attachments, onPreview }) => {
    if (!attachments || attachments.length === 0) return null;

    return (
        <div className="mt-4 flex flex-wrap gap-3">
            {attachments.map((att, idx) => {
                const isVideo = att.mimeType.startsWith('video/');
                const isImage = att.mimeType.startsWith('image/');
                const isDoc = !isVideo && !isImage;

                if (isDoc) {
                    const { icon: DocIcon, color: styleClass } = getFileIcon(att.mimeType, att.fileName);
                    return (
                        <div 
                            key={idx}
                            className={`flex items-center gap-3 px-3 py-2.5 rounded-xl border ${styleClass} max-w-[200px]`}
                        >
                            <DocIcon size={18} />
                            <div className="flex-1 min-w-0">
                                <div className="text-xs font-medium truncate text-zinc-900 dark:text-zinc-100">
                                    {att.fileName || 'Document'}
                                </div>
                                <div className="text-[10px] text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">
                                    Analyzed
                                </div>
                            </div>
                        </div>
                    );
                }

                return (
                    <div 
                        key={idx} 
                        className="relative rounded-xl overflow-hidden border border-zinc-200 dark:border-white/10 shadow-sm group bg-black/5 dark:bg-white/5 cursor-pointer gpu-accelerated"
                        onClick={() => !isVideo && onPreview(`data:${att.mimeType};base64,${att.data}`)}
                    >
                        {isVideo ? (
                            <div className="relative">
                                <video 
                                    src={`data:${att.mimeType};base64,${att.data}`} 
                                    controls 
                                    className="max-w-xs max-h-[200px]" 
                                    preload="metadata"
                                />
                            </div>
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
                );
            })}
        </div>
    );
};

export default memo(AttachmentGrid);