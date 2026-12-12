import { sanitizeForSheetCell } from '../security/sanitize';
import { validateExchangeTicker, validateISODate } from '../security/validation';
import type {
  CurrencyCode,
  Holding,
  IbkrImportApplyInput,
  IbkrParsedDividend,
  IbkrParsedPosition,
  IbkrParsedTrade,
  IbkrParseResult,
  IbkrStatementKind,
  InvestmentTxn,
} from '../types/finance';
import { DEFAULT_FX_TO_SGD } from '../utils/calculations';
import { normalizeCurrencyCode, parseNumberCell } from './sheetsSchema';

export const IBKR_MARKER = '[IBKR]';

interface InstrumentMeta {
  assetCategory: string;
  symbol: string;
  description: string;
  listingExchange: string;
  type: string;
}

const MONTH_NAME_TO_NUM: Record<string, string> = {
  january: '01',
  february: '02',
  march: '03',
  april: '04',
  may: '05',
  june: '06',
  july: '07',
  august: '08',
  september: '09',
  october: '10',
  november: '11',
  december: '12',
};

const IBKR_EXCHANGE_TO_GOOGLE: Record<string, string> = {
  NASDAQ: 'NASDAQ',
  NYSE: 'NYSE',
  ARCA: 'NYSEARCA',
  NYSEARCA: 'NYSEARCA',
  PSE: 'NYSEARCA',
  BATS: 'BATS',
  LSEETF: 'LON',
  LSE: 'LON',
  LSEIOB1: 'LON',
  SEHK: 'HKG',
  HKFE: 'HKG',
  SGX: 'SGX',
  TSE: 'TYO',
  TSEJ: 'TYO',
  ASX: 'ASX',
  IBIS: 'ETR',
  IBIS2: 'ETR',
  XETRA: 'ETR',
  EBS: 'SWX',
  SWX: 'SWX',
  SBF: 'EPA',
  AEB: 'AMS',
};

const CURRENCY_FALLBACK_EXCHANGE: Record<CurrencyCode, string> = {
  SGD: 'SGX',
  USD: 'NASDAQ',
  GBP: 'LON',
  HKD: 'HKG',
  EUR: 'ETR',
  CNH: 'HKG',
};

export const KNOWN_EXCHANGE_BY_SYMBOL: Record<string, string> = {
  // NYSE
  V: 'NYSE:V',
  MA: 'NYSE:MA',
  BABA: 'NYSE:BABA',
  DIS: 'NYSE:DIS',
  KO: 'NYSE:KO',
  JPM: 'NYSE:JPM',
  JNJ: 'NYSE:JNJ',
  WMT: 'NYSE:WMT',
  'BRK.B': 'NYSE:BRK.B',
  TSM: 'NYSE:TSM',
  NIO: 'NYSE:NIO',
  UBER: 'NYSE:UBER',
  SPOT: 'NYSE:SPOT',
  SNOW: 'NYSE:SNOW',
  SE: 'NYSE:SE',
  BAC: 'NYSE:BAC',
  XOM: 'NYSE:XOM',
  UNH: 'NYSE:UNH',
  PG: 'NYSE:PG',
  HD: 'NYSE:HD',
  CVX: 'NYSE:CVX',
  MRK: 'NYSE:MRK',
  ABBV: 'NYSE:ABBV',
  CRM: 'NYSE:CRM',
  ORCL: 'NYSE:ORCL',
  IBM: 'NYSE:IBM',
  GS: 'NYSE:GS',
  MS: 'NYSE:MS',
  BLK: 'NYSE:BLK',
  BA: 'NYSE:BA',
  CAT: 'NYSE:CAT',
  NKE: 'NYSE:NKE',
  MCD: 'NYSE:MCD',
  LLY: 'NYSE:LLY',
  C: 'NYSE:C',
  T: 'NYSE:T',
  VZ: 'NYSE:VZ',
  // NYSEARCA ETFs
  VTI: 'NYSEARCA:VTI',
  VOO: 'NYSEARCA:VOO',
  SPY: 'NYSEARCA:SPY',
  IVV: 'NYSEARCA:IVV',
  VT: 'NYSEARCA:VT',
  VXUS: 'NYSEARCA:VXUS',
  BND: 'NYSEARCA:BND',
  SCHD: 'NYSEARCA:SCHD',
  ARKK: 'NYSEARCA:ARKK',
  ARKG: 'NYSEARCA:ARKG',
  GLD: 'NYSEARCA:GLD',
  SLV: 'NYSEARCA:SLV',
  XLF: 'NYSEARCA:XLF',
  XLK: 'NYSEARCA:XLK',
  XLE: 'NYSEARCA:XLE',
  EEM: 'NYSEARCA:EEM',
  VEA: 'NYSEARCA:VEA',
  VWO: 'NYSEARCA:VWO',
  IWM: 'NYSEARCA:IWM',
  DIA: 'NYSEARCA:DIA',
  SGOV: 'NYSEARCA:SGOV',
  TLT: 'NYSEARCA:TLT',
  // London LSEETF UCITS
  CSPX: 'LON:CSPX',
  VWRA: 'LON:VWRA',
  CNDX: 'LON:CNDX',
  VALU: 'LON:VALU',
  IWDA: 'LON:IWDA',
  EIMI: 'LON:EIMI',
  SWRD: 'LON:SWRD',
  WSML: 'LON:WSML',
  VUAA: 'LON:VUAA',
  VUSA: 'LON:VUSA',
  EQQU: 'LON:EQQU',
  IGLN: 'LON:IGLN',
  IART: 'LON:IART',
  ISAC: 'LON:ISAC',
  AGUU: 'LON:AGUU',
  IUIT: 'LON:IUIT',
  // NASDAQ
  AAPL: 'NASDAQ:AAPL',
  MSFT: 'NASDAQ:MSFT',
  NVDA: 'NASDAQ:NVDA',
  AMZN: 'NASDAQ:AMZN',
  GOOGL: 'NASDAQ:GOOGL',
  GOOG: 'NASDAQ:GOOG',
  META: 'NASDAQ:META',
  TSLA: 'NASDAQ:TSLA',
  AVGO: 'NASDAQ:AVGO',
  COST: 'NASDAQ:COST',
  NFLX: 'NASDAQ:NFLX',
  AMD: 'NASDAQ:AMD',
  INTC: 'NASDAQ:INTC',
  QCOM: 'NASDAQ:QCOM',
  QQQ: 'NASDAQ:QQQ',
  QQQM: 'NASDAQ:QQQM',
  SBUX: 'NASDAQ:SBUX',
  PLTR: 'NASDAQ:PLTR',
  SHOP: 'NASDAQ:SHOP',
  ASML: 'NASDAQ:ASML',
  PYPL: 'NASDAQ:PYPL',
  ADBE: 'NASDAQ:ADBE',
  CRWD: 'NASDAQ:CRWD',
  PANW: 'NASDAQ:PANW',
  MU: 'NASDAQ:MU',
  ARM: 'NASDAQ:ARM',
  GRAB: 'NASDAQ:GRAB',
};

