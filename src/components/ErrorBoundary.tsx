import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Erreur inattendue dans l’interface.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('LK University OS ErrorBoundary:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 lk-canvas">
          <div className="lk-glass-elevated max-w-md w-full rounded-[28px] p-7 space-y-4 text-center">
            <div
              className="w-12 h-12 mx-auto rounded-2xl flex items-center justify-center text-white text-sm font-bold"
              style={{ background: 'linear-gradient(145deg, var(--lk-accent), var(--lk-accent-hover))' }}
            >
              LK
            </div>
            <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Interruption momentanée de l’affichage
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Vos données enregistrées dans IndexedDB restent protégées. Rechargez l’application pour reprendre votre travail.
            </p>
            <p className="text-xs font-mono text-rose-600 dark:text-rose-400 break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="lk-btn-primary px-5 py-2.5 rounded-2xl text-sm font-medium cursor-pointer"
            >
              Recharger l’application
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
