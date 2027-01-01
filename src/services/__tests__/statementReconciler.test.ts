import { describe, expect, it } from 'vitest';
import type { ParsedBankRow, Transaction } from '../../types/finance';
import {
  buildHybridMergedTransaction,
  findLedgerConflicts,
  findStatementConflicts,
  parseDismissedConflictPairs,
  serializeDismissedConflictPairs,
  statementConflictPairKey,
  MAX_DISMISSED_CONFLICT_PAIRS,
} from '../statementReconciler';

let seq = 0;

function makeTxn(overrides: Partial<Transaction> = {}): Transaction {
  seq += 1;
  return {
    id: `txn-synth-${seq}`,
    date: '2027-01-10',
    type: 'Expense',
    category: 'Dining',
    amountSgd: 12.5,
    note: 'Synthetic coffee',
    ...overrides,
  };
}

function makeRow(overrides: Partial<ParsedBankRow> = {}): ParsedBankRow {
  seq += 1;
  return {
    tempId: `row-synth-${seq}`,
    date: '2027-01-10',
    description: 'SYNTHETIC MERCHANT',
    amountSgd: 12.5,
    direction: 'debit',
    type: 'Expense',
    category: 'Dining',
    entryStatus: 'Cleared',
    accountName: 'Synthetic Card A',
    importSource: 'Synthetic Bank CSV',
    externalRef: `synth-ref-${seq}`,
    isDuplicate: false,
    included: true,
    ...overrides,
  };
}

