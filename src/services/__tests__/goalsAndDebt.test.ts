import { describe, expect, it } from 'vitest';
import type { AccountItem, BudgetCategory, GoalItem, RecurringItem, Transaction } from '../../types/finance';
import {
  compareDebtStrategies,
  computeEmergencyFundRunway,
  computeGoalPacing,
  simulateDebtPayoff,
} from '../goalsAndDebt';

describe('goalsAndDebt (Track F2)', () => {
  it('computes goal pacing accurately for savings & sinking funds', () => {
    const goal: GoalItem = {
      id: 'g-japan',
      name: 'Japan Autumn Trip',
      kind: 'sinking',
      targetSgd: 4000,
      currentSgd: 1600,
      monthlyContributionSgd: 400,
      targetDate: '2027-06-30',
    };
    const pacing = computeGoalPacing(goal, '2026-12-19');
    expect(pacing.progressPct).toBe(40);
    expect(pacing.remainingSgd).toBe(2400);
    expect(pacing.monthsToTarget).toBe(6);
    expect(pacing.projectedCompletionYm).toBe('2027-06');
    expect(pacing.requiredMonthlySgd).toBeCloseTo(400, 0);
    expect(pacing.onTrack).toBe(true);
  });

  it('handles completed and zero-contribution goals safely', () => {
    const doneGoal: GoalItem = {
      id: 'g-done',
      name: 'Done Fund',
      kind: 'savings',
      targetSgd: 1000,
      currentSgd: 1200,
      monthlyContributionSgd: 0,
    };
    const resDone = computeGoalPacing(doneGoal, '2026-12-19');
    expect(resDone.progressPct).toBe(100);
    expect(resDone.remainingSgd).toBe(0);
    expect(resDone.monthsToTarget).toBe(0);
    expect(resDone.onTrack).toBe(true);

    const stalledGoal: GoalItem = {
      id: 'g-stall',
      name: 'Stalled',
      kind: 'savings',
      targetSgd: 5000,
      currentSgd: 500,
      monthlyContributionSgd: 0,
      targetDate: '2027-06-30',
    };
    const resStall = computeGoalPacing(stalledGoal, '2026-12-19');
    expect(resStall.monthsToTarget).toBeNull();
    expect(resStall.onTrack).toBe(false);
    expect(resStall.requiredMonthlySgd).toBeCloseTo(750, 0);
  });

  it('computes emergency fund runway from liquid Cash + Savings accounts and essential burn', () => {
    const accounts: AccountItem[] = [
      { id: 'a1', name: 'DBS', kind: 'Cash', balanceSgd: 6000, institution: 'DBS', updatedAt: '2026-12-01' },
      { id: 'a2', name: 'OCBC', kind: 'Savings', balanceSgd: 12000, institution: 'OCBC', updatedAt: '2026-12-01' },
      { id: 'a3', name: 'Card', kind: 'CreditCard', balanceSgd: 500, institution: 'UOB', updatedAt: '2026-12-01' },
    ];
    const budgets: BudgetCategory[] = [
      { id: 'b1', category: 'HDB / Rent', bucket: 'Needs', monthlyLimitSgd: 1800 },
      { id: 'b2', category: 'Groceries', bucket: 'Needs', monthlyLimitSgd: 600 },
      { id: 'b3', category: 'Hawker', bucket: 'Wants', monthlyLimitSgd: 400 },
    ];
    const txns: Transaction[] = [
      { id: 't1', date: '2026-10-05', type: 'Expense', category: 'HDB / Rent', amountSgd: 1800, note: 'Rent' },
      { id: 't2', date: '2026-10-12', type: 'Expense', category: 'Groceries', amountSgd: 600, note: 'Food' },
      { id: 't3', date: '2026-11-05', type: 'Expense', category: 'HDB / Rent', amountSgd: 1800, note: 'Rent' },
      { id: 't4', date: '2026-11-12', type: 'Expense', category: 'Groceries', amountSgd: 600, note: 'Food' },
      { id: 't5', date: '2026-11-20', type: 'Expense', category: 'Hawker', amountSgd: 500, note: 'Want' },
      { id: 't6', date: '2026-11-21', type: 'Expense', category: 'HDB / Rent', amountSgd: 9999, note: 'Excluded', entryStatus: 'Excluded' },
    ];
    const recurring: RecurringItem[] = [];

    const runway = computeEmergencyFundRunway({
      accounts,
      budgets,
      transactions: txns,
      recurring,
      targetMonths: 6,
      referenceDate: '2026-12-19',
    });
    expect(runway.liquidCashSgd).toBe(18000);
    expect(runway.monthlyEssentialBurnSgd).toBe(2400);
    expect(runway.monthsCovered).toBeCloseTo(7.5, 2);
    expect(runway.targetSgd).toBe(14400);
    expect(runway.shortfallSgd).toBe(0);
    expect(runway.status).toBe('funded');
  });

  it('simulates debt snowball vs avalanche and proves avalanche saves interest', () => {
    const debts: GoalItem[] = [
      {
        id: 'd-small',
        name: 'Small Zero-APR Installment',
        kind: 'debt',
        targetSgd: 2400,
        currentSgd: 2400,
        monthlyContributionSgd: 0,
        aprPct: 0,
        minPaymentSgd: 100,
      },
      {
        id: 'd-high',
        name: 'High APR Credit Balance',
        kind: 'debt',
        targetSgd: 4000,
        currentSgd: 4000,
        monthlyContributionSgd: 0,
        aprPct: 24,
        minPaymentSgd: 200,
      },
    ];

    const comparison = compareDebtStrategies(debts, 300);
    expect(comparison.snowball.unpayable).toBe(false);
    expect(comparison.avalanche.unpayable).toBe(false);
    expect(comparison.snowball.payoffOrder[0]).toBe('d-small');
    expect(comparison.avalanche.payoffOrder[0]).toBe('d-high');
    expect(comparison.interestSavedByAvalancheSgd).toBeGreaterThan(0);
    expect(comparison.avalanche.totalInterestSgd).toBeLessThan(comparison.snowball.totalInterestSgd);
  });

  it('caps debt simulation at 600 months and flags unpayable negative amortization', () => {
    const impossibleDebt: GoalItem[] = [
      {
        id: 'd-bad',
        name: 'Impossible Debt',
        kind: 'debt',
        targetSgd: 10000,
        currentSgd: 10000,
        monthlyContributionSgd: 0,
        aprPct: 30,
        minPaymentSgd: 100, // interest is $250/mo > $100/mo payment
      },
    ];
    const sim = simulateDebtPayoff(impossibleDebt, 0, 'avalanche');
    expect(sim.unpayable).toBe(true);
    expect(sim.totalMonths).toBe(600);
    expect(Number.isFinite(sim.totalInterestSgd)).toBe(true);
  });
});
