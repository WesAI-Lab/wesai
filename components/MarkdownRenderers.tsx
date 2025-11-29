
import React, { ComponentPropsWithoutRef } from 'react';
import CsvPreview from './CsvPreview';
import CodeBlock from './CodeBlock';
import TableWrapper from './TableWrapper';

type MarkdownComponentProps<T extends React.ElementType> = ComponentPropsWithoutRef<T> & { node?: any };

export const MarkdownRenderers = {
    code({node, inline, className, children, ...props}: MarkdownComponentProps<'code'> & { inline?: boolean }) {
        const match = /language-(\w+)/.exec(className || '');
        const lang = match ? match[1] : '';

        // Intercept CSV blocks
        if (!inline && lang === 'csv') {
             return <CsvPreview content={String(children).replace(/\n$/, '')} />;
        }

        return !inline ? (
            <CodeBlock className={className} {...props}>{children}</CodeBlock>
        ) : (
            <code className="font-mono text-[0.85em] bg-zinc-100 dark:bg-white/10 px-1.5 py-0.5 rounded-md text-zinc-800 dark:text-zinc-200 border border-zinc-200 dark:border-white/5" {...props}>
                {children}
            </code>
        )
    },
    table: ({node, ...props}: MarkdownComponentProps<'table'>) => <TableWrapper {...props}>{props.children}</TableWrapper>,
    thead: ({node, ...props}: MarkdownComponentProps<'thead'>) => <thead className="bg-zinc-50 dark:bg-white/5" {...props} />,
    tbody: ({node, ...props}: MarkdownComponentProps<'tbody'>) => <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800 bg-transparent" {...props} />,
    tr: ({node, ...props}: MarkdownComponentProps<'tr'>) => <tr className="hover:bg-zinc-50 dark:hover:bg-white/5 transition-colors" {...props} />,
    th: ({node, ...props}: MarkdownComponentProps<'th'>) => <th className="px-4 py-3 text-left font-semibold text-zinc-900 dark:text-zinc-100 uppercase tracking-wider text-xs" {...props} />,
    td: ({node, ...props}: MarkdownComponentProps<'td'>) => <td className="px-4 py-3 text-zinc-700 dark:text-zinc-300 border-r border-zinc-200 dark:border-white/5 last:border-0" {...props} />,
    a: ({node, ...props}: MarkdownComponentProps<'a'>) => <a className="text-primary hover:text-primary-hover underline underline-offset-4 decoration-primary/30 hover:decoration-primary transition-all font-medium break-all" target="_blank" rel="noopener noreferrer" {...props} />,
    ul: ({node, ...props}: MarkdownComponentProps<'ul'>) => <ul className="list-disc pl-5 space-y-2 my-4 marker:text-zinc-400" {...props} />,
    ol: ({node, ...props}: MarkdownComponentProps<'ol'>) => <ol className="list-decimal pl-5 space-y-2 my-4 marker:text-zinc-400" {...props} />,
    p: ({node, ...props}: MarkdownComponentProps<'p'>) => <p className="leading-7 mb-4 last:mb-0" {...props} />,
    blockquote: ({node, ...props}: MarkdownComponentProps<'blockquote'>) => <blockquote className="border-l-4 border-primary/50 pl-5 py-3 my-6 italic text-zinc-700 dark:text-zinc-300 bg-zinc-50/50 dark:bg-white/5 rounded-r-lg shadow-sm" {...props} />,
    hr: ({node, ...props}: MarkdownComponentProps<'hr'>) => <hr className="my-8 border-zinc-200 dark:border-white/10" {...props} />,
    h1: ({node, ...props}: MarkdownComponentProps<'h1'>) => <h1 className="text-3xl font-bold mt-10 mb-6 text-zinc-900 dark:text-zinc-50 tracking-tight" {...props} />,
    h2: ({node, ...props}: MarkdownComponentProps<'h2'>) => <h2 className="text-2xl font-semibold mt-8 mb-4 text-zinc-900 dark:text-zinc-100 tracking-tight border-b border-zinc-100 dark:border-white/5 pb-2" {...props} />,
    h3: ({node, ...props}: MarkdownComponentProps<'h3'>) => <h3 className="text-lg font-semibold mt-6 mb-3 text-zinc-900 dark:text-zinc-100" {...props} />,
};
