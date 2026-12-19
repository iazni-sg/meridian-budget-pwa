import { describe, expect, it } from 'vitest';
import type { Transaction } from '../../types/finance';
import { linkRefunds } from '../refundLinker';

function txn(partial: Partial<Transaction> & Pick<Transaction, 'id' | 'date' | 'amountSgd'>): Transaction {
  return { type: 'Expense', category: 'Shopping & Lifestyle', note: 'SynthMart', ...partial };
}

describe('refundLinker (Track F5)', () => {
  it('matches an Income refund back to the original expense and nets category spend', () => {
    const txns: Transaction[] = [
      txn({ id: 'o1', date: '2026-12-01', amountSgd: 80, note: 'SynthMart shoes' }),
      txn({ id: 'r1', date: '2026-12-10', amountSgd: 80, type: 'Income', category: 'Refunds & Cashback', note: 'SynthMart refund' }),
      txn({ id: 'o2', date: '2026-12-03', amountSgd: 20, note: 'SynthFood' }),
    ];
    const result = linkRefunds(txns);
    expect(result.matches).toHaveLength(1);
    expect(result.matches[0].originalTransactionId).toBe('o1');
    expect(result.matches[0].appliedSgd).toBe(80);
    expect(result.grossCategorySpendSgd['Shopping & Lifestyle']).toBe(100);
    expect(result.netCategorySpendSgd['Shopping & Lifestyle']).toBe(20);
  });

  it('caps total applied refunds at the original amount, applying only the remainder to a second refund', () => {
    const txns: Transaction[] = [
      txn({ id: 'o1', date: '2026-12-01', amountSgd: 50, note: 'SynthMart' }),
      txn({ id: 'r1', date: '2026-12-05', amountSgd: 40, type: 'Income', category: 'Refunds & Cashback', note: 'refund SynthMart' }),
      txn({ id: 'r2', date: '2026-12-06', amountSgd: 40, type: 'Income', category: 'Refunds & Cashback', note: 'refund SynthMart' }),
    ];
    const result = linkRefunds(txns);
    const applied = result.matches.reduce((sum, m) => sum + m.appliedSgd, 0);
    expect(applied).toBe(50);
    expect(result.matches.find((m) => m.refundTransactionId === 'r2')?.appliedSgd).toBe(10);
    expect(result.unmatchedRefundIds).toEqual([]);
  });

  it('leaves refunds with no plausible original unmatched and outside the window unmatched', () => {
    const txns: Transaction[] = [
      txn({ id: 'o1', date: '2026-01-01', amountSgd: 60, note: 'SynthMart' }),
      txn({ id: 'r1', date: '2026-12-01', amountSgd: 60, type: 'Income', category: 'Bonus / Reimbursements', note: 'SynthMart reimbursement' }),
      txn({ id: 'r2', date: '2026-12-02', amountSgd: 15, type: 'Income', category: 'Refunds & Cashback', note: 'Unknown merchant refund' }),
    ];
    const result = linkRefunds(txns);
    expect(result.matches).toEqual([]);
    expect(result.unmatchedRefundIds).toEqual(['r1', 'r2']);
  });

  it('does not treat ordinary salary income as a refund and never mutates inputs', () => {
    const txns: Transaction[] = [
      txn({ id: 'o1', date: '2026-12-01', amountSgd: 100, note: 'SynthMart' }),
      txn({ id: 's1', date: '2026-12-05', amountSgd: 100, type: 'Income', category: 'Salary', note: 'SynthMart pays salary' }),
    ];
    const snapshot = JSON.parse(JSON.stringify(txns)) as Transaction[];
    const result = linkRefunds(txns);
    expect(result.matches).toEqual([]);
    expect(txns).toEqual(snapshot);
  });

  it('prefers the expense that covers the refund over a small same-name purchase (review H1)', () => {
    const txns: Transaction[] = [
      txn({ id: 'small', date: '2026-12-01', amountSgd: 5, note: 'SynthMart' }),
      txn({ id: 'big', date: '2026-12-02', amountSgd: 80, note: 'SynthMart shoes' }),
      txn({ id: 'r1', date: '2026-12-10', amountSgd: 80, type: 'Income', category: 'Refunds & Cashback', note: 'SynthMart refund' }),
    ];
    const result = linkRefunds(txns);
    expect(result.matches).toHaveLength(1);
    expect(result.matches[0].originalTransactionId).toBe('big');
    expect(result.matches[0].appliedSgd).toBe(80);
    expect(result.netCategorySpendSgd['Shopping & Lifestyle']).toBe(5);
  });

  it('sanitizes formula-like category names in matches and spend records', () => {
    const evil = '=2+5';
    const txns: Transaction[] = [
      txn({ id: 'o1', date: '2026-12-01', amountSgd: 30, category: evil, note: 'SynthMart' }),
      txn({ id: 'r1', date: '2026-12-05', amountSgd: 30, type: 'Income', category: 'Refunds & Cashback', note: 'SynthMart refund' }),
    ];
    const result = linkRefunds(txns);
    expect(result.matches[0].category.startsWith("'=")).toBe(true);
    expect(Object.keys(result.grossCategorySpendSgd)[0].startsWith("'=")).toBe(true);
  });

  it('handles empty input', () => {
    const result = linkRefunds([]);
    expect(result.matches).toEqual([]);
    expect(result.netCategorySpendSgd).toEqual({});
    expect(result.totalRefundedSgd).toBe(0);
  });
});