describe('statementReconciler — findStatementConflicts', () => {
  it('matches exact SGD amount on the same day as a High confidence conflict', () => {
    const txn = makeTxn({ id: 'tap-same-day', date: '2027-01-10', amountSgd: 12.5 });
    const row = makeRow({ date: '2027-01-10', amountSgd: 12.5, accountName: 'Synthetic Card A' });

    const matches = findStatementConflicts({
      existingTransactions: [txn],
      statementRows: [row],
    });

    expect(matches).toHaveLength(1);
    expect(matches[0].transaction.id).toBe('tap-same-day');
    expect(matches[0].row.tempId).toBe(row.tempId);
    expect(matches[0].confidence).toBe('high');
    expect(matches[0].score).toBeGreaterThanOrEqual(85);
    expect(matches[0].dayDelta).toBe(0);
    expect(matches[0].matchedDateField).toBe('date');
    expect(matches[0].amountMatch).toBe('exact');
    expect(matches[0].reasons).toContain('Same day');
  });

  it('explains delayed posting with a +2d post delay reason and card boost', () => {
    const txn = makeTxn({
      id: 'tap-delayed',
      date: '2027-01-10',
      amountSgd: 18,
      account: 'Synthetic Card A',
    });
    const row = makeRow({
      date: '2027-01-12',
      amountSgd: 18,
      accountName: 'synthetic card a',
    });

    const matches = findStatementConflicts({
      existingTransactions: [txn],
      statementRows: [row],
    });

    expect(matches).toHaveLength(1);
    expect(matches[0].dayDelta).toBe(2);
    expect(matches[0].reasons).toContain('+2d post delay');
    expect(matches[0].reasons).toContain('Same card');
    expect(matches[0].confidence).toBe('high');
  });

  it('allows a possible-tier match for an exact amount 2 days later without same card', () => {
    const txn = makeTxn({ date: '2027-01-10', amountSgd: 25, account: 'Wallet Tap' });
    const row = makeRow({ date: '2027-01-12', amountSgd: 25, accountName: 'Other Card' });

    const matches = findStatementConflicts({
      existingTransactions: [txn],
      statementRows: [row],
    });

    expect(matches).toHaveLength(1);
    expect(matches[0].confidence).toBe('possible');
    expect(matches[0].score).toBeGreaterThanOrEqual(60);
    expect(matches[0].score).toBeLessThan(85);
  });

  it('enforces the -1 to +5 day window and checks postDate as a second candidate', () => {
    const plusFiveTxn = makeTxn({ id: 'tap-plus-5', date: '2027-01-10', amountSgd: 30 });
    const plusFiveRow = makeRow({ date: '2027-01-15', amountSgd: 30, externalRef: 'ref-plus5' });
    const minusOneTxn = makeTxn({ id: 'tap-minus-1', date: '2027-01-10', amountSgd: 31 });
    const minusOneRow = makeRow({ date: '2027-01-09', amountSgd: 31, externalRef: 'ref-minus1' });
    const dateOutsideButPostDateInside = makeRow({
      date: '2027-01-16',
      postDate: '2027-01-15',
      amountSgd: 32,
      externalRef: 'ref-postdate',
    });
    const postDateTxn = makeTxn({ id: 'tap-postdate', date: '2027-01-10', amountSgd: 32 });
    const tooFarTxn = makeTxn({ id: 'tap-too-far', date: '2027-01-10', amountSgd: 33 });
    const tooFarRow = makeRow({
      date: '2027-01-16',
      postDate: '2027-01-17',
      amountSgd: 33,
      externalRef: 'ref-too-far',
    });
    const tooEarlyTxn = makeTxn({ id: 'tap-too-early', date: '2027-01-10', amountSgd: 34 });
    const tooEarlyRow = makeRow({ date: '2027-01-08', amountSgd: 34, externalRef: 'ref-too-early' });

    const matches = findStatementConflicts({
      existingTransactions: [
        plusFiveTxn,
        minusOneTxn,
        postDateTxn,
        tooFarTxn,
        tooEarlyTxn,
      ],
      statementRows: [
        plusFiveRow,
        minusOneRow,
        dateOutsideButPostDateInside,
        tooFarRow,
        tooEarlyRow,
      ],
    });

    expect(matches.map((m) => m.transaction.id).sort()).toEqual([
      'tap-minus-1',
      'tap-plus-5',
      'tap-postdate',
    ]);
    const postDateMatch = matches.find((m) => m.transaction.id === 'tap-postdate');
    expect(postDateMatch?.matchedDateField).toBe('postDate');
    expect(postDateMatch?.matchedDate).toBe('2027-01-15');
    expect(postDateMatch?.dayDelta).toBe(5);
    expect(matches.find((m) => m.transaction.id === 'tap-too-far')).toBeUndefined();
  });

  it('applies ±3% FX tolerance only when a foreign-currency note or indicator exists', () => {
    const txn = makeTxn({ id: 'tap-fx', date: '2027-01-10', amountSgd: 100, account: 'Card X' });
    const noIndicatorRow = makeRow({ date: '2027-01-10', amountSgd: 102, externalRef: 'ref-fx-none' });
    const indicatorRow = makeRow({
      date: '2027-01-10',
      amountSgd: 102,
      foreignCurrencyNote: 'USD 75.00',
      accountName: 'Card X',
      externalRef: 'ref-fx-indicator',
    });
    const outOfToleranceRow = makeRow({
      date: '2027-01-10',
      amountSgd: 103.5,
      foreignCurrencyNote: 'USD 76.00',
      externalRef: 'ref-fx-out',
    });
    const boundaryRow = makeRow({
      date: '2027-01-10',
      amountSgd: 97,
      foreignCurrencyNote: 'FX note EUR',
      externalRef: 'ref-fx-boundary',
    });

    const withoutIndicator = findStatementConflicts({
      existingTransactions: [txn],
      statementRows: [noIndicatorRow],
    });
    expect(withoutIndicator).toHaveLength(0);

    const withIndicator = findStatementConflicts({
      existingTransactions: [txn],
      statementRows: [indicatorRow],
    });
    expect(withIndicator).toHaveLength(1);
    expect(withIndicator[0].amountMatch).toBe('fx');
    expect(withIndicator[0].amountDiffPct).toBeCloseTo(2, 5);
    expect(withIndicator[0].reasons.some((r) => r.startsWith('FX ~2.0% diff'))).toBe(true);
    expect(withIndicator[0].confidence).toBe('possible');

    const withOutOfTolerance = findStatementConflicts({
      existingTransactions: [txn],
      statementRows: [outOfToleranceRow],
    });
    expect(withOutOfTolerance).toHaveLength(0);

    const withBoundary = findStatementConflicts({
      existingTransactions: [txn],
      statementRows: [boundaryRow],
    });
    expect(withBoundary).toHaveLength(1);
    expect(withBoundary[0].amountMatch).toBe('fx');
  });

  it('skips exact externalRef duplicates, mismatched types, and invalid dates', () => {
    const refTxn = makeTxn({ externalRef: 'REF-DUP-1', amountSgd: 10 });
    const refRow = makeRow({ externalRef: 'ref-dup-1', amountSgd: 10 });
    const incomeTxn = makeTxn({ type: 'Income', amountSgd: 11 });
    const expenseRow = makeRow({ type: 'Expense', amountSgd: 11 });
    const invalidTxn = makeTxn({ date: '2027-02-31', amountSgd: 12 });
    const invalidRow = makeRow({ date: '2027-01-10', amountSgd: 12 });

    const matches = findStatementConflicts({
      existingTransactions: [refTxn, incomeTxn, invalidTxn],
      statementRows: [refRow, expenseRow, invalidRow],
    });

    expect(matches).toHaveLength(0);
  });

  it('performs 1-to-1 greedy optimal matching by highest score', () => {
    const row = makeRow({ date: '2027-01-12', amountSgd: 20, accountName: 'Synthetic Card A' });
    const cardMatch = makeTxn({
      id: 'tap-card-match',
      date: '2027-01-10',
      amountSgd: 20,
      account: 'Synthetic Card A',
    });
    const closerDateDifferentCard = makeTxn({
      id: 'tap-closer-date',
      date: '2027-01-12',
      amountSgd: 20,
      account: 'Wallet Tap',
    });

    const matches = findStatementConflicts({
      existingTransactions: [closerDateDifferentCard, cardMatch],
      statementRows: [row],
    });

    expect(matches).toHaveLength(1);
    expect(matches[0].transaction.id).toBe('tap-card-match');

    const sharedTxn = makeTxn({ id: 'tap-only-one', date: '2027-01-10', amountSgd: 7 });
    const row1 = makeRow({ date: '2027-01-10', amountSgd: 7, externalRef: 'ref-row-1' });
    const row2 = makeRow({ date: '2027-01-11', amountSgd: 7, externalRef: 'ref-row-2' });
    const limited = findStatementConflicts({
      existingTransactions: [sharedTxn],
      statementRows: [row1, row2],
    });
    expect(limited).toHaveLength(1);
    expect(new Set(limited.map((m) => m.transaction.id)).size).toBe(1);
    expect(new Set(limited.map((m) => m.row.tempId)).size).toBe(1);
  });

  it('excludes dismissed conflict pairs', () => {
    const txn = makeTxn({ id: 'tap-dismissed', date: '2027-01-10', amountSgd: 15 });
    const row = makeRow({ date: '2027-01-10', amountSgd: 15, externalRef: 'ref-dismissed' });
    const pairKey = statementConflictPairKey(row, txn.id);

    expect(
      findStatementConflicts({
        existingTransactions: [txn],
        statementRows: [row],
        dismissedPairs: [pairKey],
      }),
    ).toHaveLength(0);

    expect(
      findStatementConflicts({
        existingTransactions: [txn],
        statementRows: [row],
        dismissedPairs: new Set([pairKey]),
      }),
    ).toHaveLength(0);

    expect(
      findStatementConflicts({
        existingTransactions: [txn],
        statementRows: [row],
        dismissedPairs: ['unrelated-pair'],
      }),
    ).toHaveLength(1);
  });

  it('treats shortcut-* tap refs as manual candidates, skips genuine bank-linked txns, and keeps foreground/ref dedupe behavior', () => {
    const shortcutTap = makeTxn({
      id: 'shortcut-tap-1',
      date: '2027-01-10',
      amountSgd: 45,
      note: 'Shortcut Kopi',
      account: 'Synthetic Card A',
      externalRef: 'shortcut-1a2b3c4d',
    });
    const bankRow = makeRow({
      date: '2027-01-12',
      amountSgd: 45,
      accountName: 'Synthetic Card A',
      externalRef: 'BANK-REF-SHORTCUT-1',
    });
    const shortcutMatches = findStatementConflicts({
      existingTransactions: [shortcutTap],
      statementRows: [bankRow],
    });
    expect(shortcutMatches).toHaveLength(1);
    expect(shortcutMatches[0].transaction.id).toBe('shortcut-tap-1');
    expect(shortcutMatches[0].confidence).toBe('high');

    const bankLinked = makeTxn({
      id: 'bank-linked-1',
      date: '2027-01-10',
      amountSgd: 46,
      externalRef: 'BANK-REF-OTHER',
    });
    const differentRefRow = makeRow({
      date: '2027-01-10',
      amountSgd: 46,
      externalRef: 'BANK-REF-DIFFERENT',
    });
    expect(
      findStatementConflicts({
        existingTransactions: [bankLinked],
        statementRows: [differentRefRow],
      }),
    ).toHaveLength(0);

    const exactRefRow = makeRow({
      date: '2027-01-10',
      amountSgd: 46,
      externalRef: 'bank-ref-other',
    });
    expect(
      findStatementConflicts({
        existingTransactions: [bankLinked],
        statementRows: [exactRefRow],
      }),
    ).toHaveLength(0);

    const foregroundTap = makeTxn({
      id: 'foreground-tap-1',
      date: '2027-01-10',
      amountSgd: 47,
    });
    const foregroundRow = makeRow({
      date: '2027-01-10',
      amountSgd: 47,
      externalRef: 'BANK-REF-FOREGROUND',
    });
    const foregroundMatches = findStatementConflicts({
      existingTransactions: [foregroundTap],
      statementRows: [foregroundRow],
    });
    expect(foregroundMatches).toHaveLength(1);
    expect(foregroundMatches[0].transaction.id).toBe('foreground-tap-1');
  });
});

