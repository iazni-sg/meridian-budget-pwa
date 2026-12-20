import type { CurrencyCode } from '../types/finance';
import { sanitizeForSheetCell } from '../security/sanitize';
import { validateISODate } from '../security/validation';
import { normalizeCurrencyCode, parseNumberCell } from './sheetsSchema';
import { parseCsvRows } from './ibkrParser';
import { mapExchangeTicker } from './brokerParsers';

/**
 * Synthetic-first BETA StashAway SG CSV parser.
 *
 * Field conventions mirror BrokerParsedTrade/BrokerParseResult in
 * brokerParsers.ts, but StashAway cash movements (deposit, withdrawal,
 * management fee) are not trades, so this module defines its own trade row
 * type with a wider action union and leaves brokerParsers.ts untouched.
 * No real StashAway export layout has been verified yet: header aliases are
 * tolerant guesses and every result carries a beta warning.
 */
export type StashawayTradeAction = 'DEPOSIT' | 'WITHDRAWAL' | 'DIVIDEND' | 'FEE' | 'BUY' | 'SELL';

export interface StashawayParsedTrade {
  id: string;
  date: string; // YYYY-MM-DD
  action: StashawayTradeAction;
  symbol: string;
  exchangeTicker: string;
  shares: number;
  pricePerShare: number;
  fee: number;
  currency: CurrencyCode;
  amountNative?: number;
  source: 'StashAway';
  note: string;
  needsExchangeReview: boolean;
}

export interface StashawayParseOptions {
  tickerOverrides?: Record<string, string>;
  defaultCurrency?: CurrencyCode;
}

export interface StashawayParseResult {
  source: 'StashAway';
  beta: true;
  trades: StashawayParsedTrade[];
  skippedRows: number;
  warnings: string[];
}

const HEADER_ALIASES: Record<string, string[]> = {
  date: ['date', 'transaction date', 'transaction created date', 'created date'],
  action: ['type', 'transaction type', 'action', 'description type'],
  symbol: ['ticker', 'symbol', 'security ticker', 'instrument'],
  name: ['name', 'security name', 'instrument name', 'description'],
  quantity: ['quantity', 'units', 'shares', 'qty'],
  price: ['price', 'unit price', 'executed price'],
  fee: ['fee', 'fees', 'management fee', 'charges'],
  amount: ['amount', 'total amount', 'cash amount', 'net amount'],
  currency: ['currency', 'ccy'],
};

/** Known StashAway portfolio ETFs -> Meridian EXCHANGE:TICKER form. */
const KNOWN_TICKER_OVERRIDES: Record<string, string> = {
  CSPX: 'LON:CSPX',
  GLD: 'NYSE:GLD',
  AGG: 'NYSE:AGG',
  EEMA: 'NYSE:EEMA',
  SPY: 'NYSE:SPY',
  VTI: 'NYSE:VTI',
  EEM: 'NYSE:EEM',
  CNDX: 'LON:CNDX',
  VWRA: 'LON:VWRA',
  VALU: 'LON:VALU',
};

const CASH_ACTIONS: ReadonlySet<StashawayTradeAction> = new Set(['DEPOSIT', 'WITHDRAWAL', 'FEE']);

function round2(n: number): number {
  return Number.isFinite(n) ? Number(n.toFixed(2)) : 0;
}

function round6(n: number): number {
  return Number.isFinite(n) ? Number(n.toFixed(6)) : 0;
}

function normalizeDate(raw: string): string | null {
  const value = raw.trim();
  const dateTime = /^(\d{4}-\d{2}-\d{2})[ T]/.exec(value);
  if (dateTime) return validateISODate(dateTime[1]) ? dateTime[1] : null;
  if (validateISODate(value)) return value;
  const slash = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
  if (slash) {
    const iso = `${slash[3]}-${slash[2].padStart(2, '0')}-${slash[1].padStart(2, '0')}`;
    return validateISODate(iso) ? iso : null;
  }
  const dashedDmy = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(value);
  if (dashedDmy) {
    const iso = `${dashedDmy[3]}-${dashedDmy[2].padStart(2, '0')}-${dashedDmy[1].padStart(2, '0')}`;
    return validateISODate(iso) ? iso : null;
  }
  return null;
}

function parseAction(raw: string): StashawayTradeAction | null {
  const value = raw.trim().toLowerCase();
  if (/\bdeposit\b|subscription|cash in/.test(value)) return 'DEPOSIT';
  if (/\bwithdrawal\b|redemption|cash out/.test(value)) return 'WITHDRAWAL';
  if (/management fee|platform fee|^fee$/.test(value)) return 'FEE';
  if (/dividend|distribution|payout/.test(value)) return 'DIVIDEND';
  if (/\bbuy\b|bought|purchase/.test(value)) return 'BUY';
  if (/\bsell\b|sold|sale|rebalance sell/.test(value)) return 'SELL';
  if (/rebalance/.test(value)) return 'BUY';
  return null;
}

