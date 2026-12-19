import { sanitizeForSheetCell } from '../security/sanitize';
import { validateExchangeTicker, validateISODate } from '../security/validation';
import type {
  BenchmarkId,
  CurrencyCode,
  Holding,
  PriceHistoryMap,
  PriceHistoryPoint,
  PriceHistorySeries,
} from '../types/finance';
import { DEFAULT_FX_TO_SGD } from '../utils/calculations';

export interface BenchmarkSpec {
  id: BenchmarkId;
  label: string;
  shortLabel: string;
  proxyName: string;
  currency: CurrencyCode;
  color: string;
  inceptionDate?: string;
}

export const BENCHMARK_SPECS: readonly BenchmarkSpec[] = [
  {
    id: 'LON:CSPX',
    label: 'S&P 500 (CSPX)',
    shortLabel: 'CSPX',
    proxyName: 'iShares Core S&P 500 UCITS ETF',
    currency: 'USD',
    color: '#38BDF8',
  },
  {
    id: 'LON:CNDX',
    label: 'Nasdaq-100 (CNDX)',
    shortLabel: 'CNDX',
    proxyName: 'iShares Nasdaq 100 UCITS ETF',
    currency: 'USD',
    color: '#A78BFA',
  },
  {
    id: 'LON:VWRA',
    label: 'FTSE All-World (VWRA)',
    shortLabel: 'VWRA',
    proxyName: 'Vanguard FTSE All-World UCITS ETF',
    currency: 'USD',
    color: '#F59E0B',
  },
  {
    id: 'LON:VALU',
    label: 'Global All-Cap (VALU)',
    shortLabel: 'VALU',
    proxyName: 'Vanguard FTSE Global All-Cap UCITS',
    currency: 'USD',
    color: '#FB7185',
    inceptionDate: '2026-08-18',
  },
];

export const FX_SERIES_TICKERS = [
  'CURRENCY:USDSGD',
  'CURRENCY:GBPSGD',
  'CURRENCY:EURSGD',
] as const;

export const CUSTOM_BENCHMARK_COLORS = [
  '#2DD4BF',
  '#FBBF24',
  '#C084FC',
  '#FB923C',
  '#34D399',
  '#F472B6',
] as const;

export function parseCustomBenchmarksSetting(raw?: string): string[] {
  if (!raw || !raw.trim()) return [];
  const builtInSet = new Set<string>(BENCHMARK_SPECS.map((b) => b.id.toUpperCase()));
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/[,\n]+/)) {
    const check = validateExchangeTicker(part.trim());
    if (!check.valid) continue;
    const norm = check.normalized;
    if (builtInSet.has(norm) || seen.has(norm)) continue;
    seen.add(norm);
    out.push(norm);
    if (out.length >= 6) break;
  }
  return out;
}

export function buildCustomBenchmarkSpecs(
  customTickers: readonly string[],
  holdings?: readonly Holding[],
): BenchmarkSpec[] {
  return customTickers.map((raw, idx) => {
    const id = raw.trim().toUpperCase();
    const parts = id.split(':');
    const shortLabel = parts[1] || id;
    const matched = holdings?.find((h) => h.exchangeTicker.toUpperCase() === id);
    return {
      id,
      label: matched?.name ? `${matched.name} (${shortLabel})` : id,
      shortLabel,
      proxyName: matched?.name ?? 'Custom benchmark',
      currency: inferSeriesCurrency(id, holdings),
      color: CUSTOM_BENCHMARK_COLORS[idx % CUSTOM_BENCHMARK_COLORS.length],
    };
  });
}

