import { useEffect, useMemo, useRef, useState } from 'react';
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
  const [postDateByKey, setPostDateByKey] = useState<Record<string, boolean>>({});
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);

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
    restoreFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    closeBtnRef.current?.focus();
    return () => {
      restoreFocusRef.current?.focus();
      restoreFocusRef.current = null;
    };
  }, [isOpen]);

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
    deleteTarget: 'manual' | 'bank' = 'bank',
  ) => {
    if (busyKey) return;
    setBusyKey(conflict.pairKey);
    try {
      await resolveLedgerConflict({
        manualTransactionId: conflict.manualTransaction.id,
        bankTransactionId: conflict.bankTransaction.id,
        action,
        ...(action === 'merge' && postDateByKey[conflict.pairKey]
          ? { useBankPostDate: true }
          : {}),
        ...(action === 'delete' ? { deleteTarget } : {}),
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
            ref={closeBtnRef}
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
          Review matching tap and statement transactions already in your ledger.
          Merge keeps the left-side category and note, Delete removes the chosen side,
          and Not a Dup remembers this pair (capped at 200 saved dismissals).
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
              const left = conflict.manualTransaction;
              const right = conflict.bankTransaction;
              const isBankVsBank = conflict.conflictKind === 'bank_vs_bank';
              const busy = Boolean(busyKey);
              const useBankPostDate = Boolean(postDateByKey[conflict.pairKey]);
              return (
                <div
                  key={conflict.pairKey}
                  id={`conflict-cleanup-card-${left.id}`}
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
                      {isBankVsBank ? (
                        <span className="pill pill-neutral pill-xs">
                          Overlapping Statements
                        </span>
                      ) : null}
                      {conflict.reasons.map((reason) => (
                        <span key={reason} className="pill pill-sky pill-xs">
                          {reason}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="conflict-cleanup-compare">
                    <div className="conflict-side">
                      <div className="field-label">
                        {isBankVsBank ? 'Statement A' : 'Tap / Manual'}
                      </div>
                      <div className="conflict-desc">
                        {unsanitizeDisplay(left.note || left.category)}
                      </div>
                      <div className="field-hint conflict-side-meta">
                        {left.date} · {unsanitizeDisplay(left.category)}
                        {left.account
                          ? ` · ${unsanitizeDisplay(left.account)}`
                          : ''}
                      </div>
                      <div className="conflict-amt tabular-num stealth-value">
                        {formatCurrency(left.amountSgd, 'SGD')}
                      </div>
                    </div>
                    <div className="conflict-side">
                      <div className="field-label">
                        {isBankVsBank ? 'Statement B' : 'Bank Statement'}
                      </div>
                      <div className="conflict-desc">
                        {unsanitizeDisplay(right.note || right.category)}
                      </div>
                      <div className="field-hint conflict-side-meta">
                        {right.date} · {unsanitizeDisplay(right.category)}
                        {right.account ? ` · ${unsanitizeDisplay(right.account)}` : ''}
                      </div>
                      <div className="conflict-amt tabular-num stealth-value">
                        {formatCurrency(right.amountSgd, 'SGD')}
                      </div>
                    </div>
                  </div>

                  <label className="bank-conflict-toggle-row">
                    <input
                      type="checkbox"
                      id={`chk-cleanup-postdate-${left.id}`}
                      aria-label={`Use bank post date (${right.date})`}
                      checked={useBankPostDate}
                      disabled={busy}
                      onChange={(e) =>
                        setPostDateByKey((prev) => ({
                          ...prev,
                          [conflict.pairKey]: e.target.checked,
                        }))
                      }
                    />
                    <span>
                      Use {isBankVsBank ? 'Statement B' : 'bank'} date ({right.date}) on Merge
                    </span>
                  </label>

                  <div className="conflict-cleanup-actions">
                    <button
                      type="button"
                      id={`btn-cleanup-merge-${left.id}`}
                      className="btn btn-primary btn-compact"
                      disabled={busy}
                      onClick={() => {
                        void handleResolve(conflict, 'merge');
                      }}
                    >
                      <GitMerge size={14} aria-hidden="true" />
                      <span>Merge</span>
                    </button>
                    {isBankVsBank ? (
                      <button
                        type="button"
                        id={`btn-cleanup-delete-${left.id}`}
                        className="btn btn-secondary btn-compact"
                        disabled={busy}
                        onClick={() => {
                          void handleResolve(conflict, 'delete', 'bank');
                        }}
                      >
                        <Trash2 size={14} aria-hidden="true" />
                        <span>Delete Duplicate</span>
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          id={`btn-cleanup-delete-tap-${left.id}`}
                          className="btn btn-secondary btn-compact"
                          disabled={busy}
                          onClick={() => {
                            void handleResolve(conflict, 'delete', 'manual');
                          }}
                        >
                          <Trash2 size={14} aria-hidden="true" />
                          <span>Delete Tap</span>
                        </button>
                        <button
                          type="button"
                          id={`btn-cleanup-delete-${left.id}`}
                          className="btn btn-secondary btn-compact"
                          disabled={busy}
                          onClick={() => {
                            void handleResolve(conflict, 'delete', 'bank');
                          }}
                        >
                          <Trash2 size={14} aria-hidden="true" />
                          <span>Delete Bank</span>
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      id={`btn-cleanup-notdup-${left.id}`}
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