describe('statementReconciler — buildHybridMergedTransaction', () => {
  it('preserves tap/manual fields and attaches bank reference, account, and Cleared status', () => {
    const tap = makeTxn({
      id: 'tap-preserve',
      date: '2027-01-10',
      type: 'Expense',
      category: 'Dining',
      subcategory: 'Coffee',
      amountSgd: 12.5,
      note: 'Morning kopi',
      owner: 'Owner A',
      splitGroupId: 'split-1',
      recurringId: 'rec-1',
      account: 'Apple Pay Wallet',
    });
    const row = makeRow({
      date: '2027-01-12',
      postDate: '2027-01-13',
      amountSgd: 12.5,
      accountName: 'Synthetic Card B',
      importSource: 'Synthetic Bank PDF',
      externalRef: 'bank-ref-999',
    });

    const merged = buildHybridMergedTransaction(tap, row);

    expect(merged).toEqual({
      id: 'tap-preserve',
      date: '2027-01-10',
      type: 'Expense',
      category: 'Dining',
      subcategory: 'Coffee',
      amountSgd: 12.5,
      note: 'Morning kopi',
      owner: 'Owner A',
      splitGroupId: 'split-1',
      recurringId: 'rec-1',
      account: 'Apple Pay Wallet',
      importSource: 'Synthetic Bank PDF',
      externalRef: 'bank-ref-999',
      entryStatus: 'Cleared',
    });
    expect(tap.externalRef).toBeUndefined();
    expect(tap.entryStatus).toBeUndefined();
  });

  it('attaches bank accountName when the tap account is blank or matched', () => {
    const blankTap = makeTxn({ id: 'tap-blank-account' });
    const matchedTap = makeTxn({ id: 'tap-matched-account', account: 'synthetic   card c' });
    const row = makeRow({ accountName: 'Synthetic Card C', externalRef: 'ref-card-c' });

    expect(buildHybridMergedTransaction(blankTap, row).account).toBe('Synthetic Card C');
    expect(buildHybridMergedTransaction(matchedTap, row).account).toBe('Synthetic Card C');
  });

  it('flips to bank postDate only when useBankPostDate is enabled', () => {
    const tap = makeTxn({ id: 'tap-date-toggle', date: '2027-01-10' });
    const rowWithPostDate = makeRow({ date: '2027-01-12', postDate: '2027-01-14' });
    const rowWithoutPostDate = makeRow({ date: '2027-01-12' });

    expect(buildHybridMergedTransaction(tap, rowWithPostDate).date).toBe('2027-01-10');
    expect(
      buildHybridMergedTransaction(tap, rowWithPostDate, { useBankPostDate: true }).date,
    ).toBe('2027-01-14');
    expect(
      buildHybridMergedTransaction(tap, rowWithoutPostDate, { useBankPostDate: true }).date,
    ).toBe('2027-01-12');
  });

  it('supports merging against a bank-linked Transaction from the ledger', () => {
    const tap = makeTxn({ id: 'tap-ledger', date: '2027-01-10', note: 'Tap note', category: 'Shopping' });
    const bankTxn = makeTxn({
      id: 'bank-ledger',
      date: '2027-01-12',
      note: 'BANK DESCRIPTION',
      category: 'Groceries',
      externalRef: 'bank-ledger-ref',
      account: 'Synthetic Card D',
      importSource: 'Synthetic Bank CSV',
      entryStatus: 'Cleared',
    });

    const merged = buildHybridMergedTransaction(tap, bankTxn, { useBankPostDate: true });

    expect(merged.id).toBe('tap-ledger');
    expect(merged.date).toBe('2027-01-12');
    expect(merged.category).toBe('Shopping');
    expect(merged.note).toBe('Tap note');
    expect(merged.externalRef).toBe('bank-ledger-ref');
    expect(merged.account).toBe('Synthetic Card D');
    expect(merged.entryStatus).toBe('Cleared');
  });
});

