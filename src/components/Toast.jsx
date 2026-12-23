import React, { createContext, useContext, useState, useCallback, useMemo } from 'react';
import { CheckCircle2, XCircle, Info, AlertTriangle, X } from 'lucide-react';

const ToastContext = createContext(null);

export function useToast() {
  return useContext(ToastContext);
}

let toastId = 0;

const LEAVE_ANIM_MS = 220;

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const removeToast = useCallback((id) => {
    setToasts(prev => prev.map(t => t.id === id ? { ...t, leaving: true } : t));
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, LEAVE_ANIM_MS);
  }, []);

  const addToast = useCallback((message, type = 'success', duration = 3000) => {
    const id = ++toastId;
    const dur = typeof type === 'object' ? (type.duration || 3000) : duration;
    const actualType = typeof type === 'string' ? type : 'success';
    setToasts(prev => [...prev, { id, message, type: actualType, leaving: false }]);
    setTimeout(() => removeToast(id), dur);
  }, [removeToast]);

  const toastApi = useMemo(() => {
    const fn = (message, type = 'success', duration = 3000) => addToast(message, type, duration);
    fn.success = (msg, durationOrOpts) => {
      const dur = typeof durationOrOpts === 'object' ? (durationOrOpts.duration || 3000) : (durationOrOpts || 3000);
      addToast(msg, 'success', dur);
    };
    fn.error = (msg, durationOrOpts) => {
      const dur = typeof durationOrOpts === 'object' ? (durationOrOpts.duration || 3000) : (durationOrOpts || 3000);
      addToast(msg, 'error', dur);
    };
    fn.info = (msg, durationOrOpts) => {
      const dur = typeof durationOrOpts === 'object' ? (durationOrOpts.duration || 3000) : (durationOrOpts || 3000);
      addToast(msg, 'info', dur);
    };
    fn.warning = (msg, durationOrOpts) => {
      const dur = typeof durationOrOpts === 'object' ? (durationOrOpts.duration || 3000) : (durationOrOpts || 3000);
      addToast(msg, 'warning', dur);
    };
    fn.toast = fn;
    return fn;
  }, [addToast]);

  const TYPE_CONFIG = {
    success: { bg: 'bg-[#2E7D5B]', Icon: CheckCircle2, border: 'border-[#246649]' },
    error:   { bg: 'bg-[#B94A48]', Icon: XCircle, border: 'border-[#9E3A38]' },
    info:    { bg: 'bg-[#244C40]', Icon: Info,  border: 'border-[#1B3B31]' },
    warning: { bg: 'bg-[#B57B27]', Icon: AlertTriangle, border: 'border-[#8F601C]' },
  };

  return (
    <ToastContext.Provider value={toastApi}>
      {children}
      {/* Toast Container — Top-anchored cleanly below headers so mobile docks & FABs stay unobstructed */}
      <div className="fixed top-[calc(4.5rem+env(safe-area-inset-top,0px))] inset-x-3 sm:inset-x-auto sm:right-6 md:top-20 z-[9999] flex flex-col items-center sm:items-end gap-2.5 pointer-events-none">
        {toasts.map(toast => {
          const cfg = TYPE_CONFIG[toast.type] || TYPE_CONFIG.success;
          const IconComp = cfg.Icon;
          return (
            <div
              key={toast.id}
              className={`toast-item pointer-events-auto flex items-center gap-3 pl-4 pr-2.5 py-2.5 rounded-2xl text-white text-sm font-semibold shadow-2xl border ${cfg.bg} ${cfg.border} w-full sm:w-auto max-w-xs`}
              style={{ animation: toast.leaving ? `slideOutRight ${LEAVE_ANIM_MS}ms ease-in both` : 'slideInRight 0.3s cubic-bezier(0.16, 1, 0.3, 1) both' }}
            >
              <IconComp className="w-4 h-4 shrink-0" strokeWidth={2.2} />
              <span className="flex-1 leading-snug">{toast.message}</span>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => removeToast(toast.id)}
                className="w-9 h-9 rounded-xl text-white/80 hover:text-white hover:bg-white/10 transition-colors shrink-0 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          );
        })}
      </div>
      <style>{`
        @keyframes slideInRight {
          from { opacity: 0; transform: translateX(40px) scale(0.95); }
          to   { opacity: 1; transform: translateX(0) scale(1); }
        }
        @keyframes slideOutRight {
          from { opacity: 1; transform: translateX(0) scale(1); }
          to   { opacity: 0; transform: translateX(40px) scale(0.95); }
        }
        @media (prefers-reduced-motion: reduce) {
          .toast-item { animation: none !important; }
        }
      `}</style>
    </ToastContext.Provider>
  );
}
