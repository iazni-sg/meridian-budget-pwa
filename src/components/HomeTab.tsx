import { lazy, Suspense, useMemo, useState } from 'react';
import {
  ChevronRight,
  Download,
  Landmark,
  Search,
  SlidersHorizontal,
  Split,
  Trash2,
  X,
} from 'lucide-react';
import { unsanitizeDisplay } from '../security/sanitize';
import { exportTabCsv } from '../services/csvExport';
import { useFinance } from '../store/financeStore';
import type { Transaction, TransactionType } from '../types/finance';
import { formatCurrency, formatMonthLabel, shiftYearMonth } from '../utils/calculations';
import { BrandMonogramBadge } from './BrandMonogramBadge';
import { CategoryIconBadge } from './CategoryIconBadge';
import type { SplitPrefillData } from './QuickAddModal';
import { SyncConflictBanner } from './SyncConflictBanner';
import '../styles/revamp.css';

const BankImportModal = lazy(() => import('./BankImportModal'));

export interface HomeTabProps {
  onOpenQuickAdd: (initialTxn?: Transaction | null) => void;
  onOpenSplit: (prefill?: SplitPrefillData) => void;
}

function formatDayHeading(isoDate: string): string {
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const y = new Date(now.getTime() - 86_400_000);
  const yesterday = `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, '0')}-${String(y.getDate()).padStart(2, '0')}`;
  if (isoDate === today) return 'Today';
  if (isoDate === yesterday) return 'Yesterday';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString('en-SG', {
    day: 'numeric',
    month: 'short',
    weekday: 'short',
  });
}

function shortMonthLabel(ym: string): string {
  const parts = ym.split('-');
  if (parts.length !== 2) return ym;
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, 1);
  if (Number.isNaN(d.getTime())) return ym;
  return d.toLocaleDateString('en-SG', { month: 'short' });
}