/**
 * Pure RFC 4180 CSV parser handling UTF-8 BOM, quoted fields with commas,
 * escaped quotes (""), and CRLF/LF line endings.
 */
export function parseCsvRows(text: string): string[][] {
  const input = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];

    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (input[i + 1] === '\n') {
        i += 1;
      }
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows;
}

function parseEnglishDateToIso(raw: string): string | null {
  const trimmed = raw.trim();
  if (validateISODate(trimmed)) {
    return trimmed;
  }

  const match = /^([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})$/.exec(trimmed);
  if (!match) {
    return null;
  }

  const monthNum = MONTH_NAME_TO_NUM[match[1].toLowerCase()];
  if (!monthNum) return null;
  const day = match[2].padStart(2, '0');
  const year = match[3];
  const iso = `${year}-${monthNum}-${day}`;
  return validateISODate(iso) ? iso : null;
}

function isLastDayOfMonth(isoDate: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return false;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return d === lastDay;
}

export function detectStatementPeriod(periodLabel: string): {
  startDate: string | null;
  endDate: string | null;
  statementKind: IbkrStatementKind;
  recommendationLevel: 'recommended' | 'caution' | 'warning';
  recommendationText: string;
} {
  const trimmed = periodLabel.trim();
  let startDate: string | null = null;
  let endDate: string | null = null;

  if (trimmed.includes(' - ')) {
    const [left, right] = trimmed.split(' - ');
    startDate = parseEnglishDateToIso(left ?? '');
    endDate = parseEnglishDateToIso(right ?? '');
  } else {
    const single = parseEnglishDateToIso(trimmed);
    startDate = single;
    endDate = single;
  }

  if (!startDate || !endDate) {
    return {
      startDate,
      endDate,
      statementKind: 'unknown',
      recommendationLevel: 'caution',
      recommendationText:
        'Custom or unrecognized statement period. Verify dates before importing.',
    };
  }

  if (startDate === endDate) {
    return {
      startDate,
      endDate,
      statementKind: 'daily',
      recommendationLevel: 'recommended',
      recommendationText:
        'Recommended for quick holdings sync: holds the latest Open Positions as of this day (quiet days omit older trades & dividends).',
    };
  }

  const startYear = startDate.slice(0, 4);
  const endYear = endDate.slice(0, 4);
  const startMd = startDate.slice(5);
  const endMd = endDate.slice(5);

  if (startYear === endYear && startMd === '01-01' && endMd === '12-31') {
    return {
      startDate,
      endDate,
      statementKind: 'annual',
      recommendationLevel: 'warning',
      recommendationText:
        'Historical Annual archive: avoid overwriting current holdings unless you only want to backfill past trades or dividends.',
    };
  }

  if (
    startDate.slice(0, 7) === endDate.slice(0, 7) &&
    startDate.endsWith('-01') &&
    isLastDayOfMonth(endDate)
  ) {
    return {
      startDate,
      endDate,
      statementKind: 'monthly',
      recommendationLevel: 'caution',
      recommendationText:
        'Month-end snapshot only: excludes trades or price changes after month-end. Prefer YTD or Daily for latest holdings.',
    };
  }

  if (startYear === endYear && startMd === '01-01') {
    return {
      startDate,
      endDate,
      statementKind: 'ytd',
      recommendationLevel: 'recommended',
      recommendationText:
        'Best all-in-one statement: includes your latest Open Positions plus full year-to-date Trades and Dividends.',
    };
  }

  return {
    startDate,
    endDate,
    statementKind: 'custom',
    recommendationLevel: 'caution',
    recommendationText:
      'Custom period statement: verify the end date reflects your current holdings.',
  };
}

export function mapIbkrSymbolToGoogleFinance(
  symbol: string,
  listingExchange: string | undefined,
  currency: CurrencyCode,
): { exchangeTicker: string; needsExchangeReview: boolean } {
  const cleanSym = symbol.trim().toUpperCase();
  const cleanExch = (listingExchange ?? '').trim().toUpperCase();
  const mappedExch = IBKR_EXCHANGE_TO_GOOGLE[cleanExch];

  if (mappedExch) {
    const normalizedSymbol =
      mappedExch === 'HKG' && /^\d{1,3}$/.test(cleanSym)
        ? cleanSym.padStart(4, '0')
        : cleanSym;
    return {
      exchangeTicker: `${mappedExch}:${normalizedSymbol}`,
      needsExchangeReview: false,
    };
  }

  const fallbackExch = CURRENCY_FALLBACK_EXCHANGE[currency] ?? 'NASDAQ';
  const normalizedSymbol =
    fallbackExch === 'HKG' && /^\d{1,3}$/.test(cleanSym)
      ? cleanSym.padStart(4, '0')
      : cleanSym;

  return {
    exchangeTicker: `${fallbackExch}:${normalizedSymbol}`,
    needsExchangeReview: true,
  };
}

function resolveTickerWithKnown(
  symbol: string,
  listingExchange: string | undefined,
  currency: CurrencyCode,
  knownTickersBySymbol?: Record<string, string>,
  fallbackAlphaCurrency?: CurrencyCode,
): { exchangeTicker: string; needsExchangeReview: boolean } {
  const cleanSym = symbol.trim().toUpperCase();
  const cleanExch = (listingExchange ?? '').trim().toUpperCase();
  if (cleanExch && IBKR_EXCHANGE_TO_GOOGLE[cleanExch]) {
    return mapIbkrSymbolToGoogleFinance(cleanSym, cleanExch, currency);
  }

  const knownCandidate = knownTickersBySymbol?.[cleanSym];
  if (knownCandidate) {
    const checked = validateExchangeTicker(knownCandidate);
    if (checked.valid) {
      return {
        exchangeTicker: checked.normalized,
        needsExchangeReview: false,
      };
    }
  }

  const dictCandidate = KNOWN_EXCHANGE_BY_SYMBOL[cleanSym];
  if (dictCandidate) {
    return {
      exchangeTicker: dictCandidate,
      needsExchangeReview: false,
    };
  }

  if (/^\d{1,5}$/.test(cleanSym)) {
    const normalizedSymbol =
      cleanSym.length < 4 ? cleanSym.padStart(4, '0') : cleanSym;
    return {
      exchangeTicker: `HKG:${normalizedSymbol}`,
      needsExchangeReview: true,
    };
  }

  const mapped = mapIbkrSymbolToGoogleFinance(
    cleanSym,
    listingExchange,
    fallbackAlphaCurrency ?? currency,
  );
  return {
    exchangeTicker: mapped.exchangeTicker,
    needsExchangeReview: true,
  };
}

