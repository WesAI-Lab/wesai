import React, { memo, useRef, useState, useEffect } from 'react';
import {
    Pencil,
    Trash2,
    Wand2,
    Loader2,
    Pin,
    PinOff,
    Archive,
    ArchiveRestore,
    Tag,
    X,
    Plus,
} from 'lucide-react';
import clsx from 'clsx';
import { Session, Project } from '../types';
import { MAX_SESSION_TAGS, normalizeSessionTags, normalizeTag } from '../utils/sessionUtils';
import { PROJECT_COLOR_META } from '../utils/projectUtils';
import { HOVER_TOKENS, HoverActionGroup, HoverIconButton } from './HoverActions';

interface SessionItemProps {
    session: Session;
    project?: Project;
    isActive: boolean;
    isRenaming?: boolean;
    editingId: string | null;
    onSelect: (id: string) => void;
    onStartEdit: (e: React.MouseEvent, session: Session) => void;
    onAutoRename?: (id: string, e: React.MouseEvent) => void;
    onTogglePin?: (id: string, e: React.MouseEvent) => void;
    onToggleArchive?: (id: string, e: React.MouseEvent) => void;
    onUpdateTags?: (id: string, tags: string[]) => void;
    onDelete: (id: string, e: React.MouseEvent) => void;
    onSaveEdit: (id: string) => void;
    onCancelEdit: () => void;
    editTitle: string;
    setEditTitle: (title: string) => void;
}

