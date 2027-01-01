import type { ReactNode } from 'react';
import { useMemo, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { unsanitizeDisplay } from '../security/sanitize';
import { detectAnomalies } from '../services/anomalyDetector';
import { computeSafeToSpend } from '../services/cashflowInsights';
import { getOrderedVisibleCards } from '../services/layoutConfig';
import { linkRefunds } from '../services/refundLinker';
import { findLedgerConflicts } from '../services/statementReconciler';
import { getCategoryStyle } from '../services/visualRegistry';
import { useFinance } from '../store/financeStore';
import {
  formatCurrency,
  formatMonthLabel,
  getCurrentYearMonth,
  shiftYearMonth,
} from '../utils/calculations';
import { CashflowSankeyCard } from './CashflowSankeyCard';
import { CategoryIconBadge } from './CategoryIconBadge';
import { ConflictCleanupModal } from './ConflictCleanupModal';
import { DetailSheetModal } from './DetailSheetModal';
import { SpendingPaceCard } from './SpendingPaceCard';
import { SyncConflictBanner } from './SyncConflictBanner';
import '../styles/revamp.css';

export interface OverviewTabProps {
  onOpenQuickAdd: () => void;
}

type OverviewSheet = 'expenses' | 'cashflow' | 'safe' | 'insights' | null;

function shortMonth(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, (m || 1) - 1, 1);
  return Number.isNaN(d.getTime())
    ? ym
    : d.toLocaleDateString('en-SG', { month: 'short' });
}