export function stashawayTradeFingerprint(trade: Omit<StashawayParsedTrade, 'id'>): string {
  const payload = [
    trade.source,
    trade.date,
    trade.action,
    trade.exchangeTicker,
    trade.symbol,
    trade.shares,
    trade.pricePerShare,
    trade.fee,
    trade.currency,
    trade.amountNative ?? '',
  ].join('|');
  let hash = 0x811c9dc5;
  for (let i = 0; i < payload.length; i += 1) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `stashaway:${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

function findHeaderRow(rows: string[][]): { index: number; columns: Map<string, number> } | null {
  const limit = Math.min(rows.length, 10);
  for (let i = 0; i < limit; i += 1) {
    const columns = new Map<string, number>();
    rows[i].forEach((cell, position) => {
      const header = cell.trim().toLowerCase();
      for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
        if (aliases.includes(header) && !columns.has(field)) columns.set(field, position);
      }
    });
    if (columns.has('date') && (columns.has('action') || columns.has('amount'))) {
      return { index: i, columns };
    }
  }
  return null;
}

export function parseStashawayCsv(text: string, options: StashawayParseOptions = {}): StashawayParseResult {
  const warnings: string[] = [
    'StashAway CSV layout is beta (synthetic-first, not yet verified against a real export): please confirm amounts, tickers and actions before importing.',
  ];

  if (!text.trim()) {
    return { source: 'StashAway', beta: true, trades: [], skippedRows: 0, warnings: [...warnings, 'Empty input: no rows to parse.'] };
  }

  const rows = parseCsvRows(text);
  const header = findHeaderRow(rows);
  if (!header) {
    return {
      source: 'StashAway',
      beta: true,
      trades: [],
      skippedRows: rows.length,
      warnings: [...warnings, 'No header row with a date column found in the first 10 rows.'],
    };
  }

  const cell = (row: string[], field: string): string => {
    const position = header.columns.get(field);
    return position === undefined ? '' : (row[position] ?? '').trim();
  };

  const overrides: Record<string, string> = { ...KNOWN_TICKER_OVERRIDES, ...(options.tickerOverrides ?? {}) };
  const trades: StashawayParsedTrade[] = [];
  let skippedRows = 0;

  for (let i = header.index + 1; i < rows.length; i += 1) {
    const row = rows[i];
    if (row.every((value) => value.trim() === '')) continue;

    const date = normalizeDate(cell(row, 'date'));
    const action = parseAction(cell(row, 'action'));
    if (!date || !action) {
      skippedRows += 1;
      continue;
    }

    const currency = normalizeCurrencyCode(cell(row, 'currency')) ?? options.defaultCurrency ?? 'SGD';
    const shares = round6(Math.abs(parseNumberCell(cell(row, 'quantity'))));
    const pricePerShare = round2(Math.abs(parseNumberCell(cell(row, 'price'))));
    const amountRaw = parseNumberCell(cell(row, 'amount'));
    const feeFromColumn = round2(Math.abs(parseNumberCell(cell(row, 'fee'))));

    const rawSymbol = cell(row, 'symbol').toUpperCase().replace(/^\$/, '').trim();
    const rawName = cell(row, 'name');
    const isCash = CASH_ACTIONS.has(action);

    let exchangeTicker = '';
    let symbol = rawSymbol;
    let needsExchangeReview = false;
    if (!isCash && rawSymbol) {
      const mapped = mapExchangeTicker(rawSymbol, undefined, overrides);
      exchangeTicker = sanitizeForSheetCell(mapped.exchangeTicker);
      needsExchangeReview = mapped.needsReview;
      const baseSymbol = mapped.exchangeTicker.includes(':')
        ? mapped.exchangeTicker.split(':').pop() ?? rawSymbol
        : rawSymbol;
      symbol = sanitizeForSheetCell(baseSymbol);
    } else if (!isCash && !rawSymbol) {
      skippedRows += 1;
      continue;
    }

    const fee = action === 'FEE' ? round2(feeFromColumn || Math.abs(amountRaw)) : feeFromColumn;
    if (isCash && (!Number.isFinite(amountRaw) || amountRaw === 0) && fee === 0) {
      skippedRows += 1;
      continue;
    }
    const tradeWithoutId: Omit<StashawayParsedTrade, 'id'> = {
      date,
      action,
      symbol,
      exchangeTicker,
      shares: isCash ? 0 : shares,
      pricePerShare: isCash ? 0 : pricePerShare,
      fee,
      currency,
      source: 'StashAway',
      note: sanitizeForSheetCell(rawName || rawSymbol || action),
      needsExchangeReview,
    };
    if (isCash || action === 'DIVIDEND') {
      tradeWithoutId.amountNative = round2(Math.abs(amountRaw));
    }
    trades.push({ ...tradeWithoutId, id: stashawayTradeFingerprint(tradeWithoutId) });
  }

  if (skippedRows > 0) warnings.push(`Skipped ${skippedRows} row(s) with missing/invalid date, unknown action, or missing ticker.`);
  if (trades.some((t) => t.needsExchangeReview)) {
    warnings.push('Some tickers have no exchange mapping; review their exchangeTicker before importing.');
  }

  return { source: 'StashAway', beta: true, trades, skippedRows, warnings };
}

export function dedupeStashawayTrades(
  trades: StashawayParsedTrade[],
  existingFingerprints: string[] = [],
): { trades: StashawayParsedTrade[]; skippedDuplicates: number } {
  const seen = new Set(existingFingerprints);
  const kept: StashawayParsedTrade[] = [];
  let skippedDuplicates = 0;
  for (const trade of trades) {
    if (seen.has(trade.id)) {
      skippedDuplicates += 1;
      continue;
    }
    seen.add(trade.id);
    kept.push(trade);
  }
  return { trades: kept, skippedDuplicates };
}
