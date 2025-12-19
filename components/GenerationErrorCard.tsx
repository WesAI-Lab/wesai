import React from 'react';
import { AlertTriangle, RefreshCw, Key, ExternalLink } from 'lucide-react';
import { Message } from '../types';

interface GenerationErrorCardProps {
    message: Message;
    onRetry?: (id: string) => void;
}

const GenerationErrorCard: React.FC<GenerationErrorCardProps> = ({ message, onRetry }) => {
    const content = message.content.replace('**System Alert:** ', '');
    const isProtocolError = content.includes('PROTOCOL_ERROR') || content.includes('PROJECT_ERROR');
    const isBillingError = content.includes('BILLING_ERROR');

    const handleFixProtocol = async () => {
        const aistudio = (window as any).aistudio;
        if (aistudio) {
            await aistudio.openSelectKey();
            // Refresh page to re-initialize client with new key
            window.location.reload();
        } else {
             // Fallback for non-AI Studio environments
            alert("This environment requires an API key configuration via environment variables (VITE_API_KEY). Please check your deployment settings.");
        }
    };

    return (
        <div className="w-full py-4 animate-in fade-in slide-in-from-bottom-2">
            <div className="max-w-3xl mx-auto px-4 flex gap-4">
                <div className="flex-shrink-0 mt-1 text-red-500 dark:text-red-400">
                    <div className="p-2 bg-red-50 dark:bg-red-900/20 rounded-full border border-red-100 dark:border-red-900/30">
                        <AlertTriangle size={20} />
                    </div>
                </div>
                <div className="flex-1 max-w-[85%]">
                    <div className="bg-white dark:bg-[#1a1a1a] border border-red-200 dark:border-red-900/30 rounded-2xl rounded-tl-none p-5 shadow-sm">
                        <h3 className="text-red-600 dark:text-red-400 font-semibold mb-2 flex items-center gap-2 text-sm uppercase tracking-wide">
                            {isProtocolError ? 'Protocol Disrupted' : 'Generation Error'}
                        </h3>
                        <p className="text-zinc-700 dark:text-zinc-300 text-sm leading-relaxed mb-4">
                            {content.split(': ').pop()}
                        </p>
                        
                        <div className="flex flex-wrap gap-2">
                            {isProtocolError ? (
                                <button 
                                    onClick={handleFixProtocol}
                                    className="flex items-center gap-2 px-4 py-2 bg-zinc-900 dark:bg-white text-white dark:text-black rounded-lg text-sm font-medium transition-all hover:scale-105 active:scale-95"
                                >
                                    <Key size={14} />
                                    Fix Protocol Link
                                </button>
                            ) : onRetry && (
                                <button 
                                    onClick={() => onRetry(message.id)}
                                    className="flex items-center gap-2 px-4 py-2 bg-zinc-100 dark:bg-white/5 hover:bg-zinc-200 dark:hover:bg-white/10 text-zinc-900 dark:text-zinc-100 rounded-lg text-sm font-medium transition-colors border border-zinc-200 dark:border-white/5"
                                >
                                    <RefreshCw size={14} />
                                    Retry Operation
                                </button>
                            )}

                            {isBillingError && (
                                <a 
                                    href="https://ai.google.dev/gemini-api/docs/billing" 
                                    target="_blank" 
                                    rel="noopener noreferrer"
                                    className="flex items-center gap-2 px-4 py-2 bg-blue-500/10 text-blue-600 dark:text-blue-400 rounded-lg text-sm font-medium hover:bg-blue-500/20 transition-colors"
                                >
                                    <ExternalLink size={14} />
                                    Billing Setup
                                </a>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default GenerationErrorCard;