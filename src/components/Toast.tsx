import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { useFinance } from '../store/financeStore';
import type { ToastMessage } from '../types/finance';
import '../styles/wealth.css';

function renderToastIcon(kind: ToastMessage['kind']) {
  switch (kind) {
    case 'success':
      return <CheckCircle2 size={18} className="toast-icon" aria-hidden="true" />;
    case 'error':
      return <AlertCircle size={18} className="toast-icon" aria-hidden="true" />;
    case 'warning':
      return <AlertTriangle size={18} className="toast-icon" aria-hidden="true" />;
    case 'info':
      return <Info size={18} className="toast-icon" aria-hidden="true" />;
  }
}

export function Toast() {
  const { toasts, dismissToast } = useFinance();

  if (toasts.length === 0) {
    return null;
  }

  return (
    <div
      className="toast-stack"
      role="region"
      aria-label="Notifications"
      aria-live="polite"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`toast-item toast-${toast.kind}`}
          role={toast.kind === 'error' ? 'alert' : 'status'}
        >
          <div className="toast-content">
            {renderToastIcon(toast.kind)}
            <span className="toast-text">{toast.text}</span>
          </div>
          <button
            type="button"
            id={`btn-dismiss-toast-${toast.id}`}
            className="icon-btn"
            aria-label={`Dismiss notification: ${toast.text}`}
            onClick={() => dismissToast(toast.id)}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      ))}
    </div>
  );
}

export default Toast;
