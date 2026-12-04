import { Component, type ErrorInfo, type ReactNode } from 'react';

interface State {
  error: Error | null;
}

/** Глобальный перехват ошибок рендера: вместо белого экрана — сообщение и кнопка. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Ошибка интерфейса:', error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="state state-error" role="alert" style={{ margin: '4rem auto' }}>
          <div className="state-icon" aria-hidden="true">!</div>
          <h2>Что-то пошло не так</h2>
          <p className="muted">{this.state.error.message}</p>
          <button type="button" className="btn btn-primary" onClick={() => window.location.assign('/')}>
            На главную
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