export function synthesizeDemoPriceSeries(
  exchangeTicker: string,
  holdings?: readonly Holding[],
  anchorDate = '2026-12-11',
): PriceHistorySeries {
  const upper = exchangeTicker.trim().toUpperCase();
  const matched = holdings?.find((h) => h.exchangeTicker.toUpperCase() === upper);
  const currency = inferSeriesCurrency(upper, holdings);
  const endPrice = matched && matched.livePriceNative > 0 ? matched.livePriceNative : 100;
  const startPrice =
    matched && matched.avgCostNative > 0
      ? Math.max(0.01, matched.avgCostNative * 0.85)
      : 72;
  const seed = upper.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const pts = buildDeterministicPath({
    startDate: '2021-12-15',
    endDate: anchorDate,
    startPrice,
    endPrice,
    amplitudePct: 0.045,
    phaseShift: (seed % 9) * 0.5,
  });
  return {
    exchangeTicker: upper,
    currency,
    points: pts,
    manualPoints: [pts[pts.length - 1]],
    lastUpdated: anchorDate,
  };
}

export function inferSeriesCurrency(
  exchangeTicker: string,
  holdings?: readonly Holding[],
): CurrencyCode {
  const upper = exchangeTicker.trim().toUpperCase();
  if (upper.startsWith('CURRENCY:')) {
    return 'SGD';
  }
  const matchedHolding = holdings?.find(
    (h) => h.exchangeTicker.trim().toUpperCase() === upper,
  );
  if (matchedHolding) return matchedHolding.currency;
  if (upper.startsWith('SGX:')) return 'SGD';
  if (upper.startsWith('HKG:')) return 'HKD';
  if (upper.startsWith('ETR:') || upper.startsWith('AMS:') || upper.startsWith('EPA:')) {
    return 'EUR';
  }
  return 'USD';
}

export function mergePricePoints(
  ...lists: ReadonlyArray<ReadonlyArray<PriceHistoryPoint>>
): PriceHistoryPoint[] {
  const byDate = new Map<string, number>();
  for (const list of lists) {
    for (const pt of list) {
      if (!pt || !validateISODate(pt.date)) continue;
      if (!Number.isFinite(pt.close) || pt.close <= 0) continue;
      byDate.set(pt.date, Number(pt.close.toFixed(6)));
    }
  }
  return Array.from(byDate.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, close]) => ({ date, close }));
}

export function parseCompactPriceSeries(raw: string): PriceHistoryPoint[] {
  const text = String(raw ?? '').trim();
  if (!text || text.startsWith('#')) return [];
  const points: PriceHistoryPoint[] = [];
  const tokens = text.split(/[;\n]+/);
  for (const tok of tokens) {
    const clean = tok.trim();
    if (!clean) continue;
    const colonIdx = clean.indexOf(':');
    if (colonIdx <= 0) continue;
    const datePart = clean.slice(0, colonIdx).trim();
    const valPart = Number(clean.slice(colonIdx + 1).trim());
    if (validateISODate(datePart) && Number.isFinite(valPart) && valPart > 0) {
      points.push({ date: datePart, close: valPart });
    }
  }
  return mergePricePoints(points);
}

export function parseManualPriceLogJson(raw: string): PriceHistoryPoint[] {
  const text = String(raw ?? '').trim();
  if (!text || text.startsWith('#')) return [];
  try {
    const parsed = JSON.parse(text) as unknown;
    const points: PriceHistoryPoint[] = [];
    if (Array.isArray(parsed)) {
      for (const item of parsed) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as { date?: unknown; close?: unknown };
        const dateStr = typeof rec.date === 'string' ? rec.date.trim() : '';
        const closeVal = Number(rec.close);
        if (validateISODate(dateStr) && Number.isFinite(closeVal) && closeVal > 0) {
          points.push({ date: dateStr, close: closeVal });
        }
      }
    } else if (parsed && typeof parsed === 'object') {
      for (const [k, v] of Object.entries(parsed)) {
        const closeVal = Number(v);
        if (validateISODate(k) && Number.isFinite(closeVal) && closeVal > 0) {
          points.push({ date: k, close: closeVal });
        }
      }
    }
    return mergePricePoints(points);
  } catch {
    return [];
  }
}

