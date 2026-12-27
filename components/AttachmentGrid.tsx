import React, { memo } from 'react';
import { Attachment } from '../types';
import { getFileTypeStyling } from '../utils/uiConstants';
import { useArtifact } from '../contexts/ArtifactContext';

interface AttachmentGridProps {
    attachments: Attachment[];
    onPreview: (src: string) => void;
}

const AttachmentGrid: React.FC<AttachmentGridProps> = ({ attachments, onPreview }) => {
    const { openArtifact } = useArtifact();
    if (!attachments || attachments.length === 0) return null;

    return (
        <div className="mt-4 flex flex-wrap gap-3">
            {attachments.map((att, idx) => {
                const isVideo = att.mimeType.startsWith('video/');
                const isImage = att.mimeType.startsWith('image/');
                const isPdf = att.mimeType === 'application/pdf' || Boolean(att.fileName?.toLowerCase().endsWith('.pdf'));
                const isDoc = !isVideo && !isImage;

                if (isDoc) {
                    const { icon: DocIcon, color, bg, border } = getFileTypeStyling(att.mimeType, att.fileName);
                    const handleOpenPdf = () => {
                        if (!isPdf || !att.data) return;
                        openArtifact({
                            id: `pdf:${att.fileName || idx}:${att.data.length}`,
                            title: att.fileName || 'PDF Document',
                            language: 'pdf',
                            kind: 'pdf',
                            content: att.data.startsWith('data:')
                                ? att.data
                                : `data:application/pdf;base64,${att.data}`,
                            fileName: att.fileName || 'document.pdf',
                            initialView: 'preview',
                        });
                    };

                    if (isPdf && att.data) {
                        return (
                            <button
                                key={idx}
                                type="button"
                                onClick={handleOpenPdf}
                                className={`flex items-center gap-3 px-3 py-2.5 rounded-xl border max-w-[220px] text-left cursor-pointer hover:opacity-90 transition-opacity focus:outline-none focus-visible:ring-2 focus-visible:ring-[#34d399] ${color} ${bg} ${border}`}
                            >
                                <DocIcon size={18} aria-hidden="true" />
                                <div className="flex-1 min-w-0">
                                    <div className="text-xs font-medium truncate text-zinc-900 dark:text-zinc-100">
                                        {att.fileName || 'Document'}
                                    </div>
                                    <div className="text-[10px] text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">
                                        Preview PDF
                                    </div>
                                </div>
                            </button>
                        );
                    }

                    return (
                        <div 
                            key={idx}
                            className={`flex items-center gap-3 px-3 py-2.5 rounded-xl border max-w-[220px] ${color} ${bg} ${border}`}
                        >
                            <DocIcon size={18} aria-hidden="true" />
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

                if (isVideo) {
                    return (
                        <div 
                            key={idx} 
                            className="relative rounded-xl overflow-hidden border border-zinc-200 dark:border-white/10 shadow-sm group bg-black/5 dark:bg-white/5 gpu-accelerated"
                        >
                            <div className="relative">
                                <video 
                                    src={`data:${att.mimeType};base64,${att.data}`} 
                                    controls 
                                    className="max-w-xs max-h-[200px]" 
                                    preload="metadata"
                                    aria-label={att.fileName ? `Video attachment: ${att.fileName}` : `Video attachment ${idx + 1}`}
                                />
                            </div>
                        </div>
                    );
                }

                return (
                    <button 
                        key={idx} 
                        type="button"
                        className="relative rounded-xl overflow-hidden border border-zinc-200 dark:border-white/10 shadow-sm group bg-black/5 dark:bg-white/5 cursor-pointer gpu-accelerated focus:outline-none focus-visible:ring-2 focus-visible:ring-[#34d399]"
                        onClick={() => onPreview(`data:${att.mimeType};base64,${att.data}`)}
                        aria-label={att.fileName ? `Preview image ${att.fileName}` : `Preview attached image ${idx + 1}`}
                    >
                        <img 
                            src={`data:${att.mimeType};base64,${att.data}`} 
                            className="h-24 w-auto object-cover group-hover:scale-105 transition-transform duration-500" 
                            alt={att.fileName ? `Attached image: ${att.fileName}` : `Attached image ${idx + 1}`}
                            loading="lazy"
                            decoding="async"
                        />
                    </button>
                );
            })}
        </div>
    );
};

export default memo(AttachmentGrid);