import { useCallback, useEffect, useRef, useState, type DependencyList } from 'react';

export type AsyncState<T> =
  | { status: 'loading'; data: null; error: null }
  | { status: 'error'; data: null; error: Error }
  | { status: 'success'; data: T; error: null };

interface Options {
  /** Не показывать скелетоны при повторной загрузке (смена фильтра): старые данные остаются на экране,
   *  пока не придёт ответ сервера, а флаг refreshing позволяет их приглушить. */
  keepData?: boolean;
}

/** Загрузка данных с тремя состояниями: loading → success | error. reload() — кнопка «Повторить». */
export function useAsync<T>(fn: () => Promise<T>, deps: DependencyList, { keepData = false }: Options = {}) {
  const [state, setState] = useState<AsyncState<T>>({ status: 'loading', data: null, error: null });
  const [refreshing, setRefreshing] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const statusRef = useRef(state.status);
  statusRef.current = state.status;

  useEffect(() => {
    let cancelled = false;
    if (keepData && statusRef.current === 'success') setRefreshing(true);
    else setState({ status: 'loading', data: null, error: null });
    fn().then(
      (data) => {
        if (cancelled) return;
        setState({ status: 'success', data, error: null });
        setRefreshing(false);
      },
      (error: unknown) => {
        if (cancelled) return;
        setState({
          status: 'error',
          data: null,
          error: error instanceof Error ? error : new Error(String(error)),
        });
        setRefreshing(false);
      },
    );
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, attempt]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  return { ...state, refreshing, reload };
}
