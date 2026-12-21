import type {
  BenchmarkId,
  CurrencyCode,
  DisplayCurrency,
  Holding,
  InvestmentTxn,
  PerformanceRange,
  PriceHistoryMap,
  PriceHistoryPoint,
} from '../types/finance';
import { DEFAULT_FX_TO_SGD } from '../utils/calculations';
import {
  BENCHMARK_SPECS,
  inferSeriesCurrency,
  type BenchmarkSpec,
} from './priceHistory';
import {
  buildInvestmentXirrCashflows,
  computeXirr,
  type XirrStatus,
} from './xirr';

export interface PerformancePoint {
  date: string;
  value: number;
  costBasis: number;
  pnl: number;
  twrPct: number;
}

export interface PortfolioPerformanceResult {
  points: PerformancePoint[];
  latestValue: number;
  latestCostBasis: number;
  latestPnl: number;
  periodChange: number;
  periodChangePct: number;
  twrPct: number;
  mwrPct: number;
  xirrPct: number | null;
  xirrStatus: XirrStatus;
  xirrHoldingDays: number;
  startDate: string;
  endDate: string;
  currency: DisplayCurrency;
  hasSufficientHistory: boolean;
}

export interface BenchmarkPoint {
  date: string;
  pctChange: number;
}

export interface BenchmarkSeriesResult {
  id: BenchmarkId;
  label: string;
  shortLabel: string;
  color: string;
  eligible: boolean;
  unavailableReason?: string;
  latestPct: number;
  points: BenchmarkPoint[];
}

function addDaysIso(isoDate: string, days: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!m) return isoDate;
  const dt = new Date(
    Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + days),
  );
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

function addMonthsIso(isoDate: string, months: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!m) return isoDate;
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1 + months;
  const d = Number(m[3]);
  const first = new Date(Date.UTC(y, mo, 1));
  const lastDay = new Date(
    Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
  ).getUTCDate();
  return `${first.getUTCFullYear()}-${String(first.getUTCMonth() + 1).padStart(2, '0')}-${String(Math.min(d, lastDay)).padStart(2, '0')}`;
}

function diffDaysIso(startIso: string, endIso: string): number {
  const t1 = Date.parse(`${startIso}T00:00:00Z`);
  const t2 = Date.parse(`${endIso}T00:00:00Z`);
  return Math.max(0, Math.round((t2 - t1) / 86_400_000));
}

export function lookupCloseOnOrBefore(
  points: ReadonlyArray<PriceHistoryPoint> | undefined,
  targetDate: string,
  fallbackPrice = 0,
): number {
  if (!points || points.length === 0) return fallbackPrice;
  if (targetDate <= points[0].date) return points[0].close;
  const last = points[points.length - 1];
  if (targetDate >= last.date) return last.close;

  let lo = 0;
  let hi = points.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const d = points[mid].date;
    if (d === targetDate) return points[mid].close;
    if (d < targetDate) lo = mid + 1;
    else hi = mid - 1;
  }
  return points[Math.max(0, hi)].close;
}

export function getFxToSgdAtDate(
  sourceCurrency: CurrencyCode,
  date: string,
  priceHistory?: PriceHistoryMap,
  holdings?: ReadonlyArray<Holding>,
): number {
  if (sourceCurrency === 'SGD') return 1;
  if (sourceCurrency === 'USD') {
    const series = priceHistory?.['CURRENCY:USDSGD']?.points;
    const holdingFx = holdings?.find((h) => h.currency === 'USD' && h.fxToSgd > 0)?.fxToSgd;
    return lookupCloseOnOrBefore(series, date, holdingFx ?? DEFAULT_FX_TO_SGD.USD);
  }
  if (sourceCurrency === 'GBP') {
    const series = priceHistory?.['CURRENCY:GBPSGD']?.points;
    const holdingFx = holdings?.find((h) => h.currency === 'GBP' && h.fxToSgd > 0)?.fxToSgd;
    return lookupCloseOnOrBefore(series, date, holdingFx ?? DEFAULT_FX_TO_SGD.GBP);
  }
  if (sourceCurrency === 'EUR') {
    const series = priceHistory?.['CURRENCY:EURSGD']?.points;
    const holdingFx = holdings?.find((h) => h.currency === 'EUR' && h.fxToSgd > 0)?.fxToSgd;
    return lookupCloseOnOrBefore(series, date, holdingFx ?? DEFAULT_FX_TO_SGD.EUR);
  }
  const matched = holdings?.find(
    (h) => h.currency === sourceCurrency && h.fxToSgd > 0,
  );
  return matched?.fxToSgd ?? DEFAULT_FX_TO_SGD[sourceCurrency] ?? 1.34;
}

