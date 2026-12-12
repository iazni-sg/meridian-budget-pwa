import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertCircle, Plus, Trash2, X } from 'lucide-react';
import { unsanitizeDisplay } from '../security/sanitize';
import { validateISODate, validatePositiveNumber } from '../security/validation';
import { useFinance } from '../store/financeStore';
import type { BudgetCategory, TransactionType } from '../types/finance';
import { formatCurrency } from '../utils/calculations';
import '../styles/budget.css';

export interface SplitTransactionPrefill {
  date: string;
  type: TransactionType;
  totalAmount: number;
  note: string;
}

export interface SplitTransactionModalProps {
  isOpen: boolean;
  prefill?: SplitTransactionPrefill | null;
  onClose: () => void;
}

interface SplitLineDraft {
  uid: string;
  category: string;
  amountInput: string;
}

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

let lineUidSeq = 0;
function nextLineUid(): string {
  lineUidSeq += 1;
  return `split-line-${lineUidSeq}`;
}

function buildInitialLines(
  splitType: 'Expense' | 'Savings',
  budgets: BudgetCategory[],
): SplitLineDraft[] {
  const preferred = budgets.filter((b) =>
    splitType === 'Savings' ? b.bucket === 'Savings' : b.bucket !== 'Savings',
  );
  const allOpts = [...preferred, ...budgets]
    .map((b) => unsanitizeDisplay(b.category))
    .filter((v, i, arr) => Boolean(v) && arr.indexOf(v) === i);
  const firstCat = allOpts[0] ?? 'Groceries';
  const secondCat = allOpts[1] ?? firstCat;

  return [
    { uid: nextLineUid(), category: firstCat, amountInput: '' },
    { uid: nextLineUid(), category: secondCat, amountInput: '' },
  ];
}

interface SplitTransactionModalBodyProps {
  prefill?: SplitTransactionPrefill | null;
  onClose: () => void;
}

