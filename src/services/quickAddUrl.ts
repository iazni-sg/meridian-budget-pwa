import type { TransactionType } from '../types/finance';
import { sanitizeForSheetCell } from '../security/sanitize';

export interface QuickAddPrefill {
  amountSgd: number;
  category?: string;
  note?: string;
  type: TransactionType;
  account?: string;
  source?: string;
  date?: string;
}

export interface ApplePayShortcutUrlTemplateOptions {
  /** Base PWA URL; defaults to a placeholder origin (zero PII). */
  baseUrl?: string;
  /** Capture source label; defaults to "Apple Pay". */
  source?: string;
}

const TRANSACTION_TYPES: TransactionType[] = ['Expense', 'Income', 'Savings'];
const MAX_AMOUNT_SGD = 1_000_000;
const MAX_CATEGORY_LENGTH = 60;
const MAX_ACCOUNT_LENGTH = 60;
const MAX_NOTE_LENGTH = 120;
const MAX_SOURCE_LENGTH = 60;
const DEFAULT_TEMPLATE_BASE_URL = 'https://your-pwa.example';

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
  const normalized = raw
    .trim()
    .replace(/^(?:SGD|S\$|\$)\s*/i, '')
    .replace(/,/g, '');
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
  const note =
    cleanString(params.get('note'), MAX_NOTE_LENGTH) ??
    cleanString(params.get('merchant'), MAX_NOTE_LENGTH);
  if (note) prefill.note = note;
  const account =
    cleanString(params.get('account'), MAX_ACCOUNT_LENGTH) ??
    cleanString(params.get('card'), MAX_ACCOUNT_LENGTH);
  if (account) prefill.account = account;
  const source = cleanString(params.get('source'), MAX_SOURCE_LENGTH);
  if (source) prefill.source = source;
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
  const source = prefill.source ? cleanString(prefill.source, MAX_SOURCE_LENGTH) : undefined;
  if (source) params.set('source', source);
  if (prefill.date && isValidDate(prefill.date.trim())) params.set('date', prefill.date.trim());
  return `?${params.toString()}`;
}

function normalizeShortcutBaseUrl(rawBase: string): string {
  const candidate = rawBase.trim() || DEFAULT_TEMPLATE_BASE_URL;
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error('Apple Pay shortcut base URL must be a valid http(s) URL.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Apple Pay shortcut base URL must use http or https.');
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new Error(
      'Apple Pay shortcut base URL must be a plain http(s) origin/path without credentials, query, or hash.',
    );
  }
  const pathPart = parsed.pathname.replace(/\/+$/, '');
  return `${parsed.origin}${pathPart === '/' ? '' : pathPart}`;
}

export function buildApplePayShortcutUrlTemplate(
  options: ApplePayShortcutUrlTemplateOptions = {},
): string {
  const normalizedBase = normalizeShortcutBaseUrl(
    options.baseUrl ?? DEFAULT_TEMPLATE_BASE_URL,
  );
  const safeBase = sanitizeForSheetCell(normalizedBase);
  const rawSource = (options.source ?? 'Apple Pay').trim() || 'Apple Pay';
  const safeSource = sanitizeForSheetCell(rawSource);
  const encodedSource = encodeURIComponent(safeSource).replace(/'/g, '%27');
  return `${safeBase}/?quickAdd=1&amount=[Amount]&merchant=[Merchant]&card=[Card]&source=${encodedSource}&date=[Date]`;
}
