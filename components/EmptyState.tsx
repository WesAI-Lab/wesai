import React, { memo } from 'react';
import { Image as ImageIcon, Pencil, Globe, Wrench, LayoutTemplate, Scale } from 'lucide-react';
import InputArea from './InputArea';
import { AppMode, Attachment } from '../types';

interface EmptyStateProps {
  mode: AppMode;
  isLoading: boolean;
  onSend: (text: string, attachments: Attachment[]) => void;
  onStop?: () => void;
  onSetMode: (mode: AppMode) => void;
  onPreviewImage: (url: string) => void;
  onPrefill: (text: string) => void;
  prefill: { text: string; seq: number } | null;
  onOpenTemplates?: () => void;
  onOpenDecisions?: () => void;
}

const EmptyState: React.FC<EmptyStateProps> = ({
  mode,
  isLoading,
  onSend,
  onStop,
  onSetMode,
  onPreviewImage,
  onPrefill,
  prefill,
  onOpenTemplates,
  onOpenDecisions,
}) => {
  const focusInput = () => {
    requestAnimationFrame(() => document.getElementById('wesai-message-input')?.focus());
  };

  const suggestions = [
    ...(onOpenTemplates
      ? [
          {
            id: 'templates',
            label: 'Browse dashboard & tool templates',
            icon: LayoutTemplate,
            onClick: onOpenTemplates,
          },
        ]
      : []),
    ...(onOpenDecisions
      ? [
          {
            id: 'decisions',
            label: 'Sort, score & decide on text or docs',
            icon: Scale,
            onClick: onOpenDecisions,
          },
        ]
      : []),
    {
      id: 'html-tool',
      label: 'Build an interactive HTML tool',
      icon: Wrench,
      onClick: () => {
        if (mode !== AppMode.CHAT) onSetMode(AppMode.CHAT);
        onPrefill('Build a self-contained single-file HTML tool for: ');
      },
    },
    {
      id: 'image',
      label: 'Create an image or visual',
      icon: ImageIcon,
      onClick: () => {
        onSetMode(AppMode.IMAGE);
        focusInput();
      },
    },
    {
      id: 'write',
      label: 'Write or edit',
      icon: Pencil,
      onClick: () => {
        if (mode !== AppMode.CHAT) onSetMode(AppMode.CHAT);
        onPrefill('Help me write or edit: ');
      },
    },
    {
      id: 'search',
      label: 'Search the web',
      icon: Globe,
      onClick: () => {
        onSetMode(AppMode.SEARCH);
        focusInput();
      },
    },
  ];

  return (
    <div className="flex-1 flex flex-col items-center justify-center px-4 pb-16 animate-in fade-in duration-300">
      <div className="w-full max-w-[680px] flex flex-col items-center">
        <h2 className="text-[28px] sm:text-[32px] font-medium tracking-tight text-zinc-900 dark:text-[#f3f4f7] text-center mb-7">
          Ready when you are.
        </h2>

        <div className="w-full">
          <InputArea
            variant="hero"
            onSend={onSend}
            onStop={onStop}
            isLoading={isLoading}
            mode={mode}
            onSetMode={onSetMode}
            onPreviewImage={onPreviewImage}
            prefill={prefill}
            onOpenTemplates={onOpenTemplates}
            onOpenDecisions={onOpenDecisions}
          />
        </div>

        <div className="w-full mt-5 pl-2 space-y-1">
          {suggestions.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={item.onClick}
                className="w-full sm:w-auto flex items-center gap-3.5 px-3 py-2.5 rounded-xl text-left text-[15px] text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-[#f3f4f7] hover:bg-zinc-200/50 dark:hover:bg-white/5 transition-colors"
              >
                <Icon size={17} strokeWidth={1.75} className="shrink-0 opacity-80" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default memo(EmptyState);
