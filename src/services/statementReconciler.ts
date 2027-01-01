import type { ParsedBankRow, Transaction, TransactionType } from '../types/finance';
import { normalizeMerchantStem } from './recurringDetector';

export const MATCH_WINDOW_MIN_DAYS = -1;
export const MATCH_WINDOW_MAX_DAYS = 5;
export const FX_TOLERANCE_PCT = 3;
export const HIGH_CONFIDENCE_MIN_SCORE = 85;
export const MIN_CONFLICT_SCORE = 60;
export const MAX_DISMISSED_CONFLICT_PAIRS = 200;

export type ConflictConfidence = 'high' | 'possible';
export type ConflictAmountMatch = 'exact' | 'fx';
export type MatchedDateField = 'date' | 'postDate';
export type ConflictKind = 'tap_vs_bank' | 'bank_vs_bank';

export interface StatementConflictMatch {
  pairKey: string;
  row: ParsedBankRow;
  transaction: Transaction;
  score: number;
  confidence: ConflictConfidence;
  reasons: string[];
  dayDelta: number;
  matchedDateField: MatchedDateField;
  matchedDate: string;
  amountDiffPct: number;
  amountMatch: ConflictAmountMatch;
}

export interface LedgerConflict {
  pairKey: string;
  conflictKind: ConflictKind;
  manualTransaction: Transaction;
  bankTransaction: Transaction;
  score: number;
  confidence: ConflictConfidence;
  reasons: string[];
  dayDelta: number;
  matchedDateField: MatchedDateField;
  matchedDate: string;
  amountDiffPct: number;
  amountMatch: ConflictAmountMatch;
}

export interface FindStatementConflictsInput {
  existingTransactions: ReadonlyArray<Transaction>;
  statementRows: ReadonlyArray<ParsedBankRow>;
  dismissedPairs?: Iterable<string> | ReadonlySet<string> | string | null;
}

export interface FindLedgerConflictsInput {
  transactions: ReadonlyArray<Transaction>;
  dismissedPairs?: Iterable<string> | ReadonlySet<string> | string | null;
}

export interface HybridMergeOptions {
  useBankPostDate?: boolean;
}

interface DateCandidate {
  field: MatchedDateField;
  date: string;
}

interface MatchEvaluation {
  score: number;
  confidence: ConflictConfidence;
  reasons: string[];
  dayDelta: number;
  matchedDateField: MatchedDateField;
  matchedDate: string;
  amountDiffPct: number;
  amountMatch: ConflictAmountMatch;
  merchantMatched: boolean;
}

interface ConflictCandidate<TRow> {
  rowIndex: number;
  txnIndex: number;
  row: TRow;
  transaction: Transaction;
  evaluation: MatchEvaluation;
  pairKey: string;
}

const DAY_MS = 86_400_000;
const SHORTCUT_EXTERNAL_REF_PREFIX = 'shortcut-';
const FX_INDICATOR_RE =
  /\b(?:FX|foreign(?:\s+currency)?|USD|EUR|GBP|JPY|MYR|HKD|AUD|CAD|CHF|CNH|CNY|THB|KRW|TWD|IDR|VND|INR|NZD)\b/i;

/**
 * Background iOS Shortcut captures attach `shortcut-<uuid>` as a local
 * idempotency reference, not as a bank statement reference. They remain
 * manual-side candidates for reconciliation until merged with a real bank ref.
 */
function isShortcutCaptureRef(ref: string | undefined): boolean {
  return (ref ?? '').trim().toLowerCase().startsWith(SHORTCUT_EXTERNAL_REF_PREFIX);
}

function parseDateUtc(value: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const ms = Date.UTC(year, month - 1, day);
  const d = new Date(ms);
  if (
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() !== month - 1 ||
    d.getUTCDate() !== day
  ) {
    return null;
  }
  return ms;
}

function round2(n: number): number {
  return Number(n.toFixed(2));
}

export function makeConflictPairKey(a: string, b: string): string {
  const first = a.trim();
  const second = b.trim();
  const [left, right] = first <= second ? [first, second] : [second, first];
  return `${encodeURIComponent(left)}::${encodeURIComponent(right)}`;
}

