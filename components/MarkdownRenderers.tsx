import React, { ComponentPropsWithoutRef, isValidElement } from 'react';
import CsvPreview from './CsvPreview';
import CodeBlock from './CodeBlock';
import TableWrapper from './TableWrapper';

type MarkdownComponentProps<T extends React.ElementType> = ComponentPropsWithoutRef<T> & { node?: any };

function extractTextContent(node: React.ReactNode): string {
    if (typeof node === 'string' || typeof node === 'number') return String(node);
    if (Array.isArray(node)) return node.map(extractTextContent).join('');
    if (isValidElement<{ children?: React.ReactNode }>(node)) {
        return extractTextContent(node.props.children);
    }
    return '';
}

export const MarkdownRenderers = {
    // Fenced / indented code blocks ALWAYS come through <pre> in react-markdown v9/v10
    pre({ node, children, ...props }: MarkdownComponentProps<'pre'>) {
        const childArray = React.Children.toArray(children);
        const codeChild = childArray.find(
            (child): child is React.ReactElement<{ className?: string; children?: React.ReactNode }> =>
                isValidElement(child)
        );

        if (codeChild) {
            const className = codeChild.props.className || '';
            const match = /language-([^\s:]+)/.exec(className);
            const lang = match ? match[1].toLowerCase() : '';
            const rawText = extractTextContent(codeChild.props.children).replace(/\n$/, '');

            if (lang === 'csv') {
                return <CsvPreview content={rawText} />;
            }

            return <CodeBlock className={className}>{rawText}</CodeBlock>;
        }

        return (
            <pre
                className="my-4 overflow-x-auto rounded-xl bg-[#141416] text-zinc-100 p-4 text-sm font-mono border border-white/10"
                {...props}
            >
                {children}
            </pre>
        );
    },

    // Inline code spans (react-markdown v10 removed the `inline` prop — all code blocks go via `pre` above)
    code({ node, className, children, ...props }: MarkdownComponentProps<'code'>) {
        return (
            <code
                className="font-mono text-[0.875em] bg-zinc-200/70 dark:bg-white/10 text-zinc-800 dark:text-zinc-200 px-1.5 py-0.5 rounded-[5px] break-words"
                {...props}
            >
                {children}
            </code>
        );
    },

    // Tables
    table: ({ node, ...props }: MarkdownComponentProps<'table'>) => (
        <TableWrapper {...props}>{props.children}</TableWrapper>
    ),
    thead: ({ node, ...props }: MarkdownComponentProps<'thead'>) => (
        <thead className="bg-zinc-50/50 dark:bg-white/5 border-b border-zinc-200 dark:border-white/5" {...props} />
    ),
    tbody: ({ node, ...props }: MarkdownComponentProps<'tbody'>) => (
        <tbody className="divide-y divide-zinc-100 dark:divide-white/5" {...props} />
    ),
    tr: ({ node, ...props }: MarkdownComponentProps<'tr'>) => (
        <tr className="group transition-colors hover:bg-zinc-50/50 dark:hover:bg-white/5" {...props} />
    ),
    th: ({ node, ...props }: MarkdownComponentProps<'th'>) => (
        <th scope="col" className="px-4 py-3 text-left text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider" {...props} />
    ),
    td: ({ node, ...props }: MarkdownComponentProps<'td'>) => (
        <td className="px-4 py-3 text-sm text-zinc-700 dark:text-zinc-300 whitespace-nowrap" {...props} />
    ),

    // Typography
    p: ({ node, ...props }: MarkdownComponentProps<'p'>) => (
        <p className="leading-7 mb-4 last:mb-0 text-zinc-800 dark:text-zinc-300" {...props} />
    ),
    a: ({ node, children, ...props }: MarkdownComponentProps<'a'>) => (
        <a
            className="font-medium text-emerald-700 dark:text-[#34d399] hover:underline underline-offset-2 decoration-emerald-400/60 transition-colors"
            target="_blank"
            rel="noopener noreferrer"
            {...props}
        >
            {children}
            <span className="sr-only"> (opens in a new tab)</span>
        </a>
    ),
    ul: ({ node, ...props }: MarkdownComponentProps<'ul'>) => (
        <ul className="list-disc pl-6 mb-4 space-y-1 text-zinc-800 dark:text-zinc-300 marker:text-zinc-400 dark:marker:text-zinc-500" {...props} />
    ),
    ol: ({ node, ...props }: MarkdownComponentProps<'ol'>) => (
        <ol className="list-decimal pl-6 mb-4 space-y-1 text-zinc-800 dark:text-zinc-300 marker:text-zinc-400 dark:marker:text-zinc-500" {...props} />
    ),
    li: ({ node, ...props }: MarkdownComponentProps<'li'>) => (
        <li className="pl-1 leading-7" {...props} />
    ),
    blockquote: ({ node, ...props }: MarkdownComponentProps<'blockquote'>) => (
        <blockquote className="pl-4 py-1 my-4 italic text-zinc-500 dark:text-zinc-400 bg-zinc-100/70 dark:bg-white/[0.03] rounded-r-lg border border-zinc-200/70 dark:border-white/5" {...props} />
    ),
    hr: ({ node, ...props }: MarkdownComponentProps<'hr'>) => (
        <hr className="my-7 border-zinc-200 dark:border-white/10" {...props} />
    ),
    h1: ({ node, ...props }: MarkdownComponentProps<'h1'>) => (
        <h2 className="text-2xl font-bold mt-7 mb-3 text-zinc-900 dark:text-white tracking-tight" {...props} />
    ),
    h2: ({ node, ...props }: MarkdownComponentProps<'h2'>) => (
        <h3 className="text-xl font-semibold mt-7 mb-3 text-zinc-900 dark:text-white tracking-tight border-b border-zinc-200/70 dark:border-white/5 pb-2" {...props} />
    ),
    h3: ({ node, ...props }: MarkdownComponentProps<'h3'>) => (
        <h4 className="text-lg font-semibold mt-5 mb-2 text-zinc-900 dark:text-white" {...props} />
    ),
    h4: ({ node, ...props }: MarkdownComponentProps<'h4'>) => (
        <h5 className="text-base font-semibold mt-4 mb-2 text-zinc-900 dark:text-white" {...props} />
    ),

    // Media
    img: ({ node, ...props }: MarkdownComponentProps<'img'>) => {
        return (
            <div className="my-4 rounded-xl overflow-hidden border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-black/20">
                <img
                    {...props}
                    className="max-w-full h-auto mx-auto block"
                    loading="lazy"
                />
                {props.alt && (
                    <div className="px-3 py-2 bg-zinc-50/50 dark:bg-white/5 border-t border-zinc-200 dark:border-white/5 text-center">
                        <span className="text-xs text-zinc-500 font-medium">
                            {props.alt}
                        </span>
                    </div>
                )}
            </div>
        );
    }
};
