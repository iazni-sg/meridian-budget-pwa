import { describe, expect, it } from 'vitest';
import {
  combineCandidatesDeduplicated,
  detectRecurringSuggestions,
  normalizeMerchantStem,
  reconcileBankRowsWithRecurring,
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

  it('deduplicates combined upload + historical candidates across months without double-counting', () => {
    const incoming = [
      {
        date: '2026-12-05',
        description: 'ANYTIME FITNESS SG',
        category: 'Health & Fitness',
        type: 'Expense' as const,
        amountSgd: 98,
        entryStatus: 'Cleared' as const,
      },
      {
        date: '2026-11-05',
        description: 'ANYTIME FITNESS SG',
        category: 'Health & Fitness',
        type: 'Expense' as const,
        amountSgd: 98,
        entryStatus: 'Cleared' as const,
      },
    ];
    const existing = [
      {
        date: '2026-11-05',
        description: 'ANYTIME FITNESS SG (Manual)',
        category: 'Health & Fitness',
        type: 'Expense' as const,
        amountSgd: 98,
        entryStatus: 'Cleared' as const,
      },
    ];

    const combined = combineCandidatesDeduplicated(incoming, existing);
    expect(combined).toHaveLength(2);
    const detected = detectRecurringSuggestions(combined, []);
    const gym = detected.find((s) => s.name.toLowerCase().includes('anytime'));
    expect(gym).toBeDefined();
    expect(gym?.occurrences).toBe(2);
  });

  it('reconciles active recurring schedules 1-to-1 with manual overlaps, avoids double-advancing, and skips duplicate externalRefs', () => {
    const recurring: RecurringItem[] = [
      {
        id: 'rec-netflix',
        name: 'Netflix',
        category: 'Subscriptions',
        type: 'Expense',
        amountSgd: 21.98,
        frequency: 'Monthly',
        nextDueDate: '2027-01-12', // already advanced by Log & Advance!
        active: true,
      },
      {
        id: 'rec-singtel',
        name: 'Singtel Fibre',
        category: 'Utilities & Telco',
        type: 'Expense',
        amountSgd: 45,
        frequency: 'Monthly',
        nextDueDate: '2026-11-10', // behind 2 months -> Nov & Dec should advance to Jan!
        active: true,
      },
    ];

    const existingTransactions: Transaction[] = [
      {
        id: 'txn-manual-netflix',
        date: '2026-12-10',
        type: 'Expense',
        category: 'Subscriptions',
        amountSgd: 21.98,
        note: 'Netflix (auto-logged)',
        recurringId: 'rec-netflix',
        importSource: 'manual',
      },
      {
        id: 'txn-already-imported',
        date: '2026-10-10',
        type: 'Expense',
        category: 'Utilities & Telco',
        amountSgd: 45,
        note: 'SINGTEL FIBRE OCT',
        externalRef: 'ref-already-imported',
      },
    ];

    const uploadedRows: ParsedBankRow[] = [
      {
        tempId: 'row-netflix',
        date: '2026-12-12',
        description: 'NETFLIX.COM SINGAPORE',
        amountSgd: 22.98, // slight drift
        direction: 'debit',
        type: 'Expense',
        category: 'Subscriptions',
        entryStatus: 'Cleared',
        accountName: 'UOB Preferred Visa',
        importSource: 'uob_cc_pdf',
        externalRef: 'ref-netflix-dec',
        isDuplicate: false,
        included: true,
      },
      {
        tempId: 'row-singtel-nov',
        date: '2026-11-11',
        description: 'GIRO SINGTEL FIBRE',
        amountSgd: 45,
        direction: 'debit',
        type: 'Expense',
        category: 'Utilities & Telco',
        entryStatus: 'Cleared',
        accountName: 'UOB One Account',
        importSource: 'uob_bank_pdf',
        externalRef: 'ref-singtel-nov',
        isDuplicate: false,
        included: true,
      },
      {
        tempId: 'row-singtel-dec',
        date: '2026-12-11',
        description: 'GIRO SINGTEL FIBRE',
        amountSgd: 45,
        direction: 'debit',
        type: 'Expense',
        category: 'Utilities & Telco',
        entryStatus: 'Cleared',
        accountName: 'UOB One Account',
        importSource: 'uob_bank_pdf',
        externalRef: 'ref-singtel-dec',
        isDuplicate: false,
        included: true,
      },
      {
        tempId: 'row-dup-ref',
        date: '2026-10-10',
        description: 'GIRO SINGTEL FIBRE',
        amountSgd: 45,
        direction: 'debit',
        type: 'Expense',
        category: 'Utilities & Telco',
        entryStatus: 'Cleared',
        accountName: 'UOB One Account',
        importSource: 'uob_bank_pdf',
        externalRef: 'ref-already-imported',
        isDuplicate: false,
        included: true,
      },
      {
        tempId: 'row-transfer',
        date: '2026-12-12',
        description: 'NETFLIX TRANSFER TEST',
        amountSgd: 21.98,
        direction: 'debit',
        type: 'Expense',
        category: 'Transfer',
        entryStatus: 'Transfer',
        accountName: 'UOB One Account',
        importSource: 'uob_bank_pdf',
        externalRef: 'ref-transfer',
        isDuplicate: false,
        included: true,
      },
    ];

    const proposals = reconcileBankRowsWithRecurring(
      uploadedRows,
      recurring,
      existingTransactions,
    );

    expect(proposals).toHaveLength(3);

    const netflixProp = proposals.find((p) => p.matchedRowTempId === 'row-netflix');
    expect(netflixProp?.recurringId).toBe('rec-netflix');
    expect(netflixProp?.overlappingTxnId).toBe('txn-manual-netflix');
    // Already advanced via Log & Advance -> MUST NOT double advance!
    expect(netflixProp?.willAdvanceDueDate).toBe(false);
    expect(netflixProp?.proposedNextDueDate).toBe('2027-01-12');
    // Amount drift flagged with opt-in updateScheduleAmount defaulting false
    expect(netflixProp?.amountDrifted).toBe(true);
    expect(netflixProp?.updateScheduleAmount).toBe(false);

    const singtelNov = proposals.find(
      (p) => p.matchedRowTempId === 'row-singtel-nov',
    );
    const singtelDec = proposals.find(
      (p) => p.matchedRowTempId === 'row-singtel-dec',
    );
    expect(singtelNov?.proposedNextDueDate).toBe('2026-12-10');
    expect(singtelDec?.proposedNextDueDate).toBe('2027-01-10');
    expect(singtelDec?.willAdvanceDueDate).toBe(true);

    // Duplicate externalRef and Transfer rows must be excluded
    expect(proposals.some((p) => p.matchedRowTempId === 'row-dup-ref')).toBe(false);
    expect(proposals.some((p) => p.matchedRowTempId === 'row-transfer')).toBe(false);
  });
});

