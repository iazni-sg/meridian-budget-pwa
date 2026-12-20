import { describe, expect, it } from 'vitest';
import type { Transaction } from '../../types/finance';
import { parseSpendeeCsv, spendeeRowToTransaction } from '../spendeeImporter';

const HEADER = 'Date,Wallet,Type,Category name,Amount,Currency,Note,Labels,Author';

function makeExisting(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: 'txn-existing-1',
    date: '2026-12-05',
    type: 'Expense',
    category: 'Groceries',
    amountSgd: 22.5,
    note: 'NTUC FAIRPRICE',
    account: 'Spendee Wallet',
    externalRef: 'spendee-deadbeef',
    entryStatus: 'Cleared',
    ...overrides,
  };
}

describe('parseSpendeeCsv', () => {
  it('parses SGD expenses and income, mapping wallet to account and author to owner', () => {
    const csv = [
      HEADER,
      '05/12/2026,DBS Main,Expense,Groceries,-22.50,SGD,NTUC FAIRPRICE,weekly,I. M.',
      '2026-12-01,DBS Main,Income,Salary,5000.00,SGD,"Salary, December",payroll,I. M.',
    ].join('\n');

    const result = parseSpendeeCsv(csv);
    expect(result.skippedRows).toBe(0);
    expect(result.transactions).toHaveLength(2);

    const [expense, income] = result.transactions;
    expect(expense).toMatchObject({
      date: '2026-12-05',
      type: 'Expense',
      category: 'Groceries',
      amountSgd: 22.5,
      amountNative: 22.5,
      currency: 'SGD',
      note: 'NTUC FAIRPRICE',
      labels: ['weekly'],
      account: 'DBS Main',
      owner: 'I. M.',
      importSource: 'Spendee-CSV',
      isDuplicate: false,
    });
    expect(income).toMatchObject({
      date: '2026-12-01',
      type: 'Income',
      category: 'Salary',
      amountSgd: 5000,
      note: 'Salary, December',
    });
    expect(expense.id).toMatch(/^spendee-[0-9a-f]{8}$/);
    expect(spendeeRowToTransaction(expense)).toMatchObject({
      id: expense.id,
      externalRef: expense.externalRef,
      account: 'DBS Main',
      owner: 'I. M.',
      entryStatus: 'Cleared',
    });
  });

  it('flags non-SGD rows, converts only with an fx rate, and keeps native amount otherwise', () => {
    const csv = [
      HEADER,
      '10/12/2026,Travel Card,Expense,Travel,-100.00,USD,Hotel Singapore,work,A. R.',
    ].join('\n');

    const unconverted = parseSpendeeCsv(csv);
    expect(unconverted.nonSgdRows).toBe(1);
    expect(unconverted.transactions[0]).toMatchObject({
      category: 'Holiday Trips',
      currency: 'USD',
      amountNative: 100,
      amountSgd: 100,
      needsFxConversion: true,
    });
    expect(unconverted.warnings.join(' ')).toContain('needsFxConversion');

    const converted = parseSpendeeCsv(csv, { fxToSgd: { USD: 1.34 } });
    expect(converted.transactions[0].amountSgd).toBe(134);
    expect(converted.transactions[0].needsFxConversion).toBe(true);
  });

  it('sanitizes formula-injection attempts in note and category text', () => {
    const csv = [
      HEADER,
      '07/12/2026,Wallet,Expense,=CMD|TEST SHOP,-9.99,SGD,+1+1 coffee,,I. M.',
    ].join('\n');

    const result = parseSpendeeCsv(csv);
    const [row] = result.transactions;
    expect(row.note).toBe("'+1+1 coffee");
    expect(row.category).toBe('Other Expense');
    expect(row.unmappedCategory).toBe("'=CMD|TEST SHOP");
    expect(result.unmappedCategories).toEqual(["'=CMD|TEST SHOP"]);
  });

  it('skips malformed dates and zero amounts, and infers type from sign when Type is blank', () => {
    const csv = [
      HEADER,
      '32/13/2026,Wallet,Expense,Groceries,-10.00,SGD,Bad date,,I. M.',
      'not-a-date,Wallet,Expense,Groceries,-10.00,SGD,Bad date two,,I. M.',
      '08/12/2026,Wallet,Expense,Groceries,0,SGD,Zero amount,,I. M.',
      '09/12/2026,Wallet,,Dining,18.90,SGD,Hawker lunch,,I. M.',
      '09/12/2026,Wallet,,Dining,-18.90,SGD,Hawker dinner,,I. M.',
    ].join('\n');

    const result = parseSpendeeCsv(csv);
    expect(result.skippedRows).toBe(3);
    expect(result.transactions).toHaveLength(2);
    expect(result.transactions[0].type).toBe('Income');
    expect(result.transactions[1].type).toBe('Expense');
    expect(result.warnings.join(' ')).toContain('Skipped 3 row(s)');
  });

  it('marks duplicates against existing transactions and within the same batch', () => {
    const csv = [
      HEADER,
      '05/12/2026,Spendee Wallet,Expense,Groceries,-22.50,SGD,NTUC FAIRPRICE,,I. M.',
      '06/12/2026,Spendee Wallet,Expense,Groceries,-10.00,SGD,Unique shop,,I. M.',
      '06/12/2026,Spendee Wallet,Expense,Groceries,-10.00,SGD,Unique shop,,I. M.',
    ].join('\n');

    const result = parseSpendeeCsv(csv, { existingTransactions: [makeExisting()] });
    expect(result.transactions[0].isDuplicate).toBe(true);
    expect(result.transactions[1].isDuplicate).toBe(false);
    expect(result.transactions[2].isDuplicate).toBe(true);
  });

  it('falls back unmapped categories by type and honours categoryMap overrides', () => {
    const csv = [
      HEADER,
      '11/12/2026,Wallet,Expense,Pet Supplies,-40.00,SGD,Vet visit,,I. M.',
      '11/12/2026,Wallet,Income,Cashback,-? ,SGD,Placeholder,,I. M.',
    ].join('\n');
    const withBadAmount = csv.replace('-? ', '12.30');

    const overridden = parseSpendeeCsv(withBadAmount, {
      categoryMap: { 'Pet Supplies': 'Shopping & Lifestyle' },
    });
    expect(overridden.transactions[0].category).toBe('Shopping & Lifestyle');
    expect(overridden.transactions[0].unmappedCategory).toBeUndefined();
    expect(overridden.transactions[1].category).toBe('Other Income');
    expect(overridden.unmappedCategories).toEqual(['Cashback']);
  });

  it('returns an empty result with warnings for empty input and missing headers', () => {
    expect(parseSpendeeCsv('')).toMatchObject({ transactions: [], skippedRows: 0 });
    const noHeader = parseSpendeeCsv('a,b,c\n1,2,3');
    expect(noHeader.transactions).toHaveLength(0);
    expect(noHeader.warnings.join(' ')).toContain('No header row');
  });
});
