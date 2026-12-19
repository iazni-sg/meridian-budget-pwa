import type {
  BudgetBucket,
  MonthlySummary,
  RecurringItem,
  Transaction,
  TransactionType,
} from '../types/finance';
import { unsanitizeDisplay } from '../security/sanitize';
import { validateISODate } from '../security/validation';
import { getMonthTransactions } from '../utils/calculations';

export type SafeToSpendStatus = 'comfortable' | 'tight' | 'overspent' | 'closed';
export type SafeToSpendMonthPeriod = 'past' | 'current' | 'future';

export interface SafeToSpendBillItem {
  recurringId: string;
  name: string;
  category: string;
  type: 'Expense' | 'Savings';
  amountSgd: number;
  dueDate: string;
  overdue: boolean;
}

export interface SafeToSpendResult {
  yearMonth: string;
  monthPeriod: SafeToSpendMonthPeriod;
  unallocatedCashflowSgd: number;
  unpaidBillsSgd: number;
  unpaidBills: SafeToSpendBillItem[];
  safeToSpendSgd: number;
  daysRemaining: number;
  dailyAllowanceSgd: number | null;
  status: SafeToSpendStatus;
}

export interface ComputeSafeToSpendInput {
  yearMonth: string;
  monthlySummary: MonthlySummary;
  transactions: Transaction[];
  recurring: RecurringItem[];
  referenceDate?: string;
}

