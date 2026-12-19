import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { AlertCircle, HelpCircle, Pencil, Trash2, X } from 'lucide-react';
import { unsanitizeDisplay } from '../security/sanitize';
import { validateNonNegativeNumber } from '../security/validation';
import {
  collectHouseholdOwners,
  formatAccountKindLabel,
  isLiquidCashAccountKind,
  isRetirementAccountKind,
  resolveAccountBalanceSgd,
  resolveLiveFxRates,
} from '../services/singaporeWealth';
import { useFinance } from '../store/financeStore';
import type { AccountItem, AccountKind, CurrencyCode } from '../types/finance';
import { formatCurrency } from '../utils/calculations';
import '../styles/budget.css';

export interface AccountsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const ACCOUNT_KIND_OPTIONS: ReadonlyArray<AccountKind> = [
  'Cash',
  'Savings',
  'CPF_OA',
  'CPF_SA',
  'CPF_MA',
  'CPF_RA',
  'SRS',
  'CreditCard',
  'Debt',
];

const CURRENCY_OPTIONS: ReadonlyArray<CurrencyCode> = [
  'SGD',
  'USD',
  'GBP',
  'EUR',
  'HKD',
  'CNH',
];

function getLocalIsoToday(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getKindBadgeClass(kind: AccountKind): string {
  if (isRetirementAccountKind(kind)) return 'pill pill-violet';
  if (kind === 'Savings') return 'pill pill-pos';
  if (kind === 'Cash') return 'pill pill-sky';
  return 'pill pill-neg';
}

function AccountsModalBody({ onClose }: { onClose: () => void }) {
  const { data, portfolio, addAccount, updateAccount, deleteAccount, pushToast } =
    useFinance();

  const formRef = useRef<HTMLFormElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  const fx = useMemo(
    () => resolveLiveFxRates(data.priceHistory, portfolio.holdings),
    [data.priceHistory, portfolio.holdings],
  );
  const existingOwners = useMemo(
    () => collectHouseholdOwners(data.transactions, data.accounts),
    [data.transactions, data.accounts],
  );

  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<AccountKind>('Cash');
  const [currency, setCurrency] = useState<CurrencyCode>('SGD');
  const [balanceInput, setBalanceInput] = useState('');
  const [institution, setInstitution] = useState('');
  const [owner, setOwner] = useState('');
  const [note, setNote] = useState('');
  const [showGuide, setShowGuide] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setKind('Cash');
    setCurrency('SGD');
    setBalanceInput('');
    setInstitution('');
    setOwner('');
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
    const accCurrency: CurrencyCode =
      isLiquidCashAccountKind(acc.kind) && acc.currency ? acc.currency : 'SGD';
    const editableAmount =
      accCurrency !== 'SGD' && typeof acc.nativeBalance === 'number'
        ? acc.nativeBalance
        : acc.balanceSgd;

    setEditingId(acc.id);
    setName(unsanitizeDisplay(acc.name));
    setKind(acc.kind);
    setCurrency(accCurrency);
    setBalanceInput(String(editableAmount));
    setInstitution(unsanitizeDisplay(acc.institution));
    setOwner(unsanitizeDisplay(acc.owner ?? ''));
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

  const supportsFx = isLiquidCashAccountKind(kind);
  const activeCurrency: CurrencyCode = supportsFx ? currency : 'SGD';
  const parsedPreviewNum = Number(balanceInput);
  const fxRate = fx.rates[activeCurrency] ?? 1;
  const previewSgd =
    activeCurrency !== 'SGD' &&
    balanceInput.trim() !== '' &&
    Number.isFinite(parsedPreviewNum) &&
    parsedPreviewNum >= 0
      ? Number((parsedPreviewNum * fxRate).toFixed(2))
      : null;

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleanName = name.trim();
    const cleanInstitution = institution.trim();
    const cleanOwner = owner.trim();
    const cleanNote = note.trim();
    const parsedBalance = Number(balanceInput);

    if (!cleanName) {
      setError('Enter an account name.');
      return;
    }
    if (balanceInput.trim() === '' || !validateNonNegativeNumber(parsedBalance)) {
      setError(`Enter a valid non-negative balance in ${activeCurrency}.`);
      return;
    }

    const today = getLocalIsoToday();
    const roundedNative = Number(parsedBalance.toFixed(2));
    const resolvedSgd =
      activeCurrency === 'SGD'
        ? roundedNative
        : Number((roundedNative * fxRate).toFixed(2));

    const payload: Omit<AccountItem, 'id'> = {
      name: cleanName,
      kind,
      balanceSgd: resolvedSgd,
      institution: cleanInstitution || (isRetirementAccountKind(kind) ? 'CPF Board' : 'Personal'),
      updatedAt: today,
      note: cleanNote,
      currency: activeCurrency,
      nativeBalance: roundedNative,
      ...(cleanOwner ? { owner: cleanOwner } : { owner: undefined }),
    };

    if (editingId) {
      updateAccount(editingId, payload);
      pushToast('success', `Updated account "${cleanName}".`);
      resetForm();
    } else {
      addAccount(payload);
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
            <strong>How to organize Accounts, CPF/SRS &amp; FX Cash</strong>
            <ul>
              <li>
                <strong>Bank Accounts (Cash / Savings):</strong> Add SGD checking, high-yield,
                or foreign-currency wallets (USD, GBP, EUR) converted via{' '}
                <code>CURRENCY:*SGD</code> rates.
              </li>
              <li>
                <strong>CPF OA/SA/MA/RA &amp; SRS:</strong> Tracked separately from liquid
                cashflow and emergency runway, while contributing to Total Net Worth.
              </li>
              <li>
                <strong>Credit Cards (CreditCard):</strong> Enter your current unpaid card
                balance as a positive amount — Meridian subtracts it automatically.
              </li>
              <li>
                <strong>Household Owners:</strong> Tag accounts as <em>Self</em>,{' '}
                <em>Partner</em>, or <em>Joint</em> to filter Overview &amp; Activity views.
              </li>
            </ul>
          </div>
        ) : null}

        <div className="accounts-list" aria-label="Linked accounts list">
          {data.accounts.length === 0 ? (
            <div className="empty-state-box">
              <span>No cash, savings, CPF/SRS, or liability accounts yet.</span>
            </div>
          ) : (
            data.accounts.map((acc) => {
              const displayName = unsanitizeDisplay(acc.name);
              const displayInst = unsanitizeDisplay(acc.institution);
              const displayNote = unsanitizeDisplay(acc.note ?? '');
              const displayOwner = acc.owner ? unsanitizeDisplay(acc.owner) : '';
              const isDebt = acc.kind === 'Debt' || acc.kind === 'CreditCard';
              const isBeingEdited = editingId === acc.id;
              const resolvedSgd = resolveAccountBalanceSgd(acc, fx.rates);
              const isForeign =
                Boolean(acc.currency) &&
                acc.currency !== 'SGD' &&
                typeof acc.nativeBalance === 'number';
              return (
                <div
                  key={acc.id}
                  className={`account-item-row${isBeingEdited ? ' is-editing' : ''}`}
                >
                  <div className="account-item-info">
                    <div className="account-item-title-row">
                      <span className="account-item-name">{displayName}</span>
                      <span className={getKindBadgeClass(acc.kind)}>
                        {formatAccountKindLabel(acc.kind)}
                      </span>
                      {displayOwner ? (
                        <span className="pill pill-neutral">{displayOwner}</span>
                      ) : null}
                    </div>
                    <span className="account-item-sub">
                      {displayInst}
                      {isForeign && acc.currency
                        ? ` · ${formatCurrency(acc.nativeBalance ?? 0, acc.currency)} ${acc.currency} @ ${fx.rates[acc.currency].toFixed(3)}`
                        : ''}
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
                        ? formatCurrency(-Math.abs(resolvedSgd))
                        : formatCurrency(resolvedSgd)}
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
                placeholder="e.g., DBS Multiplier / CPF OA"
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
                onChange={(e) => {
                  const nextKind = e.target.value as AccountKind;
                  setKind(nextKind);
                  if (!isLiquidCashAccountKind(nextKind)) {
                    setCurrency('SGD');
                  }
                }}
                aria-label="Account kind"
              >
                {ACCOUNT_KIND_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {formatAccountKindLabel(opt)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="form-row-2">
            {supportsFx ? (
              <div className="field-group">
                <label htmlFor="select-acc-currency" className="field-label">
                  Currency
                </label>
                <select
                  id="select-acc-currency"
                  className="field-select"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                  aria-label="Account currency"
                >
                  {CURRENCY_OPTIONS.map((ccy) => (
                    <option key={ccy} value={ccy}>
                      {ccy}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            <div className="field-group">
              <label htmlFor="input-acc-balance" className="field-label">
                {isLiability
                  ? 'Amount Owed (SGD)'
                  : `Balance (${activeCurrency})`}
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
                aria-label={`Account balance in ${activeCurrency}`}
              />
              {previewSgd !== null ? (
                <span id="acc-fx-preview" className="field-hint tabular-num">
                  ≈ {formatCurrency(previewSgd)} SGD (1 {activeCurrency} = {fxRate.toFixed(4)} SGD · {fx.sources[activeCurrency]})
                </span>
              ) : null}
            </div>
          </div>

          <div className="form-row-2">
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
                placeholder="e.g., DBS Bank, Wise, CPF Board"
                aria-label="Financial institution"
              />
            </div>

            <div className="field-group">
              <label htmlFor="input-acc-owner" className="field-label">
                Owner / Member (Optional)
              </label>
              <input
                id="input-acc-owner"
                type="text"
                className="field-input"
                list="datalist-acc-owners"
                value={owner}
                onChange={(e) => setOwner(e.target.value)}
                placeholder="e.g., Self, Partner, Joint"
                aria-label="Account owner"
              />
              <datalist id="datalist-acc-owners">
                {existingOwners.map((item) => (
                  <option key={item} value={item} />
                ))}
              </datalist>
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
              placeholder="e.g., High-yield reserve or USD travel wallet"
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