function buildColumnIndex(headerRow: string[]): Map<string, number> {
  const map = new Map<string, number>();
  for (let i = 2; i < headerRow.length; i += 1) {
    const key = String(headerRow[i] ?? '').trim().toLowerCase();
    if (key && !map.has(key)) {
      map.set(key, i);
    }
  }
  return map;
}

function readCol(row: string[], idxMap: Map<string, number>, name: string): string {
  const idx = idxMap.get(name.toLowerCase());
  if (idx === undefined) return '';
  return String(row[idx] ?? '').trim();
}

function isEquityAsset(assetCategory: string): boolean {
  const norm = assetCategory.trim().toLowerCase();
  return (
    norm === 'stocks' ||
    norm.startsWith('equity') ||
    norm === 'etfs' ||
    norm === 'etf'
  );
}

function extractDividendSymbol(description: string): string {
  const parenMatch = /^([A-Za-z0-9.-]+)\([A-Z0-9]+\)/.exec(description.trim());
  if (parenMatch) {
    return parenMatch[1].toUpperCase();
  }
  const tokenMatch = /^([A-Za-z0-9.-]+)\b/.exec(description.trim());
  return tokenMatch ? tokenMatch[1].toUpperCase() : '';
}

function parseTradeIsoDate(dateTimeRaw: string): string {
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(dateTimeRaw.trim());
  return match && validateISODate(match[1]) ? match[1] : '';
}

/**
 * Parses an Interactive Brokers Activity Statement or Transaction History CSV completely in browser memory.
 * Strictly discards PII fields and sections (Account Information, Account numbers, Withdrawals, Deposits, etc.).
 */