export function serializeManualPriceLogJson(
  points: ReadonlyArray<PriceHistoryPoint>,
): string {
  const clean = mergePricePoints(points);
  const capped = clean.slice(-1500);
  return JSON.stringify(
    capped.map((p) => ({ date: p.date, close: Number(p.close.toFixed(4)) })),
  );
}

export function buildCompactGoogleFinanceFormula(
  tickerLiteral: string,
  lookbackDays: number,
  interval?: 'WEEKLY',
): string {
  const safeTicker = tickerLiteral.replace(/"/g, '');
  const intervalArg = interval ? `,"${interval}"` : '';
  return `=IFERROR(LET(q,QUERY(GOOGLEFINANCE("${safeTicker}","price",TODAY()-${lookbackDays},TODAY()${intervalArg}),"offset 1",0),JOIN(";",BYROW(q,LAMBDA(r,TEXT(INDEX(r,1),"yyyy-mm-dd")&":"&ROUND(INDEX(r,2),4))))),"")`;
}

export function collectTrackablePriceTickers(
  holdingsTickers: readonly string[],
  customBenchmarks?: readonly string[],
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const addTicker = (raw: string) => {
    const clean = raw.trim().toUpperCase();
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    out.push(clean);
  };
  for (const t of holdingsTickers) addTicker(t);
  for (const b of BENCHMARK_SPECS) addTicker(b.id);
  for (const c of customBenchmarks ?? []) addTicker(c);
  for (const fx of FX_SERIES_TICKERS) addTicker(fx);
  return out;
}

export function buildPriceHistoryRows(
  holdingsTickers: readonly string[],
  existing?: PriceHistoryMap,
  todayIso = new Date().toISOString().slice(0, 10),
  customBenchmarks?: readonly string[],
): (string | number)[][] {
  const allTickers = collectTrackablePriceTickers(holdingsTickers, customBenchmarks);
  return allTickers.map((ticker) => {
    const prev = existing?.[ticker];
    const currency = prev?.currency ?? inferSeriesCurrency(ticker);
    const manualJson = serializeManualPriceLogJson(prev?.manualPoints ?? []);
    return [
      sanitizeForSheetCell(ticker),
      currency,
      buildCompactGoogleFinanceFormula(ticker, 90),
      buildCompactGoogleFinanceFormula(ticker, 366, 'WEEKLY'),
      buildCompactGoogleFinanceFormula(ticker, 1826, 'WEEKLY'),
      manualJson === '[]' ? '[]' : sanitizeForSheetCell(manualJson),
      prev?.lastUpdated ?? todayIso,
    ];
  });
}

export function upsertDailyPriceSnapshots(
  existing: PriceHistoryMap | undefined,
  holdings: readonly Holding[],
  asOfDate = new Date().toISOString().slice(0, 10),
): PriceHistoryMap {
  if (!validateISODate(asOfDate) || holdings.length === 0) {
    return existing ? { ...existing } : {};
  }

  const next: PriceHistoryMap = existing ? { ...existing } : {};

  const upsertSingle = (
    ticker: string,
    currency: CurrencyCode,
    close: number,
  ) => {
    if (!Number.isFinite(close) || close <= 0) return;
    const key = ticker.trim().toUpperCase();
    const prev = next[key];
    const nextManual = mergePricePoints(prev?.manualPoints ?? [], [
      { date: asOfDate, close },
    ]);
    const nextMerged = mergePricePoints(prev?.points ?? [], nextManual);
    next[key] = {
      exchangeTicker: key,
      currency: prev?.currency ?? currency,
      points: nextMerged,
      manualPoints: nextManual,
      lastUpdated: asOfDate,
    };
  };

  let usdFx: number | undefined;
  let gbpFx: number | undefined;
  let eurFx: number | undefined;

  for (const h of holdings) {
    if (h.livePriceNative > 0) {
      upsertSingle(h.exchangeTicker, h.currency, h.livePriceNative);
    }
    if (h.currency === 'USD' && h.fxToSgd > 0) {
      usdFx = h.fxToSgd;
    } else if (h.currency === 'GBP' && h.fxToSgd > 0) {
      gbpFx = h.fxToSgd;
    } else if (h.currency === 'EUR' && h.fxToSgd > 0) {
      eurFx = h.fxToSgd;
    }
  }

  if (usdFx !== undefined) {
    upsertSingle('CURRENCY:USDSGD', 'SGD', usdFx);
  }
  if (gbpFx !== undefined) {
    upsertSingle('CURRENCY:GBPSGD', 'SGD', gbpFx);
  }
  if (eurFx !== undefined) {
    upsertSingle('CURRENCY:EURSGD', 'SGD', eurFx);
  }

  return next;
}

function addDaysUtc(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

function diffDaysUtc(startIso: string, endIso: string): number {
  const t1 = Date.parse(`${startIso}T00:00:00Z`);
  const t2 = Date.parse(`${endIso}T00:00:00Z`);
  return Math.round((t2 - t1) / 86_400_000);
}

function buildDeterministicPath(opts: {
  startDate: string;
  endDate: string;
  startPrice: number;
  endPrice: number;
  amplitudePct: number;
  phaseShift: number;
}): PriceHistoryPoint[] {
  const { startDate, endDate, startPrice, endPrice, amplitudePct, phaseShift } = opts;
  const totalDays = Math.max(1, diffDaysUtc(startDate, endDate));
  const points: PriceHistoryPoint[] = [];

  // Weekly checkpoints across full span up to last 95 days
  const dailyCutoff = addDaysUtc(endDate, -95);
  let cursor = startDate;
  while (cursor < dailyCutoff && cursor < endDate) {
    const progress = diffDaysUtc(startDate, cursor) / totalDays;
    const base = startPrice + (endPrice - startPrice) * Math.pow(progress, 0.92);
    const wave =
      Math.sin(progress * Math.PI * 10 + phaseShift) * amplitudePct * 0.65 +
      Math.cos(progress * Math.PI * 24 + phaseShift) * amplitudePct * 0.35;
    points.push({
      date: cursor,
      close: Number(Math.max(0.01, base * (1 + wave)).toFixed(4)),
    });
    cursor = addDaysUtc(cursor, 7);
  }

  // Daily checkpoints across last 95 days through exact endDate = endPrice
  let dailyCursor = dailyCutoff > startDate ? dailyCutoff : startDate;
  while (dailyCursor < endDate) {
    const progress = diffDaysUtc(startDate, dailyCursor) / totalDays;
    const tailFade = 1 - Math.max(0, (progress - 0.96) / 0.04) * 0.6;
    const base = startPrice + (endPrice - startPrice) * Math.pow(progress, 0.92);
    const wave =
      (Math.sin(progress * Math.PI * 10 + phaseShift) * amplitudePct * 0.65 +
        Math.cos(progress * Math.PI * 24 + phaseShift) * amplitudePct * 0.35) *
      tailFade;
    points.push({
      date: dailyCursor,
      close: Number(Math.max(0.01, base * (1 + wave)).toFixed(4)),
    });
    dailyCursor = addDaysUtc(dailyCursor, 1);
  }

  points.push({ date: endDate, close: Number(endPrice.toFixed(4)) });
  return mergePricePoints(points);
}

export function createDemoPriceHistory(
  holdings?: readonly Holding[],
  anchorDate = '2026-12-11',
): PriceHistoryMap {
  const byTicker = new Map<string, Holding>();
  for (const h of holdings ?? []) {
    byTicker.set(h.exchangeTicker.toUpperCase(), h);
  }

  const endPrices: Record<string, { currency: CurrencyCode; endPrice: number; startPrice: number; startDate: string; amp: number; phase: number }> = {
    'NYSE:VOO': {
      currency: 'USD',
      endPrice: byTicker.get('NYSE:VOO')?.livePriceNative ?? 548.6,
      startPrice: 365,
      startDate: '2021-12-15',
      amp: 0.055,
      phase: 0.4,
    },
    'NASDAQ:NVDA': {
      currency: 'USD',
      endPrice: byTicker.get('NASDAQ:NVDA')?.livePriceNative ?? 138.4,
      startPrice: 28,
      startDate: '2021-12-15',
      amp: 0.095,
      phase: 1.7,
    },
    'SGX:D05': {
      currency: 'SGD',
      endPrice: byTicker.get('SGX:D05')?.livePriceNative ?? 42.8,
      startPrice: 29.5,
      startDate: '2021-12-15',
      amp: 0.04,
      phase: 2.3,
    },
    'SGX:ES3': {
      currency: 'SGD',
      endPrice: byTicker.get('SGX:ES3')?.livePriceNative ?? 3.74,
      startPrice: 3.12,
      startDate: '2021-12-15',
      amp: 0.032,
      phase: 0.9,
    },
    'LON:CSPX': {
      currency: 'USD',
      endPrice: 742.5,
      startPrice: 445,
      startDate: '2021-12-15',
      amp: 0.05,
      phase: 0.5,
    },
    'LON:CNDX': {
      currency: 'USD',
      endPrice: 1218,
      startPrice: 760,
      startDate: '2021-12-15',
      amp: 0.072,
      phase: 1.2,
    },
    'LON:VWRA': {
      currency: 'USD',
      endPrice: 146.4,
      startPrice: 98,
      startDate: '2021-12-15',
      amp: 0.045,
      phase: 2.1,
    },
    // LON:VALU launched 18 Aug 2026 — never emit artificial points before inceptionDate
    'LON:VALU': {
      currency: 'USD',
      endPrice: 108.6,
      startPrice: 100.0,
      startDate: '2026-08-18',
      amp: 0.028,
      phase: 0.8,
    },
    'CURRENCY:USDSGD': {
      currency: 'SGD',
      endPrice: DEFAULT_FX_TO_SGD.USD,
      startPrice: 1.365,
      startDate: '2021-12-15',
      amp: 0.015,
      phase: 1.1,
    },
    'CURRENCY:GBPSGD': {
      currency: 'SGD',
      endPrice: DEFAULT_FX_TO_SGD.GBP,
      startPrice: 1.76,
      startDate: '2021-12-15',
      amp: 0.02,
      phase: 2.7,
    },
    'CURRENCY:EURSGD': {
      currency: 'SGD',
      endPrice: DEFAULT_FX_TO_SGD.EUR,
      startPrice: 1.49,
      startDate: '2021-12-15',
      amp: 0.018,
      phase: 1.9,
    },
  };

  // Also ensure any user-added holdings in Demo Mode get a coherent baseline path
  for (const h of holdings ?? []) {
    const upper = h.exchangeTicker.toUpperCase();
    if (!endPrices[upper] && h.livePriceNative > 0) {
      endPrices[upper] = {
        currency: h.currency,
        endPrice: h.livePriceNative,
        startPrice: Math.max(0.01, h.avgCostNative * 0.82),
        startDate: '2021-12-15',
        amp: 0.045,
        phase: (upper.charCodeAt(0) % 7) * 0.6,
      };
    }
  }

  const out: PriceHistoryMap = {};
  for (const [ticker, cfg] of Object.entries(endPrices)) {
    const pts = buildDeterministicPath({
      startDate: cfg.startDate,
      endDate: anchorDate,
      startPrice: cfg.startPrice,
      endPrice: cfg.endPrice,
      amplitudePct: cfg.amp,
      phaseShift: cfg.phase,
    });
    const series: PriceHistorySeries = {
      exchangeTicker: ticker,
      currency: cfg.currency,
      points: pts,
      manualPoints: [pts[pts.length - 1]],
      lastUpdated: anchorDate,
    };
    out[ticker] = series;
  }

  return out;
}

function mapTickerToApiSymbol(
  exchangeTicker: string,
  provider: 'twelvedata' | 'eodhd',
): string {
  const checked = validateExchangeTicker(exchangeTicker);
  if (!checked.valid) {
    throw new Error(checked.error || `Invalid ticker "${exchangeTicker}".`);
  }
  const [exch, sym] = checked.normalized.split(':');
  if (provider === 'twelvedata') {
    if (exch === 'LON') return `${sym}:LSE`;
    if (exch === 'SGX') return `${sym}:SGX`;
    if (exch === 'HKG') return `${sym}:HKEX`;
    return sym;
  }
  // EODHD format
  if (exch === 'LON') return `${sym}.LSE`;
  if (exch === 'SGX') return `${sym}.SG`;
  if (exch === 'HKG') return `${sym.replace(/^0+/, '').padStart(4, '0')}.HK`;
  return `${sym}.US`;
}

export async function fetchHistoricalPricesFromApi(
  provider: 'twelvedata' | 'eodhd',
  apiKey: string,
  exchangeTicker: string,
): Promise<PriceHistoryPoint[]> {
  const cleanKey = apiKey.trim();
  if (!cleanKey) {
    throw new Error('Enter a valid API key before fetching historical prices.');
  }
  const mappedSymbol = mapTickerToApiSymbol(exchangeTicker, provider);

  if (provider === 'twelvedata') {
    const url = new URL('https://api.twelvedata.com/time_series');
    url.searchParams.set('symbol', mappedSymbol);
    url.searchParams.set('interval', '1week');
    url.searchParams.set('outputsize', '260');
    url.searchParams.set('apikey', cleanKey);

    const res = await fetch(url.toString(), { method: 'GET' });
    if (!res.ok) {
      throw new Error(`Twelve Data request failed (HTTP ${res.status}).`);
    }
    const body = (await res.json()) as {
      status?: string;
      message?: string;
      values?: Array<{ datetime?: string; close?: string }>;
    };
    if (body.status === 'error') {
      throw new Error(body.message || 'Twelve Data API error.');
    }
    const pts: PriceHistoryPoint[] = [];
    for (const v of body.values ?? []) {
      const dateStr = (v.datetime ?? '').slice(0, 10);
      const closeVal = Number(v.close);
      if (validateISODate(dateStr) && Number.isFinite(closeVal) && closeVal > 0) {
        pts.push({ date: dateStr, close: closeVal });
      }
    }
    return mergePricePoints(pts);
  }

  const endDate = new Date().toISOString().slice(0, 10);
  const startYear = Number(endDate.slice(0, 4)) - 5;
  const startDate = `${startYear}${endDate.slice(4)}`;
  const url = new URL(`https://eodhd.com/api/eod/${encodeURIComponent(mappedSymbol)}`);
  url.searchParams.set('from', startDate);
  url.searchParams.set('to', endDate);
  url.searchParams.set('period', 'w');
  url.searchParams.set('fmt', 'json');
  url.searchParams.set('api_token', cleanKey);

  const res = await fetch(url.toString(), { method: 'GET' });
  if (!res.ok) {
    throw new Error(`EODHD request failed (HTTP ${res.status}).`);
  }
  const rows = (await res.json()) as Array<{
    date?: string;
    adjusted_close?: number;
    close?: number;
  }>;
  if (!Array.isArray(rows)) {
    throw new Error('Unexpected response from EODHD API.');
  }
  const pts: PriceHistoryPoint[] = [];
  for (const row of rows) {
    const dateStr = (row.date ?? '').slice(0, 10);
    const closeVal = Number(row.adjusted_close ?? row.close);
    if (validateISODate(dateStr) && Number.isFinite(closeVal) && closeVal > 0) {
      pts.push({ date: dateStr, close: closeVal });
    }
  }
  return mergePricePoints(pts);
}
