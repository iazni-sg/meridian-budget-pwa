import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertCircle, Plus, Split, X } from 'lucide-react';
import { unsanitizeDisplay } from '../security/sanitize';
import {
  validateISODate,
  validateNonNegativeNumber,
  validatePositiveNumber,
} from '../security/validation';
import { getSubcategoriesForCategory } from '../services/categoryCatalog';
import { useFinance } from '../store/financeStore';
import type {
  BudgetBucket,
  BudgetCategory,
  Transaction,
  TransactionType,
} from '../types/finance';
import '../styles/budget.css';

export interface SplitPrefillData {
  date: string;
  type: TransactionType;
  totalAmount: number;
  note: string;
}

export interface QuickAddModalProps {
  isOpen: boolean;
  initialTxn?: Transaction | null;
  onClose: () => void;
  onOpenSplit: (prefill?: SplitPrefillData) => void;
}

const INCOME_CATEGORIES = [
  'Salary',
  'Bonus',
  'Freelance',
  'Dividend',
  'Other Income',
] as const;

const QUICK_NEW_VALUE = '__quick_new__';

function getDefaultDate(activeMonth: string): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const today = `${y}-${m}-${d}`;
  if (today.startsWith(activeMonth)) {
    return today;
  }
  return /^\d{4}-\d{2}$/.test(activeMonth) ? `${activeMonth}-01` : today;
}

function buildCategoryOptions(
  txnType: TransactionType,
  budgets: BudgetCategory[],
  initialTxn?: Transaction | null,
): string[] {
  if (txnType === 'Income') {
    const list = [...INCOME_CATEGORIES] as string[];
    if (
      initialTxn &&
      initialTxn.type === 'Income' &&
      initialTxn.category &&
      !list.includes(unsanitizeDisplay(initialTxn.category))
    ) {
      list.unshift(unsanitizeDisplay(initialTxn.category));
    }
    return list;
  }

  const preferred = budgets.filter((b) =>
    txnType === 'Savings' ? b.bucket === 'Savings' : b.bucket !== 'Savings',
  );
  const others = budgets.filter((b) =>
    txnType === 'Savings' ? b.bucket !== 'Savings' : b.bucket === 'Savings',
  );
  const ordered = [...preferred, ...others].map((b) =>
    unsanitizeDisplay(b.category),
  );
  const unique: string[] = [];
  for (const item of ordered) {
    if (item && !unique.includes(item)) {
      unique.push(item);
    }
  }
  if (
    initialTxn &&
    initialTxn.category &&
    !unique.includes(unsanitizeDisplay(initialTxn.category))
  ) {
    unique.unshift(unsanitizeDisplay(initialTxn.category));
  }
  if (unique.length === 0) {
    unique.push(txnType === 'Savings' ? 'General Savings' : 'General Expense');
  }
  return unique;
}

interface QuickAddModalBodyProps {
  initialTxn?: Transaction | null;
  onClose: () => void;
  onOpenSplit: (prefill?: SplitPrefillData) => void;
}