const SessionItem: React.FC<SessionItemProps> = ({
    session,
    project,
    isActive,
    isRenaming = false,
    editingId,
    onSelect,
    onStartEdit,
    onAutoRename,
    onTogglePin,
    onToggleArchive,
    onUpdateTags,
    onDelete,
    onSaveEdit,
    onCancelEdit,
    editTitle,
    setEditTitle
}) => {
    const cancelRef = useRef(false);
    const isEditing = editingId === session.id;
    const [isTagEditorOpen, setIsTagEditorOpen] = useState(false);
    const [tagInput, setTagInput] = useState('');
    const tagInputRef = useRef<HTMLInputElement>(null);
    const titleButtonRef = useRef<HTMLButtonElement>(null);
    const wasEditingRef = useRef(false);

    useEffect(() => {
        if (wasEditingRef.current && !isEditing) {
            requestAnimationFrame(() => titleButtonRef.current?.focus());
        }
        wasEditingRef.current = isEditing;
    }, [isEditing]);

    const tags = normalizeSessionTags(session.tags);

    useEffect(() => {
        if (isTagEditorOpen) {
            requestAnimationFrame(() => tagInputRef.current?.focus());
        }
    }, [isTagEditorOpen]);

    const handleAddTag = (e?: React.FormEvent) => {
        if (e) e.preventDefault();
        if (!onUpdateTags) return;
        const clean = normalizeTag(tagInput);
        if (!clean || tags.includes(clean) || tags.length >= MAX_SESSION_TAGS) {
            setTagInput('');
            return;
        }
        onUpdateTags(session.id, [...tags, clean]);
        setTagInput('');
    };

    const handleRemoveTag = (target: string, e: React.MouseEvent) => {
        e.stopPropagation();
        if (!onUpdateTags) return;
        onUpdateTags(session.id, tags.filter((t) => t !== target));
    };

    return (
        <div className="min-w-0">
            <div
                className={clsx(
                    "group relative flex items-center gap-1.5 min-w-0 overflow-hidden px-2.5 py-1.5 rounded-lg text-[13px] transition-colors duration-150",
                    isActive
                        ? HOVER_TOKENS.sidebarRowActive
                        : clsx(
                              "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 focus-within:bg-zinc-100 dark:focus-within:bg-white/[0.06]",
                              HOVER_TOKENS.sidebarRow
                          ),
                    session.archived && "opacity-75"
                )}
                title={tags.length > 0 ? `${session.title} · #${tags.join(' #')}` : session.title}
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
                        className="w-full min-w-0 bg-white dark:bg-[#1a1a1d] outline-none text-zinc-950 dark:text-zinc-100 font-medium px-1.5 py-0.5 rounded border border-primary"
                    />
                ) : (
                    <>
                        <button
                            ref={titleButtonRef}
                            type="button"
                            onClick={() => onSelect(session.id)}
                            className={clsx(
                                "flex items-center gap-1.5 min-w-0 flex-1 py-0.5 text-left rounded cursor-pointer",
                                HOVER_TOKENS.focusRing
                            )}
                        >
                            {session.pinned && (
                                <Pin
                                    size={11}
                                    className="shrink-0 text-accent-ink rotate-45"
                                    aria-label="Pinned"
                                />
                            )}
                            <span
                                className={clsx(
                                    "truncate min-w-0 flex-1 transition-opacity duration-150",
                                    isRenaming && "opacity-60"
                                )}
                            >
                                {session.title}
                            </span>

                            {project && !isRenaming && (
                                <span
                                    className="shrink-0 inline-flex items-center gap-1 text-[10px] font-medium text-zinc-500 dark:text-zinc-400 group-hover:hidden group-focus-within:hidden max-w-[64px]"
                                    title={`Project: ${project.name}`}
                                >
                                    <span
                                        className={clsx(
                                            'w-1.5 h-1.5 rounded-full shrink-0',
                                            (PROJECT_COLOR_META[project.color] || PROJECT_COLOR_META.indigo).dotClass
                                        )}
                                        aria-hidden="true"
                                    />
                                    <span className="truncate">{project.name}</span>
                                </span>
                            )}

                            {tags.length > 0 && !isRenaming && (
                                <span
                                    className="shrink-0 inline-flex items-center px-1.5 py-0.5 rounded bg-zinc-200/70 dark:bg-white/[0.08] text-[10px] font-medium text-zinc-600 dark:text-zinc-300 group-hover:hidden group-focus-within:hidden max-w-[68px] truncate"
                                >
                                    <span className="sr-only">Tags: {tags.join(', ')}. </span>
                                    #{tags[0]}
                                    {tags.length > 1 ? ` +${tags.length - 1}` : ''}
                                </span>
                            )}
                        </button>

                        {isRenaming ? (
                            <Loader2
                                size={13}
                                className="shrink-0 animate-spin text-accent-ink"
                                aria-label="Generating title"
                            />
                        ) : (
                            <div
                                onClick={(e) => e.stopPropagation()}
                                className={clsx(
                                    "absolute right-0 inset-y-0 flex items-center pl-6 pr-1.5 opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto group-focus-within:opacity-100 group-focus-within:pointer-events-auto transition-opacity duration-150",
                                    isActive
                                        ? "bg-gradient-to-l from-[#eaeaec] via-[#eaeaec] via-85% to-transparent dark:from-[#272727] dark:via-[#272727] dark:via-85% dark:to-transparent"
                                        : "bg-gradient-to-l from-[#f4f4f5] via-[#f4f4f5] via-85% to-transparent dark:from-[#202020] dark:via-[#202020] dark:via-85% dark:to-transparent"
                                )}
                            >
                                <HoverActionGroup reveal="always">
                                    {onTogglePin && !session.archived && (
                                        <HoverIconButton
                                            size="xs"
                                            tone="brand"
                                            tooltip={session.pinned ? 'Unpin' : 'Pin'}
                                            tooltipSide="top"
                                            onClick={(e) => onTogglePin(session.id, e)}
                                            aria-label={session.pinned ? `Unpin ${session.title}` : `Pin ${session.title}`}
                                        >
                                            {session.pinned ? <PinOff size={12} /> : <Pin size={12} />}
                                        </HoverIconButton>
                                    )}
                                    {onUpdateTags && (
                                        <HoverIconButton
                                            size="xs"
                                            tone="neutral"
                                            tooltip="Tags"
                                            tooltipSide="top"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                setIsTagEditorOpen((prev) => !prev);
                                            }}
                                            aria-label={`Manage tags for ${session.title}`}
                                            aria-expanded={isTagEditorOpen}
                                        >
                                            <Tag size={12} />
                                        </HoverIconButton>
                                    )}
                                    {onAutoRename && !session.archived && (
                                        <HoverIconButton
                                            size="xs"
                                            tone="brand"
                                            tooltip="Auto-rename"
                                            tooltipSide="top"
                                            onClick={(e) => onAutoRename(session.id, e)}
                                            aria-label={`Auto-rename ${session.title}`}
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
                                        aria-label={`Rename ${session.title}`}
                                    >
                                        <Pencil size={12} />
                                    </HoverIconButton>
                                    {onToggleArchive && (
                                        <HoverIconButton
                                            size="xs"
                                            tone="neutral"
                                            tooltip={session.archived ? 'Restore' : 'Archive'}
                                            tooltipSide="top"
                                            onClick={(e) => onToggleArchive(session.id, e)}
                                            aria-label={session.archived ? `Restore ${session.title}` : `Archive ${session.title}`}
                                        >
                                            {session.archived ? <ArchiveRestore size={12} /> : <Archive size={12} />}
                                        </HoverIconButton>
                                    )}
                                    <HoverIconButton
                                        size="xs"
                                        tone="danger"
                                        tooltip="Delete"
                                        tooltipSide="top"
                                        onClick={(e) => onDelete(session.id, e)}
                                        aria-label={`Delete ${session.title}`}
                                    >
                                        <Trash2 size={12} />
                                    </HoverIconButton>
                                </HoverActionGroup>
                            </div>
                        )}
                    </>
                )}
            </div>

            {isTagEditorOpen && onUpdateTags && (
                <div
                    className="mx-1 mt-1 mb-1.5 p-2 rounded-lg border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#18181b] shadow-sm space-y-2"
                    onClick={(e) => e.stopPropagation()}
                >
                    <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
                            Tags ({tags.length}/{MAX_SESSION_TAGS})
                        </span>
                        <button
                            type="button"
                            onClick={() => setIsTagEditorOpen(false)}
                            aria-label="Close tag editor"
                            className="p-0.5 rounded text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                        >
                            <X size={12} />
                        </button>
                    </div>

                    {tags.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                            {tags.map((t) => (
                                <span
                                    key={t}
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-primary/10 text-accent-ink text-[11px] font-medium"
                                >
                                    <span>#{t}</span>
                                    <button
                                        type="button"
                                        onClick={(e) => handleRemoveTag(t, e)}
                                        aria-label={`Remove tag ${t}`}
                                        className="hover:text-red-500"
                                    >
                                        <X size={10} />
                                    </button>
                                </span>
                            ))}
                        </div>
                    )}

                    {tags.length < MAX_SESSION_TAGS && (
                        <form onSubmit={handleAddTag} className="flex items-center gap-1">
                            <input
                                ref={tagInputRef}
                                type="text"
                                value={tagInput}
                                onChange={(e) => setTagInput(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Escape') {
                                        e.stopPropagation();
                                        setIsTagEditorOpen(false);
                                    }
                                }}
                                placeholder="Add tag (e.g. work)"
                                maxLength={24}
                                aria-label="New tag name"
                                className="flex-1 min-w-0 px-2 py-1 rounded border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-[#111114] text-[11px] text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-primary"
                            />
                            <button
                                type="submit"
                                disabled={!normalizeTag(tagInput)}
                                aria-label="Add tag"
                                className="p-1 rounded bg-accent-solid disabled:opacity-40"
                            >
                                <Plus size={12} />
                            </button>
                        </form>
                    )}
                </div>
            )}
        </div>
    );
};

export default memo(SessionItem);