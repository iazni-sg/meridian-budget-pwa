import { useEffect, type ReactNode } from 'react';
import { ArrowLeft, X } from 'lucide-react';
import '../styles/revamp.css';

export interface DetailSheetModalProps {
  isOpen: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}

export function DetailSheetModal({
  isOpen,
  title,
  onClose,
  children,
}: DetailSheetModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="detail-sheet-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="detail-sheet-panel">
        <header className="detail-sheet-header">
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Back"
          >
            <ArrowLeft size={20} aria-hidden="true" />
          </button>
          <h2 className="detail-sheet-title">{title}</h2>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close detail sheet"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </header>
        <div className="detail-sheet-body">{children}</div>
      </div>
    </div>
  );
}

export default DetailSheetModal;
