import React, { memo, useState } from 'react';
import { Pencil, Loader2 } from 'lucide-react';
import { Attachment } from '../types';
import { getFileTypeStyling } from '../utils/uiConstants';
import { useArtifact } from '../contexts/ArtifactContext';
import { useToast } from '../contexts/ToastContext';
import {
    convertAttachmentToArtifact,
    getAttachmentArtifactCapability,
} from '../utils/attachmentArtifactUtils';

interface AttachmentGridProps {
    attachments: Attachment[];
    onPreview: (src: string) => void;
    sessionId?: string;
    messageId?: string;
}

const AttachmentGrid: React.FC<AttachmentGridProps> = ({
    attachments,
    onPreview,
    sessionId,
    messageId,
}) => {
    const { openArtifact } = useArtifact();
    const { addToast } = useToast();
    const [openingIdx, setOpeningIdx] = useState<number | null>(null);

    if (!attachments || attachments.length === 0) return null;

    const handleOpenDocArtifact = async (att: Attachment, idx: number) => {
        if (!att.data || openingIdx !== null) return;
        setOpeningIdx(idx);
        try {
            const artifact = await convertAttachmentToArtifact(att, {
                idPrefix: `msg:${messageId || 'att'}:${idx}:${att.fileName || 'doc'}:${att.data.length}`,
                sessionId,
                messageId,
            });
            if (!artifact) {
                addToast('Unable to open this file in the artifact editor.', 'error');
                return;
            }
            openArtifact(artifact);
        } catch (err) {
            console.error('Failed to open attachment as artifact:', err);
            addToast('Could not parse file into an editable artifact.', 'error');
        } finally {
            setOpeningIdx(null);
        }
    };

    return (
        <div className="mt-4 flex flex-wrap gap-3">
            {attachments.map((att, idx) => {
                const isVideo = att.mimeType.startsWith('video/');
                const isSvg = att.mimeType === 'image/svg+xml' || (att.fileName || '').toLowerCase().endsWith('.svg');
                const isImage = att.mimeType.startsWith('image/') && !isSvg;
                const isDoc = !isVideo && !isImage;

                if (isDoc) {
                    const { icon: DocIcon, color, bg, border } = getFileTypeStyling(att.mimeType, att.fileName);
                    const capability = getAttachmentArtifactCapability(att);
                    const isOpening = openingIdx === idx;

                    if (att.data && capability.supported) {
                        return (
                            <button
                                key={idx}
                                type="button"
                                onClick={() => void handleOpenDocArtifact(att, idx)}
                                disabled={isOpening}
                                aria-label={`${capability.actionLabel}: ${att.fileName || 'Document'}`}
                                className={`flex items-center gap-3 px-3 py-2.5 min-h-[44px] rounded-xl border max-w-[240px] text-left cursor-pointer hover:opacity-90 active:scale-[0.98] transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60 ${color} ${bg} ${border}`}
                            >
                                {isOpening ? (
                                    <Loader2 size={18} className="animate-spin shrink-0" aria-hidden="true" />
                                ) : (
                                    <DocIcon size={18} className="shrink-0" aria-hidden="true" />
                                )}
                                <div className="flex-1 min-w-0">
                                    <div className="text-xs font-medium truncate text-zinc-900 dark:text-zinc-100">
                                        {att.fileName || 'Document'}
                                    </div>
                                    <div className="text-[10px] text-zinc-600 dark:text-zinc-300 uppercase tracking-wider flex items-center gap-1">
                                        <span>{isOpening ? 'Opening…' : capability.actionLabel}</span>
                                        {!capability.isPdf && !isOpening && (
                                            <Pencil size={9} aria-hidden="true" className="opacity-75 shrink-0" />
                                        )}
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
                                    Attached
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
                        className="relative rounded-xl overflow-hidden border border-zinc-200 dark:border-white/10 shadow-sm group bg-black/5 dark:bg-white/5 cursor-pointer gpu-accelerated focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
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