export function convertCurrencyAtDate(
  amount: number,
  fromCurrency: CurrencyCode,
  toCurrency: DisplayCurrency,
  date: string,
  priceHistory?: PriceHistoryMap,
  holdings?: ReadonlyArray<Holding>,
): number {
  if (!Number.isFinite(amount)) return 0;
  if (fromCurrency === toCurrency) return amount;
  const fromToSgd = getFxToSgdAtDate(fromCurrency, date, priceHistory, holdings);
  const amountSgd = amount * fromToSgd;
  if (toCurrency === 'SGD') return amountSgd;
  const targetToSgd = getFxToSgdAtDate(toCurrency, date, priceHistory, holdings);
  return targetToSgd > 0 ? amountSgd / targetToSgd : amountSgd;
}

export function resolveAnchorEndDate(
  txns: ReadonlyArray<InvestmentTxn>,
  priceHistory?: PriceHistoryMap,
  explicitEndDate?: string,
): string {
  if (explicitEndDate) return explicitEndDate;
  let maxDate = '';
  for (const series of Object.values(priceHistory ?? {})) {
    const last = series.points[series.points.length - 1];
    if (last && last.date > maxDate) {
      maxDate = last.date;
    }
  }
  for (const t of txns) {
    if (t.date > maxDate) {
      maxDate = t.date;
    }
  }
  return maxDate || new Date().toISOString().slice(0, 10);
}

export function getDateWindowForRange(
  range: PerformanceRange,
  endDate: string,
  earliestTxnDate?: string,
): { startDate: string; endDate: string } {
  let startDate: string;
  switch (range) {
    case '1W':
      startDate = addDaysIso(endDate, -7);
      break;
    case 'MTD':
      startDate = `${endDate.slice(0, 7)}-01`;
      if (startDate === endDate) {
        startDate = addDaysIso(endDate, -7);
      }
      break;
    case '1M':
      startDate = addMonthsIso(endDate, -1);
      break;
    case '3M':
      startDate = addMonthsIso(endDate, -3);
      break;
    case 'YTD':
      startDate = `${endDate.slice(0, 4)}-01-01`;
      if (startDate === endDate) {
        startDate = addDaysIso(endDate, -7);
      }
      break;
    case '1Y':
      startDate = addMonthsIso(endDate, -12);
      break;
    case '2Y':
      startDate = addMonthsIso(endDate, -24);
      break;
    case '5Y':
      startDate = addMonthsIso(endDate, -60);
      break;
    case 'All':
      startDate =
        earliestTxnDate && earliestTxnDate < endDate
          ? earliestTxnDate
          : addMonthsIso(endDate, -60);
      break;
  }
  if (startDate >= endDate) {
    startDate = addDaysIso(endDate, -7);
  }
  return { startDate, endDate };
}

function buildDateGrid(
  startDate: string,
  endDate: string,
  tickers: ReadonlyArray<string>,
  txns: ReadonlyArray<InvestmentTxn>,
  priceHistory?: PriceHistoryMap,
): string[] {
  const dateSet = new Set<string>([startDate, endDate]);

  for (const ticker of tickers) {
    const series = priceHistory?.[ticker];
    if (!series) continue;
    for (const pt of series.points) {
      if (pt.date >= startDate && pt.date <= endDate) {
        dateSet.add(pt.date);
      }
    }
  }

  for (const t of txns) {
    if (t.date >= startDate && t.date <= endDate) {
      dateSet.add(t.date);
    }
  }

  if (dateSet.size < 10) {
    const span = Math.max(1, diffDaysIso(startDate, endDate));
    const steps = 16;
    for (let i = 1; i < steps; i += 1) {
      const d = addDaysIso(startDate, Math.round((span * i) / steps));
      if (d > startDate && d < endDate) {
        dateSet.add(d);
      }
    }
  }

  const sorted = Array.from(dateSet).sort((a, b) => a.localeCompare(b));
  if (sorted.length <= 105) return sorted;

  const sampled: string[] = [sorted[0]];
  const stride = (sorted.length - 1) / 100;
  for (let i = 1; i < 100; i += 1) {
    const idx = Math.round(i * stride);
    const candidate = sorted[idx];
    if (candidate && candidate > sampled[sampled.length - 1]) {
      sampled.push(candidate);
    }
  }
  if (sampled[sampled.length - 1] !== sorted[sorted.length - 1]) {
    sampled.push(sorted[sorted.length - 1]);
  }
  return sampled;
}

