import React, { memo } from 'react';
import { FileUp } from 'lucide-react';

interface DragOverlayProps {
    isDragging: boolean;
}

const DragOverlay: React.FC<DragOverlayProps> = ({ isDragging }) => {
    if (!isDragging) return null;
    return (
        <div className="absolute inset-0 z-50 rounded-[26px] bg-primary/5 dark:bg-primary/10 backdrop-blur-md border-2 border-dashed border-primary flex flex-col items-center justify-center text-primary animate-in fade-in duration-200">
            <div className="bg-white dark:bg-[#1a1a1a] p-3 rounded-full shadow-lg mb-2">
            <FileUp size={24} />
            </div>
            <span className="text-sm font-semibold text-zinc-900 dark:text-white">Drop to add to context</span>
        </div>
    );
};

export default memo(DragOverlay);