function QuickAddModalBody({
  initialTxn,
  onClose,
  onOpenSplit,
}: QuickAddModalBodyProps) {
  const {
    data,
    activeMonth,
    availableOwners,
    addTransaction,
    updateTransaction,
    addCategory,
    pushToast,
  } = useFinance();

  const isEdit = Boolean(initialTxn);

  const [txnType, setTxnType] = useState<TransactionType>(
    () => initialTxn?.type ?? 'Expense',
  );
  const [amountInput, setAmountInput] = useState(() =>
    initialTxn ? String(initialTxn.amountSgd) : '',
  );
  const [category, setCategory] = useState(() =>
    initialTxn ? unsanitizeDisplay(initialTxn.category) : '',
  );
  const [subcategory, setSubcategory] = useState(() =>
    initialTxn?.subcategory ? unsanitizeDisplay(initialTxn.subcategory) : '',
  );
  const [owner, setOwner] = useState(() =>
    initialTxn?.owner ? unsanitizeDisplay(initialTxn.owner) : '',
  );
  const [date, setDate] = useState(() =>
    initialTxn ? initialTxn.date : getDefaultDate(activeMonth),
  );
  const [note, setNote] = useState(() =>
    initialTxn ? unsanitizeDisplay(initialTxn.note) : '',
  );
  const [error, setError] = useState<string | null>(null);

  const [showQuickCat, setShowQuickCat] = useState(false);
  const [quickCatName, setQuickCatName] = useState('');
  const [quickCatBucket, setQuickCatBucket] = useState<BudgetBucket>('Wants');
  const [quickCatLimit, setQuickCatLimit] = useState('200');

  const categoryOptions = useMemo(
    () => buildCategoryOptions(txnType, data.budgets, initialTxn),
    [txnType, data.budgets, initialTxn],
  );

  const selectedCategory = categoryOptions.includes(category)
    ? category
    : (categoryOptions[0] ?? '');

  const subcategorySuggestions = useMemo(
    () => getSubcategoriesForCategory(selectedCategory, data.transactions),
    [selectedCategory, data.transactions],
  );

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const handleTypeSelect = (nextType: TransactionType) => {
    setTxnType(nextType);
    const nextOpts = buildCategoryOptions(nextType, data.budgets, initialTxn);
    setCategory(nextOpts[0] ?? '');
    setSubcategory('');
    setShowQuickCat(false);
    setQuickCatBucket(nextType === 'Savings' ? 'Savings' : 'Wants');
    setError(null);
  };

  const handleSaveQuickCategory = () => {
    const clean = quickCatName.trim();
    if (!clean) {
      setError('Enter a name for the new category.');
      return;
    }
    const parsedLimit = Number(quickCatLimit);
    if (quickCatLimit.trim() === '' || !validateNonNegativeNumber(parsedLimit)) {
      setError('Enter a valid non-negative monthly cap for the new category.');
      return;
    }
    const existing = data.budgets.find(
      (b) =>
        unsanitizeDisplay(b.category).trim().toLowerCase() ===
        clean.toLowerCase(),
    );
    if (existing) {
      setCategory(unsanitizeDisplay(existing.category));
      setShowQuickCat(false);
      setError(null);
      return;
    }

    const created = addCategory({
      category: clean,
      bucket: txnType === 'Savings' ? 'Savings' : quickCatBucket,
      monthlyLimitSgd: Number(parsedLimit.toFixed(2)),
    });
    setCategory(created.category);
    setShowQuickCat(false);
    setQuickCatName('');
    setError(null);
    pushToast('success', `Category "${created.category}" created.`);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsedAmount = Number(amountInput);
    if (amountInput.trim() === '' || !validatePositiveNumber(parsedAmount)) {
      setError('Enter a valid SGD amount greater than 0.');
      return;
    }
    if (!validateISODate(date)) {
      setError('Enter a valid calendar date (YYYY-MM-DD).');
      return;
    }
    const cleanCategory = selectedCategory.trim();
    if (!cleanCategory || cleanCategory === QUICK_NEW_VALUE) {
      setError('Select or create a transaction category.');
      return;
    }

    const cleanSubcategory = subcategory.trim();
    const cleanOwner = owner.trim();
    const payload = {
      date,
      type: txnType,
      category: cleanCategory,
      subcategory: cleanSubcategory || undefined,
      owner: cleanOwner || undefined,
      amountSgd: Number(parsedAmount.toFixed(2)),
      note: note.trim(),
    };

    if (initialTxn) {
      updateTransaction(initialTxn.id, payload);
      pushToast('success', 'Transaction updated.');
    } else {
      addTransaction(payload);
      pushToast('success', `Logged ${txnType.toLowerCase()} in ${cleanCategory}.`);
    }
    onClose();
  };

  const handleSwitchToSplit = () => {
    const parsedAmount = Number(amountInput);
    onClose();
    onOpenSplit({
      date: validateISODate(date) ? date : getDefaultDate(activeMonth),
      type: txnType === 'Income' ? 'Expense' : txnType,
      totalAmount:
        Number.isFinite(parsedAmount) && parsedAmount > 0
          ? Number(parsedAmount.toFixed(2))
          : 0,
      note: note.trim(),
    });
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-add-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-sheet">
        <div className="modal-header">
          <h2 id="quick-add-modal-title" className="modal-title">
            {isEdit ? 'Edit Transaction' : 'Quick Add Transaction'}
          </h2>
          <button
            id="btn-close-quick-add"
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close quick add modal"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <button
          id="btn-switch-to-split"
          type="button"
          className="btn btn-secondary"
          onClick={handleSwitchToSplit}
          aria-label="Split transaction across categories"
        >
          <Split size={16} aria-hidden="true" />
          <span>Split across categories</span>
        </button>

        <form onSubmit={handleSubmit} className="tab-stack" noValidate>
          {error ? (
            <div className="form-error-banner" role="alert">
              <AlertCircle size={16} aria-hidden="true" />
              <span>{error}</span>
            </div>
          ) : null}

          <div
            className="segmented-control"
            role="group"
            aria-label="Transaction type"
          >
            {(['Expense', 'Income', 'Savings'] as const).map((typeOption) => {
              const active = txnType === typeOption;
              const activeClass = active
                ? typeOption === 'Expense'
                  ? ' is-active-expense'
                  : typeOption === 'Income'
                    ? ' is-active-income'
                    : ' is-active-savings'
                : '';
              return (
                <button
                  key={typeOption}
                  id={`btn-txn-type-${typeOption}`}
                  type="button"
                  className={`segmented-btn${activeClass}`}
                  onClick={() => handleTypeSelect(typeOption)}
                  aria-pressed={active}
                  aria-label={`Set transaction type to ${typeOption}`}
                >
                  {typeOption}
                </button>
              );
            })}
          </div>

          <div className="field-group">
            <label htmlFor="input-txn-amount" className="field-label">
              Amount (SGD)
            </label>
            <div className="amount-hero-input-wrap">
              <span className="amount-currency-prefix" aria-hidden="true">
                S$
              </span>
              <input
                id="input-txn-amount"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                className="amount-hero-input"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                placeholder="0.00"
                aria-label="Transaction amount in SGD"
                autoFocus
              />
            </div>
          </div>

          <div className="field-group">
            <div className="section-header-row">
              <label htmlFor="select-txn-category" className="field-label">
                Category
              </label>
              {txnType !== 'Income' ? (
                <button
                  id="btn-quick-new-cat"
                  type="button"
                  className="btn btn-ghost btn-compact"
                  onClick={() => {
                    setShowQuickCat((prev) => !prev);
                    setQuickCatBucket(txnType === 'Savings' ? 'Savings' : 'Wants');
                  }}
                  aria-expanded={showQuickCat}
                  aria-label="Toggle quick new category form"
                >
                  <Plus size={14} aria-hidden="true" />
                  <span>Quick New Category</span>
                </button>
              ) : null}
            </div>

            <select
              id="select-txn-category"
              className="field-select"
              value={selectedCategory}
              onChange={(e) => {
                const next = e.target.value;
                if (next === QUICK_NEW_VALUE) {
                  setShowQuickCat(true);
                  setQuickCatBucket(txnType === 'Savings' ? 'Savings' : 'Wants');
                } else {
                  setCategory(next);
                  setSubcategory('');
                }
              }}
              aria-label="Transaction category"
            >
              {categoryOptions.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
              {txnType !== 'Income' ? (
                <option value={QUICK_NEW_VALUE}>+ Quick New Category…</option>
              ) : null}
            </select>
          </div>

          <div className="field-group">
            <label htmlFor="input-txn-subcategory" className="field-label">
              Subcategory (Optional)
            </label>
            <input
              id="input-txn-subcategory"
              type="text"
              list="quick-add-subcat-list"
              className="field-input"
              value={subcategory}
              onChange={(e) => setSubcategory(e.target.value)}
              placeholder={
                subcategorySuggestions[0]
                  ? `e.g., ${subcategorySuggestions[0]}`
                  : 'e.g., Hawker Centre, Coffee, Flight'
              }
              aria-label="Transaction subcategory"
            />
            <datalist id="quick-add-subcat-list">
              {subcategorySuggestions.map((sub) => (
                <option key={sub} value={sub} />
              ))}
            </datalist>
            {subcategorySuggestions.length > 0 ? (
              <div className="quick-subcat-chips" role="group" aria-label="Subcategory suggestions">
                {subcategorySuggestions.slice(0, 4).map((sub) => (
                  <button
                    key={sub}
                    type="button"
                    className={`pill-btn${subcategory === sub ? ' is-active' : ''}`}
                    onClick={() => setSubcategory(subcategory === sub ? '' : sub)}
                  >
                    {sub}
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          {showQuickCat && txnType !== 'Income' ? (
            <div className="inline-quick-cat">
              <div className="field-group">
                <label htmlFor="input-quick-cat-name" className="field-label">
                  New Category Name
                </label>
                <input
                  id="input-quick-cat-name"
                  type="text"
                  className="field-input"
                  value={quickCatName}
                  onChange={(e) => setQuickCatName(e.target.value)}
                  placeholder="e.g., Grab & Taxi, Gym"
                  aria-label="New category name"
                />
              </div>

              <div className="form-row-2">
                <div className="field-group">
                  <label
                    htmlFor="select-quick-cat-bucket"
                    className="field-label"
                  >
                    Bucket
                  </label>
                  <select
                    id="select-quick-cat-bucket"
                    className="field-select"
                    value={txnType === 'Savings' ? 'Savings' : quickCatBucket}
                    onChange={(e) =>
                      setQuickCatBucket(e.target.value as BudgetBucket)
                    }
                    disabled={txnType === 'Savings'}
                    aria-label="New category bucket"
                  >
                    <option value="Needs">Needs</option>
                    <option value="Wants">Wants</option>
                    <option value="Savings">Savings</option>
                  </select>
                </div>

                <div className="field-group">
                  <label
                    htmlFor="input-quick-cat-limit"
                    className="field-label"
                  >
                    Monthly Cap (SGD)
                  </label>
                  <input
                    id="input-quick-cat-limit"
                    type="number"
                    inputMode="decimal"
                    step="1"
                    min="0"
                    className="field-input tabular-num"
                    value={quickCatLimit}
                    onChange={(e) => setQuickCatLimit(e.target.value)}
                    aria-label="New category monthly cap"
                  />
                </div>
              </div>

              <div className="modal-actions-row">
                <button
                  id="btn-cancel-quick-cat"
                  type="button"
                  className="btn btn-secondary btn-compact"
                  onClick={() => setShowQuickCat(false)}
                  aria-label="Cancel creating quick category"
                >
                  Cancel
                </button>
                <button
                  id="btn-save-quick-cat"
                  type="button"
                  className="btn btn-primary btn-compact"
                  onClick={handleSaveQuickCategory}
                  aria-label="Save quick category"
                >
                  Create &amp; Select
                </button>
              </div>
            </div>
          ) : null}

          <div className="form-row-2">
            <div className="field-group">
              <label htmlFor="input-txn-date" className="field-label">
                Date
              </label>
              <input
                id="input-txn-date"
                type="date"
                className="field-input tabular-num"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                aria-label="Transaction date"
              />
            </div>

            <div className="field-group">
              <label htmlFor="input-txn-note" className="field-label">
                Note
              </label>
              <input
                id="input-txn-note"
                type="text"
                className="field-input"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g., NTUC FairPrice groceries"
                aria-label="Transaction note"
              />
            </div>
          </div>

          <div className="field-group">
            <label htmlFor="input-txn-owner" className="field-label">
              Owner / Member (Optional)
            </label>
            <input
              id="input-txn-owner"
              type="text"
              className="field-input"
              list="txn-owner-suggestions"
              value={owner}
              onChange={(e) => setOwner(e.target.value)}
              placeholder="e.g., Self, Partner, or Joint"
              aria-label="Household owner or member tag"
            />
            <datalist id="txn-owner-suggestions">
              {Array.from(new Set(['Self', 'Partner', 'Joint', ...availableOwners])).map(
                (label) => (
                  <option key={label} value={label} />
                ),
              )}
            </datalist>
          </div>

          <div className="modal-actions-row">
            <button
              id="btn-cancel-txn"
              type="button"
              className="btn btn-secondary"
              onClick={onClose}
              aria-label="Cancel transaction"
            >
              Cancel
            </button>
            <button
              id="btn-save-txn"
              type="submit"
              className="btn btn-primary"
              aria-label={isEdit ? 'Save transaction changes' : 'Save transaction'}
            >
              {isEdit ? 'Save Changes' : 'Save Transaction'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function QuickAddModal({
  isOpen,
  initialTxn,
  onClose,
  onOpenSplit,
}: QuickAddModalProps) {
  if (!isOpen) return null;
  return (
    <QuickAddModalBody
      key={initialTxn?.id ?? 'new-txn'}
      initialTxn={initialTxn}
      onClose={onClose}
      onOpenSplit={onOpenSplit}
    />
  );
}

export default QuickAddModal;
