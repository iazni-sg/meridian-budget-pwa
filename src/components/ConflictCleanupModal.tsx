import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  GitMerge,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { unsanitizeDisplay } from '../security/sanitize';
import {
  findLedgerConflicts,
  type LedgerConflict,
} from '../services/statementReconciler';
import { useFinance } from '../store/financeStore';
import type { LedgerConflictAction } from '../types/finance';
import { formatCurrency } from '../utils/calculations';
import '../styles/wealth.css';

export interface ConflictCleanupModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function ConflictCleanupModal({
  isOpen,
  onClose,
}: ConflictCleanupModalProps) {
  const { data, resolveLedgerConflict, pushToast } = useFinance();
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const conflicts = useMemo(
    () =>
      findLedgerConflicts({
        transactions: data.transactions,
        dismissedPairs: data.settings?.conflict_dismissed_pairs,
      }),
    [data.transactions, data.settings?.conflict_dismissed_pairs],
  );

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busyKey) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [busyKey, isOpen, onClose]);

  if (!isOpen) return null;

  const handleResolve = async (
    conflict: LedgerConflict,
    action: LedgerConflictAction,
  ) => {
    if (busyKey) return;
    setBusyKey(conflict.pairKey);
    try {
      await resolveLedgerConflict({
        manualTransactionId: conflict.manualTransaction.id,
        bankTransactionId: conflict.bankTransaction.id,
        action,
        ...(action === 'delete' ? { deleteTarget: 'bank' as const } : {}),
      });
    } catch (err) {
      const detail =
        err instanceof Error && err.message.trim()
          ? err.message.trim()
          : 'Unable to save rollback snapshot.';
      pushToast('error', `Conflict cleanup aborted — ${detail}`);
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busyKey) onClose();
      }}
    >
      <div
        id="modal-conflict-cleanup"
        className="modal-sheet conflict-cleanup-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="conflict-cleanup-title"
      >
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <GitMerge size={20} className="text-sky" aria-hidden="true" />
            <h2 id="conflict-cleanup-title" className="modal-title">
              Conflict Cleanup
            </h2>
          </div>
          <button
            type="button"
            id="btn-close-conflict-cleanup"
            className="icon-btn"
            aria-label="Close conflict cleanup"
            onClick={onClose}
            disabled={Boolean(busyKey)}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <div
          id="conflict-cleanup-rollback-badge"
          className="pill pill-pos conflict-cleanup-rollback"
        >
          <ShieldCheck size={14} aria-hidden="true" />
          <span>
            Rollback safe · Pre-Conflict Cleanup snapshot before every Merge or Delete
          </span>
        </div>

        <p className="field-hint" style={{ margin: '6px 0 10px' }}>
          Review matching tap and bank-statement transactions already in your ledger.
          Merge keeps your tap category/note, Delete removes the duplicate bank row, and
          Not a Dup remembers this pair (capped at 200 saved dismissals).
        </p>

        {conflicts.length === 0 ? (
          <div
            id="conflict-cleanup-empty"
            className="card-elevated conflict-cleanup-empty"
          >
            <CheckCircle2 size={18} className="text-pos" aria-hidden="true" />
            <span>No duplicate conflicts found. Your ledger is clean.</span>
          </div>
        ) : (
          <div className="conflict-cleanup-list">
            {conflicts.map((conflict) => {
              const manual = conflict.manualTransaction;
              const bank = conflict.bankTransaction;
              const busy = Boolean(busyKey);
              return (
                <div
                  key={conflict.pairKey}
                  id={`conflict-cleanup-card-${manual.id}`}
                  className="card-elevated conflict-cleanup-card"
                >
                  <div className="conflict-cleanup-head">
                    <span
                      className={`pill ${
                        conflict.confidence === 'high' ? 'pill-warn' : 'pill-neutral'
                      }`}
                    >
                      {conflict.confidence === 'high' ? 'High' : 'Possible'} ·{' '}
                      {conflict.score}%
                    </span>
                    <div className="recurring-badges-row">
                      {conflict.reasons.map((reason) => (
                        <span key={reason} className="pill pill-sky pill-xs">
                          {reason}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="conflict-cleanup-compare">
                    <div className="conflict-side">
                      <div className="field-label">Tap / Manual</div>
                      <div className="conflict-desc">
                        {unsanitizeDisplay(manual.note || manual.category)}
                      </div>
                      <div className="field-hint conflict-side-meta">
                        {manual.date} · {unsanitizeDisplay(manual.category)}
                        {manual.account
                          ? ` · ${unsanitizeDisplay(manual.account)}`
                          : ''}
                      </div>
                      <div className="conflict-amt tabular-num stealth-value">
                        {formatCurrency(manual.amountSgd, 'SGD')}
                      </div>
                    </div>
                    <div className="conflict-side">
                      <div className="field-label">Bank Statement</div>
                      <div className="conflict-desc">
                        {unsanitizeDisplay(bank.note || bank.category)}
                      </div>
                      <div className="field-hint conflict-side-meta">
                        {bank.date} · {unsanitizeDisplay(bank.category)}
                        {bank.account ? ` · ${unsanitizeDisplay(bank.account)}` : ''}
                      </div>
                      <div className="conflict-amt tabular-num stealth-value">
                        {formatCurrency(bank.amountSgd, 'SGD')}
                      </div>
                    </div>
                  </div>

                  <div className="conflict-cleanup-actions">
                    <button
                      type="button"
                      id={`btn-cleanup-merge-${manual.id}`}
                      className="btn btn-primary btn-compact"
                      disabled={busy}
                      onClick={() => {
                        void handleResolve(conflict, 'merge');
                      }}
                    >
                      <GitMerge size={14} aria-hidden="true" />
                      <span>Merge</span>
                    </button>
                    <button
                      type="button"
                      id={`btn-cleanup-delete-${manual.id}`}
                      className="btn btn-secondary btn-compact"
                      disabled={busy}
                      onClick={() => {
                        void handleResolve(conflict, 'delete');
                      }}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                      <span>Delete</span>
                    </button>
                    <button
                      type="button"
                      id={`btn-cleanup-notdup-${manual.id}`}
                      className="btn btn-secondary btn-compact"
                      disabled={busy}
                      onClick={() => {
                        void handleResolve(conflict, 'not_dup');
                      }}
                    >
                      <span>Not a Dup</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export default ConflictCleanupModal;
