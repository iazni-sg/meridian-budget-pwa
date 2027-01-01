import { useMemo, useState, type FormEvent } from 'react';
import { AlertCircle, Check, Palette, Split, X } from 'lucide-react';
import { unsanitizeDisplay } from '../security/sanitize';
import {
  validateISODate,
  validatePositiveNumber,
} from '../security/validation';
import {
  appendCalcToken,
  evaluateCalcExpression,
  hasCalcOperator,
} from '../services/calculatorEval';
import { getSubcategoriesForCategory } from '../services/categoryCatalog';
import { guessQuickAddCategory } from '../services/merchantRules';
import type { QuickAddPrefill } from '../services/quickAddUrl';
import {
  CATEGORY_COLOR_SWATCHES,
  CATEGORY_ICON_OPTIONS,
  getCategoryStyle,
  type CategoryIconKey,
} from '../services/visualRegistry';
import { useFinance } from '../store/financeStore';
import type {
  BudgetCategory,
  Transaction,
  TransactionEntryStatus,
  TransactionType,
} from '../types/finance';
import { BrandMonogramBadge } from './BrandMonogramBadge';
import { CategoryIconBadge } from './CategoryIconBadge';
import '../styles/revamp.css';

export interface SplitPrefillData {
  date: string;
  type: TransactionType;
  totalAmount: number;
  note: string;
}

export interface QuickAddModalProps {
  isOpen: boolean;
  initialTxn?: Transaction | null;
  urlPrefill?: QuickAddPrefill | null;
  onClose: () => void;
  onOpenSplit: (prefill?: SplitPrefillData) => void;
}

type QuickMode = 'Expense' | 'Income' | 'Transfer';

const INCOME_CATEGORIES = [
  'Salary',
  'Bonus',
  'Freelance',
  'Dividend',
  'Other Income',
] as const;

const SG_QUICK_TAGS = ['Kopitiam', 'Hawker', 'Grab', 'MRT', 'FairPrice', 'PayNow'];

const KEYPAD_ROWS: ReadonlyArray<ReadonlyArray<string>> = [
  ['7', '8', '9', '÷'],
  ['4', '5', '6', '×'],
  ['1', '2', '3', '-'],
  ['.', '0', '⌫', '+'],
];

function getDefaultDate(activeMonth: string): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const today = `${y}-${m}-${d}`;
  if (today.startsWith(activeMonth)) return today;
  return /^\d{4}-\d{2}$/.test(activeMonth) ? `${activeMonth}-01` : today;
}

function findCaseInsensitive(options: string[], target: string): string | undefined {
  const lower = target.trim().toLowerCase();
  return options.find((opt) => opt.toLowerCase() === lower);
}

function buildCategories(
  mode: QuickMode,
  budgets: BudgetCategory[],
  initialTxn?: Transaction | null,
  prefillCategory?: string,
): string[] {
  if (mode === 'Income') {
    const list = [...INCOME_CATEGORIES] as string[];
    if (
      initialTxn?.type === 'Income' &&
      initialTxn.category &&
      !list.includes(unsanitizeDisplay(initialTxn.category))
    ) {
      list.unshift(unsanitizeDisplay(initialTxn.category));
    }
    if (prefillCategory) {
      const cleanPrefill = unsanitizeDisplay(prefillCategory);
      if (cleanPrefill && !findCaseInsensitive(list, cleanPrefill)) {
        list.unshift(cleanPrefill);
      }
    }
    return list;
  }

  const out: string[] = [];
  for (const b of budgets) {
    const clean = unsanitizeDisplay(b.category);
    if (clean && !out.includes(clean)) out.push(clean);
  }
  if (mode === 'Transfer' && !out.includes('Transfer')) {
    out.unshift('Transfer');
  }
  if (
    initialTxn?.category &&
    !out.includes(unsanitizeDisplay(initialTxn.category))
  ) {
    out.unshift(unsanitizeDisplay(initialTxn.category));
  }
  if (prefillCategory) {
    const cleanPrefill = unsanitizeDisplay(prefillCategory);
    if (cleanPrefill && !findCaseInsensitive(out, cleanPrefill)) {
      out.unshift(cleanPrefill);
    }
  }
  if (out.length === 0) out.push('Food & Dining');
  return out;
}

