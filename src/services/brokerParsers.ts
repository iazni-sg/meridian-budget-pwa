import type { CurrencyCode } from '../types/finance';
import { sanitizeForSheetCell } from '../security/sanitize';
import { validateISODate } from '../security/validation';
import { normalizeCurrencyCode, parseNumberCell } from './sheetsSchema';
import { parseCsvRows } from './ibkrParser';

export type BrokerSource = 'Moomoo' | 'Syfe' | 'Endowus';
export type BrokerTradeAction = 'BUY' | 'SELL' | 'DIVIDEND';

export interface BrokerParsedTrade {
  id: string;
  date: string; // YYYY-MM-DD
  action: BrokerTradeAction;
  symbol: string;
  exchangeTicker: string;
  shares: number;
  pricePerShare: number;
  fee: number;
  currency: CurrencyCode;
  amountNative?: number;
  source: BrokerSource;
  note: string;
  needsExchangeReview: boolean;
}

export interface BrokerParseOptions {
  tickerOverrides?: Record<string, string>;
  defaultCurrency?: CurrencyCode;
}

export interface BrokerParseResult {
  source: BrokerSource;
  beta: true;
  trades: BrokerParsedTrade[];
  skippedRows: number;
  warnings: string[];
}

const HEADER_ALIASES: Record<string, string[]> = {
  date: ['date', 'order time', 'trade time', 'execution date', 'executed date', 'transaction date'],
  side: ['side', 'direction', 'type', 'transaction type', 'action', 'buy/sell'],
  symbol: ['symbol', 'stock code', 'ticker', 'code', 'security code'],
  name: ['stock name', 'security name', 'name', 'fund', 'security', 'instrument'],
  quantity: ['quantity', 'executed quantity', 'shares', 'qty', 'units'],
  price: ['price', 'executed price', 'trade price', 'unit price'],
  fee: ['fee', 'fees', 'commission'],
  amount: ['amount', 'total amount', 'cash amount', 'dividend amount'],
  currency: ['currency', 'ccy', 'trade currency'],
  exchange: ['exchange', 'listing exchange', 'market'],
};

const EXCHANGE_HINTS: Record<string, string> = {
  NASDAQ: 'NASDAQ',
  NASD: 'NASDAQ',
  NASDAQGS: 'NASDAQ',
  NYSE: 'NYSE',
  NYSEARCA: 'NYSE',
  ARCA: 'NYSE',
  SGX: 'SGX',
  LSE: 'LON',
  LON: 'LON',
  LSEETF: 'LON',
  HKEX: 'HKG',
  SEHK: 'HKG',
  HKG: 'HKG',
  HK: 'HKG',
};

function round2(n: number): number {
  return Number.isFinite(n) ? Number(n.toFixed(2)) : 0;
}

function normalizeHeader(value: string): string {
  return value.trim().toLowerCase();
}

function findHeaderRow(rows: string[][]): { index: number; columns: Map<string, number> } | null {
  const limit = Math.min(rows.length, 10);
  for (let i = 0; i < limit; i += 1) {
    const columns = new Map<string, number>();
    rows[i].forEach((cell, position) => {
      const header = normalizeHeader(cell);
      for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
        if (aliases.includes(header) && !columns.has(field)) columns.set(field, position);
      }
    });
    if (columns.has('date') && (columns.has('symbol') || columns.has('name'))) {
      return { index: i, columns };
    }
  }
  return null;
}

