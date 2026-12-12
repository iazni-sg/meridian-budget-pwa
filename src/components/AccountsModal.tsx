import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AlertCircle, HelpCircle, Pencil, Trash2, X } from 'lucide-react';
import { unsanitizeDisplay } from '../security/sanitize';
import { validateNonNegativeNumber } from '../security/validation';
import { useFinance } from '../store/financeStore';
import type { AccountItem, AccountKind } from '../types/finance';
import { formatCurrency } from '../utils/calculations';
import '../styles/budget.css';

export interface AccountsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

function getLocalIsoToday(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getKindBadgeClass(kind: AccountKind): string {
  if (kind === 'Savings') return 'pill pill-pos';
  if (kind === 'Cash') return 'pill pill-sky';
  return 'pill pill-neg';
}

function AccountsModalBody({ onClose }: { onClose: () => void }) {
  const { data, addAccount, updateAccount, deleteAccount, pushToast } =
    useFinance();

  const formRef = useRef<HTMLFormElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<AccountKind>('Cash');
  const [balanceInput, setBalanceInput] = useState('');
  const [institution, setInstitution] = useState('');
  const [note, setNote] = useState('');
  const [showGuide, setShowGuide] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setKind('Cash');
    setBalanceInput('');
    setInstitution('');
    setNote('');
    setError(null);
  };

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const startEdit = (acc: AccountItem) => {
    setEditingId(acc.id);
    setName(unsanitizeDisplay(acc.name));
    setKind(acc.kind);
    setBalanceInput(String(acc.balanceSgd));
    setInstitution(unsanitizeDisplay(acc.institution));
    setNote(unsanitizeDisplay(acc.note ?? ''));
    setError(null);
    requestAnimationFrame(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      nameInputRef.current?.focus();
    });
  };

  const handleDelete = (acc: AccountItem) => {
    deleteAccount(acc.id);
    if (editingId === acc.id) {
      resetForm();
    }
    pushToast('info', `Deleted account "${unsanitizeDisplay(acc.name)}".`);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleanName = name.trim();
    const cleanInstitution = institution.trim();
    const cleanNote = note.trim();
    const parsedBalance = Number(balanceInput);

    if (!cleanName) {
      setError('Enter an account name.');
      return;
    }
    if (balanceInput.trim() === '' || !validateNonNegativeNumber(parsedBalance)) {
      setError('Enter a valid non-negative balance in SGD.');
      return;
    }

    const today = getLocalIsoToday();
    const roundedBalance = Number(parsedBalance.toFixed(2));

    if (editingId) {
      updateAccount(editingId, {
        name: cleanName,
        kind,
        balanceSgd: roundedBalance,
        institution: cleanInstitution || 'Personal',
        updatedAt: today,
        note: cleanNote,
      });
      pushToast('success', `Updated account "${cleanName}".`);
      resetForm();
    } else {
      addAccount({
        name: cleanName,
        kind,
        balanceSgd: roundedBalance,
        institution: cleanInstitution || 'Personal',
        updatedAt: today,
        note: cleanNote,
      });
      pushToast('success', `Added account "${cleanName}".`);
      resetForm();
    }
  };

  const isLiability = kind === 'Debt' || kind === 'CreditCard';

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="accounts-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-sheet">
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <h2 id="accounts-modal-title" className="modal-title">
              Manage Accounts
            </h2>
            <button
              id="btn-toggle-accounts-guide"
              type="button"
              className="btn btn-secondary btn-compact"
              onClick={() => setShowGuide((prev) => !prev)}
              aria-expanded={showGuide}
            >
              <HelpCircle size={14} aria-hidden="true" />
              <span>{showGuide ? 'Hide Guide' : 'How it works'}</span>
            </button>
          </div>
          <button
            id="btn-close-accounts-modal"
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close accounts modal"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        {showGuide ? (
          <div id="accounts-usage-guide" className="accounts-guide-box">
            <strong>How to organize Accounts &amp; Salary</strong>
            <ul>
              <li>
                <strong>Bank Accounts (Cash / Savings):</strong> Add checking, salary, or
                high-yield accounts (DBS Multiplier, OCBC 360, UOB One).
              </li>
              <li>
                <strong>Credit Cards (CreditCard):</strong> Enter your current unpaid card
                balance as a positive amount — Meridian subtracts it from Net Worth automatically.
              </li>
              <li>
                <strong>Travel &amp; Sinking Funds:</strong> Create a dedicated{' '}
                <em>Savings</em> account (e.g., &ldquo;Trip Pot&rdquo;) or log overseas spending
                under the <em>Holiday Trips</em> category.
              </li>
              <li>
                <strong>Monthly Salary:</strong> Log Salary via <strong>+ Quick Add → Income</strong>{' '}
                or schedule it under the <strong>Recurring</strong> tab so cashflow stays separate
                from bank balances.
              </li>
            </ul>
          </div>
        ) : null}

        <div className="accounts-list" aria-label="Linked accounts list">
          {data.accounts.length === 0 ? (
            <div className="empty-state-box">
              <span>No cash, savings, or liability accounts yet.</span>
            </div>
          ) : (
            data.accounts.map((acc) => {
              const displayName = unsanitizeDisplay(acc.name);
              const displayInst = unsanitizeDisplay(acc.institution);
              const displayNote = unsanitizeDisplay(acc.note ?? '');
              const isDebt = acc.kind === 'Debt' || acc.kind === 'CreditCard';
              const isBeingEdited = editingId === acc.id;
              return (
                <div
                  key={acc.id}
                  className={`account-item-row${isBeingEdited ? ' is-editing' : ''}`}
                >
                  <div className="account-item-info">
                    <div className="account-item-title-row">
                      <span className="account-item-name">{displayName}</span>
                      <span className={getKindBadgeClass(acc.kind)}>
                        {acc.kind}
                      </span>
                    </div>
                    <span className="account-item-sub">
                      {displayInst}
                      {displayNote ? ` · ${displayNote}` : ''}
                    </span>
                  </div>

                  <div className="account-item-right">
                    <span
                      className={`tabular-num stealth-value account-item-balance${
                        isDebt ? ' text-neg' : ' text-pos'
                      }`}
                    >
                      {isDebt
                        ? formatCurrency(-Math.abs(acc.balanceSgd))
                        : formatCurrency(acc.balanceSgd)}
                    </span>

                    <div className="account-item-actions">
                      <button
                        id={`btn-edit-acc-${acc.id}`}
                        type="button"
                        className="icon-btn"
                        onClick={() => startEdit(acc)}
                        aria-label={`Edit account ${displayName}`}
                        title="Edit account"
                      >
                        <Pencil size={15} aria-hidden="true" />
                      </button>

                      <button
                        id={`btn-del-acc-${acc.id}`}
                        type="button"
                        className="icon-btn"
                        onClick={() => handleDelete(acc)}
                        aria-label={`Delete account ${displayName}`}
                        title="Delete account"
                      >
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <hr className="modal-section-divider" />

        <form ref={formRef} onSubmit={handleSubmit} className="tab-stack" noValidate>
          <h3 className="section-heading">
            {editingId ? 'Edit Account' : 'Add Account'}
          </h3>

          {error ? (
            <div className="form-error-banner" role="alert">
              <AlertCircle size={16} aria-hidden="true" />
              <span>{error}</span>
            </div>
          ) : null}

          <div className="form-row-2">
            <div className="field-group">
              <label htmlFor="input-acc-name" className="field-label">
                Account Name
              </label>
              <input
                ref={nameInputRef}
                id="input-acc-name"
                type="text"
                className="field-input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., DBS Multiplier"
                aria-label="Account name"
              />
            </div>

            <div className="field-group">
              <label htmlFor="select-acc-kind" className="field-label">
                Account Kind
              </label>
              <select
                id="select-acc-kind"
                className="field-select"
                value={kind}
                onChange={(e) => setKind(e.target.value as AccountKind)}
                aria-label="Account kind"
              >
                <option value="Cash">Cash</option>
                <option value="Savings">Savings</option>
                <option value="CreditCard">CreditCard</option>
                <option value="Debt">Debt</option>
              </select>
            </div>
          </div>

          <div className="form-row-2">
            <div className="field-group">
              <label htmlFor="input-acc-balance" className="field-label">
                {isLiability ? 'Amount Owed (SGD)' : 'Balance (SGD)'}
              </label>
              <input
                id="input-acc-balance"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                className="field-input tabular-num"
                value={balanceInput}
                onChange={(e) => setBalanceInput(e.target.value)}
                placeholder={isLiability ? '680.00' : '8450.00'}
                aria-label="Account balance in SGD"
              />
            </div>

            <div className="field-group">
              <label htmlFor="input-acc-institution" className="field-label">
                Institution
              </label>
              <input
                id="input-acc-institution"
                type="text"
                className="field-input"
                value={institution}
                onChange={(e) => setInstitution(e.target.value)}
                placeholder="e.g., DBS Bank, OCBC"
                aria-label="Financial institution"
              />
            </div>
          </div>

          <div className="field-group">
            <label htmlFor="input-acc-note" className="field-label">
              Note (Optional)
            </label>
            <input
              id="input-acc-note"
              type="text"
              className="field-input"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g., High-yield emergency reserve"
              aria-label="Account note"
            />
          </div>

          <div className="modal-actions-row">
            {editingId ? (
              <button
                id="btn-cancel-acc-edit"
                type="button"
                className="btn btn-secondary"
                onClick={resetForm}
                aria-label="Cancel account editing"
              >
                Cancel Edit
              </button>
            ) : null}

            <button
              id="btn-save-account"
              type="submit"
              className="btn btn-primary"
              aria-label={editingId ? 'Save account changes' : 'Add account'}
            >
              {editingId ? 'Update Account' : 'Add Account'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function AccountsModal({ isOpen, onClose }: AccountsModalProps) {
  if (!isOpen) return null;
  return <AccountsModalBody onClose={onClose} />;
}

export default AccountsModal;
