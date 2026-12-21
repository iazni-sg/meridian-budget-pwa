import { useMemo, useState } from 'react';
import { Plus, Wand2 } from 'lucide-react';
import { unsanitizeDisplay } from '../security/sanitize';
import {
  computeFlexBudgetSummary,
  computeRolloverBalances,
} from '../services/budgetModes';
import { detectCategoryDrift } from '../services/categoryTaxonomy';
import { useFinance } from '../store/financeStore';
import type { BudgetCategory } from '../types/finance';
import { formatCurrency, formatMonthLabel } from '../utils/calculations';
import { CategoryIconBadge } from './CategoryIconBadge';
import { CategoryModal } from './CategoryModal';
import { CategoryRemapModal } from './CategoryRemapModal';
import { GoalsDebtPanel } from './GoalsDebtPanel';
import { RecurringTab } from './RecurringTab';
import '../styles/revamp.css';

type BudgetsSubTab = 'budgets' | 'goals' | 'recurring';

export function BudgetsGoalsTab() {
  const {
    data,
    activeMonth,
    budgetMode,
    setBudgetMode,
    categoryStyles,
    monthlySummary,
  } = useFinance();

  const [subTab, setSubTab] = useState<BudgetsSubTab>('budgets');
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [remapModalOpen, setRemapModalOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<BudgetCategory | null>(null);

  const driftReport = useMemo(() => detectCategoryDrift(data), [data]);

  const rolloverMap = useMemo(
    () => computeRolloverBalances(data.budgets, data.transactions, activeMonth),
    [data.budgets, data.transactions, activeMonth],
  );

  const flexSummary = useMemo(
    () =>
      computeFlexBudgetSummary({
        yearMonth: activeMonth,
        monthlySummary,
        budgets: data.budgets,
        transactions: data.transactions,
        recurring: data.recurring,
      }),
    [activeMonth, monthlySummary, data.budgets, data.transactions, data.recurring],
  );

  const allocationRows = useMemo(() => {
    if (budgetMode === 'flex') {
      return [
        { key: 'fixed', label: 'Fixed Bills', actual: flexSummary.groups.fixed.actualSgd, limit: flexSummary.groups.fixed.budgetedSgd },
        { key: 'non_monthly', label: 'Non-Monthly', actual: flexSummary.groups.non_monthly.actualSgd, limit: flexSummary.groups.non_monthly.budgetedSgd },
        { key: 'flexible', label: 'Flexible', actual: flexSummary.groups.flexible.actualSgd, limit: flexSummary.groups.flexible.budgetedSgd },
        { key: 'savings', label: 'Savings', actual: flexSummary.groups.savings.actualSgd, limit: flexSummary.groups.savings.budgetedSgd },
      ];
    }
    return monthlySummary.buckets.map((b) => ({
      key: b.bucket,
      label: b.bucket,
      actual: b.actualSgd,
      limit: b.budgetedSgd,
    }));
  }, [budgetMode, flexSummary, monthlySummary.buckets]);

  const spentByCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of monthlySummary.categories) {
      map.set(c.category.trim().toLowerCase(), c.spentSgd);
    }
    return map;
  }, [monthlySummary]);

  return (
    <div className="tab-stack">
      <div className="revamp-subtabs" role="tablist" aria-label="Budgets, goals, and recurring sections">
        <button
          id="btn-budgets-subtab-budgets"
          type="button"
          role="tab"
          aria-selected={subTab === 'budgets'}
          className={`revamp-subtab-btn${subTab === 'budgets' ? ' is-active' : ''}`}
          onClick={() => setSubTab('budgets')}
        >
          Budgets
        </button>
        <button
          id="btn-budgets-subtab-goals"
          type="button"
          role="tab"
          aria-selected={subTab === 'goals'}
          className={`revamp-subtab-btn${subTab === 'goals' ? ' is-active' : ''}`}
          onClick={() => setSubTab('goals')}
        >
          Goals &amp; Debt
        </button>
        <button
          id="btn-budgets-subtab-recurring"
          type="button"
          role="tab"
          aria-selected={subTab === 'recurring'}
          className={`revamp-subtab-btn${subTab === 'recurring' ? ' is-active' : ''}`}
          onClick={() => setSubTab('recurring')}
        >
          Recurring
        </button>
      </div>

      {subTab === 'budgets' ? (
        <>
          <section className="card yf-hero-card">
            <div className="ov-card-head">
              <div>
                <div className="ov-card-title">Budget Allocation</div>
                <div className="ov-card-sub">{formatMonthLabel(activeMonth)}</div>
              </div>
              <div className="revamp-subtabs" style={{ width: 150, padding: 3 }}>
                <button
                  type="button"
                  className={`revamp-subtab-btn${budgetMode === '50-30-20' ? ' is-active' : ''}`}
                  style={{ minHeight: 28, fontSize: '0.7rem' }}
                  onClick={() => setBudgetMode('50-30-20')}
                >
                  50/30/20
                </button>
                <button
                  type="button"
                  className={`revamp-subtab-btn${budgetMode === 'flex' ? ' is-active' : ''}`}
                  style={{ minHeight: 28, fontSize: '0.7rem' }}
                  onClick={() => setBudgetMode('flex')}
                >
                  Flex
                </button>
              </div>
            </div>

            {allocationRows.map((grp) => {
              const denom = Math.max(1, grp.limit);
              const pct = Math.min(100, Math.round((grp.actual / denom) * 100));
              const isOver = grp.limit > 0 && grp.actual > grp.limit;
              return (
                <div key={grp.key} style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <div className="budget-cat-top">
                    <span>{grp.label}</span>
                    <span className={`tabular-num stealth-value ${isOver ? 'text-neg' : 'text-muted'}`}>
                      {formatCurrency(grp.actual, 'SGD')} / {formatCurrency(grp.limit, 'SGD')}
                    </span>
                  </div>
                  <div className="budget-cat-track">
                    <div
                      className="budget-cat-fill"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: isOver ? 'var(--accent-coral)' : 'var(--accent-emerald)',
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </section>

          <section className="card wallet-group-card">
            <div className="ov-card-head">
              <span className="ov-card-title">Category Caps</span>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <button
                  id="btn-remap-categories"
                  type="button"
                  className="btn btn-secondary btn-compact"
                  onClick={() => setRemapModalOpen(true)}
                >
                  <Wand2 size={14} aria-hidden="true" />
                  <span>Clean / Map</span>
                  {driftReport.totalIssueCount > 0 ? (
                    <span className="pill pill-warn tabular-num" style={{ padding: '1px 6px', fontSize: '0.68rem' }}>
                      {driftReport.totalIssueCount}
                    </span>
                  ) : null}
                </button>
                <button
                  id="btn-add-category"
                  type="button"
                  className="btn btn-primary btn-compact"
                  onClick={() => {
                    setEditingCat(null);
                    setCatModalOpen(true);
                  }}
                >
                  <Plus size={14} aria-hidden="true" /> Category
                </button>
              </div>
            </div>

            {data.budgets.map((b) => {
              const actual = spentByCategory.get(b.category.trim().toLowerCase()) ?? 0;
              const info = rolloverMap[b.id];
              const effectiveLimit = info ? info.effectiveLimitSgd : b.monthlyLimitSgd;
              const pct = effectiveLimit > 0 ? Math.min(100, Math.round((actual / effectiveLimit) * 100)) : 0;
              const isOver = effectiveLimit > 0 && actual > effectiveLimit;
              return (
                <button
                  key={b.id}
                  type="button"
                  className="budget-cat-row"
                  onClick={() => {
                    setEditingCat(b);
                    setCatModalOpen(true);
                  }}
                >
                  <CategoryIconBadge
                    category={b.category}
                    customStyles={categoryStyles}
                    size={36}
                  />
                  <div className="budget-cat-body">
                    <div className="budget-cat-top">
                      <span>
                        {unsanitizeDisplay(b.category)}
                        {b.rollover ? (
                          <span className="pill pill-sky pill-xs" style={{ marginLeft: 6 }}>
                            Rollover
                          </span>
                        ) : null}
                      </span>
                      <span className={`tabular-num stealth-value ${isOver ? 'text-neg' : 'text-muted'}`}>
                        {formatCurrency(actual, 'SGD')} / {formatCurrency(effectiveLimit, 'SGD')}
                      </span>
                    </div>
                    <div className="budget-cat-track">
                      <div
                        className="budget-cat-fill"
                        style={{
                          width: `${pct}%`,
                          backgroundColor: isOver ? 'var(--accent-coral)' : 'var(--accent-emerald)',
                        }}
                      />
                    </div>
                  </div>
                </button>
              );
            })}
          </section>
        </>
      ) : null}

      {subTab === 'goals' ? <GoalsDebtPanel /> : null}
      {subTab === 'recurring' ? <RecurringTab /> : null}

      <CategoryModal
        isOpen={catModalOpen}
        initialCategory={editingCat}
        onClose={() => {
          setCatModalOpen(false);
          setEditingCat(null);
        }}
      />

      <CategoryRemapModal
        isOpen={remapModalOpen}
        onClose={() => setRemapModalOpen(false)}
      />
    </div>
  );
}

export default BudgetsGoalsTab;
