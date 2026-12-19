import { useMemo, useState, type FormEvent } from 'react';
import {
  ArrowDownRight,
  Plus,
  ShieldCheck,
  Target,
  Trash2,
  TrendingDown,
} from 'lucide-react';
import { unsanitizeDisplay } from '../security/sanitize';
import {
  compareDebtStrategies,
  computeEmergencyFundRunway,
  computeGoalPacing,
  type DebtStrategy,
} from '../services/goalsAndDebt';
import { useFinance } from '../store/financeStore';
import type { GoalItem, GoalKind } from '../types/finance';
import { formatCurrency } from '../utils/calculations';

function goalKindLabel(kind: GoalKind): string {
  if (kind === 'sinking') return 'Sinking Fund';
  if (kind === 'debt') return 'Debt';
  return 'Savings';
}

export function GoalsDebtPanel() {
  const {
    data,
    addGoal,
    deleteGoal,
    contributeToGoal,
    spendFromGoal,
    pushToast,
  } = useFinance();

  const goals: GoalItem[] = useMemo(() => data.goals ?? [], [data.goals]);
  const savingsGoals = useMemo(
    () => goals.filter((g) => g.kind === 'savings' || g.kind === 'sinking'),
    [goals],
  );
  const debtGoals = useMemo(
    () => goals.filter((g) => g.kind === 'debt'),
    [goals],
  );

  const [showAddForm, setShowAddForm] = useState(false);
  const [nameInput, setNameInput] = useState('');
  const [kindInput, setKindInput] = useState<GoalKind>('savings');
  const [targetInput, setTargetInput] = useState('');
  const [currentInput, setCurrentInput] = useState('0');
  const [monthlyInput, setMonthlyInput] = useState('');
  const [targetDateInput, setTargetDateInput] = useState('');
  const [aprInput, setAprInput] = useState('');
  const [minPayInput, setMinPayInput] = useState('');
  const [drawdownAmounts, setDrawdownAmounts] = useState<Record<string, string>>({});
  const [debtStrategy, setDebtStrategy] = useState<DebtStrategy>('avalanche');
  const [extraDebtPay, setExtraDebtPay] = useState('200');

  const runway = useMemo(
    () =>
      computeEmergencyFundRunway({
        accounts: data.accounts,
        budgets: data.budgets,
        transactions: data.transactions,
        recurring: data.recurring,
        targetMonths: 6,
      }),
    [data.accounts, data.budgets, data.transactions, data.recurring],
  );

  const extraNum = Math.max(0, Number(extraDebtPay) || 0);
  const debtComparison = useMemo(
    () => compareDebtStrategies(debtGoals, extraNum),
    [debtGoals, extraNum],
  );
  const activeSim =
    debtStrategy === 'avalanche'
      ? debtComparison.avalanche
      : debtComparison.snowball;

  const handleAddGoalSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const cleanName = nameInput.trim();
    const targetVal = Number(targetInput);
    const currentVal = Number(currentInput) || 0;
    const monthlyVal = Number(monthlyInput) || 0;
    if (!cleanName || !Number.isFinite(targetVal) || targetVal <= 0) {
      pushToast('error', 'Enter a goal name and positive SGD target amount.');
      return;
    }

    const payload: Omit<GoalItem, 'id'> = {
      name: cleanName,
      kind: kindInput,
      targetSgd: Number(targetVal.toFixed(2)),
      currentSgd: Number(Math.max(0, currentVal).toFixed(2)),
      monthlyContributionSgd: Number(Math.max(0, monthlyVal).toFixed(2)),
      ...(targetDateInput ? { targetDate: targetDateInput } : {}),
      ...(kindInput === 'debt' && aprInput !== ''
        ? { aprPct: Math.max(0, Number(aprInput) || 0) }
        : {}),
      ...(kindInput === 'debt' && minPayInput !== ''
        ? { minPaymentSgd: Math.max(0, Number(minPayInput) || 0) }
        : {}),
    };
    addGoal(payload);
    setNameInput('');
    setTargetInput('');
    setCurrentInput('0');
    setMonthlyInput('');
    setTargetDateInput('');
    setAprInput('');
    setMinPayInput('');
    setShowAddForm(false);
    pushToast('success', `Added goal "${cleanName}".`);
  };

  const runwayPillClass =
    runway.status === 'funded'
      ? 'pill pill-pos'
      : runway.status === 'building'
        ? 'pill pill-sky'
        : 'pill pill-warn';

  const runwayFillPct = Math.min(
    100,
    Math.max(0, (runway.monthsCovered / runway.targetMonths) * 100),
  );

  return (
    <div id="goals-debt-panel" className="tab-stack">
      {/* Emergency Fund Runway */}
      <section
        id="card-emergency-runway"
        className="card goal-section-card"
        aria-label="Emergency Fund Runway"
      >
        <div className="cashflow-header">
          <h2 className="section-heading" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <ShieldCheck size={16} className="text-pos" aria-hidden="true" />
            <span>Emergency Fund Runway</span>
          </h2>
          <span className={runwayPillClass}>
            {runway.monthsCovered.toFixed(1)} / {runway.targetMonths} mo
          </span>
        </div>

        <div className="cashflow-grid">
          <div className="cashflow-cell">
            <span className="cashflow-cell-label">Liquid Cash</span>
            <span className="tabular-num stealth-value cashflow-cell-value text-pos">
              {formatCurrency(runway.liquidCashSgd)}
            </span>
          </div>
          <div className="cashflow-cell">
            <span className="cashflow-cell-label">Essential / mo</span>
            <span className="tabular-num stealth-value cashflow-cell-value">
              {formatCurrency(runway.monthlyEssentialBurnSgd)}
            </span>
          </div>
          <div className="cashflow-cell">
            <span className="cashflow-cell-label">
              {runway.shortfallSgd > 0 ? 'Shortfall' : 'Surplus'}
            </span>
            <span
              className={`tabular-num stealth-value cashflow-cell-value ${
                runway.shortfallSgd > 0 ? 'text-warn' : 'text-pos'
              }`}
            >
              {runway.shortfallSgd > 0
                ? formatCurrency(runway.shortfallSgd)
                : formatCurrency(Math.max(0, runway.liquidCashSgd - runway.targetSgd))}
            </span>
          </div>
        </div>

        <div className="progress-track" aria-hidden="true">
          <div
            className={`progress-fill ${
              runway.status === 'funded'
                ? 'progress-fill-ok'
                : runway.status === 'building'
                  ? 'progress-fill-ok'
                  : 'progress-fill-warn'
            }`}
            style={{ width: `${runwayFillPct}%` }}
          />
        </div>
        <p className="field-hint" style={{ margin: 0 }}>
          {runway.burnSource === 'transactions'
            ? 'Based on average monthly Needs spend across completed prior months.'
            : 'Estimated from Needs budgets and recurring essential bills.'}
        </p>
      </section>

      {/* Savings Goals & Sinking Funds */}
      <section
        id="card-savings-goals"
        className="card goal-section-card"
        aria-label="Savings Goals and Sinking Funds"
      >
        <div className="cashflow-header">
          <h2 className="section-heading" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Target size={16} className="text-sky" aria-hidden="true" />
            <span>Goals &amp; Sinking Funds</span>
          </h2>
          <button
            id="btn-add-goal"
            type="button"
            className="btn btn-secondary btn-compact"
            onClick={() => setShowAddForm((prev) => !prev)}
          >
            <Plus size={14} aria-hidden="true" />
            <span>{showAddForm ? 'Cancel' : 'Add Goal'}</span>
          </button>
        </div>

        {showAddForm ? (
          <form
            id="form-add-goal"
            className="card-elevated form-stack"
            onSubmit={handleAddGoalSubmit}
          >
            <div className="form-row-2">
              <div className="field-group">
                <label className="field-label" htmlFor="input-goal-name">
                  Goal Name
                </label>
                <input
                  id="input-goal-name"
                  className="field-input"
                  type="text"
                  placeholder="e.g., Tokyo Trip or Car Loan"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                />
              </div>
              <div className="field-group">
                <label className="field-label" htmlFor="select-goal-kind">
                  Type
                </label>
                <select
                  id="select-goal-kind"
                  className="field-select"
                  value={kindInput}
                  onChange={(e) => setKindInput(e.target.value as GoalKind)}
                >
                  <option value="savings">Savings Goal</option>
                  <option value="sinking">Sinking Fund</option>
                  <option value="debt">Debt Balance</option>
                </select>
              </div>
            </div>

            <div className="form-row-2">
              <div className="field-group">
                <label className="field-label" htmlFor="input-goal-target">
                  {kindInput === 'debt' ? 'Original Balance (SGD)' : 'Target (SGD)'}
                </label>
                <input
                  id="input-goal-target"
                  className="field-input tabular-num"
                  type="number"
                  step="0.01"
                  min="1"
                  value={targetInput}
                  onChange={(e) => setTargetInput(e.target.value)}
                  placeholder="4000"
                />
              </div>
              <div className="field-group">
                <label className="field-label" htmlFor="input-goal-current">
                  {kindInput === 'debt' ? 'Current Owed (SGD)' : 'Saved So Far (SGD)'}
                </label>
                <input
                  id="input-goal-current"
                  className="field-input tabular-num"
                  type="number"
                  step="0.01"
                  min="0"
                  value={currentInput}
                  onChange={(e) => setCurrentInput(e.target.value)}
                />
              </div>
            </div>

            <div className="form-row-2">
              <div className="field-group">
                <label className="field-label" htmlFor="input-goal-monthly">
                  Monthly Plan (SGD)
                </label>
                <input
                  id="input-goal-monthly"
                  className="field-input tabular-num"
                  type="number"
                  step="0.01"
                  min="0"
                  value={monthlyInput}
                  onChange={(e) => setMonthlyInput(e.target.value)}
                  placeholder="350"
                />
              </div>
              {kindInput === 'debt' ? (
                <div className="field-group">
                  <label className="field-label" htmlFor="input-goal-apr">
                    APR (%)
                  </label>
                  <input
                    id="input-goal-apr"
                    className="field-input tabular-num"
                    type="number"
                    step="0.1"
                    min="0"
                    value={aprInput}
                    onChange={(e) => setAprInput(e.target.value)}
                    placeholder="4.5"
                  />
                </div>
              ) : (
                <div className="field-group">
                  <label className="field-label" htmlFor="input-goal-date">
                    Target Date
                  </label>
                  <input
                    id="input-goal-date"
                    className="field-input"
                    type="date"
                    value={targetDateInput}
                    onChange={(e) => setTargetDateInput(e.target.value)}
                  />
                </div>
              )}
            </div>

            {kindInput === 'debt' ? (
              <div className="field-group">
                <label className="field-label" htmlFor="input-goal-minpay">
                  Min Monthly Payment (SGD)
                </label>
                <input
                  id="input-goal-minpay"
                  className="field-input tabular-num"
                  type="number"
                  step="0.01"
                  min="0"
                  value={minPayInput}
                  onChange={(e) => setMinPayInput(e.target.value)}
                  placeholder="200"
                />
              </div>
            ) : null}

            <button id="btn-save-new-goal" type="submit" className="btn btn-primary btn-full">
              Save Goal
            </button>
          </form>
        ) : null}

        {savingsGoals.length === 0 ? (
          <p className="field-hint" style={{ margin: 0 }}>
            No savings goals or sinking funds yet. Add one above to track pacing.
          </p>
        ) : (
          <div className="goal-card-list">
            {savingsGoals.map((goal) => {
              const pacing = computeGoalPacing(goal);
              const drawVal = drawdownAmounts[goal.id] ?? '100';
              return (
                <div key={goal.id} id={`goal-row-${goal.id}`} className="goal-row-card">
                  <div className="goal-row-head">
                    <div>
                      <strong>{unsanitizeDisplay(goal.name)}</strong>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                        <span className="pill pill-neutral">{goalKindLabel(goal.kind)}</span>
                        <span className={pacing.onTrack ? 'pill pill-pos' : 'pill pill-warn'}>
                          {pacing.remainingSgd <= 0
                            ? 'Funded'
                            : pacing.onTrack
                              ? 'On Track'
                              : 'Behind'}
                        </span>
                      </div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div className="tabular-num stealth-value" style={{ fontWeight: 700 }}>
                        {formatCurrency(goal.currentSgd)} / {formatCurrency(goal.targetSgd)}
                      </div>
                      <div className="field-hint" style={{ margin: 0 }}>
                        {pacing.monthsToTarget === null
                          ? 'Set monthly plan'
                          : pacing.monthsToTarget === 0
                            ? 'Target met'
                            : `${pacing.monthsToTarget} mo left`}
                      </div>
                    </div>
                  </div>

                  <div className="progress-track" aria-hidden="true">
                    <div
                      className="progress-fill progress-fill-ok"
                      style={{ width: `${pacing.progressPct}%` }}
                    />
                  </div>

                  <div className="goal-actions-row">
                    <button
                      id={`btn-goal-contribute-${goal.id}`}
                      type="button"
                      className="btn btn-secondary btn-compact"
                      onClick={() => contributeToGoal(goal.id, Math.max(50, goal.monthlyContributionSgd || 100))}
                    >
                      +{formatCurrency(Math.max(50, goal.monthlyContributionSgd || 100))}
                    </button>
                    {goal.kind === 'sinking' && goal.currentSgd > 0 ? (
                      <>
                        <input
                          id={`input-goal-drawdown-${goal.id}`}
                          type="number"
                          min="1"
                          step="1"
                          aria-label={`Drawdown amount for ${goal.name}`}
                          className="field-input tabular-num"
                          style={{ width: 82, minHeight: 34, padding: '4px 8px' }}
                          value={drawVal}
                          onChange={(e) =>
                            setDrawdownAmounts((prev) => ({
                              ...prev,
                              [goal.id]: e.target.value,
                            }))
                          }
                        />
                        <button
                          id={`btn-goal-drawdown-${goal.id}`}
                          type="button"
                          className="btn btn-secondary btn-compact"
                          onClick={() => {
                            const amt = Math.min(goal.currentSgd, Math.max(0, Number(drawVal) || 0));
                            if (amt <= 0) return;
                            spendFromGoal(goal.id, amt, `Sinking fund drawdown: ${goal.name}`);
                          }}
                        >
                          <ArrowDownRight size={14} aria-hidden="true" />
                          <span>Spend</span>
                        </button>
                      </>
                    ) : null}
                    <button
                      id={`btn-goal-delete-${goal.id}`}
                      type="button"
                      className="icon-btn text-neg"
                      aria-label={`Delete goal ${goal.name}`}
                      onClick={() => deleteGoal(goal.id)}
                      style={{ marginLeft: 'auto' }}
                    >
                      <Trash2 size={15} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Debt Snowball vs Avalanche Simulator */}
      <section
        id="card-debt-simulator"
        className="card goal-section-card"
        aria-label="Debt Payoff Simulator"
      >
        <div className="cashflow-header">
          <h2 className="section-heading" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <TrendingDown size={16} className="text-neg" aria-hidden="true" />
            <span>Debt Payoff Simulator</span>
          </h2>
          <div className="budget-mode-toggle" role="group" aria-label="Debt payoff strategy">
            <button
              id="btn-debt-snowball"
              type="button"
              className={`budget-mode-btn${debtStrategy === 'snowball' ? ' is-active' : ''}`}
              onClick={() => setDebtStrategy('snowball')}
            >
              Snowball
            </button>
            <button
              id="btn-debt-avalanche"
              type="button"
              className={`budget-mode-btn${debtStrategy === 'avalanche' ? ' is-active' : ''}`}
              onClick={() => setDebtStrategy('avalanche')}
            >
              Avalanche
            </button>
          </div>
        </div>

        <div className="field-group">
          <label className="field-label" htmlFor="input-debt-extra">
            Extra Monthly Payment (SGD)
          </label>
          <input
            id="input-debt-extra"
            className="field-input tabular-num"
            type="number"
            min="0"
            step="50"
            value={extraDebtPay}
            onChange={(e) => setExtraDebtPay(e.target.value)}
          />
        </div>

        {debtGoals.length === 0 ? (
          <p className="field-hint" style={{ margin: 0 }}>
            No active debts tracked. Add a &ldquo;Debt Balance&rdquo; goal above to simulate Snowball vs Avalanche payoff.
          </p>
        ) : (
          <>
            <div className="cashflow-grid">
              <div className="cashflow-cell">
                <span className="cashflow-cell-label">Payoff Time</span>
                <span className="tabular-num cashflow-cell-value">
                  {activeSim.unpayable ? '600+ mo' : `${activeSim.totalMonths} mo`}
                </span>
              </div>
              <div className="cashflow-cell">
                <span className="cashflow-cell-label">Total Interest</span>
                <span className="tabular-num stealth-value cashflow-cell-value text-neg">
                  {formatCurrency(activeSim.totalInterestSgd)}
                </span>
              </div>
              <div className="cashflow-cell">
                <span className="cashflow-cell-label">Avalanche Saves</span>
                <span className="tabular-num stealth-value cashflow-cell-value text-pos">
                  {formatCurrency(Math.max(0, debtComparison.interestSavedByAvalancheSgd))}
                </span>
              </div>
            </div>

            <div className="debt-table-wrap">
              <table className="debt-table">
                <thead>
                  <tr>
                    <th>Debt</th>
                    <th className="num">Balance</th>
                    <th className="num">APR</th>
                    <th className="num">Min/mo</th>
                    <th className="num" />
                  </tr>
                </thead>
                <tbody>
                  {debtGoals.map((d) => (
                    <tr key={d.id}>
                      <td>{unsanitizeDisplay(d.name)}</td>
                      <td className="num stealth-value">{formatCurrency(d.currentSgd)}</td>
                      <td className="num">{(d.aprPct ?? 0).toFixed(1)}%</td>
                      <td className="num stealth-value">{formatCurrency(d.minPaymentSgd ?? d.monthlyContributionSgd)}</td>
                      <td className="num">
                        <button
                          id={`btn-goal-delete-${d.id}`}
                          type="button"
                          className="icon-btn text-neg"
                          aria-label={`Delete debt ${d.name}`}
                          onClick={() => deleteGoal(d.id)}
                        >
                          <Trash2 size={14} aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

export default GoalsDebtPanel;
