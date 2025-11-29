import React, { memo } from 'react';
import { Pencil, Trash2, Download } from 'lucide-react';
import clsx from 'clsx';
import { Session } from '../types';

interface SessionItemProps {
    session: Session;
    isActive: boolean;
    editingId: string | null;
    onSelect: (id: string) => void;
    onStartEdit: (e: React.MouseEvent, session: Session) => void;
    onDelete: (id: string, e: React.MouseEvent) => void;
    onSaveEdit: (id: string) => void;
    editTitle: string;
    setEditTitle: (title: string) => void;
}

const SessionItem: React.FC<SessionItemProps> = ({ 
    session, 
    isActive, 
    editingId, 
    onSelect, 
    onStartEdit, 
    onDelete, 
    onSaveEdit, 
    editTitle, 
    setEditTitle 
}) => {
    
    const handleDownload = (e: React.MouseEvent, session: Session) => {
        e.stopPropagation();
        try {
            const date = new Date(session.createdAt).toLocaleDateString();
            const header = `# ${session.title}\nDate: ${date}\nMode: ${session.mode}\n\n---\n\n`;
            
            const content = session.messages.map(m => {
                const role = m.role === 'user' ? 'User' : 'WesAI';
                return `### ${role}:\n${m.content}\n`;
            }).join('\n');
            
            const fullText = header + content;
            const blob = new Blob([fullText], { type: 'text/markdown' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `${session.title.replace(/[^a-z0-9]/gi, '_').toLowerCase()}.md`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        } catch (err) {
            console.error("Export failed", err);
        }
    };

    return (
        <div 
            role="button"
            tabIndex={0}
            className={clsx(
                "group relative flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm cursor-pointer transition-all duration-200",
                isActive
                ? "bg-white dark:bg-white/5 text-zinc-900 dark:text-zinc-100 font-medium shadow-sm ring-1 ring-zinc-200 dark:ring-white/5" 
                : "text-zinc-600 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-800/50 hover:text-zinc-900 dark:hover:text-zinc-200"
            )}
            onClick={() => onSelect(session.id)}
            onKeyDown={(e) => e.key === 'Enter' && onSelect(session.id)}
            title={session.title}
        >
            {/* Active Indicator Dot */}
            {isActive && (
                <div className="absolute left-0 top-1/2 -translate-y-1/2 -ml-1.5 w-1 h-6 bg-primary rounded-r-full shadow-[2px_0_8px_rgba(59,130,246,0.4)] animate-in fade-in duration-300" />
            )}

            {editingId === session.id ? (
                <input 
                    type="text"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    onBlur={() => onSaveEdit(session.id)}
                    onKeyDown={(e) => e.key === 'Enter' && onSaveEdit(session.id)}
                    autoFocus
                    className="w-full bg-transparent outline-none text-zinc-900 dark:text-zinc-100 font-medium px-1 border-b border-primary/50"
                />
            ) : (
                <>
                    <span className="truncate flex-1 pl-1">
                        {session.title}
                    </span>
                    {/* Hover Actions */}
                    <div className="hidden group-hover:flex items-center absolute right-2 top-1/2 -translate-y-1/2 bg-gradient-to-l from-white dark:from-[#1e1e1e] via-white dark:via-[#1e1e1e] to-transparent pl-3 rounded-r-lg">
                        <button 
                            onClick={(e) => onStartEdit(e, session)}
                            className="p-1.5 hover:text-zinc-900 dark:hover:text-white transition-colors"
                            title="Rename"
                            aria-label="Rename session"
                        >
                            <Pencil size={12} />
                        </button>
                        <button 
                            onClick={(e) => handleDownload(e, session)}
                            className="p-1.5 hover:text-blue-500 transition-colors"
                            title="Export Markdown"
                            aria-label="Export session"
                        >
                            <Download size={12} />
                        </button>
                        <button 
                            onClick={(e) => onDelete(session.id, e)}
                            className="p-1.5 hover:text-red-500 transition-colors"
                            title="Delete"
                            aria-label="Delete session"
                        >
                            <Trash2 size={12} />
                        </button>
                    </div>
                </>
            )}
        </div>
    );
};

export default memo(SessionItem);