describe('statementReconciler — findLedgerConflicts', () => {
  it('finds tap-vs-bank transaction conflicts in the ledger with 1-to-1 matching', () => {
    const manual = makeTxn({
      id: 'manual-ledger-1',
      date: '2027-01-10',
      amountSgd: 14.2,
      account: 'Synthetic Card A',
    });
    const bank = makeTxn({
      id: 'bank-ledger-1',
      date: '2027-01-12',
      amountSgd: 14.2,
      account: 'Synthetic Card A',
      externalRef: 'bank-ref-ledger-1',
      importSource: 'Synthetic Bank CSV',
      entryStatus: 'Cleared',
    });
    const otherBank = makeTxn({
      id: 'bank-ledger-2',
      date: '2027-01-12',
      amountSgd: 14.2,
      externalRef: 'bank-ref-ledger-2',
      entryStatus: 'Cleared',
    });

    const conflicts = findLedgerConflicts({
      transactions: [manual, bank, otherBank],
    });

    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].manualTransaction.id).toBe('manual-ledger-1');
    expect(conflicts[0].bankTransaction.id).toBe('bank-ledger-1');
    expect(conflicts[0].dayDelta).toBe(2);
    expect(conflicts[0].reasons).toContain('+2d post delay');
    expect(conflicts[0].reasons).toContain('Same card');
    expect(conflicts[0].confidence).toBe('high');
  });

  it('ignores pairs where both rows are bank-linked or both are manual, and suppresses dismissed pairs', () => {
    const manual1 = makeTxn({ id: 'manual-a', date: '2027-01-10', amountSgd: 20 });
    const manual2 = makeTxn({ id: 'manual-b', date: '2027-01-10', amountSgd: 21 });
    const bank1 = makeTxn({
      id: 'bank-a',
      date: '2027-01-10',
      amountSgd: 20,
      externalRef: 'ref-bank-a',
    });
    const bank2 = makeTxn({
      id: 'bank-b',
      date: '2027-01-10',
      amountSgd: 21,
      externalRef: 'ref-bank-b',
    });

    const all = findLedgerConflicts({ transactions: [manual1, manual2, bank1, bank2] });
    expect(all).toHaveLength(2);
    expect(all.every((c) => c.manualTransaction.id.startsWith('manual-'))).toBe(true);
    expect(all.every((c) => c.bankTransaction.id.startsWith('bank-'))).toBe(true);

    const dismissed = all.map((c) => c.pairKey);
    expect(
      findLedgerConflicts({
        transactions: [manual1, manual2, bank1, bank2],
        dismissedPairs: dismissed,
      }),
    ).toHaveLength(0);
  });

  it('applies FX tolerance gating in ledger conflicts', () => {
    const manual = makeTxn({ id: 'manual-fx', date: '2027-01-10', amountSgd: 100, note: 'USD purchase' });
    const bankWithoutFx = makeTxn({
      id: 'bank-fx-plain',
      date: '2027-01-10',
      amountSgd: 102.5,
      note: 'Synthetic Merchant',
      externalRef: 'ref-fx-plain',
    });
    const bankWithFx = makeTxn({
      id: 'bank-fx-note',
      date: '2027-01-10',
      amountSgd: 102.5,
      note: 'Synthetic Merchant (USD 75)',
      externalRef: 'ref-fx-note',
    });

    const matches = findLedgerConflicts({
      transactions: [manual, bankWithoutFx, bankWithFx],
    });

    expect(matches).toHaveLength(1);
    expect(matches[0].manualTransaction.id).toBe('manual-fx');
    expect(matches[0].bankTransaction.id).toBe('bank-fx-note');
    expect(matches[0].amountMatch).toBe('fx');
  });

  it('classifies shortcut-* refs as manual-side while genuine refs stay bank-side', () => {
    const shortcutTap = makeTxn({
      id: 'shortcut-ledger-tap',
      date: '2027-01-10',
      amountSgd: 22,
      note: 'Synthetic shortcut tap',
      externalRef: 'shortcut-9f8e7d6c',
    });
    const bank = makeTxn({
      id: 'bank-ledger-shortcut',
      date: '2027-01-11',
      amountSgd: 22,
      note: 'Synthetic bank row',
      externalRef: 'BANK-SHORTCUT-1',
      entryStatus: 'Cleared',
    });
    const conflicts = findLedgerConflicts({
      transactions: [shortcutTap, bank],
    });
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].manualTransaction.id).toBe('shortcut-ledger-tap');
    expect(conflicts[0].bankTransaction.id).toBe('bank-ledger-shortcut');

    const secondShortcut = makeTxn({
      id: 'shortcut-ledger-tap-2',
      date: '2027-01-10',
      amountSgd: 22,
      externalRef: 'shortcut-aaaa1111',
    });
    expect(
      findLedgerConflicts({ transactions: [shortcutTap, secondShortcut] }),
    ).toHaveLength(0);

    const bankTwoUnrelated = makeTxn({
      id: 'bank-ledger-two',
      date: '2027-01-15',
      amountSgd: 22,
      note: 'Completely Different Vendor',
      account: 'Other Card',
      externalRef: 'BANK-SHORTCUT-2',
    });
    expect(
      findLedgerConflicts({ transactions: [bank, bankTwoUnrelated] }),
    ).toHaveLength(0);

    const bankTwoOverlap = makeTxn({
      id: 'bank-ledger-overlap',
      date: '2027-01-12',
      amountSgd: 22,
      note: 'Synthetic bank row',
      account: bank.account,
      externalRef: 'BANK-CSV-OVERLAP-1',
    });
    const overlapMatches = findLedgerConflicts({
      transactions: [bank, bankTwoOverlap],
    });
    expect(overlapMatches).toHaveLength(1);
    expect(overlapMatches[0].conflictKind).toBe('bank_vs_bank');
    expect(overlapMatches[0].reasons).toContain('Merchant match');
  });

  it('uses merchant text similarity to break ties between same-day same-amount transactions', () => {
    const starbucksTap = makeTxn({
      id: 'tap-sbux',
      date: '2027-01-10',
      amountSgd: 7.8,
      note: 'Starbucks ION Orchard',
      account: 'UOB Preferred Visa',
    });
    const yakunTap = makeTxn({
      id: 'tap-yakun',
      date: '2027-01-10',
      amountSgd: 7.8,
      note: 'Ya Kun Kaya Toast',
      account: 'UOB Preferred Visa',
    });
    const starbucksRow = makeRow({
      tempId: 'row-sbux',
      date: '2027-01-10',
      amountSgd: 7.8,
      description: 'STARBUCKS*SG 1234',
      accountName: 'UOB Preferred Visa',
      externalRef: 'REF-SBUX',
    });

    const matches = findStatementConflicts({
      existingTransactions: [yakunTap, starbucksTap],
      statementRows: [starbucksRow],
    });
    expect(matches).toHaveLength(1);
    expect(matches[0].transaction.id).toBe('tap-sbux');
    expect(matches[0].reasons).toContain('Merchant match');
  });
});

