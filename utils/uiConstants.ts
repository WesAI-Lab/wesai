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
      return "Describe an image to create...";
    case AppMode.VIDEO:
      return "Upload a video or image to analyze...";
    case AppMode.SEARCH:
      return "Search the web...";
    case AppMode.THINKING:
      return "Ask anything — deep reasoning on";
    case AppMode.LIVE:
      return "Listening...";
    default:
      return "Ask WesAI";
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
  // PDF, Word, Excel, PowerPoint, Text, CSV, JSON, Common Code formats
  return 'image/*,video/*,application/pdf,.docx,.xlsx,.pptx,.doc,.xls,.ppt,text/*,application/json,.csv,.tsv,.md,.svg,.py,.js,.ts,.tsx,.jsx,.html,.css,.yaml,.yml,.sql,.xml';
};

/**
 * Centralized logic for file attachment styling and icons.
 * Returns the icon component and Tailwind color classes.
 */
export const getFileTypeStyling = (mimeType: string, fileName?: string) => {
    const lowerMime = (mimeType || '').toLowerCase();
    const lowerName = (fileName || '').toLowerCase();

    if (lowerMime.includes('pdf') || lowerName.endsWith('.pdf')) {
        return { 
            icon: FileText, 
            color: 'text-red-500', 
            bg: 'bg-red-500/10', 
            border: 'border-red-500/20' 
        };
    }
    if (lowerMime.includes('wordprocessingml') || lowerMime.includes('msword') || /\.(docx|doc)$/i.test(lowerName)) {
        return { 
            icon: FileText, 
            color: 'text-sky-500', 
            bg: 'bg-sky-500/10', 
            border: 'border-sky-500/20' 
        };
    }
    if (lowerMime.includes('presentationml') || lowerMime.includes('ms-powerpoint') || /\.(pptx|ppt)$/i.test(lowerName)) {
        return { 
            icon: FileText, 
            color: 'text-orange-500', 
            bg: 'bg-orange-500/10', 
            border: 'border-orange-500/20' 
        };
    }
    if (lowerMime.includes('csv') || lowerMime.includes('tab-separated') || lowerMime.includes('sheet') || lowerMime.includes('ms-excel') || /\.(xlsx|xls|csv|tsv)$/i.test(lowerName)) {
        return { 
            icon: FileSpreadsheet, 
            color: 'text-green-500', 
            bg: 'bg-green-500/10', 
            border: 'border-green-500/20' 
        };
    }
    if (lowerMime.includes('json') || lowerName.endsWith('.json')) {
        return { 
            icon: FileJson, 
            color: 'text-amber-500', 
            bg: 'bg-amber-500/10', 
            border: 'border-amber-500/20' 
        };
    }
    if (fileName && /\.(js|ts|tsx|jsx|py|html|htm|css|svg|xml|yaml|yml|sql|java|c|cpp|rs|go)$/i.test(fileName)) {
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