export function computePortfolioPerformance(opts: {
  txns: ReadonlyArray<InvestmentTxn>;
  holdings: ReadonlyArray<Holding>;
  priceHistory?: PriceHistoryMap;
  range: PerformanceRange;
  currency: DisplayCurrency;
  tickerFilter?: string;
  asOfDate?: string;
}): PortfolioPerformanceResult {
  const {
    txns,
    holdings,
    priceHistory,
    range,
    currency,
    tickerFilter,
    asOfDate,
  } = opts;

  const filterUpper = tickerFilter?.trim().toUpperCase();
  const scopedTxns = txns
    .filter((t) =>
      filterUpper ? t.exchangeTicker.trim().toUpperCase() === filterUpper : true,
    )
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date));

  const endDate = resolveAnchorEndDate(scopedTxns, priceHistory, asOfDate);
  const earliestTxnDate = scopedTxns[0]?.date;
  const { startDate } = getDateWindowForRange(range, endDate, earliestTxnDate);

  const tickers = Array.from(
    new Set([
      ...scopedTxns.map((t) => t.exchangeTicker.trim().toUpperCase()),
      ...holdings
        .filter((h) =>
          filterUpper
            ? h.exchangeTicker.trim().toUpperCase() === filterUpper
            : true,
        )
        .map((h) => h.exchangeTicker.trim().toUpperCase()),
    ]),
  );

  const holdingByTicker = new Map<string, Holding>();
  for (const h of holdings) {
    holdingByTicker.set(h.exchangeTicker.trim().toUpperCase(), h);
  }

  const fallbackPriceByTicker = new Map<string, number>();
  const currencyByTicker = new Map<string, CurrencyCode>();
  for (const t of scopedTxns) {
    const key = t.exchangeTicker.trim().toUpperCase();
    if (!currencyByTicker.has(key) || t.action !== 'DIVIDEND') {
      currencyByTicker.set(key, t.currency);
    }
    if (t.action !== 'DIVIDEND' && t.pricePerShare > 0) {
      fallbackPriceByTicker.set(key, t.pricePerShare);
    }
  }
  for (const h of holdings) {
    const key = h.exchangeTicker.trim().toUpperCase();
    currencyByTicker.set(key, h.currency);
    if (h.livePriceNative > 0) {
      fallbackPriceByTicker.set(key, h.livePriceNative);
    }
  }

  const dates = buildDateGrid(startDate, endDate, tickers, scopedTxns, priceHistory);

  // Maintain FIFO / weighted average ledger state incrementally through date grid
  const sharesMap = new Map<string, number>();
  const costNativeMap = new Map<string, number>();
  let txnCursor = 0;

  const applyTxn = (
    txn: InvestmentTxn,
  ): { externalFlowDisp: number; dividendDisp: number } => {
    const key = txn.exchangeTicker.trim().toUpperCase();
    const curShares = sharesMap.get(key) ?? 0;
    const curCost = costNativeMap.get(key) ?? 0;

    if (txn.action === 'BUY') {
      const totalBuyNative = txn.shares * txn.pricePerShare + txn.fee;
      sharesMap.set(key, curShares + txn.shares);
      costNativeMap.set(key, curCost + totalBuyNative);
      return {
        externalFlowDisp: convertCurrencyAtDate(
          totalBuyNative,
          txn.currency,
          currency,
          txn.date,
          priceHistory,
          holdings,
        ),
        dividendDisp: 0,
      };
    }

    if (txn.action === 'SELL') {
      const soldShares = Math.min(curShares, txn.shares);
      if (curShares > 1e-8 && soldShares > 0) {
        const avg = curCost / curShares;
        const remainingShares = Math.max(0, curShares - soldShares);
        sharesMap.set(key, remainingShares < 1e-8 ? 0 : remainingShares);
        costNativeMap.set(key, remainingShares < 1e-8 ? 0 : remainingShares * avg);
      }
      const proceedsNative = Math.max(0, txn.shares * txn.pricePerShare - txn.fee);
      return {
        externalFlowDisp: -convertCurrencyAtDate(
          proceedsNative,
          txn.currency,
          currency,
          txn.date,
          priceHistory,
          holdings,
        ),
        dividendDisp: 0,
      };
    }

    const netDivNative = Math.max(
      0,
      (txn.shares > 1 ? txn.shares * txn.pricePerShare : txn.pricePerShare) - txn.fee,
    );
    return {
      externalFlowDisp: 0,
      dividendDisp: convertCurrencyAtDate(
        netDivNative,
        txn.currency,
        currency,
        txn.date,
        priceHistory,
        holdings,
      ),
    };
  };

  const evaluateAtDate = (
    date: string,
  ): { value: number; costBasis: number } => {
    let totalValue = 0;
    let totalCost = 0;

    for (const [ticker, sh] of sharesMap.entries()) {
      if (sh <= 1e-8) continue;
      const srcCurrency = currencyByTicker.get(ticker) ?? 'USD';
      const holding = holdingByTicker.get(ticker);
      const series = priceHistory?.[ticker]?.points;
      const fallback = holding?.livePriceNative ?? fallbackPriceByTicker.get(ticker) ?? 0;
      const priceNative =
        date === endDate && holding && holding.livePriceNative > 0
          ? holding.livePriceNative
          : lookupCloseOnOrBefore(series, date, fallback);

      const valNative = sh * priceNative;
      const costNative = costNativeMap.get(ticker) ?? 0;

      totalValue += convertCurrencyAtDate(
        valNative,
        srcCurrency,
        currency,
        date,
        priceHistory,
        holdings,
      );
      totalCost += convertCurrencyAtDate(
        costNative,
        srcCurrency,
        currency,
        date,
        priceHistory,
        holdings,
      );
    }

    return {
      value: Number(totalValue.toFixed(2)),
      costBasis: Number(totalCost.toFixed(2)),
    };
  };

  // Seed holdings prior to range startDate (strictly < startDate; on startDate itself we count flows if first day)
  while (txnCursor < scopedTxns.length && scopedTxns[txnCursor].date < startDate) {
    applyTxn(scopedTxns[txnCursor]);
    txnCursor += 1;
  }

  let twrFactor = 1;
  let baselineTwrFactor: number | null = null;
  let prevValue = 0;
  let hasStartedPosition = false;
  let totalWindowExternalFlows = 0;
  let weightedExternalFlows = 0;
  let totalWindowDividends = 0;
  let startWindowValue = 0;
  const totalWindowDays = Math.max(1, diffDaysIso(startDate, endDate));

  const points: PerformancePoint[] = [];

  for (let i = 0; i < dates.length; i += 1) {
    const d = dates[i];
    let stepExtFlow = 0;
    let stepDividend = 0;

    while (txnCursor < scopedTxns.length && scopedTxns[txnCursor].date <= d) {
      const flow = applyTxn(scopedTxns[txnCursor]);
      stepExtFlow += flow.externalFlowDisp;
      stepDividend += flow.dividendDisp;
      txnCursor += 1;
    }

    const snap = evaluateAtDate(d);
    const pnl = Number((snap.value - snap.costBasis).toFixed(2));

    if (i === 0) {
      startWindowValue = snap.value;
      totalWindowExternalFlows += stepExtFlow;
      totalWindowDividends += stepDividend;
      weightedExternalFlows += stepExtFlow;
      if (snap.value > 0) {
        hasStartedPosition = true;
        baselineTwrFactor = 1;
      }
      prevValue = snap.value;
      points.push({
        date: d,
        value: snap.value,
        costBasis: snap.costBasis,
        pnl,
        twrPct: 0,
      });
      continue;
    }

    totalWindowExternalFlows += stepExtFlow;
    totalWindowDividends += stepDividend;
    const weight = Math.max(
      0,
      Math.min(1, diffDaysIso(d, endDate) / totalWindowDays),
    );
    weightedExternalFlows += stepExtFlow * weight;

    if (!hasStartedPosition) {
      if (snap.value > 0) {
        hasStartedPosition = true;
        baselineTwrFactor = twrFactor;
      }
    } else if (prevValue > 0) {
      const denom = prevValue + 0.5 * stepExtFlow;
      if (denom > 1) {
        const subReturn =
          (snap.value - stepExtFlow + stepDividend - prevValue) / denom;
        if (Number.isFinite(subReturn) && subReturn > -0.95 && subReturn < 5) {
          twrFactor *= 1 + subReturn;
        }
      }
    }

    const twrPct =
      baselineTwrFactor && baselineTwrFactor > 0
        ? Number(((twrFactor / baselineTwrFactor - 1) * 100).toFixed(2))
        : 0;

    prevValue = snap.value;
    points.push({
      date: d,
      value: snap.value,
      costBasis: snap.costBasis,
      pnl,
      twrPct,
    });
  }

  const latest = points[points.length - 1] ?? {
    date: endDate,
    value: 0,
    costBasis: 0,
    pnl: 0,
    twrPct: 0,
  };
  const firstActive = points.find((p) => p.value > 0) ?? points[0];
  const baseVal = firstActive ? firstActive.value : 0;
  const periodChange = Number((latest.value - startWindowValue).toFixed(2));
  const periodChangePct =
    baseVal > 0 ? Number((((latest.value - baseVal) / baseVal) * 100).toFixed(2)) : 0;

  // Modified Dietz Money-Weighted Return over window [startDate, endDate]
  const mwrDenom = startWindowValue + weightedExternalFlows;
  const mwrGain =
    latest.value + totalWindowDividends - startWindowValue - totalWindowExternalFlows;
  const mwrPct =
    mwrDenom > 1
      ? Number(((mwrGain / mwrDenom) * 100).toFixed(2))
      : latest.costBasis > 0
        ? Number(((latest.pnl / latest.costBasis) * 100).toFixed(2))
        : 0;

  const xirrFlows = buildInvestmentXirrCashflows({
    txns: scopedTxns,
    terminalValue: latest.value,
    endDate,
    startDate: range === 'All' ? undefined : startDate,
    startValue: range === 'All' ? undefined : startWindowValue,
    currency,
    priceHistory,
    holdings,
  });
  const xirr = computeXirr(xirrFlows);

  const hasSufficientHistory =
    points.length >= 2 &&
    tickers.some((t) => (priceHistory?.[t]?.points.length ?? 0) >= 2);

  return {
    points,
    latestValue: latest.value,
    latestCostBasis: latest.costBasis,
    latestPnl: latest.pnl,
    periodChange,
    periodChangePct,
    twrPct: latest.twrPct,
    mwrPct,
    xirrPct: xirr.ratePct,
    xirrStatus: xirr.status,
    xirrHoldingDays: xirr.holdingDays,
    startDate,
    endDate,
    currency,
    hasSufficientHistory,
  };
}

