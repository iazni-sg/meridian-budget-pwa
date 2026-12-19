import type { Transaction } from '../types/finance';
import { sanitizeForSheetCell } from '../security/sanitize';
import { normalizeMerchantKey } from './anomalyDetector';

export interface RefundMatch {
  id: string;
  refundTransactionId: string;
  originalTransactionId: string;
  merchantKey: string;
  label: string;
  category: string;
  originalAmountSgd: number;
  refundAmountSgd: number;
  appliedSgd: number;
  originalDate: string;
  refundDate: string;
  daysBetween: number;
  confidence: 'high' | 'medium';
}

export interface RefundLinkOptions {
  windowDays?: number;
}

export interface RefundLinkResult {
  matches: RefundMatch[];
  unmatchedRefundIds: string[];
  grossCategorySpendSgd: Record<string, number>;
  netCategorySpendSgd: Record<string, number>;
  totalRefundedSgd: number;
}

const DAY_MS = 86_400_000;
const REFUND_CATEGORIES = new Set(['Refunds & Cashback', 'Bonus / Reimbursements']);
const REFUND_KEYWORD_RE = /\b(refund|refunded|reimburse|reimbursement|claim|cashback|rebate)\b/i;

function round2(n: number): number {
  return Number((Number.isFinite(n) ? n : 0).toFixed(2));
}

function parseDateUtc(value: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const ms = Date.UTC(year, month - 1, day);
  const d = new Date(ms);
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
  return ms;
}

function tokenSet(value: string): Set<string> {
  return new Set(normalizeMerchantKey(value).split(' ').filter((t) => t.length > 1));
}

function tokenOverlap(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0;
  for (const token of a) {
    if (b.has(token)) shared += 1;
  }
  return shared / Math.min(a.size, b.size);
}

function isCountedExpense(t: Transaction): boolean {
  return t.type === 'Expense' && t.entryStatus !== 'Transfer' && t.entryStatus !== 'Excluded';
}

export function isRefundRow(t: Transaction): boolean {
  if (t.type !== 'Income') return false;
  if (t.entryStatus === 'Transfer' || t.entryStatus === 'Excluded') return false;
  if (!Number.isFinite(t.amountSgd) || t.amountSgd <= 0) return false;
  return REFUND_CATEGORIES.has(t.category) || REFUND_KEYWORD_RE.test(t.note);
}

export function linkRefunds(transactions: Transaction[], options: RefundLinkOptions = {}): RefundLinkResult {
  const windowDays = options.windowDays ?? 90;
  const gross: Record<string, number> = {};
  const expenses: { txn: Transaction; ms: number; tokens: Set<string>; remaining: number }[] = [];

  for (const txn of transactions) {
    if (!isCountedExpense(txn) || !Number.isFinite(txn.amountSgd)) continue;
    gross[txn.category] = round2((gross[txn.category] ?? 0) + txn.amountSgd);
    const ms = parseDateUtc(txn.date);
    if (ms !== null && txn.amountSgd > 0) {
      expenses.push({ txn, ms, tokens: tokenSet(txn.note), remaining: round2(txn.amountSgd) });
    }
  }

  const refunds = transactions
    .filter((t) => {
      if (!isRefundRow(t)) return false;
      return parseDateUtc(t.date) !== null;
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));

  const matches: RefundMatch[] = [];
  const unmatchedRefundIds: string[] = [];
  const refundedByCategory: Record<string, number> = {};

  for (const refund of refunds) {
    const refundMs = parseDateUtc(refund.date);
    if (refundMs === null) {
      unmatchedRefundIds.push(refund.id);
      continue;
    }
    const refundTokens = tokenSet(refund.note);
    let best: (typeof expenses)[number] | undefined;
    let bestScore = -1;
    let bestExact = false;

    for (const candidate of expenses) {
      if (candidate.remaining <= 0) continue;
      const daysBetween = Math.round((refundMs - candidate.ms) / DAY_MS);
      if (daysBetween < 0 || daysBetween > windowDays) continue;
      const exact = candidate.tokens.size > 0 && tokenOverlap(refundTokens, candidate.tokens) >= 1;
      const overlap = tokenOverlap(refundTokens, candidate.tokens);
      const sameCategory = candidate.txn.category === refund.category;
      let score = overlap * 10;
      if (exact) score += 5;
      if (sameCategory) score += 1;
      if (score > bestScore && overlap > 0) {
        best = candidate;
        bestScore = score;
        bestExact = exact;
      }
    }

    if (!best) {
      unmatchedRefundIds.push(refund.id);
      continue;
    }

    const applied = round2(Math.min(best.remaining, refund.amountSgd));
    if (applied <= 0) {
      unmatchedRefundIds.push(refund.id);
      continue;
    }
    best.remaining = round2(best.remaining - applied);
    const category = best.txn.category;
    refundedByCategory[category] = round2((refundedByCategory[category] ?? 0) + applied);

    matches.push({
      id: `refund:${refund.id}->${best.txn.id}`,
      refundTransactionId: refund.id,
      originalTransactionId: best.txn.id,
      merchantKey: normalizeMerchantKey(best.txn.note),
      label: sanitizeForSheetCell(best.txn.note.trim().length > 0 ? best.txn.note : best.txn.category),
      category,
      originalAmountSgd: round2(best.txn.amountSgd),
      refundAmountSgd: round2(refund.amountSgd),
      appliedSgd: applied,
      originalDate: best.txn.date,
      refundDate: refund.date,
      daysBetween: Math.round((refundMs - best.ms) / DAY_MS),
      confidence: bestExact ? 'high' : 'medium',
    });
  }

  const net: Record<string, number> = {};
  for (const [category, total] of Object.entries(gross)) {
    net[category] = round2(total - (refundedByCategory[category] ?? 0));
  }

  return {
    matches,
    unmatchedRefundIds,
    grossCategorySpendSgd: gross,
    netCategorySpendSgd: net,
    totalRefundedSgd: round2(matches.reduce((sum, m) => sum + m.appliedSgd, 0)),
  };
}