export function OverviewTab({ onOpenQuickAdd: _onOpenQuickAdd }: OverviewTabProps) {
  const {
    data,
    activeMonth,
    setActiveMonth,
    setActiveTab,
    ownerFilter,
    setOwnerFilter,
    availableOwners,
    categoryStyles,
    monthlySummary,
    netWorth,
    userLayoutConfig,
  } = useFinance();

  const [openSheet, setOpenSheet] = useState<OverviewSheet>(null);
  const [conflictCleanupOpen, setConflictCleanupOpen] = useState(false);
  const currentMonth = getCurrentYearMonth();
  const ledgerConflicts = useMemo(
    () =>
      findLedgerConflicts({
        transactions: data.transactions,
        dismissedPairs: data.settings?.conflict_dismissed_pairs,
      }),
    [data.transactions, data.settings?.conflict_dismissed_pairs],
  );

  const visibleHomeCards = useMemo(
    () => getOrderedVisibleCards(userLayoutConfig, 'home'),
    [userLayoutConfig],
  );

  const monthPills = useMemo(
    () => [
      shiftYearMonth(activeMonth, -2),
      shiftYearMonth(activeMonth, -1),
      activeMonth,
    ],
    [activeMonth],
  );

  const ownerTxns = useMemo(() => {
    if (ownerFilter === 'ALL') return data.transactions;
    return data.transactions.filter(
      (t) => (t.owner ?? '').trim().toLowerCase() === ownerFilter.trim().toLowerCase(),
    );
  }, [data.transactions, ownerFilter]);

  const recentTxns = useMemo(
    () =>
      ownerTxns
        .filter((t) => t.date.startsWith(activeMonth))
        .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))
        .slice(0, 3),
    [ownerTxns, activeMonth],
  );

  const safeToSpend = useMemo(
    () =>
      computeSafeToSpend({
        yearMonth: activeMonth,
        monthlySummary,
        transactions: ownerTxns,
        recurring: data.recurring,
      }),
    [activeMonth, monthlySummary, ownerTxns, data.recurring],
  );

  const anomalyReport = useMemo(
    () => detectAnomalies(ownerTxns, data.recurring),
    [ownerTxns, data.recurring],
  );

  const refundReport = useMemo(() => linkRefunds(ownerTxns), [ownerTxns]);

  const refundCategoryDiffs = useMemo(
    () =>
      Object.entries(refundReport.grossCategorySpendSgd)
        .map(([category, grossSgd]) => {
          const netSgd = refundReport.netCategorySpendSgd[category] ?? grossSgd;
          return { category, grossSgd, netSgd, diffSgd: Number((grossSgd - netSgd).toFixed(2)) };
        })
        .filter((row) => row.diffSgd > 0.005)
        .sort((a, b) => b.diffSgd - a.diffSgd),
    [refundReport],
  );

  const conflictTxnIds = useMemo(() => {
    const ids = new Set<string>();
    for (const conflict of ledgerConflicts) {
      ids.add(conflict.manualTransaction.id);
      ids.add(conflict.bankTransaction.id);
    }
    return ids;
  }, [ledgerConflicts]);

  const visibleAnomalies = useMemo(
    () =>
      anomalyReport.anomalies.filter(
        (item) =>
          item.kind !== 'duplicate' ||
          !item.transactionIds.some((id) => conflictTxnIds.has(id)),
      ),
    [anomalyReport.anomalies, conflictTxnIds],
  );

  const alertCount = anomalyReport.priceHikes.length + visibleAnomalies.length;
  const refundCount = refundReport.matches.length;
  const insightsCompact =
    alertCount === 0 && refundCount === 0 && ledgerConflicts.length === 0;
  const insightsSubtitle = insightsCompact
    ? 'All clear · No spikes, refunds, or conflicts'
    : [
        alertCount > 0
          ? `${alertCount} alert${alertCount === 1 ? '' : 's'}`
          : null,
        refundCount > 0
          ? `${refundCount} refund match${refundCount === 1 ? '' : 'es'}`
          : null,
        ledgerConflicts.length > 0
          ? `${ledgerConflicts.length} conflict${ledgerConflicts.length === 1 ? '' : 's'}`
          : null,
      ]
        .filter(Boolean)
        .join(' · ');

  const expenseCategories = useMemo(
    () =>
      [...monthlySummary.categories]
        .filter((c) => c.spentSgd > 0 && c.bucket !== 'Savings')
        .sort((a, b) => b.spentSgd - a.spentSgd),
    [monthlySummary.categories],
  );

  const totalExpense = useMemo(
    () => expenseCategories.reduce((sum, c) => sum + c.spentSgd, 0),
    [expenseCategories],
  );

  const incomeRows = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of ownerTxns) {
      if (!t.date.startsWith(activeMonth)) continue;
      if (t.type !== 'Income' || t.entryStatus === 'Excluded' || t.entryStatus === 'Transfer') continue;
      map.set(t.category, (map.get(t.category) ?? 0) + t.amountSgd);
    }
    return Array.from(map.entries())
      .map(([category, amountSgd]) => ({ category, amountSgd }))
      .sort((a, b) => b.amountSgd - a.amountSgd);
  }, [ownerTxns, activeMonth]);

  const sixMonthIncome = useMemo(() => {
    return [-5, -4, -3, -2, -1, 0].map((offset) => {
      const ym = shiftYearMonth(activeMonth, offset);
      const total = ownerTxns
        .filter((t) => t.date.startsWith(ym) && t.type === 'Income' && t.entryStatus !== 'Excluded' && t.entryStatus !== 'Transfer')
        .reduce((s, t) => s + t.amountSgd, 0);
      return { ym, label: shortMonth(ym), total };
    });
  }, [ownerTxns, activeMonth]);

  const incomeMax = Math.max(100, ...sixMonthIncome.map((m) => m.total));

  const monthlyBudgetLimit = useMemo(
    () => data.budgets.filter((b) => b.bucket !== 'Savings').reduce((s, b) => s + b.monthlyLimitSgd, 0),
    [data.budgets],
  );

  const donutSegments = useMemo(() => {
    const r = 30;
    const circ = 2 * Math.PI * r;
    const segments = expenseCategories.slice(0, 4).map((cat) => ({
      cat: cat.category,
      pct: totalExpense > 0 ? cat.spentSgd / totalExpense : 0,
      color: getCategoryStyle(cat.category, categoryStyles).color,
    }));
    return segments.reduce<Array<{ cat: string; color: string; dash: number; gap: number; offset: number }>>(
      (acc, seg) => {
        const used = acc.reduce((s, item) => s + item.dash, 0);
        const dash = seg.pct * circ;
        return [...acc, { cat: seg.cat, color: seg.color, dash, gap: circ - dash, offset: -used }];
      },
      [],
    );
  }, [expenseCategories, totalExpense, categoryStyles]);

  const netCashflow =
    monthlySummary.totalIncomeSgd -
    monthlySummary.totalExpensesSgd -
    monthlySummary.totalSavingsSgd;

  const cardById: Record<string, ReactNode> = {
    'home-safe-to-spend': (
      <button
        key="home-safe-to-spend"
        id="overview-safe-to-spend"
        data-home-card-id="home-safe-to-spend"
        type="button"
        className="ov-summary-card home-safe-card"
        onClick={() => setOpenSheet('safe')}
      >
        <div className="ov-card-head">
          <div>
            <div className="ov-card-title">Safe-to-Spend &amp; Pace</div>
            <div className="ov-card-sub">
              {safeToSpend.dailyAllowanceSgd !== null
                ? `${formatCurrency(safeToSpend.dailyAllowanceSgd, 'SGD')}/day · ${safeToSpend.daysRemaining} days left`
                : 'After upcoming unpaid bills'}
              {safeToSpend.unpaidBills.length > 0
                ? ` · ${safeToSpend.unpaidBills.length} unpaid bill${safeToSpend.unpaidBills.length === 1 ? '' : 's'}`
                : ' · bills clear'}
            </div>
          </div>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <strong className={`tabular-num stealth-value home-safe-amt ${safeToSpend.safeToSpendSgd >= 0 ? 'text-pos' : 'text-neg'}`}>
              {formatCurrency(safeToSpend.safeToSpendSgd, 'SGD')}
            </strong>
            <ChevronRight size={17} className="text-muted" aria-hidden="true" />
          </span>
        </div>
      </button>
    ),

    'home-expenses-cashflow': (
      <div
        key="home-expenses-cashflow"
        data-home-card-id="home-expenses-cashflow"
        className="home-paired-card"
      >
        <button
          id="ov-card-expenses"
          type="button"
          className="home-paired-top"
          onClick={() => setOpenSheet('expenses')}
        >
          <div className="ov-card-head">
            <div>
              <div className="ov-card-title">Expenses</div>
              <div className="ov-card-sub">{formatMonthLabel(activeMonth)}</div>
            </div>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <strong className="tabular-num stealth-value text-neg">
                {formatCurrency(totalExpense, 'SGD')}
              </strong>
              <ChevronRight size={17} className="text-muted" aria-hidden="true" />
            </span>
          </div>

          <div className="ov-donut-layout">
            <svg width="78" height="78" viewBox="0 0 78 78" aria-hidden="true">
              <circle cx="39" cy="39" r="30" fill="none" stroke="var(--bg-elevated)" strokeWidth="9" />
              {donutSegments.map((seg) => (
                <circle
                  key={seg.cat}
                  cx="39"
                  cy="39"
                  r="30"
                  fill="none"
                  stroke={seg.color}
                  strokeWidth="9"
                  strokeDasharray={`${seg.dash} ${seg.gap}`}
                  strokeDashoffset={seg.offset}
                  transform="rotate(-90 39 39)"
                />
              ))}
            </svg>
            <div className="ov-donut-legend">
              {expenseCategories.slice(0, 3).map((cat) => (
                <div key={cat.category} className="ov-donut-row">
                  <CategoryIconBadge category={cat.category} customStyles={categoryStyles} size={22} />
                  <span className="ov-donut-name">{cat.category}</span>
                  <span className="tabular-num stealth-value text-muted">
                    {formatCurrency(cat.spentSgd, 'SGD')}
                  </span>
                </div>
              ))}
              {expenseCategories.length === 0 ? (
                <span className="ov-card-sub">No expenses logged yet</span>
              ) : null}
            </div>
          </div>
        </button>

        <button
          id="ov-card-cashflow"
          type="button"
          className="home-paired-bottom"
          onClick={() => setOpenSheet('cashflow')}
          aria-label="Open Cash Flow Sankey and 6-month Income Trend"
        >
          <span className="home-cf-inline">
            <span className="home-cf-label">Cash Flow</span>
            <span className="tabular-num stealth-value text-pos">
              In +{formatCurrency(monthlySummary.totalIncomeSgd, 'SGD')}
            </span>
            <span className="tabular-num stealth-value text-neg">
              Out -{formatCurrency(monthlySummary.totalExpensesSgd, 'SGD')}
            </span>
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <strong className={`tabular-num stealth-value ${netCashflow >= 0 ? 'text-pos' : 'text-neg'}`}>
              {netCashflow >= 0 ? '+' : ''}
              {formatCurrency(netCashflow, 'SGD')}
            </strong>
            <ChevronRight size={16} className="text-muted" aria-hidden="true" />
          </span>
        </button>
      </div>
    ),

    'home-net-worth': (
      <button
        key="home-net-worth"
        id="ov-card-networth"
        data-home-card-id="home-net-worth"
        type="button"
        className="ov-summary-card"
        onClick={() => setActiveTab('accounts')}
      >
        <div className="ov-card-head">
          <div>
            <div className="ov-card-title">Net Worth Split</div>
            <div className="ov-card-sub">Cash · Investments · CPF/SRS · Debt</div>
          </div>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <strong className="tabular-num stealth-value">
              {formatCurrency(netWorth.netWorthSgd, 'SGD')}
            </strong>
            <ChevronRight size={17} className="text-muted" aria-hidden="true" />
          </span>
        </div>
        <div className="yf-legend-row home-nw-row">
          <span className="text-pos tabular-num stealth-value">Cash {formatCurrency(netWorth.cashAndSavingsSgd, 'SGD')}</span>
          <span className="text-sky tabular-num stealth-value">Invest {formatCurrency(netWorth.investmentsSgd, 'SGD')}</span>
          <span className="tabular-num stealth-value" style={{ color: 'var(--accent-violet)' }}>
            CPF/SRS {formatCurrency(netWorth.retirementSgd ?? 0, 'SGD')}
          </span>
          <span className="text-neg tabular-num stealth-value">
            Debt {formatCurrency(netWorth.liabilitiesSgd ?? 0, 'SGD')}
          </span>
        </div>
      </button>
    ),

    'home-insights': (
      <button
        key="home-insights"
        id="ov-card-insights"
        data-home-card-id="home-insights"
        type="button"
        className={`ov-summary-card${insightsCompact ? ' home-insights-compact' : ''}`}
        onClick={() => setOpenSheet('insights')}
      >
        <div className="ov-card-head">
          <div>
            <div className="ov-card-title">Smart Insights</div>
            <div className="ov-card-sub">{insightsSubtitle}</div>
          </div>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <span
              className={`pill ${
                alertCount > 0 || ledgerConflicts.length > 0
                  ? 'pill-warn'
                  : 'pill-pos'
              }`}
            >
              {alertCount > 0 || ledgerConflicts.length > 0
                ? `${alertCount + ledgerConflicts.length} flagged`
                : 'Clean'}
            </span>
            <ChevronRight size={17} className="text-muted" aria-hidden="true" />
          </span>
        </div>
      </button>
    ),

    'home-recent-activity': (
      <section
        key="home-recent-activity"
        id="home-card-recent"
        data-home-card-id="home-recent-activity"
        className="card home-recent-card"
        aria-label="Recent activity"
      >
        <div className="ov-card-head">
          <div>
            <div className="ov-card-title">Recent Activity</div>
            <div className="ov-card-sub">{formatMonthLabel(activeMonth)}</div>
          </div>
          <button
            id="btn-home-see-all-activity"
            type="button"
            className="scheduled-strip-link"
            onClick={() => setActiveTab('overview')}
          >
            See all <ChevronRight size={15} aria-hidden="true" />
          </button>
        </div>

        {recentTxns.length === 0 ? (
          <p className="ov-card-sub" style={{ margin: 0 }}>
            No transactions logged for {formatMonthLabel(activeMonth)} yet.
          </p>
        ) : (
          <div className="home-recent-rows">
            {recentTxns.map((txn) => {
              const isTransfer = txn.entryStatus === 'Transfer';
              const title = unsanitizeDisplay(txn.note || txn.category);
              const subParts = [unsanitizeDisplay(txn.category)];
              if (txn.account) subParts.push(unsanitizeDisplay(txn.account));
              return (
                <button
                  key={txn.id}
                  type="button"
                  className="feed-txn-row home-recent-row"
                  onClick={() => setActiveTab('overview')}
                >
                  <CategoryIconBadge
                    category={txn.category}
                    customStyles={categoryStyles}
                    size={34}
                  />
                  <div className="feed-txn-main">
                    <div className="feed-txn-title">{title}</div>
                    <div className="feed-txn-sub">{subParts.join(' · ')}</div>
                  </div>
                  <span
                    className={`feed-txn-amt tabular-num stealth-value ${
                      isTransfer ? 'text-sky' : txn.type === 'Income' ? 'text-pos' : ''
                    }`}
                  >
                    {isTransfer ? '' : txn.type === 'Income' ? '+' : '-'}
                    {formatCurrency(txn.amountSgd, 'SGD')}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>
    ),
  };

  return (
    <div className="tab-stack">
      <SyncConflictBanner />

      <div className="home-top-strip">
        <div className="home-month-cluster">
          <button
            id="btn-overview-today"
            type="button"
            className="month-pill-btn home-today-pill"
            aria-label={`Jump to current month (${formatMonthLabel(currentMonth)})`}
            onClick={() => setActiveMonth(currentMonth)}
          >
            Today
          </button>
          <div className="month-pill-row" role="tablist" aria-label="Home month">
            {monthPills.map((ym) => (
              <button
                key={ym}
                type="button"
                role="tab"
                aria-selected={ym === activeMonth}
                className={`month-pill-btn${ym === activeMonth ? ' is-active' : ''}`}
                onClick={() => setActiveMonth(ym)}
              >
                {shortMonth(ym)}
              </button>
            ))}
          </div>
        </div>
        {availableOwners.length > 0 ? (
          <select
            aria-label="Filter by household owner"
            className="qa-meta-chip qa-acct-select"
            value={ownerFilter}
            onChange={(e) => setOwnerFilter(e.target.value)}
          >
            <option value="ALL">All</option>
            {availableOwners.map((o) => (
              <option key={o} value={o}>{o}</option>
            ))}
          </select>
        ) : null}
      </div>

      {visibleHomeCards.map((id) => cardById[id] ?? null)}

      {/* Slide-Over Detail Sheets */}
      <DetailSheetModal
        isOpen={openSheet === 'expenses'}
        title={`Expenses · ${formatMonthLabel(activeMonth)}`}
        onClose={() => setOpenSheet(null)}
      >
        <section className="card wallet-group-card">
          {expenseCategories.map((cat) => (
            <div key={cat.category} className="wallet-row">
              <CategoryIconBadge category={cat.category} customStyles={categoryStyles} size={34} />
              <div className="wallet-row-main">
                <div className="wallet-row-name">{cat.category}</div>
                <div className="wallet-row-sub">
                  {totalExpense > 0 ? `${((cat.spentSgd / totalExpense) * 100).toFixed(1)}% of spend` : ''}
                </div>
              </div>
              <span className="wallet-row-amt tabular-num stealth-value">
                {formatCurrency(cat.spentSgd, 'SGD')}
              </span>
            </div>
          ))}
        </section>
      </DetailSheetModal>

      <DetailSheetModal
        isOpen={openSheet === 'cashflow'}
        title={`Cash Flow · ${formatMonthLabel(activeMonth)}`}
        onClose={() => setOpenSheet(null)}
      >
        <CashflowSankeyCard monthlySummary={monthlySummary} />

        <section className="card wallet-group-card" aria-label="6-month income trend">
          <div className="ov-card-head">
            <div>
              <div className="ov-card-title">Income Trend</div>
              <div className="ov-card-sub">6-month trajectory</div>
            </div>
            <strong className="tabular-num stealth-value text-pos">
              {formatCurrency(monthlySummary.totalIncomeSgd, 'SGD')}
            </strong>
          </div>
          <div className="spendee-bars-wrap">
            {sixMonthIncome.map((m) => (
              <div key={m.ym} className="spendee-bar-col">
                <span className="spendee-bar-pair" style={{ height: 48 }}>
                  <span
                    className="spendee-bar is-inc"
                    style={{ height: Math.max(m.total > 0 ? 5 : 2, Math.round((m.total / incomeMax) * 44)), width: 14 }}
                  />
                </span>
                <span className="spendee-bar-label">{m.label}</span>
              </div>
            ))}
          </div>
          {incomeRows.length > 0 ? (
            <div style={{ marginTop: 6 }}>
              {incomeRows.map((row) => (
                <div key={row.category} className="wallet-row">
                  <CategoryIconBadge category={row.category} customStyles={categoryStyles} size={30} />
                  <div className="wallet-row-main">
                    <div className="wallet-row-name">{row.category}</div>
                  </div>
                  <span className="wallet-row-amt text-pos tabular-num stealth-value">
                    +{formatCurrency(row.amountSgd, 'SGD')}
                  </span>
                </div>
              ))}
            </div>
          ) : null}
        </section>
      </DetailSheetModal>

      <DetailSheetModal
        isOpen={openSheet === 'safe'}
        title="Safe-to-Spend & Pace"
        onClose={() => setOpenSheet(null)}
      >
        <SpendingPaceCard
          yearMonth={activeMonth}
          transactions={ownerTxns}
          accounts={data.accounts}
          monthlyBudgetLimitSgd={monthlyBudgetLimit}
        />
        <section className="card wallet-group-card">
          <div className="ov-card-title">Unpaid Recurring Bills This Month</div>
          {safeToSpend.unpaidBills.length === 0 ? (
            <p className="ov-card-sub" style={{ margin: 0 }}>All scheduled bills covered for this month.</p>
          ) : (
            safeToSpend.unpaidBills.map((bill, idx) => (
              <div key={`${bill.recurringId}-${idx}`} className="wallet-row">
                <div className="wallet-row-main">
                  <div className="wallet-row-name">{bill.name}</div>
                  <div className="wallet-row-sub">Due {bill.dueDate}</div>
                </div>
                <span className="wallet-row-amt tabular-num stealth-value text-neg">
                  {formatCurrency(bill.amountSgd, 'SGD')}
                </span>
              </div>
            ))
          )}
        </section>
      </DetailSheetModal>

      <DetailSheetModal
        isOpen={openSheet === 'insights'}
        title="Smart Insights"
        onClose={() => setOpenSheet(null)}
      >
        <section id="ov-insights-conflicts" className="card wallet-group-card">
          <div className="ov-card-head">
            <div className="ov-card-title">Statement Conflicts</div>
            {ledgerConflicts.length > 0 ? (
              <span className="pill pill-warn">
                {ledgerConflicts.length} conflict
                {ledgerConflicts.length === 1 ? '' : 's'}
              </span>
            ) : null}
          </div>
          {ledgerConflicts.length === 0 ? (
            <p className="ov-card-sub" style={{ margin: 0 }}>
              No duplicate tap vs statement conflicts in your ledger.
            </p>
          ) : (
            <>
              <p className="ov-card-sub" style={{ marginTop: 0 }}>
                Matching tap and bank rows were found. Review merge or delete options
                with a mandatory Pre-Conflict Cleanup rollback snapshot.
              </p>
              <button
                type="button"
                id="btn-open-conflict-cleanup-insights"
                className="btn btn-primary btn-compact"
                onClick={() => {
                  setOpenSheet(null);
                  setConflictCleanupOpen(true);
                }}
              >
                Review Conflicts ({ledgerConflicts.length})
              </button>
            </>
          )}
        </section>

        <section className="card wallet-group-card">
          <div className="ov-card-title">Price Hikes</div>
          {anomalyReport.priceHikes.length === 0 ? (
            <p className="ov-card-sub" style={{ margin: 0 }}>
              No recurring or repeat merchant price hikes detected.
            </p>
          ) : (
            anomalyReport.priceHikes.map((hike) => (
              <div key={hike.id} className="wallet-row">
                <div className="wallet-row-main">
                  <div className="wallet-row-name">{unsanitizeDisplay(hike.label)}</div>
                  <div className="wallet-row-sub">
                    {hike.previousDate} → {hike.currentDate} ·{' '}
                    <span className="tabular-num stealth-value">
                      {formatCurrency(hike.previousAmountSgd, 'SGD')} →{' '}
                      {formatCurrency(hike.currentAmountSgd, 'SGD')}
                    </span>
                  </div>
                </div>
                <span className="pill pill-warn tabular-num">
                  +{hike.increasePct.toFixed(0)}%
                </span>
              </div>
            ))
          )}
        </section>

        <section className="card wallet-group-card">
          <div className="ov-card-title">Duplicates &amp; Spend Spikes</div>
          {visibleAnomalies.length === 0 ? (
            <p className="ov-card-sub" style={{ margin: 0 }}>
              No duplicate charges or unusual spikes detected.
            </p>
          ) : (
            visibleAnomalies.map((item) => (
              <div key={item.id} className="wallet-row">
                <div className="wallet-row-main">
                  <div className="wallet-row-name">{unsanitizeDisplay(item.label)}</div>
                  <div className="wallet-row-sub">
                    {item.kind === 'duplicate' ? 'Duplicate' : 'Spike'} · {item.date}
                    {item.baselineSgd !== undefined ? (
                      <>
                        {' '}· baseline{' '}
                        <span className="tabular-num stealth-value">
                          {formatCurrency(item.baselineSgd, 'SGD')}
                        </span>
                      </>
                    ) : null}
                  </div>
                </div>
                <span className="wallet-row-amt tabular-num stealth-value text-neg">
                  {formatCurrency(item.amountSgd, 'SGD')}
                </span>
              </div>
            ))
          )}
        </section>

        <section className="card wallet-group-card">
          <div className="ov-card-head">
            <div className="ov-card-title">Linked Refunds &amp; Net Spend</div>
            <span className="pill pill-pos tabular-num stealth-value">
              {formatCurrency(refundReport.totalRefundedSgd, 'SGD')} refunded
            </span>
          </div>
          {refundReport.matches.length === 0 ? (
            <p className="ov-card-sub" style={{ margin: 0 }}>
              No matched refunds or cashback reimbursements yet.
            </p>
          ) : (
            <>
              {refundReport.matches.map((match) => (
                <div key={match.id} className="wallet-row">
                  <div className="wallet-row-main">
                    <div className="wallet-row-name">{unsanitizeDisplay(match.label)}</div>
                    <div className="wallet-row-sub">
                      {unsanitizeDisplay(match.category)} · {match.originalDate} → {match.refundDate} ({match.confidence})
                    </div>
                  </div>
                  <span className="wallet-row-amt tabular-num stealth-value text-pos">
                    −{formatCurrency(match.appliedSgd, 'SGD')}
                  </span>
                </div>
              ))}
              {refundCategoryDiffs.length > 0 ? (
                <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {refundCategoryDiffs.map((row) => (
                    <div key={row.category} className="budget-cat-top">
                      <span className="text-muted">{unsanitizeDisplay(row.category)}</span>
                      <span className="tabular-num stealth-value">
                        {formatCurrency(row.grossSgd, 'SGD')} → {formatCurrency(row.netSgd, 'SGD')} net
                      </span>
                    </div>
                  ))}
                </div>
              ) : null}
            </>
          )}
        </section>
      </DetailSheetModal>

      <ConflictCleanupModal
        isOpen={conflictCleanupOpen}
        onClose={() => setConflictCleanupOpen(false)}
      />
    </div>
  );
}

export default OverviewTab;