function QuickAddModalBody({
  initialTxn,
  urlPrefill,
  onClose,
  onOpenSplit,
}: Omit<QuickAddModalProps, 'isOpen'>) {
  const {
    data,
    activeMonth,
    availableOwners,
    categoryStyles,
    setCategoryStyle,
    addTransaction,
    updateTransaction,
    pushToast,
  } = useFinance();

  const isEditing = Boolean(initialTxn);
  const activeUrlPrefill = isEditing ? null : urlPrefill ?? null;
  const initialMode: QuickMode =
    initialTxn?.entryStatus === 'Transfer'
      ? 'Transfer'
      : initialTxn?.type === 'Income' || activeUrlPrefill?.type === 'Income'
        ? 'Income'
        : 'Expense';

  const [mode, setMode] = useState<QuickMode>(initialMode);
  const [expr, setExpr] = useState<string>(
    initialTxn
      ? String(initialTxn.amountSgd)
      : activeUrlPrefill
        ? String(activeUrlPrefill.amountSgd)
        : '',
  );
  const [note, setNote] = useState<string>(
    initialTxn
      ? unsanitizeDisplay(initialTxn.note)
      : activeUrlPrefill?.note
        ? unsanitizeDisplay(activeUrlPrefill.note)
        : '',
  );
  const [date, setDate] = useState<string>(
    initialTxn?.date || activeUrlPrefill?.date || getDefaultDate(activeMonth),
  );
  const guessedPrefillCategory =
    activeUrlPrefill?.category ??
    (activeUrlPrefill?.note
      ? guessQuickAddCategory(
          activeUrlPrefill.note,
          activeUrlPrefill.type,
          data.merchantRules,
          data.budgets,
        )
      : undefined);
  const [category, setCategory] = useState<string>(() => {
    const opts = buildCategories(
      initialMode,
      data.budgets,
      initialTxn,
      guessedPrefillCategory,
    );
    if (initialTxn) return unsanitizeDisplay(initialTxn.category);
    if (guessedPrefillCategory) {
      const clean = unsanitizeDisplay(guessedPrefillCategory);
      return findCaseInsensitive(opts, clean) ?? clean;
    }
    return opts[0];
  });
  const [account, setAccount] = useState<string>(() => {
    if (initialTxn?.account) return unsanitizeDisplay(initialTxn.account);
    if (activeUrlPrefill?.account) {
      const clean = unsanitizeDisplay(activeUrlPrefill.account);
      const acctNames = data.accounts.map((a) => unsanitizeDisplay(a.name));
      return findCaseInsensitive(acctNames, clean) ?? clean;
    }
    return data.accounts[0]?.name ? unsanitizeDisplay(data.accounts[0].name) : '';
  });
  const [owner, setOwner] = useState<string>(
    initialTxn?.owner ? unsanitizeDisplay(initialTxn.owner) : '',
  );
  const [error, setError] = useState<string | null>(null);
  const [stylePickerOpen, setStylePickerOpen] = useState(false);

  const categories = buildCategories(
    mode,
    data.budgets,
    initialTxn,
    guessedPrefillCategory,
  );

  const quickTags = useMemo(() => {
    const subs = getSubcategoriesForCategory(category, data.transactions);
    const set = new Set<string>([...subs, ...SG_QUICK_TAGS]);
    return Array.from(set).slice(0, 6);
  }, [category, data.transactions]);

  const evaluated = useMemo(() => evaluateCalcExpression(expr), [expr]);
  const showEvalPreview = hasCalcOperator(expr) && evaluated !== null;
  const activeStyle = getCategoryStyle(category, categoryStyles);

  const handleModeChange = (next: QuickMode) => {
    setMode(next);
    const opts = buildCategories(next, data.budgets, null, guessedPrefillCategory);
    if (!opts.includes(category)) {
      setCategory(opts[0]);
    }
    setError(null);
  };

  const handleKeyPress = (token: string) => {
    setExpr((prev) => appendCalcToken(prev, token));
    setError(null);
  };

  const handleSubmit = (e?: FormEvent) => {
    e?.preventDefault();
    if (showEvalPreview && evaluated !== null) {
      setExpr(String(evaluated));
      return;
    }

    const numericAmount = evaluateCalcExpression(expr);
    if (numericAmount === null || !validatePositiveNumber(numericAmount)) {
      setError('Enter a valid amount greater than 0.');
      return;
    }
    if (!validateISODate(date)) {
      setError('Enter a valid date (YYYY-MM-DD).');
      return;
    }

    const txnType: TransactionType =
      !isEditing && activeUrlPrefill?.type === 'Savings' && mode === 'Expense'
        ? 'Savings'
        : mode === 'Income'
          ? 'Income'
          : 'Expense';
    const entryStatus: TransactionEntryStatus =
      mode === 'Transfer' ? 'Transfer' : 'Cleared';
    const payload = {
      date,
      type: txnType,
      category: category || 'General Expense',
      amountSgd: numericAmount,
      note: note.trim() || category,
      ...(account ? { account } : {}),
      ...(owner ? { owner } : {}),
      ...(activeUrlPrefill?.source
        ? { importSource: unsanitizeDisplay(activeUrlPrefill.source) }
        : {}),
      entryStatus,
    };

    if (isEditing && initialTxn) {
      updateTransaction(initialTxn.id, payload);
      pushToast('success', 'Transaction updated.');
    } else {
      addTransaction(payload);
      pushToast('success', `Saved S$${numericAmount.toFixed(2)} (${category}).`);
    }
    onClose();
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={isEditing ? 'Edit transaction' : 'Quick add transaction'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form className="modal-sheet spendee-quickadd-sheet" onSubmit={handleSubmit}>
        {/* Top segmented bar */}
        <div className="qa-head-row">
          <div className="qa-mode-segmented" role="tablist" aria-label="Transaction type">
            {(['Expense', 'Income', 'Transfer'] as QuickMode[]).map((m) => (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={mode === m}
                className={`qa-mode-btn${mode === m ? ` is-active is-${m.toLowerCase()}` : ''}`}
                onClick={() => handleModeChange(m)}
              >
                {m}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close quick add"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        {/* Hero Amount Display */}
        <div className="qa-amount-hero">
          <span className="qa-currency-prefix">S$</span>
          <input
            id="quickadd-amount"
            type="text"
            inputMode="decimal"
            className="qa-amount-input tabular-num"
            placeholder="0.00"
            value={expr}
            onChange={(e) => {
              setExpr(e.target.value);
              setError(null);
            }}
            aria-label="Transaction amount or expression"
          />
          {showEvalPreview ? (
            <span className="qa-eval-preview tabular-num">= {evaluated.toFixed(2)}</span>
          ) : null}
        </div>

        {error ? (
          <div className="qa-error-banner" role="alert">
            <AlertCircle size={14} aria-hidden="true" />
            <span>{error}</span>
          </div>
        ) : null}

        {/* Description + SG Quick Tags */}
        <div className="qa-note-box">
          <input
            id="quickadd-note"
            type="text"
            className="qa-note-input"
            placeholder="Add note or merchant..."
            value={note}
            onChange={(e) => setNote(e.target.value)}
            aria-label="Transaction note"
          />
          <div className="qa-tags-row">
            {quickTags.map((tag) => (
              <button
                key={tag}
                type="button"
                className="qa-tag-chip"
                onClick={() => setNote(tag)}
              >
                {tag}
              </button>
            ))}
          </div>
        </div>

        {/* 4-column Circular Category Icon Grid */}
        <div className="qa-cat-section">
          <div className="qa-cat-header">
            <span className="field-label">Category</span>
            <button
              type="button"
              className="qa-style-toggle"
              onClick={() => setStylePickerOpen((v) => !v)}
            >
              <Palette size={13} aria-hidden="true" /> Icon/Color
            </button>
          </div>
          <div className="qa-cat-grid" role="group" aria-label="Select category">
            {categories.map((cat) => {
              const selected = cat === category;
              return (
                <button
                  key={cat}
                  type="button"
                  className={`qa-cat-tile${selected ? ' is-selected' : ''}`}
                  onClick={() => setCategory(cat)}
                >
                  <CategoryIconBadge
                    category={cat}
                    customStyles={categoryStyles}
                    size={38}
                    solid={selected}
                  />
                  <span className="qa-cat-label">{cat}</span>
                </button>
              );
            })}
          </div>

          {stylePickerOpen ? (
            <div className="qa-style-drawer">
              <div className="qa-swatch-row">
                {CATEGORY_COLOR_SWATCHES.map((sw) => (
                  <button
                    key={sw.label}
                    type="button"
                    aria-label={`Color ${sw.label}`}
                    className={`qa-swatch-dot${activeStyle.color === sw.color ? ' is-active' : ''}`}
                    style={{ backgroundColor: sw.color }}
                    onClick={() =>
                      setCategoryStyle(category, {
                        ...activeStyle,
                        color: sw.color,
                        bg: sw.bg,
                      })
                    }
                  />
                ))}
              </div>
              <div className="qa-icon-pick-row">
                {CATEGORY_ICON_OPTIONS.slice(0, 12).map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    className={`qa-icon-pick-btn${activeStyle.icon === opt.key ? ' is-active' : ''}`}
                    onClick={() =>
                      setCategoryStyle(category, {
                        ...activeStyle,
                        icon: opt.key as CategoryIconKey,
                      })
                    }
                    title={opt.label}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </div>

        {/* Compact Metadata Chips */}
        <div className="qa-meta-row">
          <input
            type="date"
            aria-label="Transaction date"
            className="qa-meta-chip qa-date-input"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
          {data.accounts.length > 0 ? (
            <div className="qa-meta-chip qa-acct-wrap">
              <BrandMonogramBadge label={account || 'Cash'} size={20} rounded="circle" />
              <select
                aria-label="Account"
                className="qa-acct-select"
                value={account}
                onChange={(e) => setAccount(e.target.value)}
              >
                {data.accounts.map((a) => (
                  <option key={a.id} value={unsanitizeDisplay(a.name)}>
                    {unsanitizeDisplay(a.name)}
                  </option>
                ))}
                {account &&
                !data.accounts.some((a) => unsanitizeDisplay(a.name) === account) ? (
                  <option value={account}>{account}</option>
                ) : null}
              </select>
            </div>
          ) : null}
          {availableOwners.length > 0 ? (
            <select
              aria-label="Owner"
              className="qa-meta-chip qa-acct-select"
              value={owner}
              onChange={(e) => setOwner(e.target.value)}
            >
              <option value="">No owner</option>
              {availableOwners.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
          ) : null}
          <button
            type="button"
            className="qa-meta-chip"
            onClick={() =>
              onOpenSplit({
                date,
                type: mode === 'Income' ? 'Income' : 'Expense',
                totalAmount: evaluated ?? 0,
                note,
              })
            }
          >
            <Split size={13} aria-hidden="true" /> Split
          </button>
        </div>

        {/* Built-in Calculator Keypad */}
        <div className="qa-keypad-wrap">
          <div className="qa-keypad-grid">
            {KEYPAD_ROWS.flat().map((key) => (
              <button
                key={key}
                type="button"
                className={`qa-key${['÷', '×', '-', '+'].includes(key) ? ' is-op' : ''}`}
                onClick={() => handleKeyPress(key)}
              >
                {key}
              </button>
            ))}
          </div>
          <button
            id="btn-quickadd-submit"
            type="submit"
            className="qa-submit-btn"
            aria-label={showEvalPreview ? 'Evaluate expression' : isEditing ? 'Save changes' : 'Save transaction'}
          >
            {showEvalPreview ? '=' : <><Check size={20} aria-hidden="true" /><span>{isEditing ? 'Update' : 'Save'}</span></>}
          </button>
        </div>
      </form>
    </div>
  );
}

export function QuickAddModal({
  isOpen,
  initialTxn,
  urlPrefill,
  onClose,
  onOpenSplit,
}: QuickAddModalProps) {
  if (!isOpen) return null;
  const bodyKey =
    initialTxn?.id ??
    (urlPrefill
      ? `url-${urlPrefill.type}-${urlPrefill.amountSgd}-${urlPrefill.note ?? ''}-${urlPrefill.date ?? ''}`
      : 'new');
  return (
    <QuickAddModalBody
      key={bodyKey}
      initialTxn={initialTxn}
      urlPrefill={urlPrefill}
      onClose={onClose}
      onOpenSplit={onOpenSplit}
    />
  );
}

export default QuickAddModal;
