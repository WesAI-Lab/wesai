import React, { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

class ErrorBoundary extends React.Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error:', error, errorInfo);
  }

  private handleReload = () => {
    this.setState({ hasError: false, error: null });
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="flex flex-col items-center justify-center h-full w-full p-6 text-center bg-zinc-50 dark:bg-[#121212] transition-colors">
          <div className="p-4 rounded-full bg-red-500/10 text-red-500 mb-4 ring-1 ring-red-500/20">
            <AlertTriangle size={32} />
          </div>
          <h2 className="text-xl font-bold text-zinc-900 dark:text-zinc-100 mb-2">
            System Module Error
          </h2>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 max-w-md mb-6 leading-relaxed">
            The Codex encountered a rendering exception. This is likely due to malformed data or a temporary glitch in the view layer.
          </p>
          
          <div className="p-3 bg-zinc-100 dark:bg-black/30 rounded-lg border border-zinc-200 dark:border-white/10 mb-6 w-full max-w-sm overflow-hidden">
             <code className="text-[10px] font-mono text-red-600 dark:text-red-400 break-words block">
               {this.state.error?.message || "Unknown Error"}
             </code>
          </div>

          <button
            onClick={this.handleReload}
            className="flex items-center gap-2 px-4 py-2 bg-zinc-900 dark:bg-white text-white dark:text-black rounded-lg hover:opacity-90 transition-opacity font-medium text-sm"
          >
            <RefreshCw size={14} />
            Reinitialize Interface
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;