export function parseIbkrActivityCsv(
  csvText: string,
  knownTickersBySymbol?: Record<string, string>,
): IbkrParseResult {
  const rows = parseCsvRows(csvText);
  if (rows.length === 0) {
    throw new Error('The uploaded CSV file is empty.');
  }

  let statementTitle = 'Activity Statement';
  let periodLabel = '';
  let baseCurrency: CurrencyCode | undefined;

  const instrumentsBySymbol = new Map<string, InstrumentMeta>();
  const sectionHeaders = new Map<string, Map<string, number>>();

  const positions: IbkrParsedPosition[] = [];
  const trades: IbkrParsedTrade[] = [];
  const dividends: IbkrParsedDividend[] = [];
  const warnings: string[] = [];

  let skippedForexCount = 0;
  let skippedUnsupportedCount = 0;
  let sawAnyIbkrSection = false;

  // First pass: capture Statement metadata, Summary base currency, headers, and Financial Instrument Information
  for (const row of rows) {
    if (row.length < 3) continue;
    const section = String(row[0] ?? '').trim();
    const kind = String(row[1] ?? '').trim();

    if (section === 'Statement' && kind === 'Data') {
      sawAnyIbkrSection = true;
      const fieldName = String(row[2] ?? '').trim();
      const fieldVal = String(row[3] ?? '').trim();
      if (fieldName === 'Title' && fieldVal) {
        statementTitle = fieldVal;
      } else if (fieldName === 'Period' && fieldVal) {
        periodLabel = fieldVal;
      }
      continue;
    }

    if (section === 'Summary' && kind === 'Data') {
      sawAnyIbkrSection = true;
      const fieldName = String(row[2] ?? '').trim();
      const fieldVal = String(row[3] ?? '').trim();
      if (fieldName.toLowerCase() === 'base currency') {
        baseCurrency = normalizeCurrencyCode(fieldVal) ?? undefined;
      }
      continue;
    }

    if (kind === 'Header') {
      sawAnyIbkrSection = true;
      if (
        section === 'Financial Instrument Information' ||
        section === 'Open Positions' ||
        section === 'Trades' ||
        section === 'Dividends' ||
        section === 'Transaction History'
      ) {
        sectionHeaders.set(section, buildColumnIndex(row));
      }
      continue;
    }

    if (section === 'Financial Instrument Information' && kind === 'Data') {
      sawAnyIbkrSection = true;
      const idxMap = sectionHeaders.get(section);
      const assetCategory = idxMap
        ? readCol(row, idxMap, 'Asset Category')
        : String(row[2] ?? '').trim();
      const symbol = (
        idxMap ? readCol(row, idxMap, 'Symbol') : String(row[3] ?? '').trim()
      ).toUpperCase();
      const description = idxMap
        ? readCol(row, idxMap, 'Description')
        : String(row[4] ?? '').trim();
      const listingExchange = idxMap
        ? readCol(row, idxMap, 'Listing Exch')
        : String(row[8] ?? '').trim();
      const type = idxMap
        ? readCol(row, idxMap, 'Type')
        : String(row[10] ?? '').trim();

      if (symbol) {
        instrumentsBySymbol.set(symbol, {
          assetCategory,
          symbol,
          description,
          listingExchange,
          type,
        });
      }
    }
  }

  if (!sawAnyIbkrSection) {
    throw new Error(
      'This file does not look like an Interactive Brokers Activity Statement or Transaction History CSV.',
    );
  }

  const periodInfo = detectStatementPeriod(periodLabel);
  const isTransactionHistory =
    statementTitle.trim().toLowerCase() === 'transaction history' ||
    (sectionHeaders.has('Transaction History') && !sectionHeaders.has('Open Positions'));

  // Second pass: parse Open Positions, Trades, Dividends, and Transaction History
  for (const row of rows) {
    if (row.length < 4) continue;
    const section = String(row[0] ?? '').trim();
    const kind = String(row[1] ?? '').trim();
    if (kind !== 'Data') continue;

    if (section === 'Open Positions') {
      const idxMap = sectionHeaders.get(section);
      const discriminator = idxMap
        ? readCol(row, idxMap, 'DataDiscriminator')
        : String(row[2] ?? '').trim();
      if (discriminator !== 'Summary') continue;

      const assetCategory = idxMap
        ? readCol(row, idxMap, 'Asset Category')
        : String(row[3] ?? '').trim();
      if (!isEquityAsset(assetCategory)) {
        skippedUnsupportedCount += 1;
        continue;
      }

      const rawCurrency = idxMap
        ? readCol(row, idxMap, 'Currency')
        : String(row[4] ?? '').trim();
      const currency = normalizeCurrencyCode(rawCurrency);
      if (!currency) {
        skippedUnsupportedCount += 1;
        warnings.push(`Skipped Open Position with unsupported currency "${rawCurrency}".`);
        continue;
      }

      const symbol = (
        idxMap ? readCol(row, idxMap, 'Symbol') : String(row[5] ?? '').trim()
      ).toUpperCase();
      const quantity = parseNumberCell(
        idxMap ? readCol(row, idxMap, 'Quantity') : row[6],
      );
      if (!symbol || !Number.isFinite(quantity) || quantity <= 0) {
        continue;
      }

      const rawCostPrice = parseNumberCell(
        idxMap ? readCol(row, idxMap, 'Cost Price') : row[8],
      );
      const rawCostBasis = parseNumberCell(
        idxMap ? readCol(row, idxMap, 'Cost Basis') : row[9],
      );
      const rawClosePrice = parseNumberCell(
        idxMap ? readCol(row, idxMap, 'Close Price') : row[10],
      );
      const rawValue = parseNumberCell(
        idxMap ? readCol(row, idxMap, 'Value') : row[11],
      );
      const rawUnrealized = parseNumberCell(
        idxMap ? readCol(row, idxMap, 'Unrealized P/L') : row[12],
      );

      const costBasisNative = Number.isFinite(rawCostBasis)
        ? Math.abs(rawCostBasis)
        : Number.isFinite(rawCostPrice)
          ? rawCostPrice * quantity
          : 0;
      const costPriceNative =
        Number.isFinite(rawCostPrice) && rawCostPrice > 0
          ? rawCostPrice
          : costBasisNative / quantity;
      const marketValueNative = Number.isFinite(rawValue) ? rawValue : 0;
      const closePriceNative =
        Number.isFinite(rawClosePrice) && rawClosePrice > 0
          ? rawClosePrice
          : marketValueNative > 0
            ? marketValueNative / quantity
            : costPriceNative;
      const unrealizedPnlNative = Number.isFinite(rawUnrealized)
        ? rawUnrealized
        : marketValueNative - costBasisNative;

      const meta = instrumentsBySymbol.get(symbol);
      const { exchangeTicker, needsExchangeReview } = resolveTickerWithKnown(
        symbol,
        meta?.listingExchange,
        currency,
        knownTickersBySymbol,
      );

      positions.push({
        symbol,
        exchangeTicker,
        listingExchange: meta?.listingExchange || '',
        name: meta?.description || symbol,
        currency,
        quantity,
        costPriceNative,
        costBasisNative,
        closePriceNative,
        marketValueNative,
        unrealizedPnlNative,
        needsExchangeReview,
      });
    } else if (section === 'Trades') {
      const idxMap = sectionHeaders.get(section);
      const discriminator = idxMap
        ? readCol(row, idxMap, 'DataDiscriminator')
        : String(row[2] ?? '').trim();
      if (discriminator !== 'Order') continue;

      const assetCategory = idxMap
        ? readCol(row, idxMap, 'Asset Category')
        : String(row[3] ?? '').trim();
      if (assetCategory.trim().toLowerCase() === 'forex') {
        skippedForexCount += 1;
        continue;
      }
      if (!isEquityAsset(assetCategory)) {
        skippedUnsupportedCount += 1;
        continue;
      }

      const rawCurrency = idxMap
        ? readCol(row, idxMap, 'Currency')
        : String(row[4] ?? '').trim();
      const currency = normalizeCurrencyCode(rawCurrency);
      if (!currency) {
        skippedUnsupportedCount += 1;
        warnings.push(`Skipped Trade with unsupported currency "${rawCurrency}".`);
        continue;
      }

      const symbol = (
        idxMap ? readCol(row, idxMap, 'Symbol') : String(row[5] ?? '').trim()
      ).toUpperCase();
      const dateStr = parseTradeIsoDate(
        idxMap ? readCol(row, idxMap, 'Date/Time') : String(row[6] ?? ''),
      );
      const rawQty = parseNumberCell(
        idxMap ? readCol(row, idxMap, 'Quantity') : row[7],
      );
      const rawPrice = parseNumberCell(
        idxMap ? readCol(row, idxMap, 'T. Price') : row[8],
      );
      const rawFee = parseNumberCell(
        idxMap ? readCol(row, idxMap, 'Comm/Fee') : row[11],
      );

      if (
        !symbol ||
        !dateStr ||
        !Number.isFinite(rawQty) ||
        Math.abs(rawQty) <= 0 ||
        !Number.isFinite(rawPrice) ||
        rawPrice < 0
      ) {
        continue;
      }

      const meta = instrumentsBySymbol.get(symbol);
      const { exchangeTicker, needsExchangeReview } = resolveTickerWithKnown(
        symbol,
        meta?.listingExchange,
        currency,
        knownTickersBySymbol,
      );

      trades.push({
        date: dateStr,
        action: rawQty >= 0 ? 'BUY' : 'SELL',
        symbol,
        exchangeTicker,
        shares: Math.abs(rawQty),
        pricePerShare: Math.abs(rawPrice),
        fee: Number.isFinite(rawFee) ? Math.abs(rawFee) : 0,
        currency,
        note: `${IBKR_MARKER} ${meta?.description ? `${meta.description} ` : ''}Trade`,
        needsExchangeReview,
      });
    } else if (section === 'Dividends') {
      const idxMap = sectionHeaders.get(section);
      const rawCurrency = idxMap
        ? readCol(row, idxMap, 'Currency')
        : String(row[2] ?? '').trim();
      if (!rawCurrency || rawCurrency.toLowerCase().startsWith('total')) {
        continue;
      }

      const currency = normalizeCurrencyCode(rawCurrency);
      if (!currency) {
        skippedUnsupportedCount += 1;
        warnings.push(`Skipped Dividend with unsupported currency "${rawCurrency}".`);
        continue;
      }

      const dateStr = (
        idxMap ? readCol(row, idxMap, 'Date') : String(row[3] ?? '').trim()
      );
      const description = idxMap
        ? readCol(row, idxMap, 'Description')
        : String(row[4] ?? '').trim();
      const amount = parseNumberCell(
        idxMap ? readCol(row, idxMap, 'Amount') : row[5],
      );

      if (!validateISODate(dateStr) || !Number.isFinite(amount) || amount <= 0) {
        continue;
      }

      const symbol = extractDividendSymbol(description);
      if (!symbol) {
        warnings.push(`Skipped Dividend with unrecognized symbol: "${description}".`);
        continue;
      }

      const meta = instrumentsBySymbol.get(symbol);
      const { exchangeTicker, needsExchangeReview } = resolveTickerWithKnown(
        symbol,
        meta?.listingExchange,
        currency,
        knownTickersBySymbol,
      );
      if (needsExchangeReview && !meta) {
        warnings.push(
          `Dividend ticker "${symbol}" was not in Financial Instrument Information; mapped to ${exchangeTicker}.`,
        );
      }

      dividends.push({
        date: dateStr,
        symbol,
        exchangeTicker,
        amount,
        currency,
        note: `${IBKR_MARKER} Cash Dividend`,
        needsExchangeReview,
      });
    } else if (section === 'Transaction History') {
      const idxMap = sectionHeaders.get(section);
      const rawTxType = idxMap
        ? readCol(row, idxMap, 'Transaction Type')
        : String(row[5] ?? '').trim();
      const txTypeLower = rawTxType.trim().toLowerCase();

      if (txTypeLower === 'forex trade component') {
        skippedForexCount += 1;
        continue;
      }

      // CRITICAL PRIVACY: Skip Withdrawal/Deposit/Cash/Tax/Fee rows before ever reading Description,
      // and NEVER read the Account column (index 3) for any row.
      if (
        txTypeLower !== 'buy' &&
        txTypeLower !== 'sell' &&
        txTypeLower !== 'dividend'
      ) {
        skippedUnsupportedCount += 1;
        continue;
      }

      const dateStr = idxMap
        ? readCol(row, idxMap, 'Date')
        : String(row[2] ?? '').trim();
      const symbol = (
        idxMap ? readCol(row, idxMap, 'Symbol') : String(row[6] ?? '').trim()
      ).toUpperCase();
      if (!validateISODate(dateStr) || !symbol || symbol === '-') {
        continue;
      }

      if (txTypeLower === 'buy' || txTypeLower === 'sell') {
        const description = idxMap
          ? readCol(row, idxMap, 'Description')
          : String(row[4] ?? '').trim();
        const rawCurrency = idxMap
          ? readCol(row, idxMap, 'Price Currency')
          : String(row[9] ?? '').trim();
        const currency = normalizeCurrencyCode(rawCurrency);
        if (!currency) {
          skippedUnsupportedCount += 1;
          warnings.push(
            `Skipped ${rawTxType} trade for ${symbol} with unsupported currency "${rawCurrency}".`,
          );
          continue;
        }

        const rawQty = parseNumberCell(
          idxMap ? readCol(row, idxMap, 'Quantity') : row[7],
        );
        const rawPrice = parseNumberCell(
          idxMap ? readCol(row, idxMap, 'Price') : row[8],
        );
        if (
          !Number.isFinite(rawQty) ||
          Math.abs(rawQty) <= 0 ||
          !Number.isFinite(rawPrice) ||
          rawPrice < 0
        ) {
          continue;
        }

        const shares = Math.abs(rawQty);
        const pricePerShare = Math.abs(rawPrice);
        const rawGross = parseNumberCell(
          idxMap ? readCol(row, idxMap, 'Gross Amount') : row[10],
        );
        const rawComm = parseNumberCell(
          idxMap ? readCol(row, idxMap, 'Commission') : row[11],
        );

        let fee = 0;
        if (Number.isFinite(rawComm) && rawComm !== 0) {
          const commAbs = Math.abs(rawComm);
          if (
            baseCurrency &&
            baseCurrency !== currency &&
            Number.isFinite(rawGross) &&
            Math.abs(rawGross) > 0 &&
            shares * pricePerShare > 0
          ) {
            const impliedFx = Math.abs(rawGross) / (shares * pricePerShare);
            fee = impliedFx > 0 ? Number((commAbs / impliedFx).toFixed(4)) : commAbs;
          } else {
            fee = commAbs;
          }
        }

        const { exchangeTicker, needsExchangeReview } = resolveTickerWithKnown(
          symbol,
          undefined,
          currency,
          knownTickersBySymbol,
        );

        trades.push({
          date: dateStr,
          action: txTypeLower === 'buy' ? 'BUY' : 'SELL',
          symbol,
          exchangeTicker,
          shares,
          pricePerShare,
          fee,
          currency,
          note: `${IBKR_MARKER} ${description ? `${description} ` : ''}Trade`,
          needsExchangeReview,
        });
      } else {
        // Dividend in Transaction History: Price Currency is '-', Gross/Net are in Summary Base Currency
        const rawGross = parseNumberCell(
          idxMap ? readCol(row, idxMap, 'Gross Amount') : row[10],
        );
        const rawNet = parseNumberCell(
          idxMap ? readCol(row, idxMap, 'Net Amount') : row[12],
        );
        const amount =
          Number.isFinite(rawGross) && rawGross > 0 ? rawGross : rawNet;
        if (!Number.isFinite(amount) || amount <= 0) {
          continue;
        }

        const divCurrency: CurrencyCode = baseCurrency ?? 'SGD';
        const { exchangeTicker, needsExchangeReview } = resolveTickerWithKnown(
          symbol,
          undefined,
          divCurrency,
          knownTickersBySymbol,
          'USD',
        );

        dividends.push({
          date: dateStr,
          symbol,
          exchangeTicker,
          amount,
          currency: divCurrency,
          note: `${IBKR_MARKER} Cash Dividend (${divCurrency})`,
          needsExchangeReview,
        });
      }
    }
  }

  const effectiveKind: IbkrStatementKind = isTransactionHistory
    ? 'transaction_history'
    : periodInfo.statementKind;
  const effectiveLevel = isTransactionHistory
    ? 'caution'
    : periodInfo.recommendationLevel;
  const effectiveText = isTransactionHistory
    ? 'Custom-date Transaction History: great for backfilling multi-year Dividends (recorded in account base currency), but lacks Open Positions, listing exchanges, stock splits, and position transfers. Keep using an Activity Statement (YTD or Daily) for accurate current holdings.'
    : periodInfo.recommendationText;

  if (isTransactionHistory && positions.length === 0) {
    warnings.push(
      'Transaction History CSV does not include Open Positions or a Listing Exch column; verify exchange prefixes before importing and keep using an Activity Statement (YTD/Daily) for current holdings.',
    );
  }

  return {
    statementTitle,
    baseCurrency,
    periodLabel: periodLabel || 'Unspecified Period',
    startDate: periodInfo.startDate,
    endDate: periodInfo.endDate,
    statementKind: effectiveKind,
    recommendationLevel: effectiveLevel,
    recommendationText: effectiveText,
    positions,
    trades,
    dividends,
    skippedForexCount,
    skippedUnsupportedCount,
    warnings,
  };
}