function SplitTransactionModalBody({
  prefill,
  onClose,
}: SplitTransactionModalBodyProps) {
  const { data, activeMonth, addSplitTransactions } = useFinance();

  const initialType: 'Expense' | 'Savings' =
    prefill?.type === 'Savings' ? 'Savings' : 'Expense';

  const [splitType, setSplitType] = useState<'Expense' | 'Savings'>(
    initialType,
  );
  const [totalInput, setTotalInput] = useState(() =>
    prefill && prefill.totalAmount > 0 ? String(prefill.totalAmount) : '',
  );
  const [date, setDate] = useState(() =>
    prefill?.date && validateISODate(prefill.date)
      ? prefill.date
      : getDefaultDate(activeMonth),
  );
  const [sharedNote, setSharedNote] = useState(() =>
    prefill?.note ? unsanitizeDisplay(prefill.note) : '',
  );
  const [lines, setLines] = useState<SplitLineDraft[]>(() =>
    buildInitialLines(initialType, data.budgets),
  );
  const [error, setError] = useState<string | null>(null);

  const categoryOptions = useMemo(() => {
    const preferred = data.budgets.filter((b) =>
      splitType === 'Savings' ? b.bucket === 'Savings' : b.bucket !== 'Savings',
    );
    const others = data.budgets.filter((b) =>
      splitType === 'Savings' ? b.bucket !== 'Savings' : b.bucket === 'Savings',
    );
    const unique: string[] = [];
    for (const item of [...preferred, ...others]) {
      const label = unsanitizeDisplay(item.category);
      if (label && !unique.includes(label)) {
        unique.push(label);
      }
    }
    if (unique.length === 0) {
      return splitType === 'Savings'
        ? ['Emergency Fund', 'ETF Investing']
        : ['Groceries', 'Hawker & Dining'];
    }
    if (unique.length === 1) {
      return [unique[0], 'Other'];
    }
    return unique;
  }, [data.budgets, splitType]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const totalAmount = Number(totalInput);
  const hasValidTotal =
    totalInput.trim() !== '' && validatePositiveNumber(totalAmount);

  const allocatedSum = lines.reduce((sum, line) => {
    const val = Number(line.amountInput);
    return sum + (Number.isFinite(val) && val > 0 ? val : 0);
  }, 0);

  const remaining =
    (Number.isFinite(totalAmount) ? totalAmount : 0) - allocatedSum;

  const validLinesCount = lines.filter((line) => {
    const val = Number(line.amountInput);
    return line.category.trim().length > 0 && validatePositiveNumber(val);
  }).length;

  const isBalanced = Math.abs(remaining) < 0.01;
  const canSubmit =
    hasValidTotal &&
    isBalanced &&
    lines.length >= 2 &&
    validLinesCount >= 2 &&
    validLinesCount === lines.length;

  const handleAddLine = () => {
    const nextCat =
      categoryOptions[lines.length % categoryOptions.length] ??
      categoryOptions[0] ??
      '';
    setLines((prev) => [
      ...prev,
      { uid: nextLineUid(), category: nextCat, amountInput: '' },
    ]);
  };

  const handleRemoveLine = (uid: string) => {
    if (lines.length <= 2) return;
    setLines((prev) => prev.filter((line) => line.uid !== uid));
  };

  const handleSplitEvenly = () => {
    if (!hasValidTotal || lines.length < 2) return;
    const count = lines.length;
    const baseCents = Math.floor(Math.round(totalAmount * 100) / count);
    const totalCents = Math.round(totalAmount * 100);
    const remainderCents = totalCents - baseCents * count;
    setLines((prev) =>
      prev.map((line, index) => {
        const cents = index === 0 ? baseCents + remainderCents : baseCents;
        return {
          ...line,
          amountInput: (cents / 100).toFixed(2),
        };
      }),
    );
    setError(null);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!validateISODate(date)) {
      setError('Enter a valid calendar date (YYYY-MM-DD).');
      return;
    }
    if (!canSubmit) {
      setError(
        'Enter a positive total and allocate 100% of it across at least 2 valid split lines.',
      );
      return;
    }

    const cleanNote = sharedNote.trim();
    const items = lines.map((line, idx) => ({
      date,
      type: splitType,
      category: line.category.trim(),
      amountSgd: Number(Number(line.amountInput).toFixed(2)),
      note: cleanNote
        ? `${cleanNote} (Split ${idx + 1}/${lines.length})`
        : `Split ${idx + 1}/${lines.length}`,
    }));

    addSplitTransactions(items);
    onClose();
  };

  const remainingStateClass = !hasValidTotal
    ? ''
    : isBalanced
      ? ' is-balanced'
      : remaining < -0.01
        ? ' is-over'
        : ' is-under';

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="split-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-sheet">
        <div className="modal-header">
          <h2 id="split-modal-title" className="modal-title">
            Split Transaction
          </h2>
          <button
            id="btn-close-split-modal"
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close split transaction modal"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="tab-stack" noValidate>
          {error ? (
            <div className="form-error-banner" role="alert">
              <AlertCircle size={16} aria-hidden="true" />
              <span>{error}</span>
            </div>
          ) : null}

          <div
            className="segmented-control is-two-col"
            role="group"
            aria-label="Split transaction type"
          >
            {(['Expense', 'Savings'] as const).map((opt) => {
              const active = splitType === opt;
              const activeClass = active
                ? opt === 'Expense'
                  ? ' is-active-expense'
                  : ' is-active-savings'
                : '';
              return (
                <button
                  key={opt}
                  id={`btn-split-type-${opt}`}
                  type="button"
                  className={`segmented-btn${activeClass}`}
                  onClick={() => setSplitType(opt)}
                  aria-pressed={active}
                  aria-label={`Set split type to ${opt}`}
                >
                  {opt}
                </button>
              );
            })}
          </div>

          <div className="form-row-2">
            <div className="field-group">
              <label htmlFor="input-split-total" className="field-label">
                Total Amount (SGD)
              </label>
              <input
                id="input-split-total"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                className="field-input tabular-num"
                value={totalInput}
                onChange={(e) => setTotalInput(e.target.value)}
                placeholder="96.00"
                aria-label="Total split amount in SGD"
                autoFocus
              />
            </div>

            <div className="field-group">
              <label htmlFor="input-split-date" className="field-label">
                Date
              </label>
              <input
                id="input-split-date"
                type="date"
                className="field-input tabular-num"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                aria-label="Split transaction date"
              />
            </div>
          </div>

          <div className="field-group">
            <label htmlFor="input-split-note" className="field-label">
              Shared Note
            </label>
            <input
              id="input-split-note"
              type="text"
              className="field-input"
              value={sharedNote}
              onChange={(e) => setSharedNote(e.target.value)}
              placeholder="e.g., Team dinner & gift exchange"
              aria-label="Shared note for split lines"
            />
          </div>

          <div className="section-header-row">
            <span className="section-heading">Category Lines</span>
            <div className="modal-actions-row">
              <button
                id="btn-split-even"
                type="button"
                className="btn btn-ghost btn-compact"
                onClick={handleSplitEvenly}
                disabled={!hasValidTotal}
                aria-label="Split total evenly across all lines"
              >
                Split Evenly
              </button>
              <button
                id="btn-add-split-line"
                type="button"
                className="btn btn-secondary btn-compact"
                onClick={handleAddLine}
                aria-label="Add another split line"
              >
                <Plus size={14} aria-hidden="true" />
                <span>Add Line</span>
              </button>
            </div>
          </div>

          <div className="split-lines-list">
            {lines.map((line, index) => (
              <div key={line.uid} className="split-line-row">
                <select
                  id={`select-split-category-${index}`}
                  className="field-select"
                  value={line.category}
                  onChange={(e) => {
                    const nextCat = e.target.value;
                    setLines((prev) =>
                      prev.map((item) =>
                        item.uid === line.uid
                          ? { ...item, category: nextCat }
                          : item,
                      ),
                    );
                  }}
                  aria-label={`Split line ${index + 1} category`}
                >
                  {categoryOptions.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>

                <input
                  id={`input-split-amount-${index}`}
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0"
                  className="field-input tabular-num"
                  value={line.amountInput}
                  onChange={(e) => {
                    const nextAmt = e.target.value;
                    setLines((prev) =>
                      prev.map((item) =>
                        item.uid === line.uid
                          ? { ...item, amountInput: nextAmt }
                          : item,
                      ),
                    );
                  }}
                  placeholder="0.00"
                  aria-label={`Split line ${index + 1} amount in SGD`}
                />

                <button
                  id={`btn-remove-split-line-${index}`}
                  type="button"
                  className="icon-btn"
                  onClick={() => handleRemoveLine(line.uid)}
                  disabled={lines.length <= 2}
                  aria-label={`Remove split line ${index + 1}`}
                  title={
                    lines.length <= 2
                      ? 'Minimum 2 split lines required'
                      : 'Remove split line'
                  }
                >
                  <Trash2 size={16} aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>

          <div
            className={`split-remaining-bar${remainingStateClass}`}
            role="status"
            aria-live="polite"
          >
            <span>Remaining to allocate:</span>
            <span className="tabular-num stealth-value">
              {formatCurrency(remaining)}
            </span>
          </div>

          <div className="modal-actions-row">
            <button
              id="btn-cancel-split"
              type="button"
              className="btn btn-secondary"
              onClick={onClose}
              aria-label="Cancel split transaction"
            >
              Cancel
            </button>
            <button
              id="btn-save-split"
              type="submit"
              className="btn btn-primary"
              disabled={!canSubmit}
              aria-label="Save split transactions"
            >
              Save Split ({lines.length} lines)
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function SplitTransactionModal({
  isOpen,
  prefill,
  onClose,
}: SplitTransactionModalProps) {
  if (!isOpen) return null;
  const modalKey = prefill
    ? `${prefill.date}-${prefill.type}-${prefill.totalAmount}-${prefill.note}`
    : 'new-split';
  return (
    <SplitTransactionModalBody
      key={modalKey}
      prefill={prefill}
      onClose={onClose}
    />
  );
}

export default SplitTransactionModal;
