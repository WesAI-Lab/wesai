import React, { memo } from 'react';
import { GroundingSource } from '../types';
import { ExternalLink, Globe } from 'lucide-react';
import Tooltip from './Tooltip';

interface GroundingSourcesProps {
    sources: GroundingSource[];
}

const GroundingSources: React.FC<GroundingSourcesProps> = ({ sources }) => {
    if (!sources || sources.length === 0) return null;

    return (
        <div className="mt-4 animate-in fade-in slide-in-from-bottom-2 duration-500">
            <div className="flex items-center gap-2 mb-2 px-1">
                <div className="p-1 rounded bg-orange-500/10 text-orange-500">
                    <Globe size={12} />
                </div>
                <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    Research & Sources
                </span>
            </div>
            
            <div className="flex gap-2 overflow-x-auto pb-2 custom-scrollbar snap-x">
                {sources.map((source, idx) => {
                    let domain = '';
                    try {
                        domain = new URL(source.uri).hostname.replace('www.', '');
                    } catch (e) {
                        domain = 'Source';
                    }

                    return (
                        <a 
                            key={idx}
                            href={source.uri}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="group flex-shrink-0 w-48 snap-start bg-white dark:bg-[#1e1e1e] hover:bg-zinc-50 dark:hover:bg-[#252525] border border-zinc-200 dark:border-white/10 hover:border-orange-500/30 dark:hover:border-orange-500/30 rounded-lg p-3 transition-all duration-200 flex flex-col justify-between h-[88px] no-underline shadow-sm hover:shadow-md"
                        >
                            <div className="text-[11px] font-medium text-zinc-800 dark:text-zinc-200 line-clamp-2 leading-snug group-hover:text-orange-600 dark:group-hover:text-orange-400 transition-colors">
                                {source.title}
                                <span className="sr-only"> (opens in a new tab)</span>
                            </div>
                            
                            <div className="flex items-center gap-2 mt-2">
                                <img 
                                    src={`https://www.google.com/s2/favicons?domain=${domain}&sz=32`} 
                                    alt="" 
                                    aria-hidden="true"
                                    className="w-3.5 h-3.5 rounded-sm opacity-70 group-hover:opacity-100"
                                    loading="lazy"
                                />
                                <div className="text-[10px] text-zinc-400 truncate flex-1">
                                    {domain}
                                </div>
                                <ExternalLink size={10} aria-hidden="true" className="text-zinc-300 group-hover:text-orange-500 opacity-0 group-hover:opacity-100 transition-all" />
                            </div>
                        </a>
                    );
                })}
            </div>
        </div>
    );
};

export default memo(GroundingSources);