function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const rounded = Math.round((value + Math.sign(value) * Number.EPSILON) * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function getLocalTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function daysInMonthUtc(year: number, month1To12: number): number {
  return new Date(Date.UTC(year, month1To12, 0)).getUTCDate();
}

function addDaysIso(isoDate: string, deltaDays: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return isoDate;
  const dt = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + Math.trunc(deltaDays)),
  );
  return `${String(dt.getUTCFullYear()).padStart(4, '0')}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

function addAnchoredMonthsUtc(
  anchorYear: number,
  anchorMonth0: number,
  anchorDay: number,
  monthsToAdd: number,
): string {
  const totalMonths = anchorYear * 12 + anchorMonth0 + monthsToAdd;
  const year = Math.floor(totalMonths / 12);
  const month0 = ((totalMonths % 12) + 12) % 12;
  const maxDay = daysInMonthUtc(year, month0 + 1);
  const day = Math.min(anchorDay, maxDay);
  return `${String(year).padStart(4, '0')}-${String(month0 + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Expands a recurring item's `nextDueDate` into every due date inside
 * `[windowStart, windowEnd]` inclusive, ascending. Monthly/Quarterly/Yearly
 * steps are computed from the original anchor day (not the previous clamped
 * date), so a bill anchored on the 31st lands on Feb 28 then Mar 31 rather
 * than drifting to Mar 28. Capped at 400 iterations and stops if a frequency
 * ever fails to advance the cursor, so a malformed item can never spin forever.
 */
function expandOccurrences(
  item: RecurringItem,
  windowStart: string,
  windowEnd: string,
): string[] {
  const occurrences: string[] = [];
  const anchor = item.nextDueDate.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(anchor);
  if (!match || !validateISODate(anchor)) return occurrences;

  const anchorYear = Number(match[1]);
  const anchorMonth0 = Number(match[2]) - 1;
  const anchorDay = Number(match[3]);

  const atStep = (step: number): string | null => {
    switch (item.frequency) {
      case 'Weekly':
        return addDaysIso(anchor, step * 7);
      case 'Biweekly':
        return addDaysIso(anchor, step * 14);
      case 'Monthly':
        return addAnchoredMonthsUtc(anchorYear, anchorMonth0, anchorDay, step);
      case 'Quarterly':
        return addAnchoredMonthsUtc(anchorYear, anchorMonth0, anchorDay, step * 3);
      case 'Yearly':
        return addAnchoredMonthsUtc(anchorYear, anchorMonth0, anchorDay, step * 12);
      default:
        return null;
    }
  };

  let cursor = anchor;
  let step = 0;
  let guard = 0;

  while (cursor <= windowEnd && guard < 400) {
    if (cursor >= windowStart && cursor <= windowEnd) {
      occurrences.push(cursor);
    }
    step += 1;
    const nextCursor = atStep(step);
    if (!nextCursor || nextCursor <= cursor) {
      break;
    }
    cursor = nextCursor;
    guard += 1;
  }

  return occurrences;
}

function normalizeMatchText(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export function computeSafeToSpend({
  yearMonth,
  monthlySummary,
  transactions,
  recurring,
  referenceDate,
}: ComputeSafeToSpendInput): SafeToSpendResult {
  const refDate =
    referenceDate && /^\d{4}-\d{2}-\d{2}$/.test(referenceDate.trim())
      ? referenceDate.trim()
      : getLocalTodayIso();
  const refYm = refDate.slice(0, 7);
  const refDay = Number(refDate.slice(8, 10));

  const ymMatch = /^(\d{4})-(\d{2})$/.exec(yearMonth.trim());
  const targetYm = ymMatch ? yearMonth.trim() : refYm;
  const targetYear = ymMatch ? Number(ymMatch[1]) : Number(refYm.slice(0, 4));
  const targetMonth = ymMatch ? Number(ymMatch[2]) : Number(refYm.slice(5, 7));
  const totalDaysInMonth = daysInMonthUtc(targetYear, targetMonth);

  const monthPeriod: SafeToSpendMonthPeriod =
    targetYm < refYm ? 'past' : targetYm > refYm ? 'future' : 'current';

  const unallocatedCashflowSgd = round2(monthlySummary.netCashflowSgd);

  if (monthPeriod === 'past') {
    return {
      yearMonth: targetYm,
      monthPeriod,
      unallocatedCashflowSgd,
      unpaidBillsSgd: 0,
      unpaidBills: [],
      safeToSpendSgd: unallocatedCashflowSgd,
      daysRemaining: 0,
      dailyAllowanceSgd: null,
      status: 'closed',
    };
  }

  const monthStart = `${targetYm}-01`;
  const monthEnd = `${targetYm}-${String(totalDaysInMonth).padStart(2, '0')}`;

  const monthClearedTxns = getMonthTransactions(transactions, targetYm)
    .filter(
      (t) =>
        t.entryStatus !== 'Transfer' &&
        t.entryStatus !== 'Excluded' &&
        (t.type === 'Expense' || t.type === 'Savings'),
    )
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date));

  const usedTxnIds = new Set<string>();
  const unpaidBills: SafeToSpendBillItem[] = [];

  for (const item of recurring) {
    if (!item.active) continue;
    const itemType = item.type ?? 'Expense';
    if (itemType === 'Income') continue;
    if (!Number.isFinite(item.amountSgd) || item.amountSgd <= 0) continue;
    if (!isValidIsoDate(item.nextDueDate)) continue;

    const occurrences = expandOccurrences(item, monthStart, monthEnd);

    if (occurrences.length === 0) continue;

    const isSubMonthly = item.frequency === 'Weekly' || item.frequency === 'Biweekly';
    const minEligibleDate = isSubMonthly
      ? addDaysIso(occurrences[0], item.frequency === 'Weekly' ? -3 : -6)
      : monthStart;

    let matchedCount = 0;

    // Priority 1: transactions explicitly linked via recurringId
    for (const txn of monthClearedTxns) {
      if (matchedCount >= occurrences.length) break;
      if (usedTxnIds.has(txn.id)) continue;
      if (txn.recurringId !== item.id) continue;
      if (txn.date < minEligibleDate) continue;
      usedTxnIds.add(txn.id);
      matchedCount += 1;
    }

    // Priority 2: unlinked fallback matching same type, near-exact amount, and name inside note
    const normName = normalizeMatchText(item.name);
    if (matchedCount < occurrences.length && normName.length > 0) {
      for (const txn of monthClearedTxns) {
        if (matchedCount >= occurrences.length) break;
        if (usedTxnIds.has(txn.id)) continue;
        if (txn.recurringId) continue;
        if (txn.type !== itemType) continue;
        if (txn.date < minEligibleDate) continue;
        if (Math.abs(txn.amountSgd - item.amountSgd) > 0.01) continue;
        const normNote = normalizeMatchText(txn.note || '');
        if (!normNote.includes(normName)) continue;
        usedTxnIds.add(txn.id);
        matchedCount += 1;
      }
    }

    const remainingOccurrences = occurrences.slice(matchedCount);
    for (const dueDate of remainingOccurrences) {
      unpaidBills.push({
        recurringId: item.id,
        name: item.name,
        category: item.category,
        type: itemType,
        amountSgd: round2(item.amountSgd),
        dueDate,
        overdue: monthPeriod === 'current' && dueDate < refDate,
      });
    }
  }

  unpaidBills.sort((a, b) => {
    const dateCmp = a.dueDate.localeCompare(b.dueDate);
    if (dateCmp !== 0) return dateCmp;
    return a.name.localeCompare(b.name);
  });

  const unpaidBillsSgd = round2(unpaidBills.reduce((sum, bill) => sum + bill.amountSgd, 0));
  const safeToSpendSgd = round2(unallocatedCashflowSgd - unpaidBillsSgd);

  const daysRemaining =
    monthPeriod === 'future'
      ? totalDaysInMonth
      : Math.max(1, totalDaysInMonth - refDay + 1);

  const dailyAllowanceSgd =
    safeToSpendSgd <= 0 ? 0 : round2(safeToSpendSgd / daysRemaining);

  let status: SafeToSpendStatus = 'comfortable';
  if (safeToSpendSgd < 0) {
    status = 'overspent';
  } else if (
    (monthlySummary.totalIncomeSgd > 0 &&
      safeToSpendSgd / monthlySummary.totalIncomeSgd <= 0.15) ||
    dailyAllowanceSgd < 25
  ) {
    status = 'tight';
  }

  return {
    yearMonth: targetYm,
    monthPeriod,
    unallocatedCashflowSgd,
    unpaidBillsSgd,
    unpaidBills,
    safeToSpendSgd,
    daysRemaining,
    dailyAllowanceSgd,
    status,
  };
}

export interface SankeyBand {
  bucket: BudgetBucket;
  label: string;
  actualSgd: number;
  targetPct: number;
  shareOfIncome: number;
}

export interface CashflowSankeyData {
  hasIncome: boolean;
  totalIncomeSgd: number;
  bands: SankeyBand[];
  remainingSgd: number;
  remainingIsOverspend: boolean;
}

/**
 * Shapes the active month's 50/30/20 flow for the Overview Sankey. Bands carry
 * ACTUAL spend (where money went), never the budget target; `targetPct` is kept
 * separately so the card can draw a target guide. `Remaining` may be negative —
 * overspend is reported, never clamped, because a clamped chart would lie about
 * the one case the user most needs to see.
 */
export function buildCashflowSankeyData(
  monthlySummary: MonthlySummary,
): CashflowSankeyData {
  const totalIncomeSgd = Number.isFinite(monthlySummary.totalIncomeSgd)
    ? monthlySummary.totalIncomeSgd
    : 0;

  if (totalIncomeSgd <= 0) {
    return {
      hasIncome: false,
      totalIncomeSgd: 0,
      bands: [],
      remainingSgd: 0,
      remainingIsOverspend: false,
    };
  }

  const bands: SankeyBand[] = (monthlySummary.buckets ?? []).map((b) => ({
    bucket: b.bucket,
    label: `${b.bucket} ${b.targetPct}%`,
    actualSgd: round2(b.actualSgd),
    targetPct: b.targetPct,
    shareOfIncome: b.actualSgd / totalIncomeSgd,
  }));

  const allocatedSgd = bands.reduce((sum, b) => sum + b.actualSgd, 0);
  const remainingSgd = round2(totalIncomeSgd - allocatedSgd);

  return {
    hasIncome: true,
    totalIncomeSgd,
    bands,
    remainingSgd,
    remainingIsOverspend: remainingSgd < 0,
  };
}

export type ForecastHorizonDays = 30 | 60 | 90;

export interface ForecastDayEvent {
  recurringId: string;
  name: string;
  type: TransactionType;
  amountSgd: number;
}

export interface ForecastDay {
  date: string;
  balanceSgd: number;
  inflowSgd: number;
  outflowSgd: number;
  events: ForecastDayEvent[];
}

export interface CashflowForecastResult {
  horizonDays: ForecastHorizonDays;
  openingBalanceSgd: number;
  days: ForecastDay[];
  minBalanceSgd: number;
  minBalanceDate: string | null;
  firstBreachDate: string | null;
  thresholdSgd: number;
}

export interface BuildCashflowForecastInput {
  /** Pass computeNetWorth(accounts, portfolioValueSgd).cashAndSavingsSgd. */
  openingBalanceSgd: number;
  recurring: RecurringItem[];
  referenceDate?: string;
  horizonDays?: ForecastHorizonDays;
  thresholdSgd?: number;
}

function isUsableRecurringAmount(item: RecurringItem): boolean {
  return item.active && Number.isFinite(item.amountSgd) && item.amountSgd > 0;
}

function isValidIsoDate(value: string | undefined): value is string {
  return typeof value === 'string' && validateISODate(value.trim());
}

function normalizeHorizonDays(value: number | undefined, fallback: number): number {
  const raw = value ?? fallback;
  if (!Number.isFinite(raw)) return fallback;
  return Math.min(366, Math.max(1, Math.trunc(raw)));
}

/**
 * Projects the liquid-cash balance day by day from `referenceDate` over the
 * chosen horizon, applying each active recurring inflow/outflow on its due
 * dates. Reports the lowest point and the FIRST day the balance drops below
 * the threshold — "when do I run short" is the actionable question, so later
 * days below the line are not enumerated.
 */
export function buildCashflowForecast(
  input: BuildCashflowForecastInput,
): CashflowForecastResult {
  const referenceDate = isValidIsoDate(input.referenceDate)
    ? input.referenceDate.trim()
    : getLocalTodayIso();
  const horizonDays = normalizeHorizonDays(input.horizonDays, 30);
  const thresholdSgd = Number.isFinite(input.thresholdSgd)
    ? (input.thresholdSgd as number)
    : 0;
  const openingBalanceSgd = Number.isFinite(input.openingBalanceSgd)
    ? round2(input.openingBalanceSgd)
    : 0;

  const dates: string[] = [];
  for (let i = 0; i < horizonDays; i += 1) {
    dates.push(addDaysIso(referenceDate, i));
  }
  const windowStart = dates[0];
  const windowEnd = dates[dates.length - 1];

  const inflowByDate = new Map<string, number>();
  const outflowByDate = new Map<string, number>();
  const eventsByDate = new Map<string, ForecastDayEvent[]>();

  for (const item of input.recurring) {
    if (!isUsableRecurringAmount(item)) continue;
    if (!isValidIsoDate(item.nextDueDate)) continue;

    const itemType: TransactionType = item.type ?? 'Expense';
    const cleanAmount = round2(item.amountSgd);

    for (const dueDate of expandOccurrences(item, windowStart, windowEnd)) {
      const target = itemType === 'Income' ? inflowByDate : outflowByDate;
      target.set(dueDate, round2((target.get(dueDate) ?? 0) + cleanAmount));

      const dayEvents = eventsByDate.get(dueDate) ?? [];
      dayEvents.push({
        recurringId: item.id,
        name: item.name,
        type: itemType,
        amountSgd: cleanAmount,
      });
      eventsByDate.set(dueDate, dayEvents);
    }
  }

  const days: ForecastDay[] = [];
  let running = openingBalanceSgd;
  let minBalanceSgd = Number.POSITIVE_INFINITY;
  let minBalanceDate: string = windowStart;
  let firstBreachDate: string | null = null;

  for (const date of dates) {
    const inflowSgd = inflowByDate.get(date) ?? 0;
    const outflowSgd = outflowByDate.get(date) ?? 0;
    running = round2(running + inflowSgd - outflowSgd);

    if (running < minBalanceSgd) {
      minBalanceSgd = running;
      minBalanceDate = date;
    }
    if (firstBreachDate === null && running < thresholdSgd) {
      firstBreachDate = date;
    }

    days.push({
      date,
      balanceSgd: running,
      inflowSgd,
      outflowSgd,
      events: eventsByDate.get(date) ?? [],
    });
  }

  if (days.length === 0 || !Number.isFinite(minBalanceSgd)) {
    minBalanceSgd = openingBalanceSgd;
    minBalanceDate = windowStart;
  }

  return {
    horizonDays: horizonDays as ForecastHorizonDays,
    openingBalanceSgd,
    days,
    minBalanceSgd: round2(minBalanceSgd),
    minBalanceDate,
    firstBreachDate,
    thresholdSgd,
  };
}

export interface ExportRecurringToIcsInput {
  recurring: RecurringItem[];
  referenceDate?: string;
  horizonDays?: ForecastHorizonDays;
  calendarName?: string;
  dtStampUtc?: string;
}

/**
 * RFC 5545 text escaping. Deliberately separate from sanitizeForSheetCell,
 * which prefixes formula triggers with an apostrophe and strips control
 * characters — applied to ICS text it would corrupt the calendar. Mirrors the
 * csvExport precedent of a format-specific sanitizer.
 */
function stripIcsControlChars(value: string): string {
  let out = '';
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (
      (code >= 0x00 && code <= 0x08) ||
      code === 0x0b ||
      code === 0x0c ||
      (code >= 0x0e && code <= 0x1f) ||
      code === 0x7f ||
      code === 0x2028 ||
      code === 0x2029
    ) {
      continue;
    }
    out += value[i];
  }
  return out;
}

