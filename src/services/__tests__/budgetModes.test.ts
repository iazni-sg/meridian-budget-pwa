import { describe, expect, it } from 'vitest';
import type { AccountItem, BudgetCategory, RecurringItem, Transaction } from '../../types/finance';
import { computeMonthlySummary } from '../../utils/calculations';
import {
  computeAgeOfMoney,
  computeFlexBudgetSummary,
  computeRolloverBalances,
  computeSpendingPaceSeries,
  inferFlexGroup,
} from '../budgetModes';

describe('budgetModes (Track F3)', () => {
  const budgets: BudgetCategory[] = [
    { id: 'b-rent', category: 'HDB / Rent', bucket: 'Needs', monthlyLimitSgd: 1800 },
    { id: 'b-trip', category: 'Holiday Trips', bucket: 'Wants', monthlyLimitSgd: 350, rollover: true, flexGroup: 'non_monthly' },
    { id: 'b-food', category: 'Hawker & Dining', bucket: 'Wants', monthlyLimitSgd: 400 },
    { id: 'b-save', category: 'ETF Investing', bucket: 'Savings', monthlyLimitSgd: 1000 },
  ];

  const recurring: RecurringItem[] = [
    { id: 'r-rent', name: 'Rent', category: 'HDB / Rent', amountSgd: 1800, frequency: 'Monthly', nextDueDate: '2027-01-01', active: true, type: 'Expense' },
  ];

  it('infers Flex groups explicitly and from rollover / recurring / bucket heuristics', () => {
    expect(inferFlexGroup(budgets[1], recurring)).toBe('non_monthly');
    expect(inferFlexGroup(budgets[0], recurring)).toBe('fixed');
    expect(inferFlexGroup(budgets[2], recurring)).toBe('flexible');
    expect(
      inferFlexGroup({ id: 'b-x', category: 'Misc', bucket: 'Wants', monthlyLimitSgd: 100, rollover: true }, []),
    ).toBe('non_monthly');
  });

  it('computes rollover carry-in balances clamped at >= 0 across prior months', () => {
    const txns: Transaction[] = [
      // October: Holiday Trips spent 150 of 350 -> +200 carry
      { id: 't1', date: '2026-10-10', type: 'Expense', category: 'Holiday Trips', amountSgd: 150, note: 'Bus' },
      // November: Holiday Trips spent 250 of 350 -> +100 carry
      { id: 't2', date: '2026-11-10', type: 'Expense', category: 'Holiday Trips', amountSgd: 250, note: 'Hotel' },
      // December: Holiday Trips spent 400 -> remaining with rollover (350+300)-400 = 250
      { id: 't3', date: '2026-12-08', type: 'Expense', category: 'Holiday Trips', amountSgd: 400, note: 'Flight' },
      // Non-rollover category never carries in
      { id: 't4', date: '2026-11-10', type: 'Expense', category: 'Hawker & Dining', amountSgd: 100, note: 'Food' },
      // Excluded drawdown does not eat rollover balance
      { id: 't5', date: '2026-11-15', type: 'Expense', category: 'Holiday Trips', amountSgd: 500, note: 'Goal drawdown', entryStatus: 'Excluded' },
    ];
    const roll = computeRolloverBalances(budgets, txns, '2026-12', 2);
    expect(roll['b-trip'].carryInSgd).toBe(300);
    expect(roll['b-trip'].effectiveLimitSgd).toBe(650);
    expect(roll['b-trip'].remainingWithRolloverSgd).toBe(250);
    expect(roll['b-food']).toBeUndefined();

    // Even with a 6-month lookback, nothing before Oct 2026 (earliest txn) carries in
    const rollWide = computeRolloverBalances(budgets, txns, '2026-12', 6);
    expect(rollWide['b-trip'].carryInSgd).toBe(300);

    // No transactions prior to target month => 0 carry-in
    const rollEmpty = computeRolloverBalances(budgets, [], '2026-12', 6);
    expect(rollEmpty['b-trip'].carryInSgd).toBe(0);
  });

  it('computes Flex Mode summary with Fixed, Non-Monthly, Flexible and Savings buckets', () => {
    const txns: Transaction[] = [
      { id: 't-inc', date: '2026-12-01', type: 'Income', category: 'Salary', amountSgd: 5000, note: 'Pay' },
      { id: 't-rent', date: '2026-12-01', type: 'Expense', category: 'HDB / Rent', amountSgd: 1800, note: 'Rent' },
      { id: 't-trip', date: '2026-12-05', type: 'Expense', category: 'Holiday Trips', amountSgd: 150, note: 'Deposit' },
      { id: 't-food', date: '2026-12-06', type: 'Expense', category: 'Hawker & Dining', amountSgd: 120, note: 'Meals' },
      { id: 't-save', date: '2026-12-02', type: 'Savings', category: 'ETF Investing', amountSgd: 1000, note: 'DCA' },
    ];
    const monthlySummary = computeMonthlySummary(txns, budgets, '2026-12');
    const flex = computeFlexBudgetSummary({
      yearMonth: '2026-12',
      monthlySummary,
      budgets,
      transactions: txns,
      recurring,
    });
    expect(flex.groups.fixed.actualSgd).toBe(1800);
    expect(flex.groups.non_monthly.actualSgd).toBe(150);
    expect(flex.groups.flexible.actualSgd).toBe(120);
    expect(flex.groups.savings.actualSgd).toBe(1000);
    expect(flex.safeFlexibleRemainingSgd).toBe(280);
  });

  it('computes FIFO Age of Money in days and handles insufficient history', () => {
    const accounts: AccountItem[] = [
      { id: 'a1', name: 'DBS', kind: 'Cash', balanceSgd: 3000, institution: 'DBS', updatedAt: '2026-12-19' },
    ];
    const txns: Transaction[] = [
      { id: 'i1', date: '2026-10-01', type: 'Income', category: 'Salary', amountSgd: 2000, note: 'Oct' },
      { id: 'e1', date: '2026-10-31', type: 'Expense', category: 'HDB / Rent', amountSgd: 2000, note: 'Oct spend' }, // 30 days old
      { id: 'i2', date: '2026-11-01', type: 'Income', category: 'Salary', amountSgd: 3000, note: 'Nov' },
      { id: 'e2', date: '2026-12-11', type: 'Expense', category: 'Groceries', amountSgd: 1000, note: 'Dec spend' }, // 40 days old
      { id: 'tr', date: '2026-12-12', type: 'Expense', category: 'Transfer', amountSgd: 500, note: 'Move', entryStatus: 'Transfer' },
    ];
    const aom = computeAgeOfMoney(txns, accounts, '2026-12-19');
    expect(aom.hasEnoughHistory).toBe(true);
    expect(aom.days).toBeGreaterThanOrEqual(30);
    expect(aom.days).toBeLessThanOrEqual(45);

    const empty = computeAgeOfMoney([], accounts, '2026-12-19');
    expect(empty.hasEnoughHistory).toBe(false);
    expect(empty.days).toBeNull();
  });

  it('computes finite Spending Pace daily series vs pro-rata budget ceiling', () => {
    const txns: Transaction[] = [
      { id: 's1', date: '2026-12-01', type: 'Expense', category: 'HDB / Rent', amountSgd: 1000, note: 'Rent' },
      { id: 's2', date: '2026-12-10', type: 'Expense', category: 'Hawker & Dining', amountSgd: 500, note: 'Food' },
      { id: 's3', date: '2026-12-10', type: 'Savings', category: 'ETF Investing', amountSgd: 1000, note: 'DCA' },
    ];
    const series = computeSpendingPaceSeries({
      yearMonth: '2026-12',
      transactions: txns,
      monthlyBudgetLimitSgd: 3100,
      referenceDate: '2026-12-15',
    });
    expect(series.daysInMonth).toBe(31);
    expect(series.points).toHaveLength(31);
    expect(series.points[0].ceilingSgd).toBeCloseTo(100, 2);
    expect(series.points[30].ceilingSgd).toBeCloseTo(3100, 2);
    expect(series.points[9].actualCumulativeSgd).toBe(1500);
    expect(series.points[14].actualCumulativeSgd).toBe(1500);
    expect(series.points[15].actualCumulativeSgd).toBeNull();
    expect(series.projectedEndOfMonthSgd).toBeCloseTo(3100, 0);
    for (const pt of series.points) {
      expect(Number.isFinite(pt.ceilingSgd)).toBe(true);
      if (pt.actualCumulativeSgd !== null) {
        expect(Number.isFinite(pt.actualCumulativeSgd)).toBe(true);
      }
    }
  });
});
