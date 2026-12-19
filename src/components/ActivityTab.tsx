import { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Landmark,
  Pencil,
  Plus,
  Search,
  Split,
  Trash2,
} from 'lucide-react';
import { unsanitizeDisplay } from '../security/sanitize';
import { isImportedTransaction } from '../services/categoryCatalog';
import { getOrderedVisibleCards } from '../services/layoutConfig';
import { filterTransactionsByOwner } from '../services/singaporeWealth';
import { useFinance } from '../store/financeStore';
import type { Transaction, TransactionType } from '../types/finance';
import { formatCurrency, formatMonthLabel } from '../utils/calculations';
import BankImportModal from './BankImportModal';
import QuickAddModal, { type SplitPrefillData } from './QuickAddModal';
import SplitTransactionModal from './SplitTransactionModal';
import '../styles/budget.css';

export interface ActivityTabProps {
  onOpenQuickAdd?: (initialTxn?: Transaction | null) => void;
  onOpenSplit?: (prefill?: SplitPrefillData) => void;
}

type TypeFilter = 'All' | TransactionType | 'Transfers';
type SourceFilter = 'All' | 'Manual' | 'Imported';
type ActivityScope = 'month' | 'all';

function formatDateHeading(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return isoDate;
  const dt = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
  );
  return dt.toLocaleDateString('en-SG', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function ActivityTab({ onOpenQuickAdd, onOpenSplit }: ActivityTabProps) {
  const {
    data,
    activeMonth,
    monthTransactions,
    ownerFilter,
    setOwnerFilter,
    availableOwners,
    userLayoutConfig,
    shiftActiveMonth,
    deleteTransaction,
    duplicateTransaction,
    pushToast,
  } = useFinance();

  const orderedCards = getOrderedVisibleCards(userLayoutConfig, 'activity');

  const [scope, setScope] = useState<ActivityScope>('month');
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('All');
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('All');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');

  // Local modal fallbacks when App.tsx does not supply external handlers
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [editingTxn, setEditingTxn] = useState<Transaction | null>(null);
  const [splitOpen, setSplitOpen] = useState(false);
  const [splitPrefill, setSplitPrefill] = useState<SplitPrefillData | null>(
    null,
  );
  const [bankModalOpen, setBankModalOpen] = useState(false);

  const categoryOptions = useMemo(() => {
    const unique = new Set<string>();
    for (const b of data.budgets) {
      const clean = unsanitizeDisplay(b.category).trim();
      if (clean) unique.add(clean);
    }
    for (const t of data.transactions) {
      const clean = unsanitizeDisplay(t.category).trim();
      if (clean) unique.add(clean);
    }
    return Array.from(unique).sort((a, b) => a.localeCompare(b));
  }, [data.budgets, data.transactions]);

  const scopedTransactions = useMemo(() => {
    const base =
      scope === 'month'
        ? monthTransactions
        : data.transactions
            .slice()
            .sort((a, b) => b.date.localeCompare(a.date));
    return filterTransactionsByOwner(base, ownerFilter);
  }, [scope, monthTransactions, data.transactions, ownerFilter]);

  const filteredTransactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedTransactions.filter((txn) => {
      const isTransferOrExcluded =
        txn.entryStatus === 'Transfer' || txn.entryStatus === 'Excluded';
      if (typeFilter === 'Transfers') {
        if (!isTransferOrExcluded) return false;
      } else if (typeFilter !== 'All' && txn.type !== typeFilter) {
        return false;
      }
      if (sourceFilter !== 'All') {
        const imported = isImportedTransaction(txn);
        if (sourceFilter === 'Imported' && !imported) return false;
        if (sourceFilter === 'Manual' && imported) return false;
      }
      const catDisplay = unsanitizeDisplay(txn.category);
      if (categoryFilter !== 'ALL' && catDisplay !== categoryFilter) {
        return false;
      }
      if (q) {
        const noteDisplay = unsanitizeDisplay(txn.note);
        const subDisplay = txn.subcategory
          ? unsanitizeDisplay(txn.subcategory)
          : '';
        const matchesCat = catDisplay.toLowerCase().includes(q);
        const matchesSub = subDisplay.toLowerCase().includes(q);
        const matchesNote = noteDisplay.toLowerCase().includes(q);
        const matchesAcc = (txn.account ?? '').toLowerCase().includes(q);
        const matchesSrc = (txn.importSource ?? '').toLowerCase().includes(q);
        const matchesOwner = (txn.owner ?? '').toLowerCase().includes(q);
        if (
          !matchesCat &&
          !matchesSub &&
          !matchesNote &&
          !matchesAcc &&
          !matchesSrc &&
          !matchesOwner
        ) {
          return false;
        }
      }
      return true;
    });
  }, [scopedTransactions, typeFilter, sourceFilter, categoryFilter, searchQuery]);

  const groupedByDate = useMemo(() => {
    const map = new Map<string, Transaction[]>();
    for (const txn of filteredTransactions) {
      const existing = map.get(txn.date);
      if (existing) {
        existing.push(txn);
      } else {
        map.set(txn.date, [txn]);
      }
    }
    return Array.from(map.entries()).sort(([dateA], [dateB]) =>
      dateB.localeCompare(dateA),
    );
  }, [filteredTransactions]);

  const filteredNetFlow = useMemo(() => {
    return filteredTransactions.reduce((sum, txn) => {
      if (
        typeFilter !== 'Transfers' &&
        (txn.entryStatus === 'Transfer' || txn.entryStatus === 'Excluded')
      ) {
        return sum;
      }
      if (txn.type === 'Income') return sum + txn.amountSgd;
      if (txn.type === 'Expense') return sum - txn.amountSgd;
      return sum;
    }, 0);
  }, [filteredTransactions, typeFilter]);

  const handleOpenAdd = () => {
    if (onOpenQuickAdd) {
      onOpenQuickAdd(null);
    } else {
      setEditingTxn(null);
      setQuickAddOpen(true);
    }
  };

  const handleOpenEdit = (txn: Transaction) => {
    if (onOpenQuickAdd) {
      onOpenQuickAdd(txn);
    } else {
      setEditingTxn(txn);
      setQuickAddOpen(true);
    }
  };

  const handleOpenSplit = (txn: Transaction) => {
    const prefill: SplitPrefillData = {
      date: txn.date,
      type: txn.type === 'Income' ? 'Expense' : txn.type,
      totalAmount: txn.amountSgd,
      note: unsanitizeDisplay(txn.note),
    };
    if (onOpenSplit) {
      onOpenSplit(prefill);
    } else {
      setSplitPrefill(prefill);
      setSplitOpen(true);
    }
  };

  const handleDelete = (id: string) => {
    deleteTransaction(id);
    pushToast('info', 'Transaction deleted.');
  };

  return (
    <div className="tab-stack">
      <div className="tab-header-row">
        <h1 className="page-title">Activity</h1>

        <div className="activity-header-actions">
          <button
            id="btn-import-bank-activity"
            type="button"
            className="btn btn-secondary btn-compact"
            onClick={() => setBankModalOpen(true)}
            aria-label="Import bank statement PDF or CSV"
          >
            <Landmark size={16} aria-hidden="true" />
            <span>Import Bank</span>
          </button>

          <button
            id="btn-activity-add"
            type="button"
            className="btn btn-primary btn-compact"
            onClick={handleOpenAdd}
            aria-label="Add new transaction"
          >
            <Plus size={16} aria-hidden="true" />
            <span>Add</span>
          </button>
        </div>
      </div>

      <div className="sticky-date-bar" role="region" aria-label="Activity month and scope controls">
        <div className="sticky-date-pill">
          <div
            className="month-picker"
            role="group"
            aria-label="Activity month navigation"
          >
            <button
              id="btn-activity-prev-month"
              type="button"
              className="icon-btn month-picker-btn"
              onClick={() => {
                setScope('month');
                shiftActiveMonth(-1);
              }}
              aria-label="Previous activity month"
              title="Previous month"
            >
              <ChevronLeft size={18} aria-hidden="true" />
            </button>

            <span className="month-picker-label">
              {formatMonthLabel(activeMonth)}
            </span>

            <button
              id="btn-activity-next-month"
              type="button"
              className="icon-btn month-picker-btn"
              onClick={() => {
                setScope('month');
                shiftActiveMonth(1);
              }}
              aria-label="Next activity month"
              title="Next month"
            >
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          </div>

          <button
            id="btn-activity-scope"
            type="button"
            className={`filter-pill-btn${scope === 'all' ? ' is-active' : ''}`}
            onClick={() =>
              setScope((prev) => (prev === 'month' ? 'all' : 'month'))
            }
            aria-pressed={scope === 'all'}
            aria-label="Toggle between this month and all months"
          >
            {scope === 'month' ? 'This Month' : 'All Months'}
          </button>
        </div>
      </div>

      {orderedCards.map((cardId) => {
        if (cardId === 'activity-filters') {
          return (
            <section
              key={cardId}
              className="card activity-filters-card"
              aria-label="Search and filter transactions"
            >
              <div className="search-input-wrap">
                <Search
                  size={16}
                  className="search-input-icon"
                  aria-hidden="true"
                />
                <input
                  id="input-activity-search"
                  type="search"
                  className="field-input search-input-field"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search notes, categories, or accounts..."
                  aria-label="Search notes, categories, or accounts"
                />
              </div>

              <div
                className="filter-pills-row"
                role="group"
                aria-label="Filter transactions by type"
              >
                {(['All', 'Expense', 'Income', 'Savings', 'Transfers'] as const).map((t) => {
                  const active = typeFilter === t;
                  return (
                    <button
                      key={t}
                      id={`filter-type-${t}`}
                      type="button"
                      className={`filter-pill-btn${active ? ' is-active' : ''}`}
                      onClick={() => setTypeFilter(t)}
                      aria-pressed={active}
                      aria-label={`Filter by ${t} transactions`}
                    >
                      {t}
                    </button>
                  );
                })}
              </div>

              <div
                className="filter-pills-row"
                role="group"
                aria-label="Filter transactions by source"
              >
                {(['All', 'Manual', 'Imported'] as const).map((src) => {
                  const active = sourceFilter === src;
                  return (
                    <button
                      key={src}
                      id={`filter-source-${src}`}
                      type="button"
                      className={`filter-pill-btn${active ? ' is-active' : ''}`}
                      onClick={() => setSourceFilter(src)}
                      aria-pressed={active}
                      aria-label={`Show ${src.toLowerCase()} transactions`}
                    >
                      {src}
                    </button>
                  );
                })}
              </div>

              <div className={availableOwners.length > 0 ? 'form-row-2' : undefined}>
                <div className="field-group">
                  <label htmlFor="select-activity-category" className="sr-only">
                    Filter by category
                  </label>
                  <select
                    id="select-activity-category"
                    className="field-select"
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    aria-label="Filter transactions by category"
                  >
                    <option value="ALL">All Categories</option>
                    {categoryOptions.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                {availableOwners.length > 0 ? (
                  <div className="field-group">
                    <label htmlFor="select-activity-owner-filter" className="sr-only">
                      Filter by household member
                    </label>
                    <select
                      id="select-activity-owner-filter"
                      className="field-select"
                      value={ownerFilter}
                      onChange={(e) => setOwnerFilter(e.target.value)}
                      aria-label="Filter transactions by household member"
                    >
                      <option value="ALL">All Members</option>
                      {availableOwners.map((member) => (
                        <option key={member} value={member}>
                          {member}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : null}
              </div>
            </section>
          );
        }

        if (cardId === 'activity-summary') {
          return (
            <div key={cardId} className="activity-summary-strip">
              <span>
                {filteredTransactions.length}{' '}
                {filteredTransactions.length === 1 ? 'transaction' : 'transactions'}
              </span>
              <span>
                Net:{' '}
                <span
                  className={`tabular-num stealth-value ${
                    filteredNetFlow < 0 ? 'text-neg' : 'text-pos'
                  }`}
                >
                  {formatCurrency(filteredNetFlow, 'SGD', { signed: true })}
                </span>
              </span>
            </div>
          );
        }

        if (cardId === 'activity-ledger') {
          return (
            <div key={cardId} className="tab-stack">
              {groupedByDate.length === 0 ? (
                <div className="card empty-state-box">
                  <span>No matching transactions for the selected filters.</span>
                  <button
                    id="btn-activity-empty-add"
                    type="button"
                    className="btn btn-primary btn-compact"
                    onClick={handleOpenAdd}
                    aria-label="Log a transaction"
                  >
                    <Plus size={15} aria-hidden="true" />
                    <span>Log Transaction</span>
                  </button>
                </div>
              ) : (
                groupedByDate.map(([dateKey, items]) => (
                  <section
                    key={dateKey}
                    className="date-group-block"
                    aria-label={`Transactions on ${dateKey}`}
                  >
                    <div className="date-group-header">
                      <span>{formatDateHeading(dateKey)}</span>
                      <span className="tabular-num">{items.length}</span>
                    </div>

                    <div className="card txn-group-card">
                      {items.map((txn) => {
                        const catDisplay = unsanitizeDisplay(txn.category);
                        const noteDisplay = unsanitizeDisplay(txn.note);
                        const isIncome = txn.type === 'Income';
                        const isSavings = txn.type === 'Savings';
                        const formattedAmount = isIncome
                          ? formatCurrency(txn.amountSgd, 'SGD', { signed: true })
                          : isSavings
                            ? formatCurrency(txn.amountSgd)
                            : formatCurrency(-txn.amountSgd);
                        const amountClass = isIncome
                          ? 'txn-amount tabular-num stealth-value text-pos'
                          : isSavings
                            ? 'txn-amount tabular-num stealth-value text-sky'
                            : 'txn-amount tabular-num stealth-value text-neg';

                        return (
                          <article key={txn.id} className="txn-row">
                            <div className="txn-row-main">
                              <div className="txn-row-info">
                                <div className="txn-row-title-line">
                                  <span className="txn-category">{catDisplay}</span>
                                  {txn.subcategory ? (
                                    <span className="pill pill-neutral">
                                      {unsanitizeDisplay(txn.subcategory)}
                                    </span>
                                  ) : null}
                                  <span
                                    className={
                                      isImportedTransaction(txn)
                                        ? 'pill pill-sky'
                                        : 'pill pill-neutral'
                                    }
                                  >
                                    {isImportedTransaction(txn)
                                      ? 'Imported'
                                      : 'Manual'}
                                  </span>
                                  {isSavings ? (
                                    <span className="pill pill-sky">Savings</span>
                                  ) : null}
                                  {isIncome ? (
                                    <span className="pill pill-pos">Income</span>
                                  ) : null}
                                  {txn.account ? (
                                    <span className="pill txn-account-pill">
                                      {unsanitizeDisplay(txn.account)}
                                    </span>
                                  ) : null}
                                  {txn.owner ? (
                                    <span className="pill pill-violet">
                                      {unsanitizeDisplay(txn.owner)}
                                    </span>
                                  ) : null}
                                  {txn.entryStatus === 'Transfer' ||
                                  txn.entryStatus === 'Excluded' ? (
                                    <span className="pill txn-transfer-pill">
                                      {txn.entryStatus}
                                    </span>
                                  ) : null}
                                  {txn.splitGroupId ? (
                                    <span className="pill pill-sky">Split</span>
                                  ) : null}
                                  {txn.recurringId ? (
                                    <span className="pill pill-neutral">Recurring</span>
                                  ) : null}
                                </div>

                                {noteDisplay ? (
                                  <span className="txn-note">{noteDisplay}</span>
                                ) : null}
                              </div>

                              <span className={amountClass}>{formattedAmount}</span>
                            </div>

                            <div className="txn-row-actions">
                              <button
                                id={`btn-edit-txn-${txn.id}`}
                                type="button"
                                className="txn-action-btn"
                                onClick={() => handleOpenEdit(txn)}
                                aria-label={`Edit transaction ${catDisplay} on ${txn.date}`}
                                title="Edit"
                              >
                                <Pencil size={14} aria-hidden="true" />
                                <span>Edit</span>
                              </button>

                              <button
                                id={`btn-dup-txn-${txn.id}`}
                                type="button"
                                className="txn-action-btn"
                                onClick={() => duplicateTransaction(txn.id)}
                                aria-label={`Duplicate transaction ${catDisplay} on ${txn.date}`}
                                title="Duplicate"
                              >
                                <Copy size={14} aria-hidden="true" />
                                <span>Dup</span>
                              </button>

                              <button
                                id={`btn-split-txn-${txn.id}`}
                                type="button"
                                className="txn-action-btn"
                                onClick={() => handleOpenSplit(txn)}
                                aria-label={`Split transaction ${catDisplay} on ${txn.date}`}
                                title="Split across categories"
                              >
                                <Split size={14} aria-hidden="true" />
                                <span>Split</span>
                              </button>

                              <button
                                id={`btn-del-txn-${txn.id}`}
                                type="button"
                                className="txn-action-btn is-danger"
                                onClick={() => handleDelete(txn.id)}
                                aria-label={`Delete transaction ${catDisplay} on ${txn.date}`}
                                title="Delete"
                              >
                                <Trash2 size={14} aria-hidden="true" />
                                <span>Del</span>
                              </button>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  </section>
                ))
              )}
            </div>
          );
        }

        return null;
      })}

      {!onOpenQuickAdd ? (
        <QuickAddModal
          isOpen={quickAddOpen}
          initialTxn={editingTxn}
          onClose={() => {
            setQuickAddOpen(false);
            setEditingTxn(null);
          }}
          onOpenSplit={(prefill) => {
            if (onOpenSplit) {
              onOpenSplit(prefill);
            } else {
              setSplitPrefill(prefill ?? null);
              setSplitOpen(true);
            }
          }}
        />
      ) : null}

      {!onOpenSplit ? (
        <SplitTransactionModal
          isOpen={splitOpen}
          prefill={splitPrefill}
          onClose={() => {
            setSplitOpen(false);
            setSplitPrefill(null);
          }}
        />
      ) : null}

      <BankImportModal
        isOpen={bankModalOpen}
        onClose={() => setBankModalOpen(false)}
      />
    </div>
  );
}

export default ActivityTab;
