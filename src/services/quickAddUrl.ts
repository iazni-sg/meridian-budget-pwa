import type { TransactionType } from '../types/finance';
import { sanitizeForSheetCell } from '../security/sanitize';

export interface QuickAddPrefill {
  amountSgd: number;
  category?: string;
  note?: string;
  type: TransactionType;
  account?: string;
  date?: string;
}

const TRANSACTION_TYPES: TransactionType[] = ['Expense', 'Income', 'Savings'];
const MAX_AMOUNT_SGD = 1_000_000;
const MAX_CATEGORY_LENGTH = 60;
const MAX_ACCOUNT_LENGTH = 60;
const MAX_NOTE_LENGTH = 120;

function round2(n: number): number {
  return Number(n.toFixed(2));
}

function cleanString(value: string | null, maxLength: number): string | undefined {
  if (value === null) return undefined;
  const cleaned = sanitizeForSheetCell(value).replace(/\s+/g, ' ').trim();
  if (cleaned.length === 0) return undefined;
  return cleaned.length > maxLength ? cleaned.slice(0, maxLength) : cleaned;
}

function parseAmount(raw: string | null): number | null {
  if (raw === null) return null;
  const normalized = raw.trim().replace(/^S\$/i, '').replace(/^\$/, '').replace(/,/g, '');
  if (!/^\d+(\.\d+)?$/.test(normalized)) return null;
  const amount = Number(normalized);
  if (!Number.isFinite(amount) || amount <= 0 || amount > MAX_AMOUNT_SGD) return null;
  const rounded = round2(amount);
  return rounded > 0 ? rounded : null;
}

function parseType(raw: string | null): TransactionType {
  if (raw === null) return 'Expense';
  const match = TRANSACTION_TYPES.find((t) => t.toLowerCase() === raw.trim().toLowerCase());
  return match ?? 'Expense';
}

function isValidDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

function toSearchParams(input: string | URL | URLSearchParams): URLSearchParams {
  if (input instanceof URLSearchParams) return input;
  if (input instanceof URL) return input.searchParams;
  const text = input.trim();
  if (text.startsWith('http://') || text.startsWith('https://')) {
    try {
      return new URL(text).searchParams;
    } catch {
      return new URLSearchParams();
    }
  }
  return new URLSearchParams(text.startsWith('?') ? text.slice(1) : text);
}

export function parseQuickAddUrl(input: string | URL | URLSearchParams): QuickAddPrefill | null {
  const params = toSearchParams(input);
  const flag = params.get('quickAdd');
  if (flag !== '1' && flag !== 'true') return null;

  const amountSgd = parseAmount(params.get('amount'));
  if (amountSgd === null) return null;

  const rawDate = params.get('date');
  const prefill: QuickAddPrefill = {
    amountSgd,
    type: parseType(params.get('type')),
  };
  const category = cleanString(params.get('category'), MAX_CATEGORY_LENGTH);
  if (category) prefill.category = category;
  const note = cleanString(params.get('note'), MAX_NOTE_LENGTH);
  if (note) prefill.note = note;
  const account = cleanString(params.get('account'), MAX_ACCOUNT_LENGTH);
  if (account) prefill.account = account;
  if (rawDate && isValidDate(rawDate.trim())) prefill.date = rawDate.trim();
  return prefill;
}

export function buildQuickAddQuery(prefill: QuickAddPrefill): string {
  const amount = parseAmount(String(prefill.amountSgd));
  if (amount === null) {
    throw new Error(`Invalid quick-add amount: ${prefill.amountSgd}`);
  }
  const params = new URLSearchParams();
  params.set('quickAdd', '1');
  params.set('amount', String(amount));
  params.set('type', TRANSACTION_TYPES.includes(prefill.type) ? prefill.type : 'Expense');
  const category = prefill.category ? cleanString(prefill.category, MAX_CATEGORY_LENGTH) : undefined;
  if (category) params.set('category', category);
  const note = prefill.note ? cleanString(prefill.note, MAX_NOTE_LENGTH) : undefined;
  if (note) params.set('note', note);
  const account = prefill.account ? cleanString(prefill.account, MAX_ACCOUNT_LENGTH) : undefined;
  if (account) params.set('account', account);
  if (prefill.date && isValidDate(prefill.date.trim())) params.set('date', prefill.date.trim());
  return `?${params.toString()}`;
}