export function computeBenchmarkPerformance(opts: {
  benchmarkId: BenchmarkId;
  dates: ReadonlyArray<string>;
  priceHistory?: PriceHistoryMap;
  currency: DisplayCurrency;
  holdings?: ReadonlyArray<Holding>;
  spec?: BenchmarkSpec;
}): BenchmarkSeriesResult {
  const { benchmarkId, dates, priceHistory, currency, holdings, spec: explicitSpec } = opts;
  const upperId = benchmarkId.trim().toUpperCase();
  const spec =
    explicitSpec ??
    BENCHMARK_SPECS.find((b) => b.id === upperId) ?? {
      id: upperId,
      label: upperId,
      shortLabel: upperId.split(':')[1] || upperId,
      proxyName: 'Custom benchmark',
      currency: inferSeriesCurrency(upperId, holdings),
      color: '#2DD4BF',
    };

  if (dates.length < 2) {
    return {
      id: spec.id,
      label: spec.label,
      shortLabel: spec.shortLabel,
      color: spec.color,
      eligible: false,
      unavailableReason: 'Insufficient dates in range',
      latestPct: 0,
      points: [],
    };
  }

  const startDate = dates[0];
  if (spec.inceptionDate && startDate < spec.inceptionDate) {
    return {
      id: spec.id,
      label: spec.label,
      shortLabel: spec.shortLabel,
      color: spec.color,
      eligible: false,
      unavailableReason: `Launched ${spec.inceptionDate} (use 3M or shorter)`,
      latestPct: 0,
      points: [],
    };
  }

  const series = priceHistory?.[spec.id]?.points;
  if (!series || series.length < 2) {
    return {
      id: spec.id,
      label: spec.label,
      shortLabel: spec.shortLabel,
      color: spec.color,
      eligible: false,
      unavailableReason: 'Sync Google Sheet Price_History to populate',
      latestPct: 0,
      points: [],
    };
  }

  const baseNative = lookupCloseOnOrBefore(series, startDate, 0);
  const baseConverted = convertCurrencyAtDate(
    baseNative,
    spec.currency,
    currency,
    startDate,
    priceHistory,
    holdings,
  );
  if (baseConverted <= 0) {
    return {
      id: spec.id,
      label: spec.label,
      shortLabel: spec.shortLabel,
      color: spec.color,
      eligible: false,
      unavailableReason: 'Missing base price',
      latestPct: 0,
      points: [],
    };
  }

  const points: BenchmarkPoint[] = dates.map((d) => {
    const closeNative = lookupCloseOnOrBefore(series, d, baseNative);
    const converted = convertCurrencyAtDate(
      closeNative,
      spec.currency,
      currency,
      d,
      priceHistory,
      holdings,
    );
    const pctChange = ((converted - baseConverted) / baseConverted) * 100;
    return {
      date: d,
      pctChange: Number(pctChange.toFixed(2)),
    };
  });

  const latestPct = points[points.length - 1]?.pctChange ?? 0;

  return {
    id: spec.id,
    label: spec.label,
    shortLabel: spec.shortLabel,
    color: spec.color,
    eligible: true,
    latestPct,
    points,
  };
}