export function statementConflictPairKey(
  row: Pick<ParsedBankRow, 'externalRef' | 'tempId'>,
  transactionId: string,
): string {
  const ref = row.externalRef?.trim().toLowerCase();
  const rowKey = ref ? `ref:${ref}` : `row:${row.tempId.trim()}`;
  return makeConflictPairKey(`id:${transactionId.trim()}`, rowKey);
}

export function ledgerConflictPairKey(
  firstTransaction: Pick<Transaction, 'id' | 'externalRef'>,
  secondTransaction: Pick<Transaction, 'id' | 'externalRef'>,
): string {
  const keyFor = (txn: Pick<Transaction, 'id' | 'externalRef'>): string => {
    const ref = txn.externalRef?.trim().toLowerCase();
    return ref && !isShortcutCaptureRef(ref)
      ? `ref:${ref}`
      : `id:${txn.id.trim()}`;
  };
  return makeConflictPairKey(keyFor(firstTransaction), keyFor(secondTransaction));
}

function normalizeAccountKey(value: string | undefined): string {
  return (value ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '');
}

function accountsMatch(a: string | undefined, b: string | undefined): boolean {
  const left = normalizeAccountKey(a);
  const right = normalizeAccountKey(b);
  if (!left || !right) return false;
  if (left === right) return true;
  const shorter = left.length <= right.length ? left : right;
  const longer = left.length <= right.length ? right : left;
  return shorter.length >= 4 && longer.includes(shorter);
}

const MERCHANT_STOP_WORDS = new Set([
  'SG',
  'SGP',
  'SINGAPORE',
  'PTE',
  'LTD',
  'POS',
  'CARD',
  'TXN',
  'PAYMENT',
  'DEBIT',
  'CREDIT',
  'PAYNOW',
  'FAST',
  'GIRO',
  'BANK',
  'TRANSFER',
  'THE',
  'AND',
]);

function merchantTokens(raw: string | undefined): string[] {
  const stem = normalizeMerchantStem(raw ?? '');
  if (!stem) return [];
  return stem
    .split(/\s+/)
    .map((tok) => tok.replace(/[^A-Z0-9]/g, ''))
    .filter((tok) => tok.length >= 3 && !MERCHANT_STOP_WORDS.has(tok));
}

function merchantsMatch(
  leftRaw: string | undefined,
  rightRaw: string | undefined,
): boolean {
  const leftCompact = merchantTokens(leftRaw).join('');
  const rightCompact = merchantTokens(rightRaw).join('');
  if (!leftCompact || !rightCompact) return false;
  if (leftCompact === rightCompact) return true;
  const shorter =
    leftCompact.length <= rightCompact.length ? leftCompact : rightCompact;
  const longer =
    leftCompact.length <= rightCompact.length ? rightCompact : leftCompact;
  if (shorter.length >= 4 && longer.includes(shorter)) return true;

  const leftSet = new Set(merchantTokens(leftRaw));
  const rightSet = new Set(merchantTokens(rightRaw));
  if (leftSet.size === 0 || rightSet.size === 0) return false;
  let shared = 0;
  for (const tok of leftSet) {
    if (rightSet.has(tok)) shared += 1;
  }
  const minSize = Math.min(leftSet.size, rightSet.size);
  return minSize > 0 && shared / minSize >= 0.5;
}

function hasFxIndicator(text: string): boolean {
  return FX_INDICATOR_RE.test(text);
}

function dateBonusForAbsDays(absDays: number): number {
  if (absDays === 0) return 20;
  if (absDays === 1) return 16;
  if (absDays === 2) return 12;
  if (absDays === 3) return 9;
  if (absDays === 4) return 6;
  return 3;
}

