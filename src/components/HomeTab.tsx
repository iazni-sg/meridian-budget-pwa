import type { ReactNode, TouchEvent as ReactTouchEvent } from 'react';
import { lazy, Suspense, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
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
import { getOrderedVisibleCards } from '../services/layoutConfig';
import { findLedgerConflicts } from '../services/statementReconciler';
import { useFinance } from '../store/financeStore';
import type { Transaction, TransactionType } from '../types/finance';
import {
  formatCurrency,
  formatMonthLabel,
  getCurrentYearMonth,
  getLocalIsoDate,
  shiftYearMonth,
} from '../utils/calculations';
import {
  createSwipeGesture,
  resolveSwipeOutcome,
  updateSwipeGesture,
  type SwipeGestureState,
} from '../utils/swipeGesture';
import { BrandMonogramBadge } from './BrandMonogramBadge';
import { CategoryIconBadge } from './CategoryIconBadge';
import { ConflictCleanupModal } from './ConflictCleanupModal';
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
  const today = getLocalIsoDate(now);
  const y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const yesterday = getLocalIsoDate(y);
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
    userLayoutConfig,
  } = useFinance();

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | TransactionType | 'Transfer'>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [bankImportOpen, setBankImportOpen] = useState(false);
  const [conflictCleanupOpen, setConflictCleanupOpen] = useState(false);
  const [scheduledOpen, setScheduledOpen] = useState(false);
  const [selectedTxnId, setSelectedTxnId] = useState<string | null>(null);
  const [incomingOpenMonth, setIncomingOpenMonth] = useState<string | null>(null);
  const swipeStatesRef = useRef(
    new Map<string, { identifier: number | null; state: SwipeGestureState }>(),
  );
  const suppressClickRef = useRef<{ txnId: string; until: number } | null>(null);

  const handleRowTouchStart = (
    txnId: string,
    e: ReactTouchEvent<HTMLButtonElement>,
  ) => {
    swipeStatesRef.current.clear();
    if (e.touches.length !== 1) return;
    const touch = e.touches[0];
    if (!touch) return;
    suppressClickRef.current = null;
    swipeStatesRef.current.set(txnId, {
      identifier: typeof touch.identifier === 'number' ? touch.identifier : null,
      state: createSwipeGesture(touch.clientX, touch.clientY),
    });
  };

  const handleRowTouchMove = (
    txnId: string,
    e: ReactTouchEvent<HTMLButtonElement>,
  ) => {
    const entry = swipeStatesRef.current.get(txnId);
    if (!entry) return;
    if (e.touches.length !== 1) {
      swipeStatesRef.current.delete(txnId);
      return;
    }
    const touch =
      entry.identifier === null
        ? e.touches[0]
        : Array.from(e.touches).find((t) => t.identifier === entry.identifier);
    if (!touch) return;
    swipeStatesRef.current.set(txnId, {
      identifier: entry.identifier,
      state: updateSwipeGesture(entry.state, touch.clientX, touch.clientY),
    });
  };

  const handleRowTouchEnd = (
    txnId: string,
    selected: boolean,
    e: ReactTouchEvent<HTMLButtonElement>,
  ) => {
    const entry = swipeStatesRef.current.get(txnId);
    if (!entry) return;
    swipeStatesRef.current.delete(txnId);
    if (e.touches.length > 0) return;
    const touch =
      entry.identifier === null
        ? e.changedTouches[0]
        : Array.from(e.changedTouches).find((t) => t.identifier === entry.identifier);
    const finalState = touch
      ? updateSwipeGesture(entry.state, touch.clientX, touch.clientY)
      : entry.state;
    const outcome = resolveSwipeOutcome(finalState, selected);
    if (!outcome) return;
    suppressClickRef.current = { txnId, until: Date.now() + 400 };
    setSelectedTxnId(outcome === 'reveal' ? txnId : null);
  };

  const handleRowTouchCancel = (txnId: string) => {
    swipeStatesRef.current.delete(txnId);
  };

  const currentMonth = getCurrentYearMonth();
  const todayIso = getLocalIsoDate();
  const incomingOpen = incomingOpenMonth === activeMonth;

  const visibleActivityCards = useMemo(
    () => getOrderedVisibleCards(userLayoutConfig, 'overview'),
    [userLayoutConfig],
  );

  const monthPills = useMemo(
    () => [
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

  const ledgerConflicts = useMemo(
    () =>
      findLedgerConflicts({
        transactions: data.transactions,
        dismissedPairs: data.settings?.conflict_dismissed_pairs,
      }),
    [data.transactions, data.settings?.conflict_dismissed_pairs],
  );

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

  const upcomingBills = useMemo(() => {
    return [...data.recurring]
      .filter((r) => r.active && r.type !== 'Income')
      .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate))
      .slice(0, 3);
  }, [data.recurring]);

  const upcomingBillsTotal = useMemo(
    () => upcomingBills.reduce((sum, bill) => sum + bill.amountSgd, 0),
    [upcomingBills],
  );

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

  const { postedGroups, incomingGroups, incomingCount, incomingNet } = useMemo(() => {
    const posted = groupedByDate.filter((group) => group.date <= todayIso);
    const incoming = groupedByDate.filter((group) => group.date > todayIso);
    return {
      postedGroups: posted,
      incomingGroups: incoming,
      incomingCount: incoming.reduce((count, group) => count + group.items.length, 0),
      incomingNet: incoming.reduce((sum, group) => sum + group.net, 0),
    };
  }, [groupedByDate, todayIso]);

  const handleExportCsv = () => {
    const csv = exportTabCsv('Transactions', { ...data, transactions: filteredTxns });
    triggerCsvDownload(csv, `meridian-transactions-${activeMonth}.csv`);
    pushToast('success', `Exported ${filteredTxns.length} row(s) to CSV.`);
  };

  const hasActiveFilter =
    searchQuery.trim() !== '' || typeFilter !== 'ALL' || categoryFilter !== 'ALL';

  const renderTxnRows = (group: { date: string; items: Transaction[] }) =>
    group.items.map((txn) => {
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
            aria-expanded={isSelected}
            onTouchStart={(e) => handleRowTouchStart(txn.id, e)}
            onTouchMove={(e) => handleRowTouchMove(txn.id, e)}
            onTouchEnd={(e) => handleRowTouchEnd(txn.id, isSelected, e)}
            onTouchCancel={() => handleRowTouchCancel(txn.id)}
            onClick={() => {
              const suppress = suppressClickRef.current;
              if (suppress && suppress.txnId === txn.id) {
                suppressClickRef.current = null;
                if (Date.now() <= suppress.until) return;
              }
              setSelectedTxnId((cur) => (cur === txn.id ? null : txn.id));
            }}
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
    });

  const cardById: Record<string, ReactNode> = {
    'activity-summary': (
      <section
        key="activity-summary"
        id="activity-month-strip"
        data-activity-card-id="activity-summary"
        className="card activity-month-strip"
        aria-label="Monthly totals summary"
      >
        <span className="activity-strip-label">{shortMonthLabel(activeMonth)}</span>
        <span className="activity-strip-metrics">
          <span className="tabular-num stealth-value text-pos">
            +{formatCurrency(activeMonthStats.income, 'SGD')}
          </span>
          <span className="tabular-num stealth-value text-neg">
            -{formatCurrency(activeMonthStats.expense, 'SGD')}
          </span>
          <strong
            className={`tabular-num stealth-value ${
              activeMonthStats.net >= 0 ? 'text-pos' : 'text-neg'
            }`}
          >
            {activeMonthStats.net >= 0 ? '+' : ''}
            {formatCurrency(activeMonthStats.net, 'SGD')}
          </strong>
        </span>
      </section>
    ),

    'activity-scheduled':
      upcomingBills.length > 0 ? (
        <section
          key="activity-scheduled"
          id="activity-scheduled-card"
          data-activity-card-id="activity-scheduled"
          className="card spendee-scheduled-strip"
          aria-label="Upcoming scheduled bills"
        >
          <button
            id="btn-toggle-activity-scheduled"
            type="button"
            className="scheduled-strip-head"
            onClick={() => setScheduledOpen((v) => !v)}
            aria-expanded={scheduledOpen}
          >
            <span className="scheduled-strip-title">
              Scheduled ({upcomingBills.length}) ·{' '}
              <span className="tabular-num stealth-value text-muted">
                {formatCurrency(upcomingBillsTotal, 'SGD')}
              </span>
            </span>
            <span className="scheduled-strip-link">
              {scheduledOpen ? 'Hide' : 'Show'}
              {scheduledOpen ? (
                <ChevronDown size={15} aria-hidden="true" />
              ) : (
                <ChevronRight size={15} aria-hidden="true" />
              )}
            </span>
          </button>
          {scheduledOpen ? (
            <>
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
              <button
                type="button"
                className="scheduled-strip-link activity-scheduled-manage"
                onClick={() => setActiveTab('budgets')}
              >
                View all in Budgets <ChevronRight size={14} aria-hidden="true" />
              </button>
            </>
          ) : null}
        </section>
      ) : null,

    'activity-feed': (
      <section
        key="activity-feed"
        data-activity-card-id="activity-feed"
        className="home-feed-list"
        aria-label="Transactions grouped by date"
      >
        {ledgerConflicts.length > 0 ? (
          <section
            id="activity-conflict-banner"
            className="card activity-conflict-banner"
            aria-label="Statement conflict cleanup"
          >
            <div className="activity-conflict-copy">
              <strong>
                {ledgerConflicts.length} statement conflict
                {ledgerConflicts.length === 1 ? '' : 's'} need review
              </strong>
              <span className="field-hint" style={{ margin: 0 }}>
                Matching tap and bank rows found — merge, delete, or mark Not a Dup
                with rollback-safe snapshots.
              </span>
            </div>
            <button
              type="button"
              id="btn-open-conflict-cleanup-activity"
              className="btn btn-primary btn-compact"
              onClick={() => setConflictCleanupOpen(true)}
            >
              Review Conflicts
            </button>
          </section>
        ) : null}

        {incomingGroups.length > 0 ? (
          <div className="card feed-day-card feed-incoming-card">
            <button
              id="btn-toggle-incoming"
              type="button"
              className="feed-incoming-toggle"
              aria-expanded={incomingOpen}
              aria-controls="incoming-feed"
              onClick={() =>
                setIncomingOpenMonth((current) => (current === activeMonth ? null : activeMonth))
              }
            >
              <span className="feed-incoming-title">Incoming</span>
              <span className="feed-incoming-summary tabular-num">
                {incomingCount} {incomingCount === 1 ? 'entry' : 'entries'} ·{' '}
                <span className="stealth-value">
                  {incomingNet >= 0 ? '+' : ''}
                  {formatCurrency(incomingNet, 'SGD')}
                </span>
              </span>
              <ChevronRight
                size={16}
                aria-hidden="true"
                className={`feed-incoming-chevron${incomingOpen ? ' is-open' : ''}`}
              />
            </button>

            {incomingOpen ? (
              <div id="incoming-feed" className="feed-incoming-groups">
                {incomingGroups.map((group) => (
                  <div key={group.date} className="incoming-day-group">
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
                    <div className="feed-day-rows">{renderTxnRows(group)}</div>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}

        {postedGroups.length === 0 && incomingGroups.length === 0 ? (
          <div className="card empty-feed-card">
            <p className="text-muted" style={{ margin: 0 }}>
              No transactions for {formatMonthLabel(activeMonth)}
              {hasActiveFilter ? ' matching your filters.' : '. Tap + to add one.'}
            </p>
          </div>
        ) : (
          postedGroups.map((group) => (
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

              <div className="feed-day-rows">{renderTxnRows(group)}</div>
            </div>
          ))
        )}
      </section>
    ),
  };

  return (
    <div className="tab-stack spendee-home">
      <SyncConflictBanner />

      {/* Month Pill Strip + Quick Actions */}
      <div className="home-top-strip">
        <div className="home-month-cluster">
          <button
            id="btn-home-today"
            type="button"
            className="month-pill-btn home-today-pill"
            aria-label={`Jump to current month (${formatMonthLabel(currentMonth)})`}
            onClick={() => setActiveMonth(currentMonth)}
          >
            Today
          </button>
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

      {visibleActivityCards.map((id) => cardById[id] ?? null)}

      {bankImportOpen ? (
        <Suspense fallback={null}>
          <BankImportModal
            isOpen={bankImportOpen}
            onClose={() => setBankImportOpen(false)}
          />
        </Suspense>
      ) : null}

      <ConflictCleanupModal
        isOpen={conflictCleanupOpen}
        onClose={() => setConflictCleanupOpen(false)}
      />
    </div>
  );
}

export default HomeTab;
