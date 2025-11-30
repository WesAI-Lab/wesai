import React, { ErrorInfo, ReactNode } from 'react';
import { RefreshCw, ShieldAlert } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = {
      hasError: false,
      error: null
    };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error:', error, errorInfo);
  }

  handleReload = () => {
    this.setState({ hasError: false, error: null });
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-white dark:bg-[#171717] transition-colors duration-300 font-sans">
          
          {/* Glow Effect */}
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-64 h-64 bg-red-500/5 dark:bg-red-500/10 rounded-full blur-3xl pointer-events-none" />

          {/* Icon Section */}
          <div className="relative mb-8 animate-in fade-in zoom-in-95 duration-700">
             <div className="relative">
                <div className="p-5 bg-zinc-50 dark:bg-white/5 rounded-3xl border border-zinc-200 dark:border-white/10 shadow-2xl ring-4 ring-zinc-50 dark:ring-[#171717]">
                   <ShieldAlert size={48} className="text-red-500 dark:text-red-400 drop-shadow-sm" />
                </div>
                {/* Pulse Ring */}
                <div className="absolute -inset-1 rounded-3xl border border-red-500/20 animate-pulse" />
             </div>
          </div>

          {/* Text Section */}
          <div className="relative z-10 w-full max-w-md text-center px-8 space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-700 delay-100">
            <div>
                <h2 className="text-2xl font-bold text-zinc-900 dark:text-white tracking-tight mb-2">
                System Malfunction
                </h2>
                <p className="text-sm text-zinc-500 dark:text-zinc-400 leading-relaxed">
                The interface encountered a critical exception. <br/>
                Diagnostic data has been logged.
                </p>
            </div>
            
            {/* Error Code Snippet */}
            {this.state.error && (
                <div className="p-4 bg-zinc-100 dark:bg-black/40 rounded-xl border border-zinc-200 dark:border-white/5 text-left shadow-inner">
                    <div className="flex items-center gap-2 mb-2 border-b border-zinc-200 dark:border-white/5 pb-2">
                        <div className="flex gap-1.5">
                            <div className="w-2 h-2 rounded-full bg-red-500/50" />
                            <div className="w-2 h-2 rounded-full bg-yellow-500/50" />
                            <div className="w-2 h-2 rounded-full bg-green-500/50" />
                        </div>
                        <span className="text-[10px] uppercase font-mono text-zinc-400">Error Log</span>
                    </div>
                    <code className="text-[11px] font-mono text-zinc-700 dark:text-zinc-300 break-all line-clamp-3 block leading-relaxed">
                        {this.state.error.toString()}
                    </code>
                </div>
            )}

            {/* Action Button */}
            <div className="pt-2">
                <button
                    onClick={this.handleReload}
                    className="group relative w-full flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-black font-semibold text-sm hover:scale-[1.02] active:scale-[0.98] transition-all duration-200 shadow-lg hover:shadow-xl hover:shadow-zinc-900/20 dark:hover:shadow-white/10"
                >
                    <RefreshCw size={16} className="group-hover:rotate-180 transition-transform duration-500" />
                    <span>Reinitialize Protocol</span>
                </button>
            </div>
          </div>

          {/* Footer Branding */}
          <div className="absolute bottom-8 text-center animate-in fade-in duration-1000 delay-300">
            <div className="flex items-center gap-2 justify-center text-[10px] text-zinc-400 dark:text-zinc-600 font-semibold uppercase tracking-widest opacity-60">
                <div className="w-1.5 h-1.5 bg-red-500 rounded-full animate-ping" />
                WesAI Codex // Safe Mode
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;