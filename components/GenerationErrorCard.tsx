import React from 'react';
import { AlertTriangle, RefreshCw, ExternalLink } from 'lucide-react';
import { Message } from '../types';

interface GenerationErrorCardProps {
    message: Message;
    onRetry?: (id: string) => void;
}

const GenerationErrorCard: React.FC<GenerationErrorCardProps> = ({ message, onRetry }) => {
    const content = message.content.replace('**System Alert:** ', '');
    const isProtocolError = content.includes('PROTOCOL_ERROR') || content.includes('PROJECT_ERROR');
    const isBillingError = content.includes('BILLING_ERROR');

    return (
        <div role="alert" aria-live="assertive" className="w-full py-4 animate-in fade-in slide-in-from-bottom-2">
            <div className="max-w-3xl mx-auto px-4 flex gap-4">
                <div className="flex-shrink-0 mt-1 text-red-500 dark:text-red-400">
                    <div className="p-2 bg-red-50 dark:bg-red-900/20 rounded-full border border-red-100 dark:border-red-900/30">
                        <AlertTriangle size={20} />
                    </div>
                </div>
                <div className="flex-1 max-w-[85%]">
                    <div className="bg-white dark:bg-[#111114] border border-red-200/80 dark:border-red-900/40 rounded-xl p-5 shadow-sm">
                        <h3 className="text-red-600 dark:text-red-400 font-semibold mb-2 flex items-center gap-2 text-xs uppercase tracking-wider">
                            {isProtocolError ? 'Service Unavailable' : 'Generation Error'}
                        </h3>
                        <p className="text-zinc-700 dark:text-zinc-300 text-sm leading-relaxed mb-4">
                            {content.split(': ').pop()}
                        </p>

                        <div className="flex flex-wrap gap-2">
                            {onRetry && (
                                <button
                                    onClick={() => onRetry(message.id)}
                                    className="flex items-center gap-2 px-3.5 py-1.5 bg-zinc-100 dark:bg-white/5 hover:bg-zinc-200 dark:hover:bg-white/10 text-zinc-900 dark:text-zinc-100 rounded-lg text-xs font-medium transition-colors border border-zinc-200 dark:border-white/5 whitespace-nowrap"
                                >
                                    <RefreshCw size={13} />
                                    <span>Retry Operation</span>
                                </button>
                            )}

                            {isBillingError && (
                                <a
                                    href="https://ai.google.dev/gemini-api/docs/billing"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="flex items-center gap-2 px-3.5 py-1.5 bg-emerald-500/10 text-emerald-700 dark:text-[#34d399] rounded-lg text-xs font-medium hover:bg-emerald-500/20 transition-colors whitespace-nowrap"
                                >
                                    <ExternalLink size={13} aria-hidden="true" />
                                    <span>Billing Setup</span>
                                    <span className="sr-only"> (opens in a new tab)</span>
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