export function buildInvestmentTxnFingerprint(txn: {
  date: string;
  action: string;
  exchangeTicker: string;
  shares: number;
  pricePerShare: number;
  currency: string;
}): string {
  return [
    txn.date.trim(),
    txn.action.trim().toUpperCase(),
    txn.exchangeTicker.trim().toUpperCase(),
    Number(txn.shares).toFixed(4),
    Number(txn.pricePerShare).toFixed(4),
    txn.currency.trim().toUpperCase(),
  ].join('|');
}

function makeIbkrId(prefix: string, index: number): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now()}-${index}`;
}

function resolveOverriddenTicker(
  defaultTicker: string,
  symbol: string,
  overrides?: Record<string, string>,
): string {
  if (!overrides) return defaultTicker;
  const candidate = overrides[symbol] ?? overrides[defaultTicker];
  if (!candidate) return defaultTicker;
  const checked = validateExchangeTicker(candidate);
  if (!checked.valid) {
    throw new Error(
      checked.error || `Invalid ticker override "${candidate}" for ${symbol}.`,
    );
  }
  return checked.normalized;
}

function bareSymbol(tickerOrSym: string): string {
  const clean = tickerOrSym.trim().toUpperCase();
  const colonIdx = clean.indexOf(':');
  return colonIdx >= 0 ? clean.slice(colonIdx + 1) : clean;
}

function diffCalendarDays(dateA: string, dateB: string): number {
  const tA = Date.parse(`${dateA}T00:00:00Z`);
  const tB = Date.parse(`${dateB}T00:00:00Z`);
  if (!Number.isFinite(tA) || !Number.isFinite(tB)) return 9999;
  return Math.abs(Math.round((tA - tB) / 86_400_000));
}

/**
 * Matches dividends paid on the same security within +-1 calendar day,
 * handling same-currency repeats (within 2%) and cross-currency Activity vs Transaction History
 * equivalents (e.g., USD $25.00 vs SGD $33.50 within 12% FX tolerance).
 */
export function isCrossCurrencyDuplicateDividend(
  a: { date: string; exchangeTicker: string; amount: number; currency: CurrencyCode },
  b: { date: string; exchangeTicker: string; amount: number; currency: CurrencyCode },
): boolean {
  if (bareSymbol(a.exchangeTicker) !== bareSymbol(b.exchangeTicker)) {
    return false;
  }
  if (diffCalendarDays(a.date, b.date) > 1) {
    return false;
  }
  if (a.currency === b.currency) {
    const maxAmt = Math.max(a.amount, b.amount, 0.01);
    return Math.abs(a.amount - b.amount) / maxAmt <= 0.02;
  }
  const sgdA = a.amount * (DEFAULT_FX_TO_SGD[a.currency] ?? 1.34);
  const sgdB = b.amount * (DEFAULT_FX_TO_SGD[b.currency] ?? 1.34);
  const maxSgd = Math.max(sgdA, sgdB, 0.01);
  return Math.abs(sgdA - sgdB) / maxSgd <= 0.12;
}

const STATEMENT_PRIORITY: Record<IbkrStatementKind, number> = {
  ytd: 5,
  daily: 4,
  custom: 3,
  monthly: 2,
  annual: 1,
  transaction_history: 0,
  unknown: 1,
};

/**
 * Combines multiple parsed IBKR CSV statements into a single coherent plan:
 * - Authoritative Open Positions come from the highest-priority Activity Statement (YTD/Daily)
 * - Verified exchange tickers propagate to Transaction History rows
 * - Trades and dividends are strictly deduplicated (including +-1d USD/SGD dividend matches)
 */
export function mergeIbkrStatements(
  results: IbkrParseResult[],
): IbkrParseResult {
  if (results.length === 0) {
    throw new Error('At least one parsed IBKR statement is required to merge.');
  }
  if (results.length === 1) {
    return results[0];
  }

  const orderedForPositions = results.slice().sort((a, b) => {
    const posCmp = Number(b.positions.length > 0) - Number(a.positions.length > 0);
    if (posCmp !== 0) return posCmp;
    const prioCmp =
      STATEMENT_PRIORITY[b.statementKind] - STATEMENT_PRIORITY[a.statementKind];
    if (prioCmp !== 0) return prioCmp;
    return (b.endDate ?? '').localeCompare(a.endDate ?? '');
  });

  const authoritative = orderedForPositions[0];
  const mergedPositions = authoritative.positions.slice();

  // Harvest verified ticker prefixes from Activity Statements first
  const verifiedTickerBySymbol = new Map<string, string>();
  for (const res of orderedForPositions) {
    for (const pos of res.positions) {
      if (!pos.needsExchangeReview || !verifiedTickerBySymbol.has(pos.symbol)) {
        verifiedTickerBySymbol.set(pos.symbol, pos.exchangeTicker);
      }
    }
    for (const tr of res.trades) {
      if (!tr.needsExchangeReview && !verifiedTickerBySymbol.has(tr.symbol)) {
        verifiedTickerBySymbol.set(tr.symbol, tr.exchangeTicker);
      }
    }
    for (const div of res.dividends) {
      if (!div.needsExchangeReview && !verifiedTickerBySymbol.has(div.symbol)) {
        verifiedTickerBySymbol.set(div.symbol, div.exchangeTicker);
      }
    }
  }

  const normalizeWithVerified = (symbol: string, currentTicker: string, needsReview?: boolean) => {
    const mapped = verifiedTickerBySymbol.get(symbol);
    if (mapped) {
      return { exchangeTicker: mapped, needsExchangeReview: false };
    }
    return { exchangeTicker: currentTicker, needsExchangeReview: Boolean(needsReview) };
  };

  // Deduplicate trades (preferring Activity Statement trades first)
  const seenTrades = new Set<string>();
  const mergedTrades: IbkrParsedTrade[] = [];
  let dedupedTradeCount = 0;

  for (const res of orderedForPositions) {
    for (const tr of res.trades) {
      const resolved = normalizeWithVerified(tr.symbol, tr.exchangeTicker, tr.needsExchangeReview);
      const fp = `${tr.date}|${tr.action}|${resolved.exchangeTicker}|${tr.shares.toFixed(4)}|${tr.pricePerShare.toFixed(4)}`;
      if (seenTrades.has(fp)) {
        dedupedTradeCount += 1;
        continue;
      }
      seenTrades.add(fp);
      mergedTrades.push({
        ...tr,
        exchangeTicker: resolved.exchangeTicker,
        needsExchangeReview: resolved.needsExchangeReview,
      });
    }
  }

  // Merge dividends: Activity Statements before Transaction History so native USD/HKD wins over SGD base conversions
  const orderedForDividends = results.slice().sort((a, b) => {
    const aIsHist = a.statementKind === 'transaction_history' ? 1 : 0;
    const bIsHist = b.statementKind === 'transaction_history' ? 1 : 0;
    if (aIsHist !== bIsHist) return aIsHist - bIsHist;
    return (b.endDate ?? '').localeCompare(a.endDate ?? '');
  });

  const mergedDividends: IbkrParsedDividend[] = [];
  let dedupedDivCount = 0;

  for (const res of orderedForDividends) {
    for (const div of res.dividends) {
      const resolved = normalizeWithVerified(
        div.symbol,
        div.exchangeTicker,
        div.needsExchangeReview,
      );
      const candidate: IbkrParsedDividend = {
        ...div,
        exchangeTicker: resolved.exchangeTicker,
        needsExchangeReview: resolved.needsExchangeReview,
      };
      const isDup = mergedDividends.some((existing) =>
        isCrossCurrencyDuplicateDividend(existing, candidate),
      );
      if (isDup) {
        dedupedDivCount += 1;
        continue;
      }
      mergedDividends.push(candidate);
    }
  }

  const validStarts = results.map((r) => r.startDate).filter((s): s is string => Boolean(s));
  const validEnds = results.map((r) => r.endDate).filter((s): s is string => Boolean(s));
  const minStart = validStarts.length > 0 ? validStarts.sort()[0] : null;
  const maxEnd = validEnds.length > 0 ? validEnds.sort().slice(-1)[0] : null;

  const warningSet = new Set<string>();
  warningSet.add(
    `Smart Auto-Merge combined ${results.length} CSVs (${authoritative.statementKind.toUpperCase()} Open Positions kept authoritative${dedupedDivCount > 0 ? `; deduplicated ${dedupedDivCount} overlapping USD/SGD dividend(s)` : ''}${dedupedTradeCount > 0 ? `; skipped ${dedupedTradeCount} duplicate trade(s)` : ''}).`,
  );
  for (const r of results) {
    for (const w of r.warnings) {
      if (
        r.statementKind === 'transaction_history' &&
        authoritative.positions.length > 0 &&
        w.includes('does not include Open Positions')
      ) {
        continue;
      }
      warningSet.add(w);
    }
  }

  return {
    statementTitle: `${results.length} Merged IBKR Statements`,
    baseCurrency: results.find((r) => r.baseCurrency)?.baseCurrency,
    periodLabel:
      minStart && maxEnd
        ? `${minStart} to ${maxEnd} (Smart Merge)`
        : authoritative.periodLabel,
    startDate: minStart,
    endDate: maxEnd,
    statementKind: authoritative.statementKind,
    recommendationLevel: authoritative.recommendationLevel,
    recommendationText: `Smart Merge active: using authoritative Open Positions from ${authoritative.statementKind.toUpperCase()} (${authoritative.periodLabel}) plus deduplicated multi-year dividends.`,
    positions: mergedPositions,
    trades: mergedTrades.sort((a, b) => b.date.localeCompare(a.date)),
    dividends: mergedDividends.sort((a, b) => b.date.localeCompare(a.date)),
    skippedForexCount: results.reduce((sum, r) => sum + r.skippedForexCount, 0),
    skippedUnsupportedCount: results.reduce((sum, r) => sum + r.skippedUnsupportedCount, 0),
    warnings: Array.from(warningSet),
  };
}

/**
 * Merges parsed IBKR CSV data into existing InvestmentTxn[] and Holding[] metadata
 * with deterministic deduplication and sanitized notes/names.
 */
export function buildIbkrImportPlan(
  existingTxns: InvestmentTxn[],
  existingHoldingsMeta: Holding[],
  input: IbkrImportApplyInput,
): {
  nextInvestmentTxns: InvestmentTxn[];
  nextHoldingsMeta: Holding[];
  importedCount: number;
  skippedDuplicates: number;
  holdingsUpdated: number;
  dividendsAdded: number;
} {
  const { parsed, mode, replaceScope, includeDividends, tickerOverrides } = input;
  const snapshotDate = parsed.endDate ?? new Date().toISOString().slice(0, 10);

  let baseTxns = existingTxns.slice();
  if (mode === 'holdings_snapshot') {
    if (replaceScope === 'replace_all') {
      baseTxns = [];
    } else {
      const incomingTickers = new Set(
        parsed.positions.map((p) =>
          resolveOverriddenTicker(p.exchangeTicker, p.symbol, tickerOverrides),
        ),
      );
      baseTxns = baseTxns.filter((t) => {
        if (t.action === 'DIVIDEND') return true;
        return (
          !t.note.includes(IBKR_MARKER) &&
          !incomingTickers.has(t.exchangeTicker.toUpperCase())
        );
      });
    }
  } else if (input.includeTrades !== false && parsed.trades.length > 0) {
    // Strip synthetic [IBKR] Snapshot BUY rows when importing raw Trade Ledger rows for those tickers
    const incomingTradeTickers = new Set(
      parsed.trades.map((tr) =>
        resolveOverriddenTicker(tr.exchangeTicker, tr.symbol, tickerOverrides),
      ),
    );
    baseTxns = baseTxns.filter(
      (t) =>
        !(
          t.note.includes(`${IBKR_MARKER} Snapshot`) &&
          incomingTradeTickers.has(t.exchangeTicker.toUpperCase())
        ),
    );
  }

  const seenFingerprints = new Set(
    baseTxns.map((t) => buildInvestmentTxnFingerprint(t)),
  );

  const existingDividendPool = baseTxns
    .filter((t) => t.action === 'DIVIDEND')
    .map((t) => ({
      date: t.date,
      exchangeTicker: t.exchangeTicker,
      amount: t.shares > 1 ? t.shares * t.pricePerShare : t.pricePerShare,
      currency: t.currency,
    }));

  const appended: InvestmentTxn[] = [];
  let skippedDuplicates = 0;
  let holdingsUpdated = 0;
  let dividendsAdded = 0;

  const metaMap = new Map<string, Holding>();
  for (const h of existingHoldingsMeta) {
    metaMap.set(h.exchangeTicker.trim().toUpperCase(), h);
  }

  if (mode === 'holdings_snapshot') {
    parsed.positions.forEach((pos, idx) => {
      const resolvedTicker = resolveOverriddenTicker(
        pos.exchangeTicker,
        pos.symbol,
        tickerOverrides,
      );
      const txn: InvestmentTxn = {
        id: makeIbkrId('ibkr-pos', idx),
        date: snapshotDate,
        action: 'BUY',
        exchangeTicker: resolvedTicker,
        shares: pos.quantity,
        pricePerShare: pos.costPriceNative,
        fee: 0,
        currency: pos.currency,
        note: sanitizeForSheetCell(
          `${IBKR_MARKER} Snapshot as of ${snapshotDate}`,
        ),
      };

      const fp = buildInvestmentTxnFingerprint(txn);
      if (seenFingerprints.has(fp)) {
        skippedDuplicates += 1;
      } else {
        seenFingerprints.add(fp);
        appended.push(txn);
        holdingsUpdated += 1;
      }

      const prevMeta = metaMap.get(resolvedTicker);
      metaMap.set(resolvedTicker, {
        exchangeTicker: resolvedTicker,
        name: sanitizeForSheetCell(pos.name || prevMeta?.name || pos.symbol),
        currency: pos.currency,
        shares: pos.quantity,
        avgCostNative: pos.costPriceNative,
        livePriceNative:
          prevMeta?.fromLiveFormula && prevMeta.livePriceNative > 0
            ? prevMeta.livePriceNative
            : pos.closePriceNative,
        dayChangeNative: prevMeta?.dayChangeNative ?? 0,
        dayChangePct: prevMeta?.dayChangePct ?? 0,
        high52Native:
          prevMeta && prevMeta.high52Native > 0
            ? Math.max(prevMeta.high52Native, pos.closePriceNative)
            : pos.closePriceNative,
        low52Native:
          prevMeta && prevMeta.low52Native > 0
            ? Math.min(prevMeta.low52Native, pos.closePriceNative)
            : pos.closePriceNative,
        peRatio: prevMeta?.peRatio ?? null,
        marketCapDisplay: prevMeta?.marketCapDisplay ?? '—',
        fxToSgd:
          prevMeta?.fromLiveFormula && prevMeta.fxToSgd > 0
            ? prevMeta.fxToSgd
            : DEFAULT_FX_TO_SGD[pos.currency] ?? 1.34,
        marketValueSgd:
          pos.quantity *
          pos.closePriceNative *
          (DEFAULT_FX_TO_SGD[pos.currency] ?? 1.34),
        costBasisSgd:
          pos.costBasisNative * (DEFAULT_FX_TO_SGD[pos.currency] ?? 1.34),
        totalGainSgd:
          pos.unrealizedPnlNative * (DEFAULT_FX_TO_SGD[pos.currency] ?? 1.34),
        totalGainPct:
          pos.costBasisNative > 0
            ? (pos.unrealizedPnlNative / pos.costBasisNative) * 100
            : 0,
        dayChangeSgd: prevMeta?.dayChangeSgd ?? 0,
        dividendsNative: prevMeta?.dividendsNative ?? 0,
        dividendsSgd: prevMeta?.dividendsSgd ?? 0,
        sparkline30d: prevMeta?.sparkline30d ?? [],
        fromLiveFormula: prevMeta?.fromLiveFormula ?? false,
      });
    });
  } else {
    if (input.includeTrades !== false) {
      parsed.trades.forEach((tr, idx) => {
        const resolvedTicker = resolveOverriddenTicker(
          tr.exchangeTicker,
          tr.symbol,
          tickerOverrides,
        );
        const txn: InvestmentTxn = {
          id: makeIbkrId('ibkr-trd', idx),
          date: tr.date,
          action: tr.action,
          exchangeTicker: resolvedTicker,
          shares: tr.shares,
          pricePerShare: tr.pricePerShare,
          fee: tr.fee,
          currency: tr.currency,
          note: sanitizeForSheetCell(tr.note),
        };

        const fp = buildInvestmentTxnFingerprint(txn);
        if (seenFingerprints.has(fp)) {
          skippedDuplicates += 1;
        } else {
          seenFingerprints.add(fp);
          appended.push(txn);
          holdingsUpdated += 1;
        }
      });

      // Ensure fallback holding metadata exists for positions in the statement
      for (const pos of parsed.positions) {
        const resolvedTicker = resolveOverriddenTicker(
          pos.exchangeTicker,
          pos.symbol,
          tickerOverrides,
        );
        if (!metaMap.has(resolvedTicker)) {
          metaMap.set(resolvedTicker, {
            exchangeTicker: resolvedTicker,
            name: sanitizeForSheetCell(pos.name || pos.symbol),
            currency: pos.currency,
            shares: pos.quantity,
            avgCostNative: pos.costPriceNative,
            livePriceNative: pos.closePriceNative,
            dayChangeNative: 0,
            dayChangePct: 0,
            high52Native: pos.closePriceNative,
            low52Native: pos.closePriceNative,
            peRatio: null,
            marketCapDisplay: '—',
            fxToSgd: DEFAULT_FX_TO_SGD[pos.currency] ?? 1.34,
            marketValueSgd:
              pos.quantity *
              pos.closePriceNative *
              (DEFAULT_FX_TO_SGD[pos.currency] ?? 1.34),
            costBasisSgd:
              pos.costBasisNative * (DEFAULT_FX_TO_SGD[pos.currency] ?? 1.34),
            totalGainSgd:
              pos.unrealizedPnlNative * (DEFAULT_FX_TO_SGD[pos.currency] ?? 1.34),
            totalGainPct:
              pos.costBasisNative > 0
                ? (pos.unrealizedPnlNative / pos.costBasisNative) * 100
                : 0,
            dayChangeSgd: 0,
            dividendsNative: 0,
            dividendsSgd: 0,
            sparkline30d: [],
            fromLiveFormula: false,
          });
        }
      }
    }
  }

  if (includeDividends) {
    parsed.dividends.forEach((div, idx) => {
      const resolvedTicker = resolveOverriddenTicker(
        div.exchangeTicker,
        div.symbol,
        tickerOverrides,
      );
      const txn: InvestmentTxn = {
        id: makeIbkrId('ibkr-div', idx),
        date: div.date,
        action: 'DIVIDEND',
        exchangeTicker: resolvedTicker,
        shares: 0,
        pricePerShare: div.amount,
        fee: 0,
        currency: div.currency,
        note: sanitizeForSheetCell(div.note),
      };

      const fp = buildInvestmentTxnFingerprint(txn);
      const divCandidate = {
        date: div.date,
        exchangeTicker: resolvedTicker,
        amount: div.amount,
        currency: div.currency,
      };
      const isCrossDup = existingDividendPool.some((existing) =>
        isCrossCurrencyDuplicateDividend(existing, divCandidate),
      );
      if (seenFingerprints.has(fp) || isCrossDup) {
        skippedDuplicates += 1;
      } else {
        seenFingerprints.add(fp);
        existingDividendPool.push(divCandidate);
        appended.push(txn);
        dividendsAdded += 1;
      }
    });
  }

  const nextInvestmentTxns = [...appended, ...baseTxns].sort((a, b) =>
    b.date.localeCompare(a.date),
  );

  return {
    nextInvestmentTxns,
    nextHoldingsMeta: Array.from(metaMap.values()),
    importedCount: appended.length,
    skippedDuplicates,
    holdingsUpdated,
    dividendsAdded,
  };
}