function escapeIcsText(value: string): string {
  return stripIcsControlChars(value)
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n');
}

/** Keeps UID tokens to a safe RFC-5545 token subset so ids cannot inject lines. */
function sanitizeIcsUidPart(value: string): string {
  return value.replace(/[^A-Za-z0-9._-]/g, '_') || 'recurring';
}

/** Formats an ISO or Date value as RFC-5545 compact UTC, falling back to now. */
function toIcsUtcTimestamp(value?: string): string {
  const parsed = value ? new Date(value) : new Date();
  const dt = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  return dt
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z');
}

/** Folds a content line at 75 octets, continuing on a leading-space line. */
function foldIcsLine(line: string): string {
  // Defense in depth: assembled lines must never carry raw line breaks.
  const safeLine = line.replace(/[\r\n]/g, '');
  const encoder = new TextEncoder();
  if (encoder.encode(safeLine).length <= 75) return safeLine;

  const parts: string[] = [];
  let current = '';
  let currentBytes = 0;
  let limit = 75;

  for (const char of safeLine) {
    const charBytes = encoder.encode(char).length;
    if (currentBytes + charBytes > limit) {
      parts.push(current);
      current = char;
      currentBytes = charBytes;
      limit = 74; // continuation lines carry a leading space
    } else {
      current += char;
      currentBytes += charBytes;
    }
  }
  if (current) parts.push(current);

  return parts[0] + parts.slice(1).map((p) => `\r\n ${p}`).join('');
}

function toIcsDate(isoDate: string): string {
  return isoDate.replace(/-/g, '');
}

/**
 * Generates an RFC 5545 calendar of upcoming recurring bills so the user can
 * import it into any calendar app. Emits scheduled occurrences regardless of
 * whether they have been paid — this is a forward-looking planner, not a
 * ledger — which is also why it does not need the paid/unpaid matching that
 * computeSafeToSpend performs.
 */
export function exportRecurringToIcs(
  input: ExportRecurringToIcsInput,
): string {
  const referenceDate = isValidIsoDate(input.referenceDate)
    ? input.referenceDate.trim()
    : getLocalTodayIso();
  const horizonDays = normalizeHorizonDays(input.horizonDays, 90);
  const calendarName = input.calendarName ?? 'Meridian Bills';
  const dtStamp = toIcsUtcTimestamp(input.dtStampUtc);

  const windowStart = referenceDate;
  const windowEnd = addDaysIso(referenceDate, horizonDays - 1);

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Meridian//Bills//EN',
    'CALSCALE:GREGORIAN',
    `X-WR-CALNAME:${escapeIcsText(calendarName)}`,
  ];

  for (const item of input.recurring) {
    if (!isUsableRecurringAmount(item)) continue;
    if (!isValidIsoDate(item.nextDueDate)) continue;

    for (const dueDate of expandOccurrences(item, windowStart, windowEnd)) {
      const itemType = item.type ?? 'Expense';
      const sign = itemType === 'Income' ? '+' : '-';
      const cleanName = unsanitizeDisplay(item.name);
      const cleanCategory = unsanitizeDisplay(item.category);
      lines.push(
        'BEGIN:VEVENT',
        `UID:${sanitizeIcsUidPart(item.id)}-${dueDate}@meridian`,
        `DTSTAMP:${dtStamp}`,
        `DTSTART;VALUE=DATE:${toIcsDate(dueDate)}`,
        `SUMMARY:${escapeIcsText(cleanName)}`,
        `DESCRIPTION:${escapeIcsText(
          `${cleanCategory} · ${sign}S$${round2(item.amountSgd).toFixed(2)}`,
        )}`,
        'END:VEVENT',
      );
    }
  }

  lines.push('END:VCALENDAR');

  return lines.map(foldIcsLine).join('\r\n') + '\r\n';
}
