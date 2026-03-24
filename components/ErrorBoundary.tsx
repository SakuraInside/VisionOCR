import React, { ErrorInfo, ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  err: Error | null;
}

/**
 * Ловит падения рендера — вместо белого экрана показываем текст и F5.
 */
export class ErrorBoundary extends React.Component<Props, State> {
  declare props: Props;
  state: State = { err: null };

  static getDerivedStateFromError(err: Error): State {
    return { err };
  }

  componentDidCatch(err: Error, info: ErrorInfo) {
    console.error('[ErrorBoundary]', err, info.componentStack);
  }

  render() {
    if (this.state.err) {
      return (
        <div className="min-h-screen bg-slate-900 text-slate-100 flex items-center justify-center p-8">
          <div className="max-w-lg rounded-2xl border border-red-500/40 bg-slate-800/90 p-8 shadow-xl">
            <h1 className="text-xl font-bold text-red-400 mb-3">Ошибка интерфейса</h1>
            <p className="text-sm text-slate-300 mb-4">
              Слой React аварийно завершился. Нажмите F5 или перезапустите приложение. Если только что обновляли сборку —
              выполните <code className="text-indigo-300">npm run build</code> и откройте снова.
            </p>
            <pre className="text-xs text-red-200/90 whitespace-pre-wrap break-all bg-black/40 p-3 rounded-lg mb-6 max-h-40 overflow-auto">
              {this.state.err.message}
            </pre>
            <button
              type="button"
              className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 font-semibold text-white"
              onClick={() => window.location.reload()}
            >
              Перезагрузить страницу
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
