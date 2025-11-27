import React, { memo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Message, Role, MessageType } from '../types';
import { User, AlertTriangle, Image as ImageIcon } from 'lucide-react';

interface ChatMessageProps {
  message: Message;
  userName?: string;
}

// Custom WesAI Brand Icon Component
const WesAIIcon = () => (
  <svg viewBox="0 0 32 32" className="w-5 h-5" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <defs>
      <linearGradient id="wesai-chat-gradient" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#3B82F6" />
        <stop offset="50%" stopColor="#8B5CF6" />
        <stop offset="100%" stopColor="#DB2777" />
      </linearGradient>
    </defs>
    
    {/* AI Brain Block */}
    <rect x="12" y="10" width="8" height="6" rx="1.5" fill="url(#wesai-chat-gradient)" opacity="0.9"/>
    
    {/* Neural Nodes */}
    <circle cx="10" cy="20" r="1.5" fill="url(#wesai-chat-gradient)" opacity="0.7"/>
    <circle cx="16" cy="20" r="2" fill="url(#wesai-chat-gradient)"/>
    <circle cx="22" cy="20" r="1.5" fill="url(#wesai-chat-gradient)" opacity="0.7"/>
    
    {/* Connections */}
    <path d="M11.5 20H14.5M17.5 20H20.5" stroke="url(#wesai-chat-gradient)" strokeWidth="1.5" strokeLinecap="round" opacity="0.8"/>
  </svg>
);

const ChatMessage: React.FC<ChatMessageProps> = ({ message, userName = 'User' }) => {
  const isUser = message.role === Role.USER;
  const isError = message.type === MessageType.ERROR;
  const isImage = message.type === MessageType.IMAGE;

  return (
    <div 
      className={`flex w-full p-6 border-b border-white/5 ${isUser ? 'bg-transparent' : 'bg-white/5'}`}
      role="article"
      aria-label={`Message from ${isUser ? userName : 'WesAI'}`}
    >
      <div className="flex gap-4 max-w-4xl mx-auto w-full">
        <div className={`flex-shrink-0 w-8 h-8 rounded-lg flex items-center justify-center border border-white/5 ${
          isUser 
            ? 'bg-secondary text-gray-300' 
            : isError 
              ? 'bg-red-900/50 text-red-400 border-red-500/30' 
              : 'bg-surface shadow-sm' // WesAI specific styling
        }`}>
          {isUser ? (
            <User size={18} />
          ) : isError ? (
            <AlertTriangle size={18} />
          ) : (
            <WesAIIcon />
          )}
        </div>

        <div className="flex-1 overflow-hidden min-w-0">
          <div className="font-medium text-sm text-gray-400 mb-1 select-none flex items-center gap-2">
            {isUser ? userName : 'WesAI'}
          </div>
          
          {isImage ? (
             <div className="mt-2">
                <div className="relative group inline-block rounded-xl overflow-hidden border border-white/10 bg-black/20">
                    <img 
                        src={message.content} 
                        alt="Generated content" 
                        className="max-w-full md:max-w-md h-auto"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end p-4">
                        <span className="text-white text-xs font-mono"><ImageIcon size={14} className="inline mr-2"/>Generated with Gemini</span>
                    </div>
                </div>
             </div>
          ) : (
            <div className={`prose prose-invert max-w-none ${isError ? 'text-red-400' : 'text-gray-100'}`}>
                <ReactMarkdown 
                    remarkPlugins={[remarkGfm]}
                    components={{
                        // Custom code block styling
                        code({node, inline, className, children, ...props}: any) {
                            return !inline ? (
                                <div className="relative font-mono text-sm bg-black/40 rounded-lg overflow-hidden border border-white/10 my-4 shadow-sm group">
                                    <div className="flex items-center justify-between px-3 py-1.5 bg-white/5 border-b border-white/5">
                                        <div className="flex gap-1.5">
                                            <div className="w-2.5 h-2.5 rounded-full bg-red-500/20 border border-red-500/50"></div>
                                            <div className="w-2.5 h-2.5 rounded-full bg-yellow-500/20 border border-yellow-500/50"></div>
                                            <div className="w-2.5 h-2.5 rounded-full bg-green-500/20 border border-green-500/50"></div>
                                        </div>
                                        <span className="text-xs text-gray-500 font-sans">Code</span>
                                    </div>
                                    <div className="p-4 overflow-x-auto">
                                        <code className={`${className} bg-transparent p-0`} {...props}>
                                            {children}
                                        </code>
                                    </div>
                                </div>
                            ) : (
                                <code className="font-mono text-[0.9em] bg-white/10 px-1.5 py-0.5 rounded text-blue-200 border border-white/5" {...props}>
                                    {children}
                                </code>
                            )
                        },
                        // Table Styling
                        table: ({children}) => (
                            <div className="overflow-x-auto my-4 border border-white/10 rounded-lg bg-white/5">
                                <table className="min-w-full text-left border-collapse">{children}</table>
                            </div>
                        ),
                        thead: ({children}) => <thead className="bg-white/5 text-gray-200">{children}</thead>,
                        tbody: ({children}) => <tbody className="divide-y divide-white/5">{children}</tbody>,
                        tr: ({children}) => <tr className="hover:bg-white/5 transition-colors">{children}</tr>,
                        th: ({children}) => (
                            <th className="p-3 text-xs font-semibold uppercase tracking-wider text-gray-400 border-b border-white/10">
                                {children}
                            </th>
                        ),
                        td: ({children}) => <td className="p-3 text-sm text-gray-300 whitespace-pre-wrap">{children}</td>,
                        // Blockquote Styling
                        blockquote: ({children}) => (
                            <blockquote className="border-l-4 border-primary/50 bg-white/5 pl-4 py-2 my-4 rounded-r italic text-gray-300">
                                {children}
                            </blockquote>
                        ),
                        // Other elements
                        hr: () => <hr className="border-white/10 my-6" />,
                        a: ({node, ...props}) => <a className="text-primary hover:text-primary-hover underline underline-offset-2 transition-colors" target="_blank" rel="noopener noreferrer" {...props} />,
                        ul: ({node, ...props}) => <ul className="list-disc pl-4 space-y-1 my-2" {...props} />,
                        ol: ({node, ...props}) => <ol className="list-decimal pl-4 space-y-1 my-2" {...props} />,
                        p: ({node, ...props}) => <p className="leading-7 mb-4 last:mb-0" {...props} />,
                        img: ({node, ...props}) => <img className="rounded-lg max-w-full h-auto my-4 border border-white/10 bg-black/20" {...props} />,
                    }}
                >
                {message.content}
                </ReactMarkdown>
            </div>
          )}
          
          {/* Display User Attachments if any */}
          {message.attachments && message.attachments.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2 pb-2">
                {message.attachments.map((att, idx) => (
                    att.mimeType.startsWith('video/') ? (
                        <video 
                            key={idx}
                            src={`data:${att.mimeType};base64,${att.data}`}
                            controls
                            className="max-w-full md:max-w-sm rounded-md border border-white/10 bg-black/50"
                        />
                    ) : (
                        <img 
                            key={idx} 
                            src={`data:${att.mimeType};base64,${att.data}`} 
                            className="h-20 w-20 object-cover rounded-md border border-white/10 hover:h-48 hover:w-auto transition-all duration-300 z-10" 
                            alt="attachment" 
                        />
                    )
                ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default memo(ChatMessage);