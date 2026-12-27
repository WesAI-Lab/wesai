export enum Role {
  USER = 'user',
  MODEL = 'model',
  SYSTEM = 'system'
}

export enum MessageType {
  TEXT = 'text',
  IMAGE = 'image',
  ERROR = 'error'
}

export interface Attachment {
  mimeType: string;
  data: string; // base64
  fileName?: string; // Optional for images, required for docs UI
}

export interface GroundingSource {
    title: string;
    uri: string;
}

export interface Message {
  id: string;
  role: Role;
  content: string;
  type: MessageType;
  timestamp: number;
  attachments?: Attachment[];
  groundingMetadata?: GroundingSource[];
}

export interface Session {
  id: string;
  title: string;
  messages: Message[];
  createdAt: number;
  updatedAt: number;
  mode: 'chat' | 'image' | 'video' | 'thinking' | 'search' | 'fast' | 'live';
  pinned?: boolean;
  archived?: boolean;
  tags?: string[];
}

export interface UserSettings {
  theme: 'light' | 'dark';
  apiKey?: string; // Optional in type, but required for usage
}

export interface UserProfile {
  id: string;
  email?: string;
  user_metadata?: {
    full_name?: string;
    avatar_url?: string;
    [key: string]: any;
  };
  aud: string;
  created_at: string;
}

export enum AppMode {
  CHAT = 'chat',
  IMAGE = 'image',
  VIDEO = 'video',
  THINKING = 'thinking',
  SEARCH = 'search',
  FAST = 'fast',
  LIVE = 'live',
  SETTINGS = 'settings'
}