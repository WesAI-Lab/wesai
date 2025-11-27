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
}

export interface Message {
  id: string;
  role: Role;
  content: string;
  type: MessageType;
  timestamp: number;
  attachments?: Attachment[];
}

export interface Session {
  id: string;
  title: string;
  messages: Message[];
  createdAt: number;
  updatedAt: number;
  mode: 'chat' | 'image' | 'video' | 'thinking' | 'search' | 'fast';
}

export interface UserSettings {
  theme: 'light' | 'dark';
  apiKey?: string; // Optional in type, but required for usage
}

export enum AppMode {
  CHAT = 'chat',
  IMAGE = 'image',
  VIDEO = 'video',
  THINKING = 'thinking',
  SEARCH = 'search',
  FAST = 'fast',
  SETTINGS = 'settings'
}