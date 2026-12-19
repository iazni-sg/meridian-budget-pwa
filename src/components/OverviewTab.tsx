import { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  FolderSync,
  KeyRound,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { unsanitizeDisplay } from '../security/sanitize';
import {
  computeFlexBudgetSummary,
  computeRolloverBalances,
} from '../services/budgetModes';
import {
  computeSafeToSpend,
  type SafeToSpendStatus,
} from '../services/cashflowInsights';
import { getOrderedVisibleCards } from '../services/layoutConfig';
import {
  filterAccountsByOwner,
  filterTransactionsByOwner,
} from '../services/singaporeWealth';
import { useFinance } from '../store/financeStore';
import type { BudgetBucket, BudgetCategory } from '../types/finance';
import {
  computeMonthlySummary,
  computeNetWorth,
  formatCurrency,
  formatMonthLabel,
  getMonthTransactions,
  shiftYearMonth,
} from '../utils/calculations';
import AccountsModal from './AccountsModal';
import { CashflowSankeyCard } from './CashflowSankeyCard';
import CategoryModal from './CategoryModal';
import { GoalsDebtPanel } from './GoalsDebtPanel';
import NetWorthCard from './NetWorthCard';
import QuickAddModal, { type SplitPrefillData } from './QuickAddModal';
import { SingaporeWealthCard } from './SingaporeWealthCard';
import { SpendingPaceCard } from './SpendingPaceCard';
import SplitTransactionModal from './SplitTransactionModal';
import { SyncConflictBanner } from './SyncConflictBanner';
import '../styles/budget.css';

export interface OverviewTabProps {
  onOpenQuickAdd?: () => void;
  onOpenCategory?: (category?: BudgetCategory | null) => void;
  onManageAccounts?: () => void;
}

const BUCKET_ORDER: ReadonlyArray<BudgetBucket> = ['Needs', 'Wants', 'Savings'];
const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

function getBucketBadgeClass(bucket: BudgetBucket): string {
  if (bucket === 'Needs') return 'pill pill-sky';
  if (bucket === 'Wants') return 'pill pill-warn';
  return 'pill pill-pos';
}

function getProgressFillClass(status: 'ok' | 'warn' | 'over'): string {
  if (status === 'over') return 'progress-fill progress-fill-over';
  if (status === 'warn') return 'progress-fill progress-fill-warn';
  return 'progress-fill progress-fill-ok';
}

function getSafeStatusBadge(status: SafeToSpendStatus): {
  label: string;
  pillClass: string;
} {
  switch (status) {
    case 'comfortable':
      return { label: 'Comfortable', pillClass: 'pill pill-pos' };
    case 'tight':
      return { label: 'Tight', pillClass: 'pill pill-warn' };
    case 'overspent':
      return { label: 'Overspent', pillClass: 'pill pill-neg' };
    case 'closed':
      return { label: 'Month Closed', pillClass: 'pill pill-neutral' };
  }
}

function formatShortDueDate(isoDate: string): string {
  const match = /^\d{4}-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return isoDate;
  const monthIdx = Number(match[1]) - 1;
  const day = Number(match[2]);
  const monthShort = SHORT_MONTHS[monthIdx];
  if (!monthShort || !Number.isFinite(day)) return isoDate;
  return `${monthShort} ${day}`;
}

export function OverviewTab({
  onOpenQuickAdd,
  onOpenCategory,
  onManageAccounts,
}: OverviewTabProps) {
  const {
    data,
    activeMonth,
    monthlySummary,
    portfolio,
    ownerFilter,
    setOwnerFilter,
    availableOwners,
    shiftActiveMonth,
    needsGoogleReconnect,
    bridgeConnected,
    legacyPinNeedsUpgrade,
    activeSheet,
    isSyncing,
    driveFolder,
    driveScanItems,
    driveBannerDismissed,
    userLayoutConfig,
    budgetMode,
    setBudgetMode,
    uiPreset,
    openLayoutEditor,
    setActiveTab,
    setActiveVaultSubtab,
    signInGoogle,
    dismissReconnectBanner,
    dismissDriveBanner,
    migrateToSixDigitPin,
    dismissLegacyUpgradePrompt,
  } = useFinance();

  const pendingDriveCount = driveScanItems.filter(
    (item) => item.status === 'new' || item.status === 'updated',
  ).length;

  // Local modal fallbacks when parent App does not pass external modal handlers
  const [accountsOpen, setAccountsOpen] = useState(false);
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] =
    useState<BudgetCategory | null>(null);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [splitOpen, setSplitOpen] = useState(false);
  const [splitPrefill, setSplitPrefill] = useState<SplitPrefillData | null>(
    null,
  );
  const [categorySearch, setCategorySearch] = useState('');
  const [upgradePinInput, setUpgradePinInput] = useState('');
  const [safeBillsExpanded, setSafeBillsExpanded] = useState(false);
  const [overviewSubView, setOverviewSubView] = useState<'cashflow' | 'goals'>('cashflow');

  const isOwnerFiltered = ownerFilter !== 'ALL';
  const scopedTransactions = useMemo(
    () =>
      isOwnerFiltered
        ? filterTransactionsByOwner(data.transactions, ownerFilter)
        : data.transactions,
    [data.transactions, ownerFilter, isOwnerFiltered],
  );
  const scopedAccounts = useMemo(
    () =>
      isOwnerFiltered
        ? filterAccountsByOwner(data.accounts, ownerFilter)
        : data.accounts,
    [data.accounts, ownerFilter, isOwnerFiltered],
  );
  const effectiveMonthlySummary = useMemo(
    () =>
      isOwnerFiltered
        ? computeMonthlySummary(scopedTransactions, data.budgets, activeMonth)
        : monthlySummary,
    [isOwnerFiltered, scopedTransactions, data.budgets, activeMonth, monthlySummary],
  );
  const scopedNetWorthOverride = useMemo(
    () =>
      isOwnerFiltered
        ? computeNetWorth(scopedAccounts, 0, data.priceHistory, portfolio.holdings)
        : undefined,
    [isOwnerFiltered, scopedAccounts, data.priceHistory, portfolio.holdings],
  );

  const handleManageAccounts = () => {
    if (onManageAccounts) {
      onManageAccounts();
    } else {
      setAccountsOpen(true);
    }
  };

  const handleNewCategory = () => {
    if (onOpenCategory) {
      onOpenCategory(null);
    } else {
      setEditingCategory(null);
      setCategoryModalOpen(true);
    }
  };

  const handleEditCategory = (catId: string) => {
    const matched = data.budgets.find((b) => b.id === catId) ?? null;
    if (!matched) return;
    if (onOpenCategory) {
      onOpenCategory(matched);
    } else {
      setEditingCategory(matched);
      setCategoryModalOpen(true);
    }
  };

  const handleQuickAdd = () => {
    if (onOpenQuickAdd) {
      onOpenQuickAdd();
    } else {
      setQuickAddOpen(true);
    }
  };

  const priorMonthSummary = useMemo(() => {
    const prevYm = shiftYearMonth(activeMonth, -1);
    const hasPrevActivity = getMonthTransactions(scopedTransactions, prevYm).some(
      (t) => t.entryStatus !== 'Transfer' && t.entryStatus !== 'Excluded',
    );
    if (!hasPrevActivity) return null;
    return computeMonthlySummary(scopedTransactions, data.budgets, prevYm);
  }, [activeMonth, scopedTransactions, data.budgets]);

  const cashflowDeltaSgd = priorMonthSummary
    ? Number(
        (
          effectiveMonthlySummary.netCashflowSgd - priorMonthSummary.netCashflowSgd
        ).toFixed(2),
      )
    : null;

  const safeToSpend = useMemo(
    () =>
      computeSafeToSpend({
        yearMonth: activeMonth,
        monthlySummary: effectiveMonthlySummary,
        transactions: scopedTransactions,
        recurring: data.recurring,
      }),
    [activeMonth, effectiveMonthlySummary, scopedTransactions, data.recurring],
  );
  const safeBadge = getSafeStatusBadge(safeToSpend.status);

  const rolloverBalances = useMemo(
    () => computeRolloverBalances(data.budgets, scopedTransactions, activeMonth, 6),
    [data.budgets, scopedTransactions, activeMonth],
  );

  const flexSummary = useMemo(
    () =>
      computeFlexBudgetSummary({
        yearMonth: activeMonth,
        monthlySummary: effectiveMonthlySummary,
        budgets: data.budgets,
        transactions: scopedTransactions,
        recurring: data.recurring,
      }),
    [activeMonth, effectiveMonthlySummary, data.budgets, scopedTransactions, data.recurring],
  );

  const monthlyExpenseCapSgd = useMemo(
    () =>
      data.budgets
        .filter((b) => b.bucket !== 'Savings')
        .reduce((sum, b) => sum + Math.max(0, b.monthlyLimitSgd), 0),
    [data.budgets],
  );

  const cashflowBarMax = Math.max(
    1,
    effectiveMonthlySummary.totalIncomeSgd,
    effectiveMonthlySummary.totalExpensesSgd,
    effectiveMonthlySummary.totalSavingsSgd,
  );

  const savingsRateClass =
    effectiveMonthlySummary.savingsRatePct >= 20
      ? 'pill pill-pos'
      : effectiveMonthlySummary.savingsRatePct > 0
        ? 'pill pill-sky'
        : 'pill pill-neutral';

  const normalizedCatQuery = categorySearch.trim().toLowerCase();
  const filteredCategories = normalizedCatQuery
    ? effectiveMonthlySummary.categories.filter(
        (c) =>
          unsanitizeDisplay(c.category).toLowerCase().includes(normalizedCatQuery) ||
          c.bucket.toLowerCase().includes(normalizedCatQuery),
      )
    : effectiveMonthlySummary.categories;

  const rawOrderedCards = getOrderedVisibleCards(userLayoutConfig, 'overview');
  const orderedCards =
    uiPreset === 'simple'
      ? rawOrderedCards.filter(
          (id) => id !== 'overview-sankey' && id !== 'overview-pace',
        )
      : rawOrderedCards;

  return (
    <div className="tab-stack">
      <div className="tab-header-row">
        <h1 className="page-title">Budget Overview</h1>
        <button
          id="btn-customize-layout-overview"
          type="button"
          className="btn btn-secondary btn-compact"
          onClick={openLayoutEditor}
          aria-label="Customize navigation and dashboard cards"
        >
          <SlidersHorizontal size={15} aria-hidden="true" />
          <span>Customize</span>
        </button>
      </div>

      <div
        className="sticky-date-bar has-quick-add"
        role="region"
        aria-label="Active month selector and quick add"
      >
        <button
          id="fab-quick-add"
          type="button"
          className="fab-quick-add"
          onClick={handleQuickAdd}
          aria-label="Quick add transaction"
          title="Quick add transaction"
        >
          <Plus size={20} className="fab-quick-add-icon" aria-hidden="true" />
          <span className="fab-quick-add-label">Add</span>
        </button>

        <div className="sticky-date-pill">
          <div className="month-picker" role="group" aria-label="Active month picker">
            <button
              id="btn-prev-month"
              type="button"
              className="icon-btn month-picker-btn"
              onClick={() => shiftActiveMonth(-1)}
              aria-label="Previous month"
              title="Previous month"
            >
              <ChevronLeft size={18} aria-hidden="true" />
            </button>

            <span className="month-picker-label">
              {formatMonthLabel(activeMonth)}
            </span>

            <button
              id="btn-next-month"
              type="button"
              className="icon-btn month-picker-btn"
              onClick={() => shiftActiveMonth(1)}
              aria-label="Next month"
              title="Next month"
            >
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {needsGoogleReconnect && !bridgeConnected ? (
        <div
          id="banner-google-reconnect"
          className="reconnect-banner"
          role="region"
          aria-label="Reconnect Google Sheets sync"
        >
          <span>
            Tap once to resume syncing with{' '}
            <strong>{activeSheet?.title ?? 'your Google Sheet'}</strong>.
          </span>
          <div className="reconnect-banner-actions">
            <button
              id="btn-banner-google-signin"
              type="button"
              className="btn btn-primary btn-compact"
              disabled={isSyncing}
              onClick={() => {
                void signInGoogle();
              }}
            >
              <RefreshCw size={14} aria-hidden="true" />
              <span>Sync with Google</span>
            </button>
            <button
              id="btn-banner-google-dismiss"
              type="button"
              className="icon-btn"
              aria-label="Dismiss Google reconnect banner"
              onClick={dismissReconnectBanner}
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}

      {driveFolder && pendingDriveCount > 0 && !driveBannerDismissed ? (
        <div
          id="banner-drive-new-statements"
          className="reconnect-banner"
          role="region"
          aria-label="New Google Drive statements ready"
        >
          <span>
            <strong>{pendingDriveCount}</strong> new statement
            {pendingDriveCount === 1 ? '' : 's'} ready in{' '}
            <strong>{driveFolder.folderName}</strong>.
          </span>
          <div className="reconnect-banner-actions">
            <button
              id="btn-banner-drive-review"
              type="button"
              className="btn btn-primary btn-compact"
              onClick={() => {
                setActiveVaultSubtab('sync');
                setActiveTab('sheets');
                setTimeout(() => {
                  document
                    .getElementById('card-vault-drive')
                    ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }, 80);
              }}
            >
              <FolderSync size={14} aria-hidden="true" />
              <span>Review Statements</span>
            </button>
            <button
              id="btn-banner-drive-dismiss"
              type="button"
              className="icon-btn"
              aria-label="Dismiss Drive statement banner"
              onClick={dismissDriveBanner}
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}

      {legacyPinNeedsUpgrade ? (
        <div
          id="banner-upgrade-pin-6"
          className="reconnect-banner"
          role="region"
          aria-label="Upgrade to 6-digit auto-unlock PIN"
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: '1 1 220px' }}>
            <KeyRound size={16} className="text-sky" aria-hidden="true" />
            <span>
              Upgrade to a fixed <strong>6-digit PIN</strong> for instant auto-unlock on entry.
            </span>
          </div>
          <div className="reconnect-banner-actions">
            <input
              id="input-upgrade-six-pin"
              type="password"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={6}
              placeholder="New 6-digit PIN"
              className="field-input mono-num"
              style={{ width: 136, minHeight: 38, padding: '6px 10px' }}
              value={upgradePinInput}
              onChange={(e) =>
                setUpgradePinInput(e.target.value.replace(/\D/g, '').slice(0, 6))
              }
            />
            <button
              id="btn-upgrade-six-pin"
              type="button"
              className="btn btn-primary btn-compact"
              disabled={upgradePinInput.length !== 6}
              onClick={() => {
                void migrateToSixDigitPin(upgradePinInput).then((res) => {
                  if (res.ok) setUpgradePinInput('');
                });
              }}
            >
              Update
            </button>
            <button
              id="btn-dismiss-upgrade-six-pin"
              type="button"
              className="icon-btn"
              aria-label="Dismiss 6-digit PIN upgrade prompt"
              onClick={dismissLegacyUpgradePrompt}
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}

      <SyncConflictBanner />

      <div
        id="overview-subview-tabs"
        className="segmented-bar"
        role="tablist"
        aria-label="Overview view selector"
      >
        <button
          id="btn-overview-cashflow"
          type="button"
          role="tab"
          aria-selected={overviewSubView === 'cashflow'}
          className={`segmented-btn${overviewSubView === 'cashflow' ? ' is-active' : ''}`}
          onClick={() => setOverviewSubView('cashflow')}
        >
          Cashflow
        </button>
        <button
          id="btn-overview-goals"
          type="button"
          role="tab"
          aria-selected={overviewSubView === 'goals'}
          className={`segmented-btn${overviewSubView === 'goals' ? ' is-active' : ''}`}
          onClick={() => setOverviewSubView('goals')}
        >
          Goals &amp; Debt
        </button>
      </div>

      {availableOwners.length > 0 ? (
        <div
          id="household-owner-filter"
          className="owner-filter-strip"
          role="group"
          aria-label="Filter Overview by household member"
        >
          <button
            id="btn-owner-filter-ALL"
            type="button"
            className={`owner-filter-pill${ownerFilter === 'ALL' ? ' is-active' : ''}`}
            aria-pressed={ownerFilter === 'ALL'}
            onClick={() => setOwnerFilter('ALL')}
          >
            All
          </button>
          {availableOwners.map((member) => {
            const active = ownerFilter.toLowerCase() === member.toLowerCase();
            return (
              <button
                key={member}
                id={`btn-owner-filter-${member.replace(/[^a-zA-Z0-9_-]/g, '_')}`}
                type="button"
                className={`owner-filter-pill${active ? ' is-active' : ''}`}
                aria-pressed={active}
                onClick={() => setOwnerFilter(member)}
              >
                {member}
              </button>
            );
          })}
        </div>
      ) : null}

      {overviewSubView === 'goals' ? (
        <>
          <GoalsDebtPanel />
          <SingaporeWealthCard accounts={scopedAccounts} />
        </>
      ) : (
      orderedCards.map((cardId) => {
        if (cardId === 'overview-sankey') {
          return <CashflowSankeyCard key={cardId} monthlySummary={effectiveMonthlySummary} />;
        }

        if (cardId === 'overview-pace') {
          return (
            <SpendingPaceCard
              key={cardId}
              yearMonth={activeMonth}
              transactions={scopedTransactions}
              accounts={scopedAccounts}
              monthlyBudgetLimitSgd={monthlyExpenseCapSgd}
            />
          );
        }

        if (cardId === 'overview-summary') {
          return (
            <div key={cardId} className="overview-hero-grid">
              <NetWorthCard
                onManageAccounts={handleManageAccounts}
                netWorthOverride={scopedNetWorthOverride}
                accountCountOverride={
                  isOwnerFiltered ? scopedAccounts.length : undefined
                }
              />

              <section
                className="card cashflow-card"
                aria-label="Monthly Cashflow Summary"
              >
                <div className="cashflow-header">
                  <h2 className="section-heading">Monthly Cashflow</h2>
                  <span className={savingsRateClass}>
                    Savings Rate {effectiveMonthlySummary.savingsRatePct.toFixed(1)}%
                  </span>
                </div>

                <div className="cashflow-grid">
                  <div className="cashflow-cell">
                    <span className="cashflow-cell-label">Income</span>
                    <span className="tabular-num stealth-value cashflow-cell-value text-pos">
                      {formatCurrency(effectiveMonthlySummary.totalIncomeSgd)}
                    </span>
                  </div>

                  <div className="cashflow-cell">
                    <span className="cashflow-cell-label">Spent</span>
                    <span className="tabular-num stealth-value cashflow-cell-value text-neg">
                      {formatCurrency(effectiveMonthlySummary.totalExpensesSgd)}
                    </span>
                  </div>

                  <div className="cashflow-cell">
                    <span className="cashflow-cell-label">Saved</span>
                    <span className="tabular-num stealth-value cashflow-cell-value text-sky">
                      {formatCurrency(effectiveMonthlySummary.totalSavingsSgd)}
                    </span>
                  </div>
                </div>

                <div className="cashflow-bars" aria-label="Cashflow bar comparison">
                  {[
                    {
                      id: 'income',
                      label: 'Income',
                      value: effectiveMonthlySummary.totalIncomeSgd,
                      cls: 'is-income',
                    },
                    {
                      id: 'spent',
                      label: 'Spent',
                      value: effectiveMonthlySummary.totalExpensesSgd,
                      cls: 'is-spent',
                    },
                    {
                      id: 'saved',
                      label: 'Saved',
                      value: effectiveMonthlySummary.totalSavingsSgd,
                      cls: 'is-saved',
                    },
                  ].map((bar) => (
                    <div key={bar.id} className="cashflow-bar-row">
                      <span className="cashflow-bar-label">{bar.label}</span>
                      <div className="cashflow-bar-track">
                        <div
                          className={`cashflow-bar-fill ${bar.cls}`}
                          style={{
                            width: `${Math.min(
                              100,
                              (Math.max(0, bar.value) / cashflowBarMax) * 100,
                            ).toFixed(1)}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <div className="cashflow-footer">
                  <span>Unallocated Cashflow</span>
                  <div className="cashflow-footer-right">
                    {cashflowDeltaSgd !== null ? (
                      <span
                        id="cashflow-delta-mom"
                        className={`nw-delta-chip tabular-num ${
                          cashflowDeltaSgd >= 0 ? 'is-pos' : 'is-neg'
                        }`}
                      >
                        <span className="stealth-value">
                          {formatCurrency(cashflowDeltaSgd, 'SGD', {
                            signed: true,
                          })}
                        </span>
                        <span> vs last mo</span>
                      </span>
                    ) : null}
                    <span
                      className={`tabular-num stealth-value ${
                        effectiveMonthlySummary.netCashflowSgd < 0 ? 'text-neg' : 'text-pos'
                      }`}
                    >
                      {formatCurrency(effectiveMonthlySummary.netCashflowSgd, 'SGD', {
                        signed: true,
                      })}
                    </span>
                  </div>
                </div>
                {(effectiveMonthlySummary.unbudgetedSpentSgd ?? 0) > 0 ? (
                  <p className="cashflow-unbudgeted-note">
                    Includes{' '}
                    <span className="tabular-num stealth-value">
                      {formatCurrency(effectiveMonthlySummary.unbudgetedSpentSgd ?? 0)}
                    </span>{' '}
                    unbudgeted spend counted in Wants.
                  </p>
                ) : null}

                <div
                  id="overview-safe-to-spend"
                  className={`safe-to-spend-box is-${safeToSpend.status}`}
                  aria-label="Monthly Safe to Spend"
                >
                  <div className="safe-to-spend-top">
                    <div className="safe-to-spend-title-group">
                      <span className="safe-to-spend-label">Safe to Spend</span>
                      <span className={safeBadge.pillClass}>{safeBadge.label}</span>
                    </div>
                    <strong
                      id="safe-to-spend-amount"
                      className={`safe-to-spend-amount tabular-num stealth-value ${
                        safeToSpend.status === 'overspent'
                          ? 'text-neg'
                          : safeToSpend.status === 'tight'
                            ? 'text-warn'
                            : safeToSpend.status === 'closed'
                              ? ''
                              : 'text-pos'
                      }`}
                    >
                      {formatCurrency(safeToSpend.safeToSpendSgd)}
                    </strong>
                  </div>

                  <div className="safe-to-spend-meta">
                    <span id="safe-to-spend-daily" className="safe-to-spend-daily">
                      {safeToSpend.monthPeriod === 'past' ? (
                        'Month closed · final unallocated cashflow'
                      ) : safeToSpend.safeToSpendSgd < 0 ? (
                        <>
                          Over by{' '}
                          <span className="tabular-num stealth-value text-neg">
                            {formatCurrency(Math.abs(safeToSpend.safeToSpendSgd))}
                          </span>
                          {' · '}
                          {safeToSpend.daysRemaining}{' '}
                          {safeToSpend.daysRemaining === 1 ? 'day' : 'days'} left
                        </>
                      ) : (
                        <>
                          <span className="tabular-num stealth-value">
                            {formatCurrency(safeToSpend.dailyAllowanceSgd ?? 0)}
                          </span>
                          /day · {safeToSpend.daysRemaining}{' '}
                          {safeToSpend.daysRemaining === 1 ? 'day' : 'days'} left
                        </>
                      )}
                    </span>

                    {safeToSpend.monthPeriod === 'past' ? null : safeToSpend.unpaidBills.length >
                      0 ? (
                      <button
                        id="btn-toggle-safe-bills"
                        type="button"
                        className="safe-bills-toggle"
                        aria-expanded={safeBillsExpanded}
                        aria-controls="safe-to-spend-bills-list"
                        onClick={() => setSafeBillsExpanded((prev) => !prev)}
                      >
                        <span>
                          After {safeToSpend.unpaidBills.length} unpaid{' '}
                          {safeToSpend.unpaidBills.length === 1 ? 'bill' : 'bills'} (
                          <span className="tabular-num stealth-value">
                            {formatCurrency(safeToSpend.unpaidBillsSgd)}
                          </span>
                          )
                        </span>
                        {safeBillsExpanded ? (
                          <ChevronUp size={14} aria-hidden="true" />
                        ) : (
                          <ChevronDown size={14} aria-hidden="true" />
                        )}
                      </button>
                    ) : (
                      <span className="safe-bills-none">No unpaid bills left</span>
                    )}
                  </div>

                  {safeBillsExpanded && safeToSpend.unpaidBills.length > 0 ? (
                    <ul id="safe-to-spend-bills-list" className="safe-bills-list">
                      {safeToSpend.unpaidBills.map((bill) => (
                        <li
                          key={`${bill.recurringId}-${bill.dueDate}`}
                          className="safe-bill-row"
                        >
                          <div className="safe-bill-info">
                            <span className="safe-bill-name">
                              {unsanitizeDisplay(bill.name)}
                            </span>
                            <div className="safe-bill-meta">
                              <span>Due {formatShortDueDate(bill.dueDate)}</span>
                              {bill.overdue ? (
                                <span className="safe-bill-tag is-overdue">Overdue</span>
                              ) : null}
                              {bill.type === 'Savings' ? (
                                <span className="safe-bill-tag is-savings">Savings</span>
                              ) : null}
                            </div>
                          </div>
                          <span className="safe-bill-amount tabular-num stealth-value">
                            -{formatCurrency(bill.amountSgd)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              </section>
            </div>
          );
        }

        if (cardId === 'overview-allocation') {
          return (
            <section
              key={cardId}
              id="card-overview-allocation"
              className="card allocation-card"
              aria-label={budgetMode === 'flex' ? 'Flex Mode Allocation' : '50 30 20 Allocation'}
            >
              <div className="cashflow-header" style={{ flexWrap: 'wrap', gap: 8 }}>
                <div>
                  <h2 className="section-heading" style={{ marginBottom: 2 }}>
                    {budgetMode === 'flex' ? 'Flex Mode Allocation' : '50 / 30 / 20 Allocation'}
                  </h2>
                  <span className="networth-subcaption">
                    {budgetMode === 'flex'
                      ? 'Fixed, non-monthly sinking & flexible spend'
                      : 'Target % of income'}
                  </span>
                </div>
                <div className="budget-mode-toggle" role="group" aria-label="Budget view mode">
                  <button
                    id="btn-budget-mode-503020"
                    type="button"
                    className={`budget-mode-btn${budgetMode === '50-30-20' ? ' is-active' : ''}`}
                    onClick={() => setBudgetMode('50-30-20')}
                  >
                    50/30/20
                  </button>
                  <button
                    id="btn-budget-mode-flex"
                    type="button"
                    className={`budget-mode-btn${budgetMode === 'flex' ? ' is-active' : ''}`}
                    onClick={() => setBudgetMode('flex')}
                  >
                    Flex
                  </button>
                </div>
              </div>

              {budgetMode === 'flex' ? (
                <div className="allocation-list">
                  {(
                    [
                      { key: 'fixed', label: 'Fixed Bills' },
                      { key: 'non_monthly', label: 'Non-Monthly / Sinking' },
                      { key: 'flexible', label: 'Flexible Spend' },
                      { key: 'savings', label: 'Savings & Investing' },
                    ] as const
                  ).map(({ key, label }) => {
                    const g = flexSummary.groups[key];
                    const fillClass =
                      g.budgetedSgd > 0 && g.actualSgd > g.budgetedSgd
                        ? 'over'
                        : g.pctUsed >= 85
                          ? 'warn'
                          : 'ok';
                    return (
                      <div key={key} className="allocation-row">
                        <div className="allocation-row-top">
                          <div className="allocation-title-wrap">
                            <span className="allocation-name">{label}</span>
                            <span className="allocation-income-pct">
                              {g.categories.length} {g.categories.length === 1 ? 'category' : 'categories'}
                            </span>
                          </div>
                          <div className="allocation-amounts">
                            <strong className="tabular-num stealth-value">
                              {formatCurrency(g.actualSgd)}
                            </strong>
                            {' / '}
                            <span className="tabular-num stealth-value">
                              {formatCurrency(g.budgetedSgd)}
                            </span>
                          </div>
                        </div>
                        <div className="progress-track" aria-hidden="true">
                          <div
                            className={getProgressFillClass(fillClass)}
                            style={{ width: `${g.pctUsed}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                  <div className="cashflow-footer" style={{ paddingTop: 4 }}>
                    <span>Flexible Remaining</span>
                    <strong
                      className={`tabular-num stealth-value ${
                        flexSummary.safeFlexibleRemainingSgd < 0 ? 'text-neg' : 'text-pos'
                      }`}
                    >
                      {formatCurrency(flexSummary.safeFlexibleRemainingSgd)}
                    </strong>
                  </div>
                </div>
              ) : (
                <div className="allocation-list">
                  {effectiveMonthlySummary.buckets.map((b) => {
                    const pctFill = Math.min(
                      100,
                      Math.max(
                        0,
                        b.budgetedSgd > 0
                          ? (b.actualSgd / b.budgetedSgd) * 100
                          : b.actualSgd > 0
                            ? 100
                            : 0,
                      ),
                    );
                    return (
                      <div key={b.bucket} className="allocation-row">
                        <div className="allocation-row-top">
                          <div className="allocation-title-wrap">
                            <span className="allocation-name">
                              {b.bucket} {b.targetPct}%
                            </span>
                            <span className="allocation-income-pct">
                              {b.actualPctOfIncome.toFixed(1)}% of income
                            </span>
                          </div>

                          <div className="allocation-amounts">
                            <strong className="tabular-num stealth-value">
                              {formatCurrency(b.actualSgd)}
                            </strong>
                            {' / '}
                            <span className="tabular-num stealth-value">
                              {formatCurrency(b.budgetedSgd)}
                            </span>
                          </div>
                        </div>

                        <div className="progress-track" aria-hidden="true">
                          <div
                            className={getProgressFillClass(b.status)}
                            style={{ width: `${pctFill}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          );
        }

        if (cardId === 'overview-categories') {
          return (
            <section
              key={cardId}
              className="tab-stack"
              aria-label="Category Caps"
            >
              <div className="section-header-row">
                <h2 className="section-heading">Category Caps</h2>
                <button
                  id="btn-add-category"
                  type="button"
                  className="btn btn-secondary btn-compact"
                  onClick={handleNewCategory}
                  aria-label="Create new budget category"
                >
                  <Plus size={15} aria-hidden="true" />
                  <span>New Category</span>
                </button>
              </div>

              <div className="tab-search-bar">
                <Search
                  size={16}
                  className="search-input-icon"
                  aria-hidden="true"
                />
                <input
                  id="input-overview-search"
                  type="search"
                  className="field-input"
                  value={categorySearch}
                  onChange={(e) => setCategorySearch(e.target.value)}
                  placeholder="Search categories or buckets..."
                  aria-label="Search overview budget categories"
                />
              </div>

              <div className="card category-list-card">
                {effectiveMonthlySummary.categories.length === 0 ? (
                  <div className="empty-state-box">
                    <span>No budget categories configured yet.</span>
                    <button
                      id="btn-empty-add-category"
                      type="button"
                      className="btn btn-primary btn-compact"
                      onClick={handleNewCategory}
                      aria-label="Add your first budget category"
                    >
                      <Plus size={15} aria-hidden="true" />
                      <span>Add First Category</span>
                    </button>
                  </div>
                ) : filteredCategories.length === 0 ? (
                  <div className="empty-state-box">
                    <span>No categories match &ldquo;{categorySearch}&rdquo;.</span>
                  </div>
                ) : (
                  <div className="category-groups-grid">
                    {BUCKET_ORDER.map((bucketName) => {
                      const items = filteredCategories.filter(
                        (c) => c.bucket === bucketName,
                      );
                      if (items.length === 0) return null;

                      return (
                        <div key={bucketName} className="category-group-col">
                          <div className="category-group-label">{bucketName}</div>
                          {items.map((cat) => {
                            const displayName = unsanitizeDisplay(cat.category);
                            const rollInfo = rolloverBalances[cat.id];
                            const effectiveLimit = rollInfo
                              ? rollInfo.effectiveLimitSgd
                              : cat.monthlyLimitSgd;
                            const effectiveRemaining = rollInfo
                              ? rollInfo.remainingWithRolloverSgd
                              : cat.remainingSgd;
                            const pctFill =
                              effectiveLimit > 0
                                ? Math.min(100, Math.max(0, (cat.spentSgd / effectiveLimit) * 100))
                                : Math.min(100, Math.max(0, cat.pctUsed));
                            const isOver = effectiveRemaining < 0;

                            return (
                              <button
                                key={cat.id}
                                id={`btn-edit-category-${cat.id}`}
                                type="button"
                                className="category-row-btn"
                                onClick={() => handleEditCategory(cat.id)}
                                aria-label={`Edit ${displayName} budget category`}
                              >
                                <div className="category-row-top">
                                  <div className="category-row-name-wrap">
                                    <span className="category-row-name">
                                      {displayName}
                                    </span>
                                    <span className={getBucketBadgeClass(cat.bucket)}>
                                      {cat.bucket}
                                    </span>
                                    {rollInfo ? (
                                      <span
                                        id={`rollover-pill-${cat.id}`}
                                        className="pill pill-neutral"
                                      >
                                        {rollInfo.carryInSgd > 0
                                          ? `+${formatCurrency(rollInfo.carryInSgd)} carry`
                                          : 'Rollover'}
                                      </span>
                                    ) : null}
                                  </div>

                                  <div className="category-row-nums">
                                    <span className="category-row-spent">
                                      <span className="tabular-num stealth-value">
                                        {formatCurrency(cat.spentSgd)}
                                      </span>
                                      <span className="category-row-limit">
                                        {' / '}
                                        <span className="tabular-num stealth-value">
                                          {formatCurrency(effectiveLimit)}
                                        </span>
                                      </span>
                                    </span>
                                    <span
                                      className={`category-row-remaining${
                                        isOver ? ' text-neg' : ''
                                      }`}
                                    >
                                      <span className="tabular-num stealth-value">
                                        {formatCurrency(Math.abs(effectiveRemaining))}
                                      </span>{' '}
                                      {isOver ? 'over' : 'left'}
                                    </span>
                                  </div>
                                </div>

                                <div className="progress-track" aria-hidden="true">
                                  <div
                                    className={getProgressFillClass(isOver ? 'over' : cat.status)}
                                    style={{ width: `${pctFill}%` }}
                                  />
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>
          );
        }

        return null;
      })
      )}

      {!onManageAccounts ? (
        <AccountsModal
          isOpen={accountsOpen}
          onClose={() => setAccountsOpen(false)}
        />
      ) : null}

      {!onOpenCategory ? (
        <CategoryModal
          isOpen={categoryModalOpen}
          initialCategory={editingCategory}
          onClose={() => {
            setCategoryModalOpen(false);
            setEditingCategory(null);
          }}
        />
      ) : null}

      {!onOpenQuickAdd ? (
        <>
          <QuickAddModal
            isOpen={quickAddOpen}
            onClose={() => setQuickAddOpen(false)}
            onOpenSplit={(prefill) => {
              setSplitPrefill(prefill ?? null);
              setSplitOpen(true);
            }}
          />
          <SplitTransactionModal
            isOpen={splitOpen}
            prefill={splitPrefill}
            onClose={() => {
              setSplitOpen(false);
              setSplitPrefill(null);
            }}
          />
        </>
      ) : null}
    </div>
  );
}

export default OverviewTab;
