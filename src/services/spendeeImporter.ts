import type {
  BudgetCategory,
  CurrencyCode,
  Transaction,
  TransactionType,
} from '../types/finance';
import { sanitizeForSheetCell } from '../security/sanitize';
import { validateISODate } from '../security/validation';
import {
  canonicalizeCategoryName,
  resolveCategoryForBudgets,
} from './categoryTaxonomy';
import { normalizeCurrencyCode, parseNumberCell } from './sheetsSchema';
import { parseCsvRows } from './ibkrParser';

export interface SpendeeImportedTransaction {
  /** Deterministic dedup id, also used as the Transaction externalRef. */
  id: string;
  externalRef: string;
  date: string; // YYYY-MM-DD
  type: TransactionType;
  category: string;
  /** Original Spendee category when it had no Meridian mapping. */
  unmappedCategory?: string;
  amountSgd: number;
  amountNative: number;
  currency: CurrencyCode | null;
  /** Uppercase ISO currency code when not in Meridian's supported CurrencyCode union. */
  rawCurrency?: string;
  needsFxConversion: boolean;
  note: string;
  labels: string[];
  account: string;
  owner?: string;
  importSource: 'Spendee-CSV';
  isDuplicate: boolean;
}

export interface SpendeeParseOptions {
  existingTransactions?: Transaction[];
  /** Active Budgets tab rows for budget-first category matching. */
  budgets?: BudgetCategory[];
  /** Rates to SGD for non-SGD rows, e.g. { USD: 1.34 }. Missing rate keeps the native amount flagged. */
  fxToSgd?: Partial<Record<CurrencyCode, number>>;
  /** Extra/override Spendee category -> Meridian category mappings (keys matched case-insensitively). */
  categoryMap?: Record<string, string>;
  defaultAccount?: string;
}

export interface SpendeeParseResult {
  transactions: SpendeeImportedTransaction[];
  skippedRows: number;
  warnings: string[];
  unmappedCategories: string[];
  nonSgdRows: number;
}

const HEADER_ALIASES: Record<string, string[]> = {
  date: ['date'],
  wallet: ['wallet', 'account'],
  type: ['type'],
  category: ['category name', 'category'],
  amount: ['amount'],
  currency: ['currency'],
  note: ['note', 'notes', 'description'],
  labels: ['labels', 'label', 'tags'],
  author: ['author', 'owner'],
};

/** Spendee category (lowercased) -> Meridian standard category. */
const BUILTIN_CATEGORY_MAP: Record<string, string> = {
  salary: 'Salary',
  income: 'Other Income',
  groceries: 'Groceries',
  supermarket: 'Groceries',
  'food & drink': 'Dining',
  'food and drink': 'Dining',
  restaurants: 'Dining',
  dining: 'Dining',
  transport: 'Transport',
  taxi: 'Transport',
  'public transport': 'Transport',
  utilities: 'Bills & Utilities',
  bills: 'Bills & Utilities',
  rent: 'Housing',
  housing: 'Housing',
  shopping: 'Shopping',
  subscriptions: 'Subscriptions',
  travel: 'Travel',
  holiday: 'Travel',
  investments: 'Investing',
  investing: 'Investing',
  savings: 'Emergency Fund',
  health: 'Health',
  entertainment: 'Entertainment',
  education: 'Education & Personal',
};

function round2(n: number): number {
  return Number.isFinite(n) ? Number(n.toFixed(2)) : 0;
}

function fnv1aHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function normalizeDate(raw: string): string | null {
  const value = raw.trim();
  const dateTime = /^(\d{4}-\d{2}-\d{2})[ T]/.exec(value);
  if (dateTime) return validateISODate(dateTime[1]) ? dateTime[1] : null;
  if (validateISODate(value)) return value;
  const slashDmy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
  if (slashDmy) {
    const iso = `${slashDmy[3]}-${slashDmy[2].padStart(2, '0')}-${slashDmy[1].padStart(2, '0')}`;
    return validateISODate(iso) ? iso : null;
  }
  return null;
}

