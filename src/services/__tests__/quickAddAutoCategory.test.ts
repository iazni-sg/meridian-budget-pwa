import { describe, expect, it } from 'vitest';
import { createStarterSingaporeData } from '../demoData';
import {
  createDefaultSingaporeMerchantRules,
  guessQuickAddCategory,
} from '../merchantRules';

describe('guessQuickAddCategory (Track F11b)', () => {
  const budgets = createStarterSingaporeData().budgets;
  const rules = createDefaultSingaporeMerchantRules();

  it('matches merchant text through merchant rules and resolves against budget categories', () => {
    expect(guessQuickAddCategory('Starbucks Coffee', 'Expense', rules, budgets)).toBe(
      'Hawker & Dining',
    );
    expect(guessQuickAddCategory('NTUC FairPrice', 'Expense', rules, budgets)).toBe(
      'Groceries',
    );
    expect(guessQuickAddCategory('MRT TransitLink', 'Expense', rules, budgets)).toBe(
      'MRT & Transport',
    );
    expect(guessQuickAddCategory('Monthly Salary Payment', 'Income', rules, budgets)).toBe(
      'Salary',
    );
    expect(guessQuickAddCategory('Interactive Brokers DCA', 'Savings', rules, budgets)).toBe(
      'ETF Investing',
    );
  });

  it('falls back safely for unknown merchants and ignores blank input', () => {
    const fallback = guessQuickAddCategory('Unknown Synthetic Merchant', 'Expense', rules, budgets);
    expect(fallback).toBe('Shopping & Lifestyle');
    expect(guessQuickAddCategory('   ', 'Expense', rules, budgets)).toBeUndefined();
    expect(
      guessQuickAddCategory('Some Credit', 'Savings', rules, budgets),
    ).toBeUndefined();
  });

  it('respects inactive rules and sanitizes weird merchant text safely', () => {
    const inactiveRules = rules.map((rule) => ({ ...rule, active: false }));
    expect(
      guessQuickAddCategory('Starbucks Coffee', 'Expense', inactiveRules, budgets),
    ).toBe('Shopping & Lifestyle');
    expect(
      guessQuickAddCategory('=HYPERLINK("x")', 'Expense', rules, budgets),
    ).toBe('Shopping & Lifestyle');
  });

  it('returns undefined when matched merchant rule is a Transfer', () => {
    const transferRules = [
      {
        id: 'rule-transfer-test',
        pattern: 'INTERNAL TRF',
        category: 'Transfer',
        type: 'Expense' as const,
        entryStatus: 'Transfer' as const,
        active: true,
      },
      ...rules,
    ];
    expect(
      guessQuickAddCategory('INTERNAL TRF TO SAVINGS', 'Expense', transferRules, budgets),
    ).toBeUndefined();
  });
});
