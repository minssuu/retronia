import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';

export type ToastTone = 'info' | 'success' | 'error';

export interface ToastProps {
  open: boolean;
  message: string;
  tone?: ToastTone;
}

export function Toast({ open, message, tone = 'info' }: ToastProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-hidden={!open}
      className={`rt-step rt-glass rt-toast rt-toast--${tone} ${open ? 'rt-toast--open' : ''}`.trim()}
    >
      <span className="rt-toast__dot" aria-hidden="true" />
      <span>{message}</span>
    </div>
  );
}

interface ToastContextValue {
  showToast: (message: string, tone?: ToastTone, durationMs?: number) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ open: boolean; message: string; tone: ToastTone }>({
    open: false,
    message: '',
    tone: 'info',
  });
  const timerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string, tone: ToastTone = 'info', durationMs = 2200) => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    setState({ open: true, message, tone });
    timerRef.current = window.setTimeout(() => {
      setState((prev) => ({ ...prev, open: false }));
      timerRef.current = null;
    }, durationMs);
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <Toast open={state.open} message={state.message} tone={state.tone} />
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast는 ToastProvider 내부에서만 사용할 수 있습니다.');
  }
  return ctx;
}