describe('statementReconciler — dismissed conflict pair persistence', () => {
  it('round-trips and deduplicates pair keys', () => {
    const raw = [' b::c ', 'a::b', 'a::b', '', '  '];
    const serialized = serializeDismissedConflictPairs(raw);
    expect(serialized.startsWith('[')).toBe(true);
    expect(parseDismissedConflictPairs(serialized)).toEqual(['b::c', 'a::b']);
  });

  it('caps serialized and parsed dismissal keys at 200', () => {
    const many = Array.from({ length: 250 }, (_, i) => `key-${i}::pair-${i}`);
    const serialized = serializeDismissedConflictPairs(many);
    const parsedFromSerialized = parseDismissedConflictPairs(serialized);
    expect(parsedFromSerialized).toHaveLength(MAX_DISMISSED_CONFLICT_PAIRS);
    expect(parsedFromSerialized).toHaveLength(200);
    expect(parsedFromSerialized[0]).toBe('key-0::pair-0');
    expect(parsedFromSerialized[199]).toBe('key-199::pair-199');

    const legacyDelimited = many.join('\n');
    expect(parseDismissedConflictPairs(legacyDelimited)).toHaveLength(200);
    expect(parseDismissedConflictPairs(',,,')).toEqual([]);
    expect(parseDismissedConflictPairs(null)).toEqual([]);
    expect(parseDismissedConflictPairs('not-json')).toEqual(['not-json']);
  });

  it('serializes safely as a Sheet cell value (no formula trigger)', () => {
    const serialized = serializeDismissedConflictPairs(['=SUM(A1:A2)::@cmd', '+1::pair']);
    expect(/^[=+\-@\t\r]/.test(serialized)).toBe(false);
    expect(parseDismissedConflictPairs(serialized)).toEqual(['=SUM(A1:A2)::@cmd', '+1::pair']);
  });
});
