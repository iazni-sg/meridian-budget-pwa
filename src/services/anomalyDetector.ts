import type { RecurringItem, Transaction } from '../types/finance';
import { sanitizeForSheetCell } from '../security/sanitize';

export interface PriceHikeAlert {
  id: string;
  merchantKey: string;
  label: string;
  category?: string;
  previousAmountSgd: number;
  currentAmountSgd: number;
  increaseSgd: number;
  increasePct: number;
  previousDate: string;
  currentDate: string;
  previousTransactionId?: string;
  transactionId?: string;
  recurringId?: string;
  source: 'transactions' | 'recurring';
}

export interface SpendingAnomaly {
  id: string;
  kind: 'duplicate' | 'spike';
  merchantKey: string;
  label: string;
  category?: string;
  amountSgd: number;
  date: string;
  transactionIds: string[];
  baselineSgd?: number;
}

export interface AnomalyDetectorOptions {
  priceHikeMinPct?: number;
  priceHikeMinAbsSgd?: number;
  duplicateWindowDays?: number;
  spikeMultiplier?: number;
  spikeMinPriorCount?: number;
}

export interface AnomalyDetectionResult {
  priceHikes: PriceHikeAlert[];
  anomalies: SpendingAnomaly[];
}

const DAY_MS = 86_400_000;

function round2(n: number): number {
  return Number((Number.isFinite(n) ? n : 0).toFixed(2));
}