function parseSpendeeType(raw: string, amount: number): TransactionType {
  const value = raw.trim().toLowerCase();
  if (value === 'income') return 'Income';
  if (value === 'expense') return 'Expense';
  if (value === 'savings') return 'Savings';
  // Spendee convention: expenses negative, income positive.
  return amount < 0 ? 'Expense' : 'Income';
}

export function spendeeFingerprint(parts: {
  date: string;
  type: TransactionType;
  amountSgd: number;
  account: string;
  note: string;
  currency: CurrencyCode | null;
  amountNative: number;
}): string {
  const payload = [
    parts.date,
    parts.type,
    parts.amountSgd.toFixed(2),
    parts.account.toLowerCase(),
    parts.note.toLowerCase().replace(/\s+/g, ' ').trim(),
    parts.currency ?? '',
    parts.amountNative.toFixed(2),
  ].join('|');
  return `spendee-${fnv1aHex(payload)}`;
}

function contentKey(date: string, type: TransactionType, amountSgd: number, note: string): string {
  const normNote = note.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 32);
  return `${date}|${type}|${amountSgd.toFixed(2)}|${normNote}`;
}

function findHeaderRow(
  rows: string[][],
): { index: number; columns: Map<string, number> } | null {
  const limit = Math.min(rows.length, 10);
  for (let i = 0; i < limit; i += 1) {
    const columns = new Map<string, number>();
    rows[i].forEach((cell, position) => {
      const header = cell.trim().toLowerCase();
      for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
        if (aliases.includes(header) && !columns.has(field)) columns.set(field, position);
      }
    });
    if (columns.has('date') && columns.has('amount')) return { index: i, columns };
  }
  return null;
}

