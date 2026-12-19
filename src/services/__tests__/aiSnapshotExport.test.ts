import { describe, expect, it } from 'vitest';
import type { MonthlySummary } from '../../types/finance';
import type { FlexBudgetSummary } from '../budgetModes';
import { buildAiSnapshot, buildAiSnapshotJson, buildAiSnapshotMarkdown } from '../aiSnapshotExport';

function summary(yearMonth: string, income: number, expenses: number): MonthlySummary {
  return {
    yearMonth,
    totalIncomeSgd: income,
    totalExpensesSgd: expenses,
    totalSavingsSgd: income * 0.2,
    netCashflowSgd: income - expenses - income * 0.2,
    savingsRatePct: income > 0 ? 20 : 0,
    buckets: [
      { bucket: 'Needs', targetPct: 50, actualPctOfIncome: 45, budgetedSgd: income * 0.5, actualSgd: income * 0.45, remainingSgd: 0, status: 'ok' },
      { bucket: 'Wants', targetPct: 30, actualPctOfIncome: 35, budgetedSgd: income * 0.3, actualSgd: income * 0.35, remainingSgd: 0, status: 'warn' },
      { bucket: 'Savings', targetPct: 20, actualPctOfIncome: 20, budgetedSgd: income * 0.2, actualSgd: income * 0.2, remainingSgd: 0, status: 'ok' },
    ],
    categories: [
      { id: 'synth-id-1', category: 'Hawker & Dining', bucket: 'Needs', monthlyLimitSgd: 500, spentSgd: expenses * 0.6, remainingSgd: 0, pctUsed: 60, status: 'ok' },
      { id: 'synth-id-2', category: 'Transport', bucket: 'Wants', monthlyLimitSgd: 200, spentSgd: expenses * 0.4, remainingSgd: 0, pctUsed: 40, status: 'ok' },
    ],
  };
}

describe('aiSnapshotExport (Track F6)', () => {
  const summaries = [summary('2026-11', 4000, 2500), summary('2026-12', 4000, 3000)];

  it('builds anonymized ratios with no exact amounts, ids or notes by default', () => {
    const snapshot = buildAiSnapshot(summaries);
    expect(snapshot.months).toHaveLength(2);
    expect(snapshot.months[0].yearMonth).toBe('2026-11');
    expect(snapshot.months[0].savingsRatePct).toBe(20);
    expect(snapshot.months[0].buckets.Needs.pctOfIncome).toBe(45);
    expect(snapshot.months[0].categories[0].pctOfSpend).toBeCloseTo(60);
    const json = JSON.stringify(snapshot);
    expect(json).not.toContain('synth-id-1');
    expect(json).not.toContain('2500');
    expect(json).not.toContain('4000');
  });

  it('includes exact amounts only with the explicit opt-in flag', () => {
    const snapshot = buildAiSnapshot(summaries, { includeExactAmounts: true });
    expect(snapshot.months[0].totalIncomeSgd).toBe(4000);
    expect(snapshot.months[0].categories[0].spentSgd).toBe(1500);
  });

  it('anonymizes category names when requested', () => {
    const snapshot = buildAiSnapshot(summaries, { includeCategoryNames: false });
    expect(JSON.stringify(snapshot)).not.toContain('Hawker');
    expect(snapshot.months[0].categories[0].category).toMatch(/^Category /);
  });

  it('renders Markdown and JSON exports that stay anonymized and escape pipes', () => {
    const markdown = buildAiSnapshotMarkdown(summaries);
    expect(markdown).toContain('2026-12');
    expect(markdown).not.toContain('synth-id');
    const parsed = JSON.parse(buildAiSnapshotJson(summaries)) as { months: unknown[] };
    expect(parsed.months).toHaveLength(2);
  });

  it('handles zero income without NaN or Infinity', () => {
    const snapshot = buildAiSnapshot([summary('2026-10', 0, 100)]);
    expect(Number.isFinite(snapshot.months[0].savingsRatePct ?? 0)).toBe(true);
    expect(JSON.stringify(snapshot)).not.toContain('NaN');
    expect(JSON.stringify(snapshot)).not.toContain('Infinity');
    expect(buildAiSnapshot([]).months).toEqual([]);
  });

  it('applies Flex data only to its matching month (review H2)', () => {
    const totals = { budgetedSgd: 0, actualSgd: 600, remainingSgd: 0, pctUsed: 0, categories: [] };
    const flex: FlexBudgetSummary = {
      groups: { fixed: totals, non_monthly: totals, flexible: totals, savings: totals },
      safeFlexibleRemainingSgd: 0,
      incomeSgd: 2000,
    };
    const snapshot = buildAiSnapshot([summary('2026-11', 4000, 2500), summary('2026-12', 2000, 1500)], {
      flex: { '2026-12': flex },
    });
    expect(snapshot.months[0].flex).toBeUndefined();
    expect(snapshot.months[1].flex?.flexible.pctOfIncome).toBe(30);
  });

  it('keeps pipe characters raw in JSON and escapes them once in Markdown', () => {
    const withPipe = summary('2026-12', 4000, 1000);
    withPipe.categories[0] = { ...withPipe.categories[0], category: 'Food | Drink' };
    expect(JSON.stringify(buildAiSnapshot([withPipe]))).toContain('Food | Drink');
    expect(buildAiSnapshotMarkdown([withPipe])).toContain('Food \\| Drink');
  });

  it('exports null savings rate for zero income or NaN input, and null trend across month gaps', () => {
    const zeroIncome = summary('2026-10', 0, 100);
    expect(buildAiSnapshot([zeroIncome]).months[0].savingsRatePct).toBeNull();
    const nanSummary = { ...summary('2026-12', 4000, 1000), savingsRatePct: Number.NaN };
    expect(buildAiSnapshot([nanSummary]).months[0].savingsRatePct).toBeNull();
    const gapped = buildAiSnapshot([summary('2026-01', 4000, 1000), summary('2026-03', 4000, 2000)]);
    expect(gapped.months[1].spendChangePctVsPrevMonth).toBeNull();
  });

  it('reports month-over-month spend trend', () => {
    const snapshot = buildAiSnapshot(summaries);
    expect(snapshot.months[1].spendChangePctVsPrevMonth).toBeCloseTo(20);
  });
});