export function normalizeMerchantKey(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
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

function isCountedExpense(t: Transaction): boolean {
  return t.type === 'Expense' && t.entryStatus !== 'Transfer' && t.entryStatus !== 'Excluded';
}

function merchantKeyFor(t: Transaction): string {
  if (t.recurringId) return `recurring:${t.recurringId}`;
  const fromNote = normalizeMerchantKey(t.note);
  return fromNote.length > 0 ? fromNote : normalizeMerchantKey(t.category);
}

function labelFor(t: Transaction): string {
  const raw = t.note.trim().length > 0 ? t.note.trim() : t.category;
  return sanitizeForSheetCell(raw);
}

interface Grouped {
  key: string;
  label: string;
  category?: string;
  rows: { txn: Transaction; ms: number }[];
}

function groupExpenses(transactions: Transaction[]): Map<string, Grouped> {
  const groups = new Map<string, Grouped>();
  for (const txn of transactions) {
    if (!isCountedExpense(txn) || !Number.isFinite(txn.amountSgd)) continue;
    const ms = parseDateUtc(txn.date);
    if (ms === null) continue;
    const key = merchantKeyFor(txn);
    if (key.length === 0) continue;
    let group = groups.get(key);
    if (!group) {
      group = { key, label: labelFor(txn), category: txn.category, rows: [] };
      groups.set(key, group);
    }
    group.rows.push({ txn, ms });
  }
  for (const group of groups.values()) {
    group.rows.sort((a, b) => a.ms - b.ms || a.txn.id.localeCompare(b.txn.id));
  }
  return groups;
}

function isHike(previous: number, current: number, minPct: number, minAbs: number): boolean {
  if (previous <= 0 || current <= previous) return false;
  const increase = current - previous;
  const pct = (increase / previous) * 100;
  return pct >= minPct || increase >= minAbs;
}

export function detectPriceHikes(
  transactions: Transaction[],
  recurring: RecurringItem[] = [],
  options: AnomalyDetectorOptions = {},
): PriceHikeAlert[] {
  const minPct = options.priceHikeMinPct ?? 5;
  const minAbs = options.priceHikeMinAbsSgd ?? 1;
  const alerts: PriceHikeAlert[] = [];
  const groups = groupExpenses(transactions);

  for (const group of groups.values()) {
    for (let i = 1; i < group.rows.length; i += 1) {
      const prev = group.rows[i - 1];
      const curr = group.rows[i];
      if (!isHike(prev.txn.amountSgd, curr.txn.amountSgd, minPct, minAbs)) continue;
      alerts.push({
        id: `hike:${group.key}:${prev.txn.id}->${curr.txn.id}`,
        merchantKey: group.key,
        label: group.label,
        category: group.category,
        previousAmountSgd: round2(prev.txn.amountSgd),
        currentAmountSgd: round2(curr.txn.amountSgd),
        increaseSgd: round2(curr.txn.amountSgd - prev.txn.amountSgd),
        increasePct: round2(((curr.txn.amountSgd - prev.txn.amountSgd) / prev.txn.amountSgd) * 100),
        previousDate: prev.txn.date,
        currentDate: curr.txn.date,
        previousTransactionId: prev.txn.id,
        transactionId: curr.txn.id,
        source: 'transactions',
      });
    }
  }

  for (const item of recurring) {
    if (!item.active || item.amountSgd <= 0) continue;
    let group = groups.get(`recurring:${item.id}`);
    if (!group) {
      const nameKey = normalizeMerchantKey(item.name);
      group = nameKey.length > 0 ? groups.get(nameKey) : undefined;
    }
    if (!group || group.rows.length === 0) continue;
    const last = group.rows[group.rows.length - 1];
    if (!isHike(item.amountSgd, last.txn.amountSgd, minPct, minAbs)) continue;
    const alreadyFlagged = alerts.some(
      (a) => a.source === 'transactions' && a.transactionId === last.txn.id && a.merchantKey === group.key,
    );
    if (alreadyFlagged) continue;
    alerts.push({
      id: `hike:recurring:${item.id}:${last.txn.id}`,
      merchantKey: group.key,
      label: sanitizeForSheetCell(item.name),
      category: item.category,
      previousAmountSgd: round2(item.amountSgd),
      currentAmountSgd: round2(last.txn.amountSgd),
      increaseSgd: round2(last.txn.amountSgd - item.amountSgd),
      increasePct: round2(((last.txn.amountSgd - item.amountSgd) / item.amountSgd) * 100),
      previousDate: item.nextDueDate,
      currentDate: last.txn.date,
      transactionId: last.txn.id,
      recurringId: item.id,
      source: 'recurring',
    });
  }

  alerts.sort((a, b) => a.currentDate.localeCompare(b.currentDate) || a.id.localeCompare(b.id));
  return alerts;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

export function detectSpendingAnomalies(
  transactions: Transaction[],
  options: AnomalyDetectorOptions = {},
): SpendingAnomaly[] {
  const windowDays = options.duplicateWindowDays ?? 2;
  const spikeMultiplier = options.spikeMultiplier ?? 3;
  const spikeMinPrior = options.spikeMinPriorCount ?? 2;
  const anomalies: SpendingAnomaly[] = [];
  const groups = groupExpenses(transactions);

  for (const group of groups.values()) {
    for (let i = 1; i < group.rows.length; i += 1) {
      const prev = group.rows[i - 1];
      const curr = group.rows[i];

      const sameAmount = Math.abs(curr.txn.amountSgd - prev.txn.amountSgd) < 0.005;
      const withinWindow = Math.abs(curr.ms - prev.ms) <= windowDays * DAY_MS;
      if (sameAmount && withinWindow) {
        anomalies.push({
          id: `duplicate:${group.key}:${prev.txn.id}->${curr.txn.id}`,
          kind: 'duplicate',
          merchantKey: group.key,
          label: group.label,
          category: group.category,
          amountSgd: round2(curr.txn.amountSgd),
          date: curr.txn.date,
          transactionIds: [prev.txn.id, curr.txn.id],
          baselineSgd: round2(prev.txn.amountSgd),
        });
      }

      if (i >= spikeMinPrior) {
        const priorAmounts = group.rows.slice(0, i).map((r) => r.txn.amountSgd);
        const baseline = median(priorAmounts);
        if (baseline > 0 && curr.txn.amountSgd >= spikeMultiplier * baseline && curr.txn.amountSgd > baseline) {
          anomalies.push({
            id: `spike:${group.key}:${curr.txn.id}`,
            kind: 'spike',
            merchantKey: group.key,
            label: group.label,
            category: group.category,
            amountSgd: round2(curr.txn.amountSgd),
            date: curr.txn.date,
            transactionIds: [curr.txn.id],
            baselineSgd: round2(baseline),
          });
        }
      }
    }
  }

  anomalies.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  return anomalies;
}

export function detectAnomalies(
  transactions: Transaction[],
  recurring: RecurringItem[] = [],
  options: AnomalyDetectorOptions = {},
): AnomalyDetectionResult {
  return {
    priceHikes: detectPriceHikes(transactions, recurring, options),
    anomalies: detectSpendingAnomalies(transactions, options),
  };
}