function triggerCsvDownload(csv: string, filename: string) {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function HomeTab({ onOpenQuickAdd, onOpenSplit }: HomeTabProps) {
  const {
    data,
    activeMonth,
    setActiveMonth,
    setActiveTab,
    ownerFilter,
    setOwnerFilter,
    availableOwners,
    categoryStyles,
    deleteTransaction,
    pushToast,
  } = useFinance();

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | TransactionType | 'Transfer'>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [bankImportOpen, setBankImportOpen] = useState(false);
  const [selectedTxnId, setSelectedTxnId] = useState<string | null>(null);

  const monthPills = useMemo(
    () => [
      shiftYearMonth(activeMonth, -3),
      shiftYearMonth(activeMonth, -2),
      shiftYearMonth(activeMonth, -1),
      activeMonth,
      shiftYearMonth(activeMonth, 1),
    ],
    [activeMonth],
  );

  const ownerFilteredTxns = useMemo(() => {
    if (ownerFilter === 'ALL') return data.transactions;
    return data.transactions.filter(
      (t) => (t.owner ?? '').trim().toLowerCase() === ownerFilter.trim().toLowerCase(),
    );
  }, [data.transactions, ownerFilter]);

  const activeMonthStats = useMemo(() => {
    let income = 0;
    let expense = 0;
    let savings = 0;
    for (const t of ownerFilteredTxns) {
      if (!t.date.startsWith(activeMonth)) continue;
      if (t.entryStatus === 'Transfer' || t.entryStatus === 'Excluded') continue;
      if (t.type === 'Income') income += t.amountSgd;
      else if (t.type === 'Expense') expense += t.amountSgd;
      else if (t.type === 'Savings') savings += t.amountSgd;
    }
    return {
      income,
      expense,
      savings,
      net: income - expense - savings,
    };
  }, [ownerFilteredTxns, activeMonth]);

  const sixMonthBars = useMemo(() => {
    const months = [
      shiftYearMonth(activeMonth, -5),
      shiftYearMonth(activeMonth, -4),
      shiftYearMonth(activeMonth, -3),
      shiftYearMonth(activeMonth, -2),
      shiftYearMonth(activeMonth, -1),
      activeMonth,
    ];
    return months.map((ym) => {
      let inc = 0;
      let exp = 0;
      for (const t of ownerFilteredTxns) {
        if (!t.date.startsWith(ym)) continue;
        if (t.entryStatus === 'Transfer' || t.entryStatus === 'Excluded') continue;
        if (t.type === 'Income') inc += t.amountSgd;
        else if (t.type === 'Expense') exp += t.amountSgd;
      }
      return { ym, label: shortMonthLabel(ym), inc, exp };
    });
  }, [ownerFilteredTxns, activeMonth]);

  const barMax = useMemo(
    () => Math.max(100, ...sixMonthBars.flatMap((b) => [b.inc, b.exp])),
    [sixMonthBars],
  );

  const upcomingBills = useMemo(() => {
    return [...data.recurring]
      .filter((r) => r.active && r.type !== 'Income')
      .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate))
      .slice(0, 3);
  }, [data.recurring]);

  const categoryChoices = useMemo(() => {
    const set = new Set<string>();
    for (const t of ownerFilteredTxns) {
      if (t.date.startsWith(activeMonth) && t.category) {
        set.add(unsanitizeDisplay(t.category));
      }
    }
    return Array.from(set).sort();
  }, [ownerFilteredTxns, activeMonth]);

  const filteredTxns = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ownerFilteredTxns
      .filter((t) => t.date.startsWith(activeMonth))
      .filter((t) => {
        if (typeFilter === 'ALL') return true;
        if (typeFilter === 'Transfer') return t.entryStatus === 'Transfer';
        return t.type === typeFilter && t.entryStatus !== 'Transfer';
      })
      .filter((t) => {
        if (categoryFilter === 'ALL') return true;
        return unsanitizeDisplay(t.category) === categoryFilter;
      })
      .filter((t) => {
        if (!q) return true;
        return (
          t.note.toLowerCase().includes(q) ||
          t.category.toLowerCase().includes(q) ||
          (t.subcategory ?? '').toLowerCase().includes(q) ||
          (t.account ?? '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  }, [ownerFilteredTxns, activeMonth, typeFilter, categoryFilter, searchQuery]);

  const groupedByDate = useMemo(() => {
    const map = new Map<string, { date: string; net: number; items: Transaction[] }>();
    for (const t of filteredTxns) {
      const existing = map.get(t.date) ?? { date: t.date, net: 0, items: [] };
      existing.items.push(t);
      if (t.entryStatus !== 'Transfer' && t.entryStatus !== 'Excluded') {
        existing.net += t.type === 'Income' ? t.amountSgd : -t.amountSgd;
      }
      map.set(t.date, existing);
    }
    return Array.from(map.values());
  }, [filteredTxns]);

  const handleExportCsv = () => {
    const csv = exportTabCsv('Transactions', { ...data, transactions: filteredTxns });
    triggerCsvDownload(csv, `meridian-transactions-${activeMonth}.csv`);
    pushToast('success', `Exported ${filteredTxns.length} row(s) to CSV.`);
  };

  const hasActiveFilter =
    searchQuery.trim() !== '' || typeFilter !== 'ALL' || categoryFilter !== 'ALL';

  return (
    <div className="tab-stack spendee-home">
      <SyncConflictBanner />

      {/* Month Pill Strip + Quick Actions */}
      <div className="home-top-strip">
        <div className="month-pill-row" role="tablist" aria-label="Select month">
          {monthPills.map((ym) => (
            <button
              key={ym}
              type="button"
              role="tab"
              aria-selected={ym === activeMonth}
              className={`month-pill-btn${ym === activeMonth ? ' is-active' : ''}`}
              onClick={() => setActiveMonth(ym)}
            >
              {shortMonthLabel(ym)}
            </button>
          ))}
        </div>

        <div className="home-quick-actions">
          <button
            id="btn-home-search-toggle"
            type="button"
            className={`circle-action-btn${searchOpen || hasActiveFilter ? ' is-active' : ''}`}
            onClick={() => setSearchOpen((v) => !v)}
            aria-label="Toggle search and filters"
            title="Search & Filter"
          >
            {searchOpen ? <X size={16} aria-hidden="true" /> : <Search size={16} aria-hidden="true" />}
          </button>
          <button
            id="btn-open-bank-import"
            type="button"
            className="circle-action-btn"
            onClick={() => setBankImportOpen(true)}
            aria-label="Import SG bank statement PDF or CSV"
            title="Import Bank PDF/CSV"
          >
            <Landmark size={16} aria-hidden="true" />
          </button>
          <button
            id="btn-home-export-csv"
            type="button"
            className="circle-action-btn"
            onClick={handleExportCsv}
            aria-label="Export month transactions as CSV"
            title="Export CSV"
          >
            <Download size={16} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Optional Household Owner Filter */}
      {availableOwners.length > 0 ? (
        <div className="owner-pill-row" role="group" aria-label="Filter by household owner">
          <button
            type="button"
            className={`owner-chip${ownerFilter === 'ALL' ? ' is-active' : ''}`}
            onClick={() => setOwnerFilter('ALL')}
          >
            All Members
          </button>
          {availableOwners.map((owner) => (
            <button
              key={owner}
              type="button"
              className={`owner-chip${ownerFilter === owner ? ' is-active' : ''}`}
              onClick={() => setOwnerFilter(owner)}
            >
              {owner}
            </button>
          ))}
        </div>
      ) : null}

      {/* Spendee Hero Cashflow Card */}
      <section className="card spendee-hero-card" aria-label="Monthly cash flow summary">
        <div className="spendee-hero-top">
          <div>
            <div className="spendee-hero-eyebrow">
              Net Cash Flow · {formatMonthLabel(activeMonth)}
            </div>
            <div
              className={`spendee-hero-amount tabular-num stealth-value ${
                activeMonthStats.net >= 0 ? 'text-pos' : 'text-neg'
              }`}
            >
              {activeMonthStats.net >= 0 ? '+' : ''}
              {formatCurrency(activeMonthStats.net, 'SGD')}
            </div>
          </div>
          <div className="spendee-hero-pills">
            <span className="flow-chip is-in tabular-num stealth-value">
              +{formatCurrency(activeMonthStats.income, 'SGD')}
            </span>
            <span className="flow-chip is-out tabular-num stealth-value">
              -{formatCurrency(activeMonthStats.expense, 'SGD')}
            </span>
          </div>
        </div>

        {/* Interactive 6-month paired emerald/coral bar chart */}
        <div className="spendee-bars-wrap" role="group" aria-label="6-month cash flow bars">
          {sixMonthBars.map((bar) => {
            const incH = Math.max(bar.inc > 0 ? 6 : 2, Math.round((bar.inc / barMax) * 64));
            const expH = Math.max(bar.exp > 0 ? 6 : 2, Math.round((bar.exp / barMax) * 64));
            const isActive = bar.ym === activeMonth;
            return (
              <button
                key={bar.ym}
                type="button"
                className={`spendee-bar-col${isActive ? ' is-active' : ''}`}
                onClick={() => setActiveMonth(bar.ym)}
                aria-label={`${bar.label}: Income ${formatCurrency(bar.inc, 'SGD')}, Expense ${formatCurrency(bar.exp, 'SGD')}`}
              >
                <span className="spendee-bar-pair">
                  <span className="spendee-bar is-inc" style={{ height: incH }} />
                  <span className="spendee-bar is-exp" style={{ height: expH }} />
                </span>
                <span className="spendee-bar-label">{bar.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Collapsible Search & Filter Drawer */}
      {searchOpen ? (
        <section className="card home-filter-drawer" aria-label="Search and filter transactions">
          <div className="home-search-box">
            <SlidersHorizontal size={15} className="text-muted" aria-hidden="true" />
            <input
              id="activity-search-input"
              type="search"
              className="home-search-input"
              placeholder="Search merchant, category, account..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery ? (
              <button type="button" className="icon-btn" onClick={() => setSearchQuery('')} aria-label="Clear search">
                <X size={15} aria-hidden="true" />
              </button>
            ) : null}
          </div>
          <div className="home-filter-row">
            <select
              aria-label="Filter by transaction type"
              className="field-select"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'ALL' | TransactionType | 'Transfer')}
            >
              <option value="ALL">All Types</option>
              <option value="Expense">Expenses</option>
              <option value="Income">Income</option>
              <option value="Savings">Savings</option>
              <option value="Transfer">Transfers</option>
            </select>
            <select
              aria-label="Filter by category"
              className="field-select"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="ALL">All Categories</option>
              {categoryChoices.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        </section>
      ) : null}

      {/* Compact Scheduled Bills Strip */}
      {upcomingBills.length > 0 ? (
        <section className="card spendee-scheduled-strip" aria-label="Upcoming scheduled bills">
          <button
            type="button"
            className="scheduled-strip-head"
            onClick={() => setActiveTab('budgets')}
          >
            <span className="scheduled-strip-title">Scheduled Upcoming</span>
            <span className="scheduled-strip-link">
              View all <ChevronRight size={15} aria-hidden="true" />
            </span>
          </button>
          <div className="scheduled-strip-chips">
            {upcomingBills.map((bill) => (
              <div key={bill.id} className="scheduled-mini-item">
                <BrandMonogramBadge label={bill.name} size={26} rounded="circle" />
                <span className="scheduled-mini-name">{unsanitizeDisplay(bill.name)}</span>
                <span className="scheduled-mini-amt tabular-num stealth-value">
                  {formatCurrency(bill.amountSgd, 'SGD')}
                </span>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* Grouped-by-Date Transaction Feed */}
      <section className="home-feed-list" aria-label="Transactions grouped by date">
        {groupedByDate.length === 0 ? (
          <div className="card empty-feed-card">
            <p className="text-muted" style={{ margin: 0 }}>
              No transactions for {formatMonthLabel(activeMonth)}
              {hasActiveFilter ? ' matching your filters.' : '. Tap + to add one.'}
            </p>
          </div>
        ) : (
          groupedByDate.map((group) => (
            <div key={group.date} className="card feed-day-card">
              <div className="feed-day-header">
                <span className="feed-day-title">{formatDayHeading(group.date)}</span>
                <span
                  className={`feed-day-net tabular-num stealth-value ${
                    group.net >= 0 ? 'text-pos' : 'text-muted'
                  }`}
                >
                  {group.net >= 0 ? '+' : ''}
                  {formatCurrency(group.net, 'SGD')}
                </span>
              </div>

              <div className="feed-day-rows">
                {group.items.map((txn) => {
                  const isTransfer = txn.entryStatus === 'Transfer';
                  const isSelected = selectedTxnId === txn.id;
                  const title = unsanitizeDisplay(txn.note || txn.category);
                  const subParts = [unsanitizeDisplay(txn.category)];
                  if (txn.subcategory) subParts.push(unsanitizeDisplay(txn.subcategory));
                  if (txn.account) subParts.push(unsanitizeDisplay(txn.account));
                  return (
                    <div key={txn.id} className="feed-txn-wrap">
                      <button
                        type="button"
                        className="feed-txn-row"
                        onClick={() => setSelectedTxnId((cur) => (cur === txn.id ? null : txn.id))}
                      >
                        <CategoryIconBadge
                          category={txn.category}
                          customStyles={categoryStyles}
                          size={38}
                        />
                        <div className="feed-txn-main">
                          <div className="feed-txn-title">{title}</div>
                          <div className="feed-txn-sub">{subParts.join(' · ')}</div>
                        </div>
                        <div className="feed-txn-right">
                          <span
                            className={`feed-txn-amt tabular-num stealth-value ${
                              isTransfer
                                ? 'text-sky'
                                : txn.type === 'Income'
                                  ? 'text-pos'
                                  : ''
                            }`}
                          >
                            {isTransfer ? '' : txn.type === 'Income' ? '+' : '-'}
                            {formatCurrency(txn.amountSgd, 'SGD')}
                          </span>
                          {isTransfer ? (
                            <span className="pill pill-sky pill-xs">Transfer</span>
                          ) : null}
                        </div>
                      </button>

                      {isSelected ? (
                        <div className="feed-txn-actions">
                          <button
                            type="button"
                            className="btn btn-secondary btn-compact"
                            onClick={() => {
                              setSelectedTxnId(null);
                              onOpenQuickAdd(txn);
                            }}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-compact"
                            onClick={() => {
                              setSelectedTxnId(null);
                              onOpenSplit({
                                date: txn.date,
                                type: txn.type,
                                totalAmount: txn.amountSgd,
                                note: unsanitizeDisplay(txn.note),
                              });
                            }}
                          >
                            <Split size={13} aria-hidden="true" /> Split
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger btn-compact"
                            onClick={() => {
                              setSelectedTxnId(null);
                              deleteTransaction(txn.id);
                              pushToast('info', 'Transaction deleted.');
                            }}
                          >
                            <Trash2 size={13} aria-hidden="true" /> Delete
                          </button>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </section>

      {bankImportOpen ? (
        <Suspense fallback={null}>
          <BankImportModal
            isOpen={bankImportOpen}
            onClose={() => setBankImportOpen(false)}
          />
        </Suspense>
      ) : null}
    </div>
  );
}

export default HomeTab;