export function parseSpendeeCsv(text: string, options: SpendeeParseOptions = {}): SpendeeParseResult {
  const warnings: string[] = [];
  if (!text.trim()) {
    return { transactions: [], skippedRows: 0, warnings: ['Empty input: no rows to parse.'], unmappedCategories: [], nonSgdRows: 0 };
  }

  const rows = parseCsvRows(text);
  const header = findHeaderRow(rows);
  if (!header) {
    return {
      transactions: [],
      skippedRows: rows.length,
      warnings: ['No header row with Date and Amount columns found in the first 10 rows.'],
      unmappedCategories: [],
      nonSgdRows: 0,
    };
  }

  const cell = (row: string[], field: string): string => {
    const position = header.columns.get(field);
    return position === undefined ? '' : (row[position] ?? '').trim();
  };

  const categoryOverrides = new Map<string, string>();
  for (const [key, value] of Object.entries(options.categoryMap ?? {})) {
    categoryOverrides.set(key.trim().toLowerCase(), value);
  }

  const existingRefs = new Set<string>();
  const existingKeys = new Set<string>();
  for (const txn of options.existingTransactions ?? []) {
    if (txn.externalRef?.trim()) existingRefs.add(txn.externalRef.trim().toLowerCase());
    existingKeys.add(contentKey(txn.date, txn.type, txn.amountSgd, txn.note));
  }
  const seenBatchRefs = new Set<string>();

  const transactions: SpendeeImportedTransaction[] = [];
  const unmapped = new Set<string>();
  let skippedRows = 0;
  let nonSgdRows = 0;
  let unconvertedRows = 0;

  for (let i = header.index + 1; i < rows.length; i += 1) {
    const row = rows[i];
    if (row.every((value) => value.trim() === '')) continue;

    const date = normalizeDate(cell(row, 'date'));
    const amountNativeRaw = parseNumberCell(cell(row, 'amount'));
    if (!date || !Number.isFinite(amountNativeRaw) || amountNativeRaw === 0) {
      skippedRows += 1;
      continue;
    }

    const type = parseSpendeeType(cell(row, 'type'), amountNativeRaw);
    const amountNative = round2(Math.abs(amountNativeRaw));
    const rawCurrency = cell(row, 'currency').trim().toUpperCase();
    const currency = normalizeCurrencyCode(rawCurrency);
    const isUnsupportedNonSgd = currency === null && rawCurrency.length > 0 && rawCurrency !== 'SGD';
    const isNonSgd = (currency !== null && currency !== 'SGD') || isUnsupportedNonSgd;
    let amountSgd = amountNative;
    let needsFxConversion = false;
    if (isNonSgd) {
      nonSgdRows += 1;
      const rate = currency !== null ? options.fxToSgd?.[currency] : undefined;
      if (rate !== undefined && Number.isFinite(rate) && rate > 0) {
        amountSgd = round2(amountNative * rate);
      } else {
        needsFxConversion = true;
        unconvertedRows += 1;
      }
    }

    const rawCategory = cell(row, 'category');
    const mapKey = rawCategory.trim().toLowerCase();
    const mapped =
      categoryOverrides.get(mapKey) ??
      BUILTIN_CATEGORY_MAP[mapKey] ??
      canonicalizeCategoryName(rawCategory) ??
      undefined;
    let category: string;
    let unmappedCategory: string | undefined;
    if (mapped) {
      const sanitizedMapped = sanitizeForSheetCell(mapped);
      category =
        options.budgets && options.budgets.length > 0
          ? resolveCategoryForBudgets(sanitizedMapped, options.budgets, type)
          : sanitizedMapped;
    } else {
      category = type === 'Income' ? 'Other Income' : 'Other Expense';
      if (rawCategory.trim()) {
        unmappedCategory = sanitizeForSheetCell(rawCategory.trim());
        unmapped.add(unmappedCategory);
      }
    }

    const account = sanitizeForSheetCell(cell(row, 'wallet') || options.defaultAccount || 'Spendee Wallet');
    const note = sanitizeForSheetCell(cell(row, 'note'));
    const labels = cell(row, 'labels')
      .split(/[,;]/)
      .map((label) => sanitizeForSheetCell(label.trim()))
      .filter((label) => label.length > 0);
    const ownerRaw = cell(row, 'author');

    const fingerprint = spendeeFingerprint({ date, type, amountSgd, account, note, currency, amountNative });
    const key = contentKey(date, type, amountSgd, note);
    const isDuplicate =
      existingRefs.has(fingerprint.toLowerCase()) || existingKeys.has(key) || seenBatchRefs.has(fingerprint);
    seenBatchRefs.add(fingerprint);

    const parsed: SpendeeImportedTransaction = {
      id: fingerprint,
      externalRef: fingerprint,
      date,
      type,
      category,
      amountSgd,
      amountNative,
      currency,
      needsFxConversion,
      note,
      labels,
      account,
      importSource: 'Spendee-CSV',
      isDuplicate,
    };
    if (currency === null && rawCurrency.length > 0) parsed.rawCurrency = sanitizeForSheetCell(rawCurrency);
    if (unmappedCategory) parsed.unmappedCategory = unmappedCategory;
    if (ownerRaw) parsed.owner = sanitizeForSheetCell(ownerRaw);
    transactions.push(parsed);
  }

  if (skippedRows > 0) warnings.push(`Skipped ${skippedRows} row(s) with invalid date or amount.`);
  if (unmapped.size > 0) {
    warnings.push(`Unmapped Spendee categories fell back by type: ${[...unmapped].sort().join(', ')}.`);
  }
  if (unconvertedRows > 0) {
    warnings.push(`${unconvertedRows} non-SGD row(s) kept at native amount (needsFxConversion); pass fxToSgd rates to convert.`);
  }

  return { transactions, skippedRows, warnings, unmappedCategories: [...unmapped].sort(), nonSgdRows };
}

/** Map a parsed Spendee row to a Meridian Transaction ready for the import confirm flow. */
export function spendeeRowToTransaction(row: SpendeeImportedTransaction): Transaction {
  const txn: Transaction = {
    id: row.id,
    date: row.date,
    type: row.type,
    category: row.category,
    amountSgd: row.amountSgd,
    note: row.note,
    account: row.account,
    importSource: row.importSource,
    externalRef: row.externalRef,
    entryStatus: 'Cleared',
  };
  if (row.owner) txn.owner = row.owner;
  return txn;
}
