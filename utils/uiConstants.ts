import { 
  MessageSquare, Brain, Globe, Image as ImageIcon, Video, Zap, Mic,
  FileText, FileSpreadsheet, FileJson, FileCode
} from 'lucide-react';
import { AppMode } from '../types';

export const MODE_ICONS = {
  [AppMode.CHAT]: MessageSquare,
  [AppMode.THINKING]: Brain,
  [AppMode.SEARCH]: Globe,
  [AppMode.IMAGE]: ImageIcon,
  [AppMode.VIDEO]: Video,
  [AppMode.FAST]: Zap,
  [AppMode.LIVE]: Mic,
  [AppMode.SETTINGS]: MessageSquare 
};

export const MODE_COLORS = {
  [AppMode.CHAT]: 'text-zinc-500 border-zinc-200 dark:border-zinc-700',
  [AppMode.THINKING]: 'text-teal-500 border-teal-500/30 bg-teal-500/5',
  [AppMode.SEARCH]: 'text-orange-500 border-orange-500/30 bg-orange-500/5',
  [AppMode.IMAGE]: 'text-purple-500 border-purple-500/30 bg-purple-500/5',
  [AppMode.VIDEO]: 'text-pink-500 border-pink-500/30 bg-pink-500/5',
  [AppMode.FAST]: 'text-yellow-500 border-yellow-500/30 bg-yellow-500/5',
  [AppMode.LIVE]: 'text-red-500 border-red-500/30 bg-red-500/5',
  [AppMode.SETTINGS]: 'text-zinc-500'
};

export const FOCUS_RING_COLORS = {
  [AppMode.CHAT]: "ring-primary/20 border-primary/40",
  [AppMode.THINKING]: "ring-teal-500/20 border-teal-500/40",
  [AppMode.SEARCH]: "ring-orange-500/20 border-orange-500/40",
  [AppMode.IMAGE]: "ring-purple-500/20 border-purple-500/40",
  [AppMode.VIDEO]: "ring-pink-500/20 border-pink-500/40",
  [AppMode.FAST]: "ring-yellow-500/20 border-yellow-500/40",
  [AppMode.LIVE]: "ring-red-500/20 border-red-500/40",
  [AppMode.SETTINGS]: "ring-zinc-500/20"
};

// --- Logic Helpers ---

export const getPlaceholderForMode = (mode: AppMode): string => {
  switch (mode) {
    case AppMode.IMAGE:
      return "Describe the image you want to generate...";
    case AppMode.VIDEO:
      return "Upload a video or image to analyze...";
    case AppMode.SEARCH:
      return "Ask a question to search the web...";
    case AppMode.THINKING:
      return "Ask a complex question for deep reasoning...";
    case AppMode.LIVE:
      return "Listening...";
    default:
      return "Ask anything, paste code, or drop files (PDF, CSV, Text)...";
  }
};

export const getAcceptTypesForMode = (mode: AppMode): string => {
  // Image only
  if (mode === AppMode.IMAGE) return 'image/*';
  
  // Video and Image
  if (mode === AppMode.VIDEO) return 'video/*,image/*';
  
  // Live mode usually handles its own inputs
  if (mode === AppMode.LIVE) return '';

  // For Chat, Thinking, Fast, and Search: Allow Docs + Media
  // PDF, Text, CSV, JSON, Common Code formats
  return 'image/*,video/*,application/pdf,text/*,application/json,.csv,.md,.py,.js,.ts,.tsx,.jsx,.html,.css';
};

/**
 * Centralized logic for file attachment styling and icons.
 * Returns the icon component and Tailwind color classes.
 */
export const getFileTypeStyling = (mimeType: string, fileName?: string) => {
    if (mimeType.includes('pdf')) {
        return { 
            icon: FileText, 
            color: 'text-red-500', 
            bg: 'bg-red-500/10', 
            border: 'border-red-500/20' 
        };
    }
    if (mimeType.includes('csv') || mimeType.includes('sheet')) {
        return { 
            icon: FileSpreadsheet, 
            color: 'text-green-500', 
            bg: 'bg-green-500/10', 
            border: 'border-green-500/20' 
        };
    }
    if (mimeType.includes('json')) {
        return { 
            icon: FileJson, 
            color: 'text-amber-500', 
            bg: 'bg-amber-500/10', 
            border: 'border-amber-500/20' 
        };
    }
    if (fileName && /\.(js|ts|tsx|jsx|py|html|css|java|c|cpp|rs|go)$/i.test(fileName)) {
        return { 
            icon: FileCode, 
            color: 'text-blue-500', 
            bg: 'bg-blue-500/10', 
            border: 'border-blue-500/20' 
        };
    }
    // Default
    return { 
        icon: FileText, 
        color: 'text-zinc-500', 
        bg: 'bg-zinc-500/10', 
        border: 'border-zinc-500/20' 
    };
};