export function mapExchangeTicker(
  symbol: string,
  exchangeHint?: string,
  overrides?: Record<string, string>,
): { exchangeTicker: string; needsReview: boolean } {
  const cleanSymbol = symbol.trim().toUpperCase().replace(/^\$/, '');
  const override = overrides?.[cleanSymbol] ?? overrides?.[symbol.trim()];
  if (override) return { exchangeTicker: override.trim().toUpperCase(), needsReview: false };

  if (cleanSymbol.includes(':')) return { exchangeTicker: cleanSymbol, needsReview: false };

  const suffixMatch = /^(.+?)\.(HK|SI|SG|L)$/.exec(cleanSymbol);
  if (suffixMatch) {
    const exchange = { HK: 'HKG', SI: 'SGX', SG: 'SGX', L: 'LON' }[suffixMatch[2]];
    return { exchangeTicker: `${exchange}:${suffixMatch[1]}`, needsReview: false };
  }

  if (exchangeHint) {
    const exchange = EXCHANGE_HINTS[exchangeHint.trim().toUpperCase()];
    if (exchange) return { exchangeTicker: `${exchange}:${cleanSymbol}`, needsReview: false };
  }

  return { exchangeTicker: cleanSymbol, needsReview: true };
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

function parseAction(raw: string): BrokerTradeAction | null {
  const value = raw.trim().toLowerCase();
  if (/\bbuy\b|bought|purchase/.test(value)) return 'BUY';
  if (/\bsell\b|sold|sale/.test(value)) return 'SELL';
  if (/dividend|distribution|payout/.test(value)) return 'DIVIDEND';
  return null;
}

export function brokerTradeFingerprint(trade: Omit<BrokerParsedTrade, 'id'>): string {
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
    hash = Math.imul(hash, 0x01000193);
  }
  return `broker:${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

export function parseBrokerCsv(
  text: string,
  source: BrokerSource,
  options: BrokerParseOptions = {},
): BrokerParseResult {
  const warnings: string[] = [];
  const betaNote = `${source} CSV layout is beta (synthetic-first): header aliases are tolerant, please confirm against a real export.`;
  warnings.push(betaNote);

  if (!text.trim()) {
    return { source, beta: true, trades: [], skippedRows: 0, warnings: [...warnings, 'Empty input: no rows to parse.'] };
  }

  const rows = parseCsvRows(text);
  const header = findHeaderRow(rows);
  if (!header) {
    return { source, beta: true, trades: [], skippedRows: rows.length, warnings: [...warnings, 'No header row with date and symbol/name columns found in the first 10 rows.'] };
  }

  const cell = (row: string[], field: string): string => {
    const position = header.columns.get(field);
    return position === undefined ? '' : (row[position] ?? '').trim();
  };

  const trades: BrokerParsedTrade[] = [];
  let skippedRows = 0;

  for (let i = header.index + 1; i < rows.length; i += 1) {
    const row = rows[i];
    if (row.every((value) => value.trim() === '')) continue;

    const date = normalizeDate(cell(row, 'date'));
    const action = parseAction(cell(row, 'side'));
    if (!date || !action) {
      skippedRows += 1;
      continue;
    }

    const rawSymbol = cell(row, 'symbol');
    const rawName = cell(row, 'name');
    const symbolSource = rawSymbol.length > 0 ? rawSymbol : rawName;
    const symbol = symbolSource.toUpperCase().replace(/^\$/, '').trim();
    if (!symbol) {
      skippedRows += 1;
      continue;
    }

    const currency = normalizeCurrencyCode(cell(row, 'currency')) ?? options.defaultCurrency ?? 'SGD';
    const shares = parseNumberCell(cell(row, 'quantity'));
    const pricePerShare = parseNumberCell(cell(row, 'price'));
    const amountNativeRaw = parseNumberCell(cell(row, 'amount'));
    const fee = round2(Math.abs(parseNumberCell(cell(row, 'fee'))));

    const { exchangeTicker, needsReview } = mapExchangeTicker(symbol, cell(row, 'exchange'), options.tickerOverrides);
    const baseSymbol = exchangeTicker.includes(':') ? exchangeTicker.split(':').pop() ?? symbol : symbol;

    const tradeWithoutId: Omit<BrokerParsedTrade, 'id'> = {
      date,
      action,
      symbol: baseSymbol,
      exchangeTicker,
      shares: round2(shares),
      pricePerShare: round2(pricePerShare),
      fee,
      currency,
      source,
      note: sanitizeForSheetCell(rawName || symbol),
      needsExchangeReview: needsReview,
    };
    if (action === 'DIVIDEND') {
      tradeWithoutId.amountNative = round2(amountNativeRaw !== 0 ? amountNativeRaw : shares * pricePerShare);
    }
    trades.push({ ...tradeWithoutId, id: brokerTradeFingerprint(tradeWithoutId) });
  }

  if (skippedRows > 0) warnings.push(`Skipped ${skippedRows} row(s) with missing/invalid date, unknown action, or missing symbol.`);
  if (trades.some((t) => t.needsExchangeReview)) warnings.push('Some symbols have no exchange mapping; review their exchangeTicker before importing.');

  return { source, beta: true, trades, skippedRows, warnings };
}

export function dedupeBrokerTrades(
  trades: BrokerParsedTrade[],
  existingFingerprints: string[] = [],
): { trades: BrokerParsedTrade[]; skippedDuplicates: number } {
  const seen = new Set(existingFingerprints);
  const kept: BrokerParsedTrade[] = [];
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