function evaluatePair(
  manual: {
    date: string;
    amountSgd: number;
    type: TransactionType;
    account?: string;
    note?: string;
  },
  bank: {
    dates: DateCandidate[];
    amountSgd: number;
    type: TransactionType;
    accountName?: string;
    fxText: string;
    description?: string;
  },
  opts: {
    minDays?: number;
    maxDays?: number;
    requireStrongSignal?: boolean;
  } = {},
): MatchEvaluation | null {
  if (!Number.isFinite(manual.amountSgd) || manual.amountSgd <= 0) return null;
  if (!Number.isFinite(bank.amountSgd) || bank.amountSgd <= 0) return null;
  if (manual.type !== bank.type) return null;

  const manualMs = parseDateUtc(manual.date);
  if (manualMs === null) return null;

  const exactAmount =
    Math.round(manual.amountSgd * 100) === Math.round(bank.amountSgd * 100);
  let amountDiffPct = 0;
  if (!exactAmount) {
    if (!hasFxIndicator(bank.fxText)) return null;
    amountDiffPct =
      (Math.abs(bank.amountSgd - manual.amountSgd) / manual.amountSgd) * 100;
    if (amountDiffPct > FX_TOLERANCE_PCT + 1e-9) return null;
  }

  const minDays = opts.minDays ?? MATCH_WINDOW_MIN_DAYS;
  const maxDays = opts.maxDays ?? MATCH_WINDOW_MAX_DAYS;
  let bestDate: { candidate: DateCandidate; delta: number; absDays: number } | null =
    null;
  for (const candidate of bank.dates) {
    const bankMs = parseDateUtc(candidate.date);
    if (bankMs === null) continue;
    const delta = Math.round((bankMs - manualMs) / DAY_MS);
    if (delta < minDays || delta > maxDays) continue;
    const absDays = Math.abs(delta);
    if (!bestDate || absDays < bestDate.absDays) {
      bestDate = { candidate, delta, absDays };
    }
  }
  if (!bestDate) return null;

  const sameCard = accountsMatch(bank.accountName, manual.account);
  const merchantMatched = merchantsMatch(manual.note, bank.description);
  if (opts.requireStrongSignal && !merchantMatched && !(sameCard && bestDate.absDays <= 2)) {
    return null;
  }

  const baseScore = exactAmount ? 70 : 52;
  const score = Math.min(
    100,
    baseScore + dateBonusForAbsDays(bestDate.absDays) + (sameCard ? 10 : 0),
  );
  if (score < MIN_CONFLICT_SCORE) return null;

  const reasons: string[] = [];
  if (exactAmount) {
    reasons.push('Exact amount');
  } else {
    reasons.push(`FX ~${amountDiffPct.toFixed(1)}% diff`);
  }
  const delta = bestDate.delta;
  reasons.push(
    delta === 0 ? 'Same day' : `${delta > 0 ? '+' : ''}${delta}d post delay`,
  );
  if (sameCard) reasons.push('Same card');
  if (merchantMatched) reasons.push('Merchant match');

  return {
    score,
    confidence: score >= HIGH_CONFIDENCE_MIN_SCORE ? 'high' : 'possible',
    reasons,
    dayDelta: delta,
    matchedDateField: bestDate.candidate.field,
    matchedDate: bestDate.candidate.date,
    amountDiffPct: round2(amountDiffPct),
    amountMatch: exactAmount ? 'exact' : 'fx',
    merchantMatched,
  };
}

function normalizePairList(items: Iterable<string>): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    if (typeof item !== 'string') continue;
    const key = item.trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(key);
    if (out.length >= MAX_DISMISSED_CONFLICT_PAIRS) break;
  }
  return out;
}

export function parseDismissedConflictPairs(
  raw: string | null | undefined,
): string[] {
  if (typeof raw !== 'string') return [];
  const trimmed = raw.trim();
  if (!trimmed) return [];
  if (trimmed.startsWith('[')) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (!Array.isArray(parsed)) return [];
      return normalizePairList(
        parsed.filter((item): item is string => typeof item === 'string'),
      );
    } catch {
      return [];
    }
  }
  return normalizePairList(trimmed.split(/[\r\n,]+/));
}

export function serializeDismissedConflictPairs(
  pairs: Iterable<string>,
): string {
  return JSON.stringify(normalizePairList(pairs));
}

function toDismissedSet(
  input: Iterable<string> | ReadonlySet<string> | string | null | undefined,
): Set<string> {
  if (!input) return new Set();
  if (typeof input === 'string') {
    return new Set(parseDismissedConflictPairs(input));
  }
  return new Set(normalizePairList(input));
}

