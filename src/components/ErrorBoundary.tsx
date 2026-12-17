import { Component, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="flex min-h-screen items-center justify-center px-4" style={{ backgroundColor: 'var(--p-bg)' }}>
          <div
            className="w-full max-w-md space-y-4 rounded-2xl border bg-white p-6"
            style={{ borderColor: 'var(--p-danger-border)' }}
          >
            <h1 className="text-lg font-bold" style={{ color: 'var(--p-danger-ink)' }}>
              Ocorreu um erro inesperado na tela
            </h1>
            <p className="text-sm" style={{ color: 'var(--p-ink-strong)' }}>
              Seus dados no servidor não foram perdidos. Recarregue a página para continuar.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-11 w-full rounded-xl px-4 py-2 text-sm font-semibold"
              style={{ backgroundColor: 'var(--p-action)', color: 'var(--p-action-ink)' }}
            >
              Recarregar Página
            </button>
          </div>
        </main>
      );
    }

    return this.props.children;
  }
}
