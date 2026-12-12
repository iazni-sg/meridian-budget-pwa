import { useState } from 'react';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { unsanitizeDisplay } from '../security/sanitize';
import { useFinance } from '../store/financeStore';
import type { BudgetBucket, BudgetCategory } from '../types/finance';
import { formatCurrency, formatMonthLabel } from '../utils/calculations';
import AccountsModal from './AccountsModal';
import CategoryModal from './CategoryModal';
import NetWorthCard from './NetWorthCard';
import QuickAddModal, { type SplitPrefillData } from './QuickAddModal';
import SplitTransactionModal from './SplitTransactionModal';
import '../styles/budget.css';

export interface OverviewTabProps {
  onOpenQuickAdd?: () => void;
  onOpenCategory?: (category?: BudgetCategory | null) => void;
  onManageAccounts?: () => void;
}

const BUCKET_ORDER: ReadonlyArray<BudgetBucket> = ['Needs', 'Wants', 'Savings'];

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

export function OverviewTab({
  onOpenQuickAdd,
  onOpenCategory,
  onManageAccounts,
}: OverviewTabProps) {
  const { data, activeMonth, monthlySummary, shiftActiveMonth } = useFinance();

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

  const savingsRateClass =
    monthlySummary.savingsRatePct >= 20
      ? 'pill pill-pos'
      : monthlySummary.savingsRatePct > 0
        ? 'pill pill-sky'
        : 'pill pill-neutral';

  return (
    <div className="tab-stack">
      <div className="tab-header-row">
        <h1 className="page-title">Budget Overview</h1>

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

      <div className="overview-hero-grid">
        <NetWorthCard onManageAccounts={handleManageAccounts} />

        <section className="card cashflow-card" aria-label="Monthly Cashflow Summary">
          <div className="cashflow-header">
            <h2 className="section-heading">Monthly Cashflow</h2>
            <span className={savingsRateClass}>
              Savings Rate {monthlySummary.savingsRatePct.toFixed(1)}%
            </span>
          </div>

          <div className="cashflow-grid">
            <div className="cashflow-cell">
              <span className="cashflow-cell-label">Income</span>
              <span className="tabular-num stealth-value cashflow-cell-value text-pos">
                {formatCurrency(monthlySummary.totalIncomeSgd)}
              </span>
            </div>

            <div className="cashflow-cell">
              <span className="cashflow-cell-label">Spent</span>
              <span className="tabular-num stealth-value cashflow-cell-value text-neg">
                {formatCurrency(monthlySummary.totalExpensesSgd)}
              </span>
            </div>

            <div className="cashflow-cell">
              <span className="cashflow-cell-label">Saved</span>
              <span className="tabular-num stealth-value cashflow-cell-value text-sky">
                {formatCurrency(monthlySummary.totalSavingsSgd)}
              </span>
            </div>
          </div>

          <div className="cashflow-footer">
            <span>Unallocated Cashflow</span>
            <span
              className={`tabular-num stealth-value ${
                monthlySummary.netCashflowSgd < 0 ? 'text-neg' : 'text-pos'
              }`}
            >
              {formatCurrency(monthlySummary.netCashflowSgd, 'SGD', { signed: true })}
            </span>
          </div>
        </section>
      </div>

      <section className="card allocation-card" aria-label="50 30 20 Allocation">
        <div className="cashflow-header">
          <h2 className="section-heading">50 / 30 / 20 Allocation</h2>
          <span className="networth-subcaption">Target % of income</span>
        </div>

        <div className="allocation-list">
          {monthlySummary.buckets.map((b) => {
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
      </section>

      <section className="tab-stack" aria-label="Category Caps">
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

        <div className="card category-list-card">
          {monthlySummary.categories.length === 0 ? (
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
          ) : (
            <div className="category-groups-grid">
            {BUCKET_ORDER.map((bucketName) => {
              const items = monthlySummary.categories.filter(
                (c) => c.bucket === bucketName,
              );
              if (items.length === 0) return null;

              return (
                <div key={bucketName} className="category-group-col">
                  <div className="category-group-label">{bucketName}</div>
                  {items.map((cat) => {
                    const displayName = unsanitizeDisplay(cat.category);
                    const pctFill = Math.min(100, Math.max(0, cat.pctUsed));
                    const isOver = cat.remainingSgd < 0;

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
                          </div>

                          <div className="category-row-nums">
                            <span className="category-row-spent">
                              <span className="tabular-num stealth-value">
                                {formatCurrency(cat.spentSgd)}
                              </span>
                              <span className="category-row-limit">
                                {' / '}
                                <span className="tabular-num stealth-value">
                                  {formatCurrency(cat.monthlyLimitSgd)}
                                </span>
                              </span>
                            </span>
                            <span
                              className={`category-row-remaining${
                                isOver ? ' text-neg' : ''
                              }`}
                            >
                              <span className="tabular-num stealth-value">
                                {formatCurrency(Math.abs(cat.remainingSgd))}
                              </span>{' '}
                              {isOver ? 'over' : 'left'}
                            </span>
                          </div>
                        </div>

                        <div className="progress-track" aria-hidden="true">
                          <div
                            className={getProgressFillClass(cat.status)}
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

      <button
        id="fab-quick-add"
        type="button"
        className="fab-quick-add"
        onClick={handleQuickAdd}
        aria-label="Quick add transaction"
        title="Quick add transaction"
      >
        <Plus size={24} aria-hidden="true" />
      </button>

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
