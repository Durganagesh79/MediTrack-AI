import React, { createContext, useCallback, useContext, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

const ToastContext = createContext(null);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const removeToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (message, type = 'success', duration = 4000) => {
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, message, type }]);
      if (duration > 0) {
        setTimeout(() => removeToast(id), duration);
      }
    },
    [removeToast]
  );

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div
        aria-live="polite"
        className="fixed bottom-20 lg:bottom-6 right-4 z-[60] flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none"
      >
        {toasts.map((toast) => {
          const icon =
            toast.type === 'error' ? (
              <AlertCircle className="w-4 h-4 text-[var(--color-danger)] shrink-0" />
            ) : toast.type === 'info' ? (
              <Info className="w-4 h-4 text-[var(--color-info)] shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-[var(--color-success)] shrink-0" />
            );

          const border =
            toast.type === 'error'
              ? 'border-[var(--color-danger-border)]'
              : toast.type === 'info'
              ? 'border-[var(--color-info-border)]'
              : 'border-[var(--color-success-border)]';

          return (
            <div
              key={toast.id}
              className={`pointer-events-auto mt-popover border ${border} px-4 py-3 flex items-start gap-2.5 animate-fade-up`}
            >
              <div className="mt-0.5">{icon}</div>
              <p className="text-xs font-medium text-[var(--color-text)] flex-1 leading-relaxed">{toast.message}</p>
              <button
                onClick={() => removeToast(toast.id)}
                className="text-[var(--color-muted)] hover:text-[var(--color-text)]"
                aria-label="Dismiss notification"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
