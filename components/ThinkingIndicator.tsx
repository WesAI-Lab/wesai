
import React from 'react';

const ThinkingIndicator = () => (
  <div className="flex items-center gap-1.5 h-6 px-1 py-4 animate-in fade-in duration-300">
    <div className="w-1.5 h-1.5 bg-zinc-400 dark:bg-zinc-500 rounded-full animate-[bounce_1s_infinite_-0.3s]" />
    <div className="w-1.5 h-1.5 bg-zinc-400 dark:bg-zinc-500 rounded-full animate-[bounce_1s_infinite_-0.15s]" />
    <div className="w-1.5 h-1.5 bg-zinc-400 dark:bg-zinc-500 rounded-full animate-[bounce_1s_infinite]" />
    <span className="sr-only">Thinking...</span>
  </div>
);

export default ThinkingIndicator;
