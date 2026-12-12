import { useEffect, useMemo, useState } from 'react';
import { Sparkles, Trash2, X } from 'lucide-react';
import type {
  StarterDemoSummary,
  TemplateCleanupSelection,
} from '../services/templateCleanup';
import '../styles/budget.css';

export interface TemplateCleanupModalProps {
  isOpen: boolean;
  summary: StarterDemoSummary;
  onConfirm: (selection: TemplateCleanupSelection) => void;
  onClose: () => void;
}

function TemplateCleanupModalBody({
  summary,
  onConfirm,
  onClose,
}: Omit<TemplateCleanupModalProps, 'isOpen'>) {
  const [removeTransactions, setRemoveTransactions] = useState(
    summary.txnIds.length > 0,
  );
  const [removeRecurring, setRemoveRecurring] = useState(
    summary.recurringIds.length > 0,
  );
  const [removeAccounts, setRemoveAccounts] = useState(false);
  const [removeInvestments, setRemoveInvestments] = useState(
    summary.hasRealUserInvestments && summary.investmentTxnIds.length > 0,
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const totalSelectedCount = useMemo(() => {
    let count = 0;
    if (removeTransactions) count += summary.txnIds.length;
    if (removeRecurring) count += summary.recurringIds.length;
    if (removeAccounts) count += summary.accountIds.length;
    if (removeInvestments) count += summary.investmentTxnIds.length;
    return count;
  }, [
    removeTransactions,
    removeRecurring,
    removeAccounts,
    removeInvestments,
    summary,
  ]);

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="template-cleanup-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div id="modal-template-cleanup" className="modal-sheet">
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Sparkles size={18} aria-hidden="true" className="text-brand" />
            <h2 id="template-cleanup-title" className="modal-title">
              Clean Starter Template Data?
            </h2>
          </div>
          <button
            id="btn-close-template-cleanup"
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close template cleanup dialog"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <p className="text-muted" style={{ fontSize: '0.84rem', margin: 0 }}>
          Now that you have added real data, remove sample starter template entries so your
          Overview cashflow, Net Worth, and charts only reflect your own numbers. Your 50/30/20
          budget categories will be kept intact.
        </p>

        <div className="cleanup-checklist" role="group" aria-label="Starter template groups">
          {summary.txnIds.length > 0 ? (
            <label className="cleanup-check-row">
              <input
                id="chk-cleanup-txns"
                type="checkbox"
                checked={removeTransactions}
                onChange={(e) => setRemoveTransactions(e.target.checked)}
              />
              <div className="cleanup-check-copy">
                <strong>Starter Transactions ({summary.txnIds.length})</strong>
                <span>Sample Dec/Nov expenses, income &amp; transfers</span>
              </div>
            </label>
          ) : null}

          {summary.recurringIds.length > 0 ? (
            <label className="cleanup-check-row">
              <input
                id="chk-cleanup-recurring"
                type="checkbox"
                checked={removeRecurring}
                onChange={(e) => setRemoveRecurring(e.target.checked)}
              />
              <div className="cleanup-check-copy">
                <strong>Starter Recurring Schedules ({summary.recurringIds.length})</strong>
                <span>Sample HDB rent, mobile &amp; DCA schedules</span>
              </div>
            </label>
          ) : null}

          {summary.accountIds.length > 0 ? (
            <label className="cleanup-check-row">
              <input
                id="chk-cleanup-accounts"
                type="checkbox"
                checked={removeAccounts}
                onChange={(e) => setRemoveAccounts(e.target.checked)}
              />
              <div className="cleanup-check-copy">
                <strong>Starter Accounts ({summary.accountIds.length})</strong>
                <span>Sample DBS, OCBC &amp; Citi card balances</span>
              </div>
            </label>
          ) : null}

          {summary.investmentTxnIds.length > 0 ? (
            <label className="cleanup-check-row">
              <input
                id="chk-cleanup-investments"
                type="checkbox"
                checked={removeInvestments}
                onChange={(e) => setRemoveInvestments(e.target.checked)}
              />
              <div className="cleanup-check-copy">
                <strong>Starter Stock Trades ({summary.investmentTxnIds.length})</strong>
                <span>Sample D05, VOO, NVDA &amp; ES3 holdings</span>
              </div>
            </label>
          ) : null}
        </div>

        <div className="modal-actions-row">
          <button
            id="btn-dismiss-template-cleanup"
            type="button"
            className="btn btn-secondary"
            onClick={onClose}
          >
            Keep Starter Data
          </button>
          <button
            id="btn-confirm-template-cleanup"
            type="button"
            className="btn btn-primary"
            disabled={totalSelectedCount === 0}
            onClick={() =>
              onConfirm({
                removeTransactions,
                removeRecurring,
                removeAccounts,
                removeInvestments,
              })
            }
          >
            <Trash2 size={15} aria-hidden="true" />
            <span>Remove Selected ({totalSelectedCount})</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export function TemplateCleanupModal({
  isOpen,
  summary,
  onConfirm,
  onClose,
}: TemplateCleanupModalProps) {
  if (!isOpen || !summary.hasAny) return null;
  return (
    <TemplateCleanupModalBody
      summary={summary}
      onConfirm={onConfirm}
      onClose={onClose}
    />
  );
}

export default TemplateCleanupModal;
