import React, { memo, useRef } from 'react';
import { Pencil, Trash2, Wand2, Loader2 } from 'lucide-react';
import clsx from 'clsx';
import { Session } from '../types';
import { HOVER_TOKENS, HoverActionGroup, HoverIconButton } from './HoverActions';

interface SessionItemProps {
    session: Session;
    isActive: boolean;
    isRenaming?: boolean;
    editingId: string | null;
    onSelect: (id: string) => void;
    onStartEdit: (e: React.MouseEvent, session: Session) => void;
    onAutoRename?: (id: string, e: React.MouseEvent) => void;
    onDelete: (id: string, e: React.MouseEvent) => void;
    onSaveEdit: (id: string) => void;
    onCancelEdit: () => void;
    editTitle: string;
    setEditTitle: (title: string) => void;
}

const SessionItem: React.FC<SessionItemProps> = ({
    session,
    isActive,
    isRenaming = false,
    editingId,
    onSelect,
    onStartEdit,
    onAutoRename,
    onDelete,
    onSaveEdit,
    onCancelEdit,
    editTitle,
    setEditTitle
}) => {
    const cancelRef = useRef(false);
    const isEditing = editingId === session.id;

    return (
        <div
            role="button"
            tabIndex={0}
            className={clsx(
                "group relative flex items-center gap-1.5 min-w-0 overflow-hidden px-2.5 py-2 rounded-lg text-[13px] cursor-pointer transition-colors duration-150",
                HOVER_TOKENS.focusRing,
                isActive
                    ? HOVER_TOKENS.sidebarRowActive
                    : clsx("text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100", HOVER_TOKENS.sidebarRow)
            )}
            onClick={() => {
                if (!isEditing) onSelect(session.id);
            }}
            onKeyDown={(e) => {
                if (!isEditing && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    onSelect(session.id);
                }
            }}
            title={session.title}
        >
            {isEditing ? (
                <input
                    type="text"
                    value={editTitle}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => setEditTitle(e.target.value)}
                    onBlur={() => {
                        if (cancelRef.current) {
                            cancelRef.current = false;
                            return;
                        }
                        onSaveEdit(session.id);
                    }}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                            e.preventDefault();
                            cancelRef.current = true;
                            onSaveEdit(session.id);
                        } else if (e.key === 'Escape') {
                            e.preventDefault();
                            cancelRef.current = true;
                            onCancelEdit();
                        }
                    }}
                    autoFocus
                    aria-label="Edit chat title"
                    className="w-full min-w-0 bg-white dark:bg-[#1a1a1d] outline-none text-zinc-950 dark:text-zinc-100 font-medium px-1.5 py-0.5 rounded border border-[#34d399]"
                />
            ) : (
                <>
                    <span
                        className={clsx(
                            "truncate min-w-0 flex-1 transition-opacity duration-150",
                            isRenaming && "opacity-60"
                        )}
                    >
                        {session.title}
                    </span>

                    {isRenaming ? (
                        <Loader2
                            size={13}
                            className="shrink-0 animate-spin text-[#34d399]"
                            aria-label="Generating title"
                        />
                    ) : (
                        <HoverActionGroup
                            reveal="hover-collapse"
                            onClick={(e) => e.stopPropagation()}
                        >
                            {onAutoRename && (
                                <HoverIconButton
                                    size="xs"
                                    tone="brand"
                                    tooltip="Auto-rename"
                                    tooltipSide="top"
                                    onClick={(e) => onAutoRename(session.id, e)}
                                    aria-label="Auto-rename chat"
                                >
                                    <Wand2 size={12} />
                                </HoverIconButton>
                            )}
                            <HoverIconButton
                                size="xs"
                                tone="neutral"
                                tooltip="Rename"
                                tooltipSide="top"
                                onClick={(e) => onStartEdit(e, session)}
                                aria-label="Rename chat"
                            >
                                <Pencil size={12} />
                            </HoverIconButton>
                            <HoverIconButton
                                size="xs"
                                tone="danger"
                                tooltip="Delete"
                                tooltipSide="top"
                                onClick={(e) => onDelete(session.id, e)}
                                aria-label="Delete chat"
                            >
                                <Trash2 size={12} />
                            </HoverIconButton>
                        </HoverActionGroup>
                    )}
                </>
            )}
        </div>
    );
};

export default memo(SessionItem);