
import React, { ComponentPropsWithoutRef } from 'react';
import CsvPreview from './CsvPreview';
import CodeBlock from './CodeBlock';
import TableWrapper from './TableWrapper';
import ImagePreview from './ImagePreview';
import clsx from 'clsx';

type MarkdownComponentProps<T extends React.ElementType> = ComponentPropsWithoutRef<T> & { node?: any };

export const MarkdownRenderers = {
    // Code Blocks & Inline Code
    code({node, inline, className, children, ...props}: MarkdownComponentProps<'code'> & { inline?: boolean }) {
        const match = /language-(\w+)/.exec(className || '');
        const lang = match ? match[1] : '';

        // Intercept CSV blocks for specialized rendering
        if (!inline && lang === 'csv') {
             return <CsvPreview content={String(children).replace(/\n$/, '')} />;
        }

        if (!inline) {
            return (
                <CodeBlock className={className} {...props}>
                    {children}
                </CodeBlock>
            );
        }

        return (
            <code 
                className="font-mono text-[0.9em] bg-zinc-100 dark:bg-white/10 text-zinc-800 dark:text-zinc-200 px-1.5 py-0.5 rounded-[4px] border border-zinc-200 dark:border-white/10 mx-0.5 align-baseline" 
                {...props}
            >
                {children}
            </code>
        );
    },

    // Tables
    table: ({node, ...props}: MarkdownComponentProps<'table'>) => (
        <TableWrapper {...props}>{props.children}</TableWrapper>
    ),
    thead: ({node, ...props}: MarkdownComponentProps<'thead'>) => (
        <thead className="bg-zinc-50/50 dark:bg-white/5 border-b border-zinc-200 dark:border-white/5" {...props} />
    ),
    tbody: ({node, ...props}: MarkdownComponentProps<'tbody'>) => (
        <tbody className="divide-y divide-zinc-100 dark:divide-white/5" {...props} />
    ),
    tr: ({node, ...props}: MarkdownComponentProps<'tr'>) => (
        <tr className="group transition-colors hover:bg-zinc-50/50 dark:hover:bg-white/5" {...props} />
    ),
    th: ({node, ...props}: MarkdownComponentProps<'th'>) => (
        <th className="px-4 py-3 text-left text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider" {...props} />
    ),
    td: ({node, ...props}: MarkdownComponentProps<'td'>) => (
        <td className="px-4 py-3 text-sm text-zinc-700 dark:text-zinc-300 whitespace-nowrap" {...props} />
    ),

    // Typography
    p: ({node, ...props}: MarkdownComponentProps<'p'>) => (
        <p className="leading-7 mb-4 last:mb-0 text-zinc-800 dark:text-zinc-300" {...props} />
    ),
    a: ({node, ...props}: MarkdownComponentProps<'a'>) => (
        <a 
            className="font-medium text-blue-600 dark:text-blue-400 hover:underline underline-offset-2 decoration-blue-300 dark:decoration-blue-700 transition-colors" 
            target="_blank" 
            rel="noopener noreferrer" 
            {...props} 
        />
    ),
    ul: ({node, ...props}: MarkdownComponentProps<'ul'>) => (
        <ul className="list-disc pl-6 mb-4 space-y-1 text-zinc-800 dark:text-zinc-300 marker:text-zinc-400 dark:marker:text-zinc-500" {...props} />
    ),
    ol: ({node, ...props}: MarkdownComponentProps<'ol'>) => (
        <ol className="list-decimal pl-6 mb-4 space-y-1 text-zinc-800 dark:text-zinc-300 marker:text-zinc-400 dark:marker:text-zinc-500" {...props} />
    ),
    li: ({node, ...props}: MarkdownComponentProps<'li'>) => (
        <li className="pl-1 leading-7" {...props} />
    ),
    blockquote: ({node, ...props}: MarkdownComponentProps<'blockquote'>) => (
        <blockquote className="border-l-4 border-zinc-200 dark:border-zinc-700 pl-4 py-1 my-4 italic text-zinc-500 dark:text-zinc-400" {...props} />
    ),
    hr: ({node, ...props}: MarkdownComponentProps<'hr'>) => (
        <hr className="my-8 border-zinc-200 dark:border-white/10" {...props} />
    ),
    h1: ({node, ...props}: MarkdownComponentProps<'h1'>) => (
        <h1 className="text-2xl font-bold mt-8 mb-4 text-zinc-900 dark:text-white tracking-tight" {...props} />
    ),
    h2: ({node, ...props}: MarkdownComponentProps<'h2'>) => (
        <h2 className="text-xl font-semibold mt-8 mb-4 text-zinc-900 dark:text-white tracking-tight border-b border-zinc-100 dark:border-white/5 pb-2" {...props} />
    ),
    h3: ({node, ...props}: MarkdownComponentProps<'h3'>) => (
        <h3 className="text-lg font-semibold mt-6 mb-3 text-zinc-900 dark:text-white" {...props} />
    ),
    h4: ({node, ...props}: MarkdownComponentProps<'h4'>) => (
        <h4 className="text-base font-semibold mt-4 mb-2 text-zinc-900 dark:text-white" {...props} />
    ),

    // Media
    img: ({node, ...props}: MarkdownComponentProps<'img'>) => {
        // Simple inline image renderer
        return (
             <div className="my-4 rounded-lg overflow-hidden border border-zinc-200 dark:border-white/10 shadow-sm bg-zinc-50 dark:bg-black/20">
                <img 
                    {...props} 
                    className="max-w-full h-auto mx-auto block" 
                    loading="lazy" 
                />
                {props.alt && (
                    <div className="px-3 py-2 bg-zinc-50/50 dark:bg-white/5 border-t border-zinc-200 dark:border-white/5 text-center">
                        <span className="text-[10px] text-zinc-500 font-medium uppercase tracking-wider">
                            {props.alt}
                        </span>
                    </div>
                )}
             </div>
        );
    }
};
