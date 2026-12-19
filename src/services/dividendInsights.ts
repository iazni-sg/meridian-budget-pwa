import type {
  CurrencyCode,
  Holding,
  InvestmentTxn,
  PriceHistoryMap,
} from '../types/finance';
import { resolveLiveFxRates } from './singaporeWealth';

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export interface DividendPayoutItem {
  id: string;
  date: string;
  exchangeTicker: string;
  currency: CurrencyCode;
  netNative: number;
  amountSgd: number;
  note: string;
}

export interface DividendMonthCell {
  month: number; // 1..12
  shortLabel: string;
  amountSgd: number;
  intensity: 0 | 1 | 2 | 3 | 4;
  payouts: DividendPayoutItem[];
}

export interface DividendHoldingYield {
  exchangeTicker: string;
  name: string;
  currency: CurrencyCode;
  annualDividendsSgd: number;
  costBasisSgd: number;
  marketValueSgd: number;
  yieldOnCostPct: number;
  currentYieldPct: number;
}

export interface DividendInsightsResult {
  selectedYear: number;
  availableYears: number[];
  annualTotalSgd: number;
  ttmTotalSgd: number;
  monthlyAvgSgd: number;
  months: DividendMonthCell[];
  byHolding: DividendHoldingYield[];
}

function shiftDateMinusOneYear(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return isoDate;
  const year = Number(match[1]) - 1;
  return `${String(year).padStart(4, '0')}-${match[2]}-${match[3]}`;
}

export function computeDividendInsights(params: {
  investmentTxns: ReadonlyArray<InvestmentTxn>;
  holdings: ReadonlyArray<Holding>;
  priceHistory?: PriceHistoryMap;
  year?: number;
  asOfDate?: string;
}): DividendInsightsResult {
  const { investmentTxns, holdings, priceHistory, asOfDate } = params;
  const fallbackAnchor =
    asOfDate && /^\d{4}-\d{2}-\d{2}$/.test(asOfDate)
      ? asOfDate
      : new Date().toISOString().slice(0, 10);

  const fx = resolveLiveFxRates(priceHistory, holdings);
  const holdingByTicker = new Map<string, Holding>();
  for (const h of holdings) {
    holdingByTicker.set(h.exchangeTicker.trim().toUpperCase(), h);
  }

  const allPayouts: DividendPayoutItem[] = [];
  const yearsSet = new Set<number>();
  let latestDivDate = '';

  for (const txn of investmentTxns) {
    if (txn.action !== 'DIVIDEND') continue;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(txn.date)) continue;
    const ticker = txn.exchangeTicker.trim().toUpperCase();
    const shares = Number.isFinite(txn.shares) ? txn.shares : 0;
    const price = Number.isFinite(txn.pricePerShare) ? txn.pricePerShare : 0;
    const fee = Number.isFinite(txn.fee) ? txn.fee : 0;
    const gross = shares > 0 ? shares * price : price;
    const netNative = Math.max(0, gross - fee);
    if (netNative <= 0) continue;

    const matched = holdingByTicker.get(ticker);
    const fxToSgd =
      matched &&
      matched.currency === txn.currency &&
      Number.isFinite(matched.fxToSgd) &&
      matched.fxToSgd > 0
        ? matched.fxToSgd
        : fx.rates[txn.currency] ?? 1;

    const yr = Number(txn.date.slice(0, 4));
    if (Number.isFinite(yr)) yearsSet.add(yr);
    if (txn.date > latestDivDate) latestDivDate = txn.date;

    allPayouts.push({
      id: txn.id,
      date: txn.date,
      exchangeTicker: ticker,
      currency: txn.currency,
      netNative: Number(netNative.toFixed(2)),
      amountSgd: Number((netNative * fxToSgd).toFixed(2)),
      note: txn.note,
    });
  }

  const availableYears = Array.from(yearsSet).sort((a, b) => b - a);
  const anchorYear = Number(fallbackAnchor.slice(0, 4));
  const selectedYear =
    params.year ?? (availableYears.length > 0 ? availableYears[0] : anchorYear);

  const monthBuckets: DividendPayoutItem[][] = Array.from({ length: 12 }, () => []);
  const annualByTicker = new Map<string, number>();
  let annualTotalSgd = 0;

  for (const p of allPayouts) {
    if (Number(p.date.slice(0, 4)) !== selectedYear) continue;
    const monthIdx = Math.max(0, Math.min(11, Number(p.date.slice(5, 7)) - 1));
    monthBuckets[monthIdx].push(p);
    annualTotalSgd += p.amountSgd;
    annualByTicker.set(
      p.exchangeTicker,
      (annualByTicker.get(p.exchangeTicker) ?? 0) + p.amountSgd,
    );
  }

  const rawMonthTotals = monthBuckets.map((list) =>
    Number(list.reduce((sum, p) => sum + p.amountSgd, 0).toFixed(2)),
  );
  const maxMonthSgd = Math.max(0, ...rawMonthTotals);

  const months: DividendMonthCell[] = SHORT_MONTHS.map((shortLabel, idx) => {
    const amountSgd = rawMonthTotals[idx];
    let intensity: 0 | 1 | 2 | 3 | 4 = 0;
    if (amountSgd > 0 && maxMonthSgd > 0) {
      const ratio = amountSgd / maxMonthSgd;
      if (ratio >= 0.75) intensity = 4;
      else if (ratio >= 0.5) intensity = 3;
      else if (ratio >= 0.25) intensity = 2;
      else intensity = 1;
    }
    return {
      month: idx + 1,
      shortLabel,
      amountSgd,
      intensity,
      payouts: monthBuckets[idx].slice().sort((a, b) => a.date.localeCompare(b.date)),
    };
  });

  const ttmEnd = asOfDate && /^\d{4}-\d{2}-\d{2}$/.test(asOfDate)
    ? asOfDate
    : latestDivDate || fallbackAnchor;
  const ttmStart = shiftDateMinusOneYear(ttmEnd);
  const ttmTotalSgd = Number(
    allPayouts
      .filter((p) => p.date >= ttmStart && p.date <= ttmEnd)
      .reduce((sum, p) => sum + p.amountSgd, 0)
      .toFixed(2),
  );

  const byHolding: DividendHoldingYield[] = Array.from(annualByTicker.entries())
    .map(([ticker, divSgd]) => {
      const h = holdingByTicker.get(ticker);
      const costBasisSgd = h?.costBasisSgd ?? 0;
      const marketValueSgd = h?.marketValueSgd ?? 0;
      return {
        exchangeTicker: ticker,
        name: h?.name ?? ticker,
        currency: h?.currency ?? 'SGD',
        annualDividendsSgd: Number(divSgd.toFixed(2)),
        costBasisSgd: Number(costBasisSgd.toFixed(2)),
        marketValueSgd: Number(marketValueSgd.toFixed(2)),
        yieldOnCostPct:
          costBasisSgd > 0 ? Number(((divSgd / costBasisSgd) * 100).toFixed(2)) : 0,
        currentYieldPct:
          marketValueSgd > 0 ? Number(((divSgd / marketValueSgd) * 100).toFixed(2)) : 0,
      };
    })
    .sort((a, b) => b.annualDividendsSgd - a.annualDividendsSgd);

  return {
    selectedYear,
    availableYears: availableYears.length > 0 ? availableYears : [selectedYear],
    annualTotalSgd: Number(annualTotalSgd.toFixed(2)),
    ttmTotalSgd,
    monthlyAvgSgd: Number((annualTotalSgd / 12).toFixed(2)),
    months,
    byHolding,
  };
}
