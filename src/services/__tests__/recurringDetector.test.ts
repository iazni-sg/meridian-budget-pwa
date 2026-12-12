import { describe, expect, it } from 'vitest';
import {
  detectRecurringSuggestions,
  normalizeMerchantStem,
  rowsToCandidates,
  txnsToCandidates,
} from '../recurringDetector';
import type { ParsedBankRow, RecurringItem, Transaction } from '../../types/finance';

describe('recurringDetector', () => {
  it('normalizes bank reference prefixes and timestamps cleanly', () => {
    expect(normalizeMerchantStem('[UOB] FAST PAYMT SINGTEL *123456 01/12 SINGAPORE')).toBe(
      'SINGTEL',
    );
    expect(normalizeMerchantStem('SALA SALARY PAYROLL REF 987654321')).toBe('SALA SALARY PAYROLL');
  });

  it('detects consistent multi-month bills, SG salary income, and broker DCA while ignoring volatile groceries', () => {
    const txns: Transaction[] = [
      {
        id: 't1',
        date: '2026-10-01',
        type: 'Income',
        category: 'Salary',
        amountSgd: 6200,
        note: 'SALA SALARY CREDITING',
      },
      {
        id: 't2',
        date: '2026-11-01',
        type: 'Income',
        category: 'Salary',
        amountSgd: 6200,
        note: 'SALA SALARY CREDITING',
      },
      {
        id: 't3',
        date: '2026-10-15',
        type: 'Expense',
        category: 'Utilities & Telco',
        amountSgd: 58.5,
        note: 'GIGA MOBILE PLAN',
      },
      {
        id: 't4',
        date: '2026-11-15',
        type: 'Expense',
        category: 'Utilities & Telco',
        amountSgd: 58.5,
        note: 'GIGA MOBILE PLAN',
      },
      {
        id: 't5',
        date: '2026-10-08',
        type: 'Expense',
        category: 'Groceries',
        amountSgd: 22.0,
        note: 'FAIRPRICE FINEST',
      },
      {
        id: 't6',
        date: '2026-11-09',
        type: 'Expense',
        category: 'Groceries',
        amountSgd: 148.0,
        note: 'FAIRPRICE FINEST',
      },
      {
        id: 't7',
        date: '2026-11-20',
        type: 'Savings',
        category: 'ETF Investing',
        amountSgd: 1000,
        note: 'INTERACTIVE BROKERS LLC',
      },
    ];

    const suggestions = detectRecurringSuggestions(txnsToCandidates(txns), []);
    expect(suggestions.map((s) => s.name)).toContain('Monthly Salary');
    expect(suggestions.find((s) => s.name === 'Monthly Salary')?.type).toBe('Income');
    expect(suggestions.some((s) => s.name.toLowerCase().includes('giga'))).toBe(true);
    expect(suggestions.find((s) => s.type === 'Savings')?.name).toBe('Monthly ETF DCA');
    expect(suggestions.some((s) => s.name.toLowerCase().includes('fairprice'))).toBe(false);
  });

  it('strictly deduplicates against existing recurring items and honors dismissed keys', () => {
    const parsedRows: ParsedBankRow[] = [
      {
        tempId: 'r1',
        date: '2026-10-10',
        description: 'SINGTEL MOBILE POSTPAID',
        amountSgd: 45,
        direction: 'debit',
        type: 'Expense',
        category: 'Utilities & Telco',
        entryStatus: 'Cleared',
        accountName: 'UOB Preferred Visa',
        importSource: 'uob_cc_pdf',
        externalRef: 'ref-1',
        isDuplicate: false,
        included: true,
      },
      {
        tempId: 'r2',
        date: '2026-11-10',
        description: 'SINGTEL MOBILE POSTPAID',
        amountSgd: 45,
        direction: 'debit',
        type: 'Expense',
        category: 'Utilities & Telco',
        entryStatus: 'Cleared',
        accountName: 'UOB Preferred Visa',
        importSource: 'uob_cc_pdf',
        externalRef: 'ref-2',
        isDuplicate: false,
        included: true,
      },
      {
        tempId: 'r3',
        date: '2026-10-12',
        description: 'NETFLIX.COM STREAMING',
        amountSgd: 21.98,
        direction: 'debit',
        type: 'Expense',
        category: 'Subscriptions',
        entryStatus: 'Cleared',
        accountName: 'UOB Preferred Visa',
        importSource: 'uob_cc_pdf',
        externalRef: 'ref-3',
        isDuplicate: false,
        included: true,
      },
      {
        tempId: 'r4',
        date: '2026-11-12',
        description: 'NETFLIX.COM STREAMING',
        amountSgd: 21.98,
        direction: 'debit',
        type: 'Expense',
        category: 'Subscriptions',
        entryStatus: 'Cleared',
        accountName: 'UOB Preferred Visa',
        importSource: 'uob_cc_pdf',
        externalRef: 'ref-4',
        isDuplicate: false,
        included: true,
      },
    ];

    const existing: RecurringItem[] = [
      {
        id: 'rec-existing-telco',
        name: 'Singtel Fibre + Mobile',
        category: 'Utilities & Telco',
        type: 'Expense',
        amountSgd: 45,
        frequency: 'Monthly',
        nextDueDate: '2026-12-10',
        active: true,
      },
    ];

    const firstPass = detectRecurringSuggestions(
      rowsToCandidates(parsedRows),
      existing,
    );
    expect(firstPass.some((s) => s.name.toLowerCase().includes('singtel'))).toBe(false);
    const netflix = firstPass.find((s) => s.name.toLowerCase().includes('netflix'));
    expect(netflix).toBeDefined();

    const afterDismiss = detectRecurringSuggestions(
      rowsToCandidates(parsedRows),
      existing,
      new Set([netflix!.key]),
    );
    expect(afterDismiss).toHaveLength(0);
  });
});
