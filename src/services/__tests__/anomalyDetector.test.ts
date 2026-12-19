import { describe, expect, it } from 'vitest';
import type { RecurringItem, Transaction } from '../../types/finance';
import { detectAnomalies, detectPriceHikes, detectSpendingAnomalies } from '../anomalyDetector';

function txn(partial: Partial<Transaction> & Pick<Transaction, 'id' | 'date' | 'amountSgd'>): Transaction {
  return {
    type: 'Expense',
    category: 'Subscriptions',
    note: 'SynthStream',
    ...partial,
  };
}

describe('anomalyDetector (Track F5)', () => {
  it('flags a subscription price hike of at least 5% between consecutive charges', () => {
    const txns = [
      txn({ id: 'a1', date: '2026-10-01', amountSgd: 10 }),
      txn({ id: 'a2', date: '2026-11-01', amountSgd: 11 }),
      txn({ id: 'a3', date: '2026-12-01', amountSgd: 11 }),
    ];
    const hikes = detectPriceHikes(txns);
    expect(hikes).toHaveLength(1);
    expect(hikes[0].previousAmountSgd).toBe(10);
    expect(hikes[0].currentAmountSgd).toBe(11);
    expect(hikes[0].increasePct).toBeCloseTo(10);
    expect(hikes[0].source).toBe('transactions');
  });

  it('flags an increase of at least S$1 even below 5%, and ignores smaller drift', () => {
    const txns = [
      txn({ id: 'b1', date: '2026-10-01', amountSgd: 100, note: 'SynthCloud' }),
      txn({ id: 'b2', date: '2026-11-01', amountSgd: 100.5, note: 'SynthCloud' }),
      txn({ id: 'b3', date: '2026-12-01', amountSgd: 101.5, note: 'SynthCloud' }),
    ];
    const hikes = detectPriceHikes(txns);
    expect(hikes).toHaveLength(1);
    expect(hikes[0].currentAmountSgd).toBe(101.5);
  });

  it('flags consecutive recurring charges and labels them from the schedule name', () => {
    const txns = [
      txn({ id: 'c1', date: '2026-11-01', amountSgd: 10, note: 'Stream charge', recurringId: 'r-stream' }),
      txn({ id: 'c2', date: '2026-12-01', amountSgd: 12, note: 'Stream charge', recurringId: 'r-stream' }),
    ];
    const recurring: RecurringItem[] = [
      { id: 'r-stream', name: 'SynthStream', category: 'Subscriptions', amountSgd: 10, frequency: 'Monthly', nextDueDate: '2027-01-01', active: true },
    ];
    const hikes = detectPriceHikes(txns, recurring);
    expect(hikes).toHaveLength(1);
    expect(hikes[0].source).toBe('transactions');
    expect(hikes[0].label).toBe('SynthStream');
    expect(hikes[0].recurringId).toBe('r-stream');
    expect(hikes[0].previousDate).toBe('2026-11-01');
    expect(hikes[0].currentDate).toBe('2026-12-01');
  });

  it('groups note variants that differ only by a trailing reference suffix', () => {
    const txns = [
      txn({ id: 'v1', date: '2026-11-01', amountSgd: 10, note: 'AMZN MKTP US*111' }),
      txn({ id: 'v2', date: '2026-12-01', amountSgd: 20, note: 'AMZN MKTP US*222' }),
    ];
    expect(detectPriceHikes(txns)).toHaveLength(1);
  });

  it('ignores empty-note expenses instead of fusing them into a category merchant', () => {
    const txns = [
      txn({ id: 'n1', date: '2026-11-01', amountSgd: 10, note: '' }),
      txn({ id: 'n2', date: '2026-12-01', amountSgd: 25, note: '' }),
    ];
    expect(detectPriceHikes(txns)).toEqual([]);
  });

  it('detects duplicate charges (same amount, same merchant, within the window)', () => {
    const txns = [
      txn({ id: 'd1', date: '2026-12-01', amountSgd: 25, note: 'SynthMart' }),
      txn({ id: 'd2', date: '2026-12-02', amountSgd: 25, note: 'SynthMart' }),
      txn({ id: 'd3', date: '2026-12-20', amountSgd: 25, note: 'SynthMart' }),
    ];
    const anomalies = detectSpendingAnomalies(txns);
    expect(anomalies).toHaveLength(1);
    expect(anomalies[0].kind).toBe('duplicate');
    expect(anomalies[0].transactionIds).toEqual(['d1', 'd2']);
  });

  it('detects a spending spike versus the merchant median', () => {
    const txns = [
      txn({ id: 'e1', date: '2026-10-01', amountSgd: 20, note: 'SynthFood' }),
      txn({ id: 'e2', date: '2026-11-01', amountSgd: 22, note: 'SynthFood' }),
      txn({ id: 'e3', date: '2026-12-01', amountSgd: 90, note: 'SynthFood' }),
    ];
    const anomalies = detectSpendingAnomalies(txns);
    expect(anomalies.some((a) => a.kind === 'spike' && a.transactionIds.includes('e3'))).toBe(true);
  });

  it('ignores transfers, excluded rows, income and invalid dates; combined helper returns both lists', () => {
    const txns = [
      txn({ id: 'f1', date: '2026-10-01', amountSgd: 10, entryStatus: 'Transfer' }),
      txn({ id: 'f2', date: '2026-11-01', amountSgd: 50, entryStatus: 'Excluded' }),
      txn({ id: 'f3', date: '2026-11-01', amountSgd: 50, type: 'Income' }),
      txn({ id: 'f4', date: 'not-a-date', amountSgd: 99 }),
    ];
    const result = detectAnomalies(txns, []);
    expect(result.priceHikes).toEqual([]);
    expect(result.anomalies).toEqual([]);
    expect(detectPriceHikes([])).toEqual([]);
  });

  it('sanitizes formula-like merchant labels and is deterministic', () => {
    const txns = [
      txn({ id: 'g1', date: '2026-10-01', amountSgd: 10, note: '=SynthStream' }),
      txn({ id: 'g2', date: '2026-11-01', amountSgd: 12, note: '=SynthStream' }),
    ];
    const first = detectPriceHikes(txns);
    const second = detectPriceHikes(txns);
    expect(first).toEqual(second);
    expect(first[0].label.startsWith("'=")).toBe(true);
  });
});
