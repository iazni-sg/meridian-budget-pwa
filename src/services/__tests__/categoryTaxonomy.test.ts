import { describe, expect, it } from 'vitest';
import type { AppDataState, BudgetCategory } from '../../types/finance';
import {
  applyCategoryRemap,
  canonicalizeCategoryName,
  detectCategoryDrift,
  resolveCategoryForBudgets,
} from '../categoryTaxonomy';

function makeBaseData(overrides: Partial<AppDataState> = {}): AppDataState {
  return {
    budgets: [],
    transactions: [],
    recurring: [],
    investmentTxns: [],
    holdingsMeta: [],
    accounts: [],
    merchantRules: [],
    importLogs: [],
    goals: [],
    ...overrides,
  };
}

describe('categoryTaxonomy', () => {
  it('canonicalizes legacy starter and Spendee aliases to the standard 15-category names', () => {
    expect(canonicalizeCategoryName('MRT & Transport')).toBe('Transport');
    expect(canonicalizeCategoryName('Hawker & Dining')).toBe('Dining');
    expect(canonicalizeCategoryName('HDB / Rent')).toBe('Housing');
    expect(canonicalizeCategoryName('Holiday Trips')).toBe('Travel');
    expect(canonicalizeCategoryName('Utilities & Telco')).toBe('Bills & Utilities');
    expect(canonicalizeCategoryName('Shopping & Lifestyle')).toBe('Shopping');
    expect(canonicalizeCategoryName('Motorcycle Servicing & Repair')).toBe('Transport');
    expect(canonicalizeCategoryName('ETF Investing')).toBe('Investing');
    expect(canonicalizeCategoryName('Interest & Rebates')).toBe('Dividends & Interest');
    expect(canonicalizeCategoryName('Random Custom Category')).toBeNull();
  });

  it('resolves categories budget-first in both directions (user standard vs legacy starter)', () => {
    const userBudgets: BudgetCategory[] = [
      { id: 'b1', category: 'Transport', bucket: 'Needs', monthlyLimitSgd: 250 },
    ];
    const starterBudgets: BudgetCategory[] = [
      { id: 'b2', category: 'MRT & Transport', bucket: 'Needs', monthlyLimitSgd: 160 },
    ];

    expect(resolveCategoryForBudgets('MRT & Transport', userBudgets, 'Expense')).toBe('Transport');
    expect(resolveCategoryForBudgets('Transport', starterBudgets, 'Expense')).toBe('MRT & Transport');
    expect(resolveCategoryForBudgets('MRT & Transport', [], 'Expense')).toBe('Transport');
  });

  it('detects orphaned categories, duplicate budget groups, and legacy starter budget names', () => {
    const data = makeBaseData({
      budgets: [
        { id: 'b1', category: 'Transport', bucket: 'Needs', monthlyLimitSgd: 200 },
        { id: 'b2', category: 'MRT & Transport', bucket: 'Needs', monthlyLimitSgd: 160 },
        { id: 'b3', category: 'Hawker & Dining', bucket: 'Wants', monthlyLimitSgd: 400 },
      ],
      transactions: [
        { id: 't1', date: '2026-12-01', type: 'Expense', category: 'Public Transport', amountSgd: 12, note: 'MRT' },
        { id: 't2', date: '2026-12-02', type: 'Expense', category: 'MRT & Transport', amountSgd: 60, note: 'Shell' },
      ],
      merchantRules: [
        { id: 'r1', pattern: 'SHELL', category: 'MRT & Transport', type: 'Expense', entryStatus: 'Cleared', active: true },
      ],
      goals: [
        { id: 'g1', name: 'Trip', kind: 'sinking', targetSgd: 3000, currentSgd: 500, monthlyContributionSgd: 200, linkedCategory: 'Holiday Trips' },
      ],
    });

    const report = detectCategoryDrift(data);
    expect(report.orphaned.map((o) => o.category)).toEqual(
      expect.arrayContaining(['Public Transport', 'Holiday Trips']),
    );
    expect(report.orphaned.find((o) => o.category === 'Public Transport')?.suggestedTarget).toBe('Transport');
    expect(report.orphaned.find((o) => o.category === 'Holiday Trips')?.suggestedTarget).toBe('Travel');
    expect(report.duplicateBudgetGroups).toHaveLength(1);
    expect(report.duplicateBudgetGroups[0].canonicalCategory).toBe('Transport');
    expect(report.legacyBudgets.map((l) => l.category)).toEqual(['Hawker & Dining']);
    expect(report.totalIssueCount).toBe(4);
  });

  it('merges duplicate budget caps, cascades across all records, migrates styles, and sanitizes targets', () => {
    const data = makeBaseData({
      budgets: [
        { id: 'b1', category: 'Transport', bucket: 'Needs', monthlyLimitSgd: 200 },
        { id: 'b2', category: 'MRT & Transport', bucket: 'Needs', monthlyLimitSgd: 160, rollover: true },
        { id: 'b3', category: 'Hawker & Dining', bucket: 'Wants', monthlyLimitSgd: 400 },
      ],
      transactions: [
        { id: 't1', date: '2026-12-01', type: 'Expense', category: 'MRT & Transport', amountSgd: 55, note: 'Shell' },
        { id: 't2', date: '2026-12-02', type: 'Expense', category: 'Hawker & Dining', amountSgd: 8, note: 'Kopi' },
      ],
      recurring: [
        { id: 'rec1', name: 'Transit', category: 'MRT & Transport', amountSgd: 50, frequency: 'Monthly', nextDueDate: '2027-01-01', active: true },
      ],
      merchantRules: [
        { id: 'r1', pattern: 'SHELL', category: 'MRT & Transport', type: 'Expense', active: true },
      ],
      goals: [
        { id: 'g1', name: 'Food Goal', kind: 'sinking', targetSgd: 500, currentSgd: 100, monthlyContributionSgd: 50, linkedCategory: 'Hawker & Dining' },
      ],
    });

    const result = applyCategoryRemap(
      data,
      {
        'MRT & Transport': 'Transport',
        'Hawker & Dining': '=Dining',
      },
      {
        'mrt & transport': { icon: 'car', color: '#38bdf8', bg: 'rgba(56, 189, 248, 0.16)' },
      },
    );

    expect(result.data.budgets).toHaveLength(2);
    expect(result.data.budgets[0]).toMatchObject({
      category: 'Transport',
      monthlyLimitSgd: 360,
      rollover: true,
    });
    expect(result.data.budgets[1].category).toBe("'=Dining");
    expect(result.data.transactions[0].category).toBe('Transport');
    expect(result.data.transactions[1].category).toBe("'=Dining");
    expect(result.data.recurring[0].category).toBe('Transport');
    expect(result.data.merchantRules[0].category).toBe('Transport');
    expect(result.data.goals?.[0].linkedCategory).toBe("'=Dining");
    expect(result.categoryStyles['transport']).toBeTruthy();
    expect(result.categoryStyles['mrt & transport']).toBeUndefined();
    expect(result.stats).toEqual({
      transactionsUpdated: 2,
      recurringUpdated: 1,
      rulesUpdated: 1,
      goalsUpdated: 1,
      budgetsMerged: 1,
      budgetsRenamed: 1,
    });
  });
});
