import React from 'react';

interface Props {
  children: React.ReactNode;
  resetKey?: string;
}

interface State {
  hasError: boolean;
  message: string;
}

export class AppErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'Nieoczekiwany błąd renderowania interfejsu Anastazja_Os.',
    };
  }

  componentDidCatch(error: Error): void {
    console.error('[Anastazja_Os] Render error caught by ErrorBoundary:', error?.message || error);
  }

  componentDidUpdate(prevProps: Props): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, message: '' });
    }
  }

  private handleRecover = (): void => {
    this.setState({ hasError: false, message: '' });
  };

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          data-render-error="true"
          className="min-h-[280px] w-full bg-[#07050f] text-slate-100 flex items-center justify-center p-6"
        >
          <div className="max-w-md w-full rounded-lg border border-violet-900/55 bg-[#100b1d] p-6 space-y-4">
            <h1 className="font-display text-base font-semibold text-amber-300">
              Wykryto błąd renderowania widoku
            </h1>
            <p className="text-xs text-slate-300 font-mono break-words">
              {this.state.message}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={this.handleRecover}
                className="cursor-pointer rounded-md bg-violet-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-violet-500 transition-colors"
              >
                Przywróć widok
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="cursor-pointer rounded-md border border-violet-800/60 bg-[#0a0715] px-3.5 py-2 text-xs font-medium text-slate-300 hover:border-violet-500 hover:text-violet-100 transition-colors"
              >
                Odśwież stronę
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
