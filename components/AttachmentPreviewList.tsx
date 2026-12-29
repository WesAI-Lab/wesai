import React, { memo, useState } from 'react';
import { X, Video, Pencil, Loader2 } from 'lucide-react';
import Tooltip from './Tooltip';
import { Attachment } from '../types';
import { getFileTypeStyling } from '../utils/uiConstants';
import { useArtifact } from '../contexts/ArtifactContext';
import { useToast } from '../contexts/ToastContext';
import {
    convertAttachmentToArtifact,
    getAttachmentArtifactCapability,
} from '../utils/attachmentArtifactUtils';

interface AttachmentPreviewListProps {
    attachments: Attachment[];
    onRemove: (idx: number) => void;
    onPreview: (data: string) => void;
}

const AttachmentPreviewList = memo(({
    attachments,
    onRemove,
    onPreview,
}: AttachmentPreviewListProps) => {
    const { openArtifact } = useArtifact();
    const { addToast } = useToast();
    const [openingIdx, setOpeningIdx] = useState<number | null>(null);

    if (attachments.length === 0) return null;

    const handleOpenDoc = async (att: Attachment, idx: number) => {
        if (!att.data || openingIdx !== null) return;
        setOpeningIdx(idx);
        try {
            const artifact = await convertAttachmentToArtifact(att, {
                idPrefix: `pending:${idx}:${att.fileName || 'doc'}:${att.data.length}`,
            });
            if (!artifact) {
                addToast('Unable to open this file in the artifact editor.', 'error');
                return;
            }
            openArtifact(artifact);
        } catch (err) {
            console.error('Failed to open pending attachment:', err);
            addToast('Could not open file in artifact editor.', 'error');
        } finally {
            setOpeningIdx(null);
        }
    };

    return (
        <div className="flex gap-2 mb-3 overflow-x-auto py-1 px-1 custom-scrollbar">
            {attachments.map((att, idx) => {
                const isVideo = att.mimeType.startsWith('video/');
                const isSvg = att.mimeType === 'image/svg+xml' || (att.fileName || '').toLowerCase().endsWith('.svg');
                const isImage = att.mimeType.startsWith('image/') && !isSvg;
                const isDoc = !isVideo && !isImage;
                const capability = getAttachmentArtifactCapability(att);
                const isOpening = openingIdx === idx;

                const { icon: DocIcon, color } = getFileTypeStyling(att.mimeType, att.fileName);

                return (
                    <div key={idx} className="relative group flex-shrink-0 animate-in fade-in zoom-in-95 duration-200">
                        <div className="relative w-24 h-20 rounded-xl overflow-hidden border border-zinc-200 dark:border-white/10 shadow-sm bg-zinc-50 dark:bg-[#1a1a1a] flex flex-col items-center justify-center group-hover:ring-1 group-hover:ring-primary/30 transition-all p-2">
                            {/* Video Preview */}
                            {isVideo && (
                                <div className="flex flex-col items-center gap-1">
                                    <Video size={20} className="text-zinc-400" />
                                    <span className="text-[9px] font-mono text-zinc-500 uppercase">Video</span>
                                </div>
                            )}

                            {/* Image Preview */}
                            {isImage && (
                                <button
                                    type="button"
                                    className="absolute inset-0 cursor-zoom-in focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
                                    onClick={() => onPreview(`data:${att.mimeType};base64,${att.data}`)}
                                    aria-label={att.fileName ? `Preview attachment ${att.fileName}` : `Preview attachment ${idx + 1}`}
                                >
                                    <img
                                        src={`data:${att.mimeType};base64,${att.data}`}
                                        alt={att.fileName ? `Pending attachment: ${att.fileName}` : `Pending image attachment ${idx + 1}`}
                                        className="w-full h-full object-cover opacity-90 group-hover:opacity-100 transition-opacity"
                                        decoding="async"
                                    />
                                </button>
                            )}

                            {/* Document / CSV / Excel / Code Preview & Edit */}
                            {isDoc && att.data && capability.supported ? (
                                <button
                                    type="button"
                                    onClick={() => void handleOpenDoc(att, idx)}
                                    disabled={isOpening}
                                    aria-label={`${capability.actionLabel}: ${att.fileName || 'Document'}`}
                                    title={`${capability.actionLabel} in Artifact Panel`}
                                    className="absolute inset-0 flex flex-col items-center justify-center text-center gap-1 w-full h-full p-2 cursor-pointer hover:bg-zinc-100/80 dark:hover:bg-white/[0.06] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
                                >
                                    {isOpening ? (
                                        <Loader2 size={18} className="animate-spin text-zinc-500" aria-hidden="true" />
                                    ) : (
                                        <DocIcon size={18} className={color} aria-hidden="true" />
                                    )}
                                    <span className="text-[9px] text-zinc-700 dark:text-zinc-200 font-medium truncate w-full px-1">
                                        {att.fileName || 'Document'}
                                    </span>
                                    <span className="inline-flex items-center gap-0.5 text-[9px] text-accent-ink font-medium">
                                        <Pencil size={8} aria-hidden="true" />
                                        <span>{capability.isPdf ? 'Preview' : 'Edit'}</span>
                                    </span>
                                </button>
                            ) : isDoc ? (
                                <div className="flex flex-col items-center justify-center text-center gap-1.5 w-full">
                                    <DocIcon size={20} className={color} />
                                    <span className="text-[9px] text-zinc-600 dark:text-zinc-300 font-medium truncate w-full px-1">
                                        {att.fileName || 'Document'}
                                    </span>
                                </div>
                            ) : null}

                            <Tooltip content="Remove" side="top">
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        onRemove(idx);
                                    }}
                                    className="absolute top-1 right-1 p-1 bg-black/50 hover:bg-red-500 text-white rounded-full opacity-90 sm:opacity-0 sm:group-hover:opacity-100 transition-all backdrop-blur-sm z-10"
                                    aria-label={`Remove ${att.fileName || 'attachment'}`}
                                >
                                    <X size={10} />
                                </button>
                            </Tooltip>
                        </div>
                    </div>
                );
            })}
        </div>
    );
});

export default AttachmentPreviewList;