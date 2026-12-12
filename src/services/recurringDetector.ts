import type {
  ParsedBankRow,
  RecurringFrequency,
  RecurringItem,
  Transaction,
  TransactionType,
} from '../types/finance';

export interface RecurringSuggestion {
  key: string;
  name: string;
  category: string;
  type: TransactionType;
  amountSgd: number;
  frequency: RecurringFrequency;
  nextDueDate: string;
  occurrences: number;
  confidence: 'high' | 'medium';
  reason: string;
}

export interface RecurringCandidateSource {
  date: string;
  description: string;
  category: string;
  type: TransactionType;
  amountSgd: number;
  entryStatus?: 'Cleared' | 'Transfer' | 'Excluded';
}

const KNOWN_RECURRING_PATTERNS: ReadonlyArray<{
  pattern: RegExp;
  label?: string;
  frequency: RecurringFrequency;
  typeHint?: TransactionType;
}> = [
  { pattern: /SALA\s*SALARY|SALARY|PAYROLL/i, label: 'Monthly Salary', frequency: 'Monthly', typeHint: 'Income' },
  { pattern: /SINGTEL|STARHUB|M1\b|SIMBA|CIRCLES\.?LIFE|GIGA|MYREPUBLIC/i, frequency: 'Monthly' },
  { pattern: /SP\s*GROUP|TOWN\s*COUNCIL/i, frequency: 'Monthly' },
  { pattern: /HDB|RENTAL|CONDO\s*RENT|MCST/i, frequency: 'Monthly' },
  { pattern: /NETFLIX|SPOTIFY|YOUTUBE|YUTUBE|ICLOUD|APPLE\s*(?:ONE|BILL)|GOOGLE\s*ONE|OPENAI|CHATGPT|DISNEY|ADOBE/i, frequency: 'Monthly' },
  { pattern: /INSURANCE|PRUDENTIAL|AIA\b|GREAT\s*EASTERN|NTUC\s*INCOME|SINGLIFE/i, frequency: 'Monthly' },
  { pattern: /INTERACTIVE\s*BROKERS|IBKR|SYFE|ENDOWUS/i, label: 'Monthly ETF DCA', frequency: 'Monthly', typeHint: 'Savings' },
];

export function normalizeMerchantStem(raw: string): string {
  let out = raw.toUpperCase();
  out = out.replace(/\[[^\]]+\]/g, ' ');
  out = out.replace(/\*+/g, ' ');
  out = out.replace(/\b(?:REF|PIB|PAYMT|FAST|GIRO|TRSF|OTHR|SG|SGP|SINGAPORE)\b/g, ' ');
  out = out.replace(/\b\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?\b/g, ' ');
  out = out.replace(/\b[0-9]{4,}\b/g, ' ');
  out = out.replace(/[^A-Z0-9\s.&'-]/g, ' ');
  out = out.replace(/\s+/g, ' ').trim();
  const words = out.split(' ').filter(Boolean).slice(0, 3);
  return words.join(' ');
}

function toTitleCaseStem(stem: string): string {
  return stem
    .toLowerCase()
    .replace(/\b([a-z])/g, (_, ch: string) => ch.toUpperCase());
}

function addDaysIso(isoDate: string, days: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!m) return isoDate;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

function addMonthsIso(isoDate: string, months: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!m) return isoDate;
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1 + months;
  const day = Number(m[3]);
  const targetFirst = new Date(Date.UTC(y, mo, 1));
  const lastDay = new Date(
    Date.UTC(targetFirst.getUTCFullYear(), targetFirst.getUTCMonth() + 1, 0),
  ).getUTCDate();
  return `${targetFirst.getUTCFullYear()}-${String(targetFirst.getUTCMonth() + 1).padStart(2, '0')}-${String(Math.min(day, lastDay)).padStart(2, '0')}`;
}

function inferFrequencyAndNextDue(dates: string[]): {
  frequency: RecurringFrequency;
  nextDueDate: string;
} {
  const sorted = dates.slice().sort((a, b) => a.localeCompare(b));
  const latest = sorted[sorted.length - 1];

  if (sorted.length >= 2) {
    const gaps: number[] = [];
    for (let i = 1; i < sorted.length; i++) {
      const prevMs = Date.parse(`${sorted[i - 1]}T00:00:00Z`);
      const nextMs = Date.parse(`${sorted[i]}T00:00:00Z`);
      const diffDays = Math.round((nextMs - prevMs) / 86_400_000);
      if (diffDays > 0) gaps.push(diffDays);
    }
    if (gaps.length > 0) {
      const avgGap = gaps.reduce((a, b) => a + b, 0) / gaps.length;
      if (avgGap <= 10) {
        return { frequency: 'Weekly', nextDueDate: addDaysIso(latest, 7) };
      }
      if (avgGap <= 19) {
        return { frequency: 'Biweekly', nextDueDate: addDaysIso(latest, 14) };
      }
      if (avgGap >= 75 && avgGap <= 115) {
        return { frequency: 'Quarterly', nextDueDate: addMonthsIso(latest, 3) };
      }
      if (avgGap >= 300) {
        return { frequency: 'Yearly', nextDueDate: addMonthsIso(latest, 12) };
      }
    }
  }

  return { frequency: 'Monthly', nextDueDate: addMonthsIso(latest, 1) };
}

