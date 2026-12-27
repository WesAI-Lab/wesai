import React, { useState, useRef, useEffect } from 'react';
import { Save } from 'lucide-react';
import { useTextareaAutoHeight } from '../hooks/useTextareaAutoHeight';

interface EditMessageFormProps {
    initialContent: string;
    onSave: (val: string) => void;
    onCancel: () => void;
}

const EditMessageForm: React.FC<EditMessageFormProps> = ({ 
    initialContent, 
    onSave, 
    onCancel 
}) => {
    const [val, setVal] = useState(initialContent);
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const triggerRef = useRef<HTMLElement | null>(null);
    useTextareaAutoHeight(textareaRef, val);

    useEffect(() => {
        triggerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        return () => {
            const target = triggerRef.current;
            if (target && target.isConnected) {
                requestAnimationFrame(() => target.focus());
            }
        };
    }, []);

    return (
        <div className="w-full bg-white dark:bg-[#1a1a1a] rounded-xl border border-primary/50 ring-2 ring-primary/10 p-3 animate-in fade-in zoom-in-95 duration-200">
            <textarea
                aria-label="Edit message"
                ref={textareaRef}
                value={val}
                onChange={(e) => setVal(e.target.value)}
                className="w-full bg-transparent border-none p-0 text-zinc-900 dark:text-zinc-100 resize-none focus:ring-0 text-[15px] leading-relaxed"
                autoFocus
                onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        onSave(val);
                    }
                    if (e.key === 'Escape') onCancel();
                }}
            />
            <div className="flex justify-end gap-2 mt-3 pt-2 border-t border-zinc-100 dark:border-white/5">
                <button 
                    onClick={onCancel}
                    className="px-3 py-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300 bg-zinc-100 dark:bg-white/5 hover:bg-zinc-200 dark:hover:bg-white/10 rounded-lg transition-colors"
                >
                    Cancel
                </button>
                <button 
                    onClick={() => onSave(val)}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-primary hover:bg-primary-hover rounded-lg transition-colors shadow-sm"
                >
                    <Save size={12} />
                    Save & Submit
                </button>
            </div>
        </div>
    );
};

export default EditMessageForm;