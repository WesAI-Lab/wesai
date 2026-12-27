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

                    return (
                        <div 
                            key={idx}
                            onClick={isPdf && att.data ? handleOpenPdf : undefined}
                            role={isPdf && att.data ? 'button' : undefined}
                            tabIndex={isPdf && att.data ? 0 : undefined}
                            onKeyDown={(e) => {
                                if (isPdf && att.data && (e.key === 'Enter' || e.key === ' ')) {
                                    e.preventDefault();
                                    handleOpenPdf();
                                }
                            }}
                            className={`flex items-center gap-3 px-3 py-2.5 rounded-xl border max-w-[220px] ${color} ${bg} ${border} ${
                                isPdf && att.data ? 'cursor-pointer hover:opacity-90 transition-opacity' : ''
                            }`}
                        >
                            <DocIcon size={18} />
                            <div className="flex-1 min-w-0">
                                <div className="text-xs font-medium truncate text-zinc-900 dark:text-zinc-100">
                                    {att.fileName || 'Document'}
                                </div>
                                <div className="text-[10px] text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">
                                    {isPdf && att.data ? 'Preview PDF' : 'Analyzed'}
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
                        role={!isVideo ? 'button' : undefined}
                        tabIndex={!isVideo ? 0 : undefined}
                        onKeyDown={(e) => {
                            if (!isVideo && (e.key === 'Enter' || e.key === ' ')) {
                                e.preventDefault();
                                onPreview(`data:${att.mimeType};base64,${att.data}`);
                            }
                        }}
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