function rowDateCandidates(row: ParsedBankRow): DateCandidate[] {
  const dates: DateCandidate[] = [{ field: 'date', date: row.date }];
  if (row.postDate && row.postDate.trim()) {
    dates.push({ field: 'postDate', date: row.postDate });
  }
  return dates;
}

function compareCandidates<T>(
  a: ConflictCandidate<T>,
  b: ConflictCandidate<T>,
): number {
  if (b.evaluation.score !== a.evaluation.score) {
    return b.evaluation.score - a.evaluation.score;
  }
  if (b.evaluation.merchantMatched !== a.evaluation.merchantMatched) {
    return b.evaluation.merchantMatched ? 1 : -1;
  }
  const absDeltaDiff =
    Math.abs(a.evaluation.dayDelta) - Math.abs(b.evaluation.dayDelta);
  if (absDeltaDiff !== 0) return absDeltaDiff;
  if (a.evaluation.amountDiffPct !== b.evaluation.amountDiffPct) {
    return a.evaluation.amountDiffPct - b.evaluation.amountDiffPct;
  }
  if (a.rowIndex !== b.rowIndex) return a.rowIndex - b.rowIndex;
  return a.txnIndex - b.txnIndex;
}

function selectGreedyMatches<T>(
  candidates: ConflictCandidate<T>[],
): ConflictCandidate<T>[] {
  candidates.sort(compareCandidates);
  const usedRows = new Set<number>();
  const usedTxns = new Set<number>();
  const selected: ConflictCandidate<T>[] = [];
  for (const candidate of candidates) {
    if (usedRows.has(candidate.rowIndex) || usedTxns.has(candidate.txnIndex)) {
      continue;
    }
    usedRows.add(candidate.rowIndex);
    usedTxns.add(candidate.txnIndex);
    selected.push(candidate);
  }
  selected.sort(
    (a, b) => a.rowIndex - b.rowIndex || a.txnIndex - b.txnIndex,
  );
  return selected;
}

export function findStatementConflicts(
  input: FindStatementConflictsInput,
): StatementConflictMatch[] {
  const dismissed = toDismissedSet(input.dismissedPairs);
  const candidates: ConflictCandidate<ParsedBankRow>[] = [];

  for (let rowIndex = 0; rowIndex < input.statementRows.length; rowIndex += 1) {
    const row = input.statementRows[rowIndex];
    for (
      let txnIndex = 0;
      txnIndex < input.existingTransactions.length;
      txnIndex += 1
    ) {
      const txn = input.existingTransactions[txnIndex];
      if (txn.entryStatus === 'Excluded') continue;
      const txnRef = txn.externalRef?.trim().toLowerCase();
      const rowRef = row.externalRef?.trim().toLowerCase();
      if (txnRef && rowRef && txnRef === rowRef) continue;
      if (txnRef && !isShortcutCaptureRef(txnRef)) continue;

      const pairKey = statementConflictPairKey(row, txn.id);
      if (dismissed.has(pairKey)) continue;

      const evaluation = evaluatePair(
        {
          date: txn.date,
          amountSgd: txn.amountSgd,
          type: txn.type,
          account: txn.account,
          note: txn.note,
        },
        {
          dates: rowDateCandidates(row),
          amountSgd: row.amountSgd,
          type: row.type,
          accountName: row.accountName,
          fxText: `${row.foreignCurrencyNote ?? ''} ${row.description}`,
          description: row.description,
        },
      );
      if (!evaluation) continue;

      candidates.push({
        rowIndex,
        txnIndex,
        row,
        transaction: txn,
        evaluation,
        pairKey,
      });
    }
  }

  return selectGreedyMatches(candidates).map((candidate) => ({
    pairKey: candidate.pairKey,
    row: candidate.row,
    transaction: candidate.transaction,
    score: candidate.evaluation.score,
    confidence: candidate.evaluation.confidence,
    reasons: candidate.evaluation.reasons,
    dayDelta: candidate.evaluation.dayDelta,
    matchedDateField: candidate.evaluation.matchedDateField,
    matchedDate: candidate.evaluation.matchedDate,
    amountDiffPct: candidate.evaluation.amountDiffPct,
    amountMatch: candidate.evaluation.amountMatch,
  }));
}

