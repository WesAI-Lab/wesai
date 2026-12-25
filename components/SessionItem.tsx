import React, { memo, useRef } from 'react';
import { Pencil, Trash2, Wand2, Loader2 } from 'lucide-react';
import clsx from 'clsx';
import { Session } from '../types';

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
                "group relative flex items-center gap-2 min-w-0 overflow-hidden px-2.5 py-2 rounded-lg text-[13px] cursor-pointer transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#34d399]",
                isActive
                    ? "bg-zinc-200/75 dark:bg-white/[0.09] text-zinc-950 dark:text-[#f3f4f7] font-medium"
                    : "text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-white/[0.05] hover:text-zinc-900 dark:hover:text-zinc-100"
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
                    className="w-full bg-white dark:bg-[#1a1a1d] outline-none text-zinc-950 dark:text-zinc-100 font-medium px-1.5 py-0.5 rounded border border-[#34d399]"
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
                        <div
                            className={clsx(
                                "hidden group-hover:flex group-focus-within:flex items-center gap-0.5 shrink-0 pl-1.5",
                                isActive
                                    ? "bg-zinc-200/95 dark:bg-[#232325]"
                                    : "bg-zinc-100 dark:bg-[#1b1b1d]"
                            )}
                            onClick={(e) => e.stopPropagation()}
                        >
                            {onAutoRename && (
                                <button
                                    type="button"
                                    onClick={(e) => onAutoRename(session.id, e)}
                                    className="p-1 rounded text-zinc-500 hover:text-[#047857] dark:text-zinc-400 dark:hover:text-[#34d399] transition-colors"
                                    title="Auto-rename with AI"
                                    aria-label="Auto-rename chat"
                                >
                                    <Wand2 size={12} />
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={(e) => onStartEdit(e, session)}
                                className="p-1 rounded text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white transition-colors"
                                title="Rename"
                                aria-label="Rename chat"
                            >
                                <Pencil size={12} />
                            </button>
                            <button
                                type="button"
                                onClick={(e) => onDelete(session.id, e)}
                                className="p-1 rounded text-zinc-500 hover:text-red-600 dark:text-zinc-400 dark:hover:text-red-400 transition-colors"
                                title="Delete"
                                aria-label="Delete chat"
                            >
                                <Trash2 size={12} />
                            </button>
                        </div>
                    )}
                </>
            )}
        </div>
    );
};

export default memo(SessionItem);