function medianNumber(values: number[]): number {
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

function isDuplicateOfExisting(
  candidate: {
    name: string;
    stem: string;
    category: string;
    type: TransactionType;
    amountSgd: number;
  },
  existingRecurring: readonly RecurringItem[],
): boolean {
  const candCat = candidate.category.trim().toLowerCase();
  const candStemTokens = candidate.stem
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length >= 3);

  for (const existing of existingRecurring) {
    const existingType: TransactionType = existing.type ?? 'Expense';
    if (existingType !== candidate.type) continue;

    const exCat = existing.category.trim().toLowerCase();
    const exName = existing.name.trim().toLowerCase();
    const exStem = normalizeMerchantStem(existing.name).toLowerCase();

    const maxAmt = Math.max(existing.amountSgd, candidate.amountSgd, 1);
    const amountClose =
      Math.abs(existing.amountSgd - candidate.amountSgd) / maxAmt <= 0.22;

    const nameOverlap =
      exStem === candidate.stem.toLowerCase() ||
      candStemTokens.some((tok) => exName.includes(tok)) ||
      exName === candidate.name.trim().toLowerCase();

    if (nameOverlap && amountClose) {
      return true;
    }
    if (
      candCat === exCat &&
      amountClose &&
      (candCat === 'salary' || candCat === 'hdb / rent' || candCat === 'etf investing')
    ) {
      return true;
    }
  }
  return false;
}

export function rowsToCandidates(
  rows: readonly ParsedBankRow[],
): RecurringCandidateSource[] {
  return rows.map((r) => ({
    date: r.date,
    description: r.description,
    category: r.category,
    type: r.type,
    amountSgd: r.amountSgd,
    entryStatus: r.entryStatus,
  }));
}

export function txnsToCandidates(
  txns: readonly Transaction[],
): RecurringCandidateSource[] {
  return txns.map((t) => ({
    date: t.date,
    description: t.note || t.category,
    category: t.category,
    type: t.type,
    amountSgd: t.amountSgd,
    entryStatus: t.entryStatus,
  }));
}

export function detectRecurringSuggestions(
  candidates: readonly RecurringCandidateSource[],
  existingRecurring: readonly RecurringItem[],
  dismissedKeys: ReadonlySet<string> = new Set(),
): RecurringSuggestion[] {
  const groups = new Map<string, RecurringCandidateSource[]>();

  for (const item of candidates) {
    if (item.entryStatus === 'Transfer' || item.entryStatus === 'Excluded') {
      continue;
    }
    if (!Number.isFinite(item.amountSgd) || item.amountSgd <= 0) {
      continue;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(item.date)) {
      continue;
    }
    const stem = normalizeMerchantStem(item.description || item.category);
    if (!stem) continue;
    const key = `${item.type}:${stem}`;
    const list = groups.get(key);
    if (list) {
      list.push(item);
    } else {
      groups.set(key, [item]);
    }
  }

  const suggestions: RecurringSuggestion[] = [];

  for (const [key, items] of groups.entries()) {
    if (dismissedKeys.has(key)) continue;

    const distinctMonths = new Set(items.map((it) => it.date.slice(0, 7)));
    const combinedDesc = items.map((i) => i.description).join(' ');
    const knownMatch = KNOWN_RECURRING_PATTERNS.find((p) =>
      p.pattern.test(combinedDesc),
    );

    const isRepeatingAcrossMonths = distinctMonths.size >= 2;
    const isKnownSingle = Boolean(knownMatch && items.length >= 1);

    if (!isRepeatingAcrossMonths && !isKnownSingle) {
      continue;
    }

    const amounts = items.map((i) => i.amountSgd);
    const medianAmt = Number(medianNumber(amounts).toFixed(2));
    const maxDeviation = Math.max(
      ...amounts.map((a) => Math.abs(a - medianAmt) / Math.max(medianAmt, 1)),
    );

    // Filter out volatile non-salary / non-subscription series (e.g. random grocery runs)
    if (!knownMatch && maxDeviation > 0.18) {
      continue;
    }
    if (knownMatch && items.length >= 2 && maxDeviation > 0.4 && knownMatch.typeHint !== 'Income') {
      continue;
    }

    const sortedByDate = items.slice().sort((a, b) => a.date.localeCompare(b.date));
    const latest = sortedByDate[sortedByDate.length - 1];
    const stem = normalizeMerchantStem(latest.description || latest.category);
    const displayName =
      knownMatch?.label ?? (toTitleCaseStem(stem) || latest.category);
    const finalType: TransactionType = knownMatch?.typeHint ?? latest.type;
    const schedule = inferFrequencyAndNextDue(sortedByDate.map((i) => i.date));
    const frequency =
      distinctMonths.size < 2 && knownMatch
        ? knownMatch.frequency
        : schedule.frequency;

    if (
      isDuplicateOfExisting(
        {
          name: displayName,
          stem,
          category: latest.category,
          type: finalType,
          amountSgd: medianAmt,
        },
        existingRecurring,
      )
    ) {
      continue;
    }

    suggestions.push({
      key,
      name: displayName,
      category: latest.category,
      type: finalType,
      amountSgd: medianAmt,
      frequency,
      nextDueDate: schedule.nextDueDate,
      occurrences: items.length,
      confidence: isRepeatingAcrossMonths && maxDeviation <= 0.1 ? 'high' : 'medium',
      reason: isRepeatingAcrossMonths
        ? `${items.length} entries across ${distinctMonths.size} months (~S$${medianAmt.toFixed(2)})`
        : 'Recognized Singapore recurring bill / income pattern',
    });
  }

  return suggestions.sort((a, b) => {
    if (a.type !== b.type) {
      if (a.type === 'Income') return -1;
      if (b.type === 'Income') return 1;
    }
    if (a.confidence !== b.confidence) {
      return a.confidence === 'high' ? -1 : 1;
    }
    return b.amountSgd - a.amountSgd;
  });
}