export function findLedgerConflicts(
  input: FindLedgerConflictsInput,
): LedgerConflict[] {
  const dismissed = toDismissedSet(input.dismissedPairs);
  const manualIndexes: number[] = [];
  const bankIndexes: number[] = [];

  for (let i = 0; i < input.transactions.length; i += 1) {
    const txn = input.transactions[i];
    if (txn.entryStatus === 'Excluded') continue;
    const txnRef = txn.externalRef?.trim();
    if (txnRef && !isShortcutCaptureRef(txnRef)) {
      bankIndexes.push(i);
    } else {
      manualIndexes.push(i);
    }
  }

  const candidates: ConflictCandidate<Transaction>[] = [];
  for (const manualIndex of manualIndexes) {
    const manual = input.transactions[manualIndex];
    for (const bankIndex of bankIndexes) {
      const bank = input.transactions[bankIndex];
      if (manual.id === bank.id) continue;
      const pairKey = ledgerConflictPairKey(manual, bank);
      if (dismissed.has(pairKey)) continue;

      const evaluation = evaluatePair(
        {
          date: manual.date,
          amountSgd: manual.amountSgd,
          type: manual.type,
          account: manual.account,
          note: manual.note,
        },
        {
          dates: [{ field: 'date', date: bank.date }],
          amountSgd: bank.amountSgd,
          type: bank.type,
          accountName: bank.account,
          fxText: bank.note,
          description: bank.note,
        },
      );
      if (!evaluation) continue;

      candidates.push({
        rowIndex: manualIndex,
        txnIndex: bankIndex,
        row: manual,
        transaction: bank,
        evaluation,
        pairKey,
      });
    }
  }

  const matchedTapVsBank = selectGreedyMatches(candidates);
  const pairedBankIndexes = new Set(matchedTapVsBank.map((c) => c.txnIndex));
  const results: LedgerConflict[] = matchedTapVsBank.map((candidate) => ({
    pairKey: candidate.pairKey,
    conflictKind: 'tap_vs_bank',
    manualTransaction: candidate.row,
    bankTransaction: candidate.transaction,
    score: candidate.evaluation.score,
    confidence: candidate.evaluation.confidence,
    reasons: candidate.evaluation.reasons,
    dayDelta: candidate.evaluation.dayDelta,
    matchedDateField: candidate.evaluation.matchedDateField,
    matchedDate: candidate.evaluation.matchedDate,
    amountDiffPct: candidate.evaluation.amountDiffPct,
    amountMatch: candidate.evaluation.amountMatch,
  }));

  // Detect overlapping bank-vs-bank statement duplicates among unmatched bank rows
  const remainingBankIndexes = bankIndexes.filter((idx) => !pairedBankIndexes.has(idx));
  const bankCandidates: ConflictCandidate<Transaction>[] = [];
  for (let a = 0; a < remainingBankIndexes.length; a += 1) {
    const firstIndex = remainingBankIndexes[a];
    const first = input.transactions[firstIndex];
    const firstRef = first.externalRef?.trim().toLowerCase() ?? '';
    for (let b = a + 1; b < remainingBankIndexes.length; b += 1) {
      const secondIndex = remainingBankIndexes[b];
      const second = input.transactions[secondIndex];
      const secondRef = second.externalRef?.trim().toLowerCase() ?? '';
      if (first.id === second.id) continue;
      if (firstRef && secondRef && firstRef === secondRef) continue;

      const pairKey = ledgerConflictPairKey(first, second);
      if (dismissed.has(pairKey)) continue;

      const evaluation = evaluatePair(
        {
          date: first.date,
          amountSgd: first.amountSgd,
          type: first.type,
          account: first.account,
          note: first.note,
        },
        {
          dates: [{ field: 'date', date: second.date }],
          amountSgd: second.amountSgd,
          type: second.type,
          accountName: second.account,
          fxText: `${first.note} ${second.note}`,
          description: second.note,
        },
        {
          minDays: -MATCH_WINDOW_MAX_DAYS,
          maxDays: MATCH_WINDOW_MAX_DAYS,
          requireStrongSignal: true,
        },
      );
      if (!evaluation) continue;

      // Order earlier date first for consistent display
      const [earlier, later, eIdx, lIdx] =
        first.date <= second.date
          ? [first, second, firstIndex, secondIndex]
          : [second, first, secondIndex, firstIndex];

      bankCandidates.push({
        rowIndex: eIdx,
        txnIndex: lIdx,
        row: earlier,
        transaction: later,
        evaluation,
        pairKey,
      });
    }
  }

  // Greedy 1-to-1 ensuring a bank txn appears in at most one bank_vs_bank pair
  bankCandidates.sort(compareCandidates);
  const usedBankIds = new Set<number>();
  for (const candidate of bankCandidates) {
    if (usedBankIds.has(candidate.rowIndex) || usedBankIds.has(candidate.txnIndex)) {
      continue;
    }
    usedBankIds.add(candidate.rowIndex);
    usedBankIds.add(candidate.txnIndex);
    results.push({
      pairKey: candidate.pairKey,
      conflictKind: 'bank_vs_bank',
      manualTransaction: candidate.row,
      bankTransaction: candidate.transaction,
      score: candidate.evaluation.score,
      confidence: candidate.evaluation.confidence,
      reasons: candidate.evaluation.reasons,
      dayDelta: candidate.evaluation.dayDelta,
      matchedDateField: candidate.evaluation.matchedDateField,
      matchedDate: candidate.evaluation.matchedDate,
      amountDiffPct: candidate.evaluation.amountDiffPct,
      amountMatch: candidate.evaluation.amountMatch,
    });
  }

  return results.sort(
    (a, b) =>
      a.manualTransaction.id.localeCompare(b.manualTransaction.id) ||
      a.bankTransaction.id.localeCompare(b.bankTransaction.id),
  );
}

