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
  }

  const seenFingerprints = new Set(
    baseTxns.map((t) => buildInvestmentTxnFingerprint(t)),
  );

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
      if (seenFingerprints.has(fp)) {
        skippedDuplicates += 1;
      } else {
        seenFingerprints.add(fp);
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