export function buildHybridMergedTransaction(
  tapTransaction: Transaction,
  statementOrBankTransaction: ParsedBankRow | Transaction,
  options: HybridMergeOptions = {},
): Transaction {
  const isRow = 'tempId' in statementOrBankTransaction;
  const bankAccountName = isRow
    ? statementOrBankTransaction.accountName
    : statementOrBankTransaction.account ?? '';
  const bankImportSource = statementOrBankTransaction.importSource;
  const bankExternalRef = statementOrBankTransaction.externalRef ?? '';
  const bankDate = statementOrBankTransaction.date;
  const bankPostDate = isRow
    ? statementOrBankTransaction.postDate
    : undefined;
  const bankAmount = round2(statementOrBankTransaction.amountSgd);

  const tapAccount = tapTransaction.account?.trim();
  const bankAccountTrimmed = bankAccountName.trim();
  let account: string | undefined = tapTransaction.account;
  if (!tapAccount) {
    if (bankAccountTrimmed) account = bankAccountTrimmed;
  } else if (accountsMatch(tapAccount, bankAccountTrimmed)) {
    if (bankAccountTrimmed) account = bankAccountTrimmed;
  }

  const merged: Transaction = {
    id: tapTransaction.id,
    date:
      options.useBankPostDate && bankPostDate && bankPostDate.trim()
        ? bankPostDate
        : options.useBankPostDate
          ? bankDate
          : tapTransaction.date,
    type: tapTransaction.type,
    category: tapTransaction.category,
    amountSgd: bankAmount,
    note: tapTransaction.note,
    entryStatus: 'Cleared',
  };

  if (tapTransaction.subcategory !== undefined) {
    merged.subcategory = tapTransaction.subcategory;
  }
  if (account) merged.account = account;
  if (tapTransaction.owner !== undefined) merged.owner = tapTransaction.owner;
  if (tapTransaction.splitGroupId !== undefined) {
    merged.splitGroupId = tapTransaction.splitGroupId;
  }
  if (tapTransaction.recurringId !== undefined) {
    merged.recurringId = tapTransaction.recurringId;
  }
  const importSource = bankImportSource ?? tapTransaction.importSource;
  if (importSource) merged.importSource = importSource;
  const externalRef = bankExternalRef.trim()
    ? bankExternalRef
    : tapTransaction.externalRef;
  if (externalRef) merged.externalRef = externalRef;

  return merged;
}
