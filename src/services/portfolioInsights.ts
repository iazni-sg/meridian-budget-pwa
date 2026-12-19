import type {
  AccountItem,
  CurrencyCode,
  Holding,
  InvestmentTxn,
} from '../types/finance';

export interface TodayDriverRow {
  exchangeTicker: string;
  name: string;
  currency: CurrencyCode;
  livePriceNative: number;
  dayChangePct: number;
  dayChangeSgd: number;
  marketValueSgd: number;
  weightPct: number;
  impactSharePct: number;
}

export interface AllocationSegment {
  key: 'equities' | 'cash' | 'retirement';
  label: string;
  valueSgd: number;
  pct: number;
  color: string;
}

export interface CurrencyAllocationSegment {
  currency: CurrencyCode;
  valueSgd: number;
  pct: number;
  color: string;
}

const CURRENCY_COLORS: Record<CurrencyCode, string> = {
  SGD: '#00c896',
  USD: '#38bdf8',
  GBP: '#a78bfa',
  EUR: '#f59e0b',
  HKD: '#f43f5e',
  CNH: '#fb923c',
};

const RETIREMENT_KINDS = new Set([
  'CPF_OA',
  'CPF_SA',
  'CPF_MA',
  'CPF_RA',
  'SRS',
]);

const LIQUID_KINDS = new Set(['Cash', 'Savings']);

export function computeTodayDrivers(holdings: readonly Holding[]): TodayDriverRow[] {
  const active = holdings.filter((h) => h.marketValueSgd > 0);
  const totalValue = active.reduce((sum, h) => sum + h.marketValueSgd, 0);
  const totalAbsImpact = active.reduce(
    (sum, h) => sum + Math.abs(h.dayChangeSgd),
    0,
  );

  return active
    .map((h) => ({
      exchangeTicker: h.exchangeTicker,
      name: h.name || h.exchangeTicker,
      currency: h.currency,
      livePriceNative: h.livePriceNative,
      dayChangePct: h.dayChangePct,
      dayChangeSgd: h.dayChangeSgd,
      marketValueSgd: h.marketValueSgd,
      weightPct: totalValue > 0 ? (h.marketValueSgd / totalValue) * 100 : 0,
      impactSharePct:
        totalAbsImpact > 0
          ? (Math.abs(h.dayChangeSgd) / totalAbsImpact) * 100
          : active.length > 0
            ? 100 / active.length
            : 0,
    }))
    .sort((a, b) => Math.abs(b.dayChangeSgd) - Math.abs(a.dayChangeSgd));
}

export function computeAssetClassAllocation(
  holdings: readonly Holding[],
  accounts: readonly AccountItem[],
): AllocationSegment[] {
  const equities = holdings.reduce(
    (sum, h) => sum + Math.max(0, h.marketValueSgd),
    0,
  );
  const cash = accounts
    .filter((a) => LIQUID_KINDS.has(a.kind))
    .reduce((sum, a) => sum + Math.max(0, a.balanceSgd), 0);
  const retirement = accounts
    .filter((a) => RETIREMENT_KINDS.has(a.kind))
    .reduce((sum, a) => sum + Math.max(0, a.balanceSgd), 0);

  const total = equities + cash + retirement;
  const segments: AllocationSegment[] = [
    {
      key: 'equities',
      label: 'Equities & ETFs',
      valueSgd: equities,
      pct: total > 0 ? (equities / total) * 100 : 0,
      color: '#38bdf8',
    },
    {
      key: 'cash',
      label: 'Cash & Savings',
      valueSgd: cash,
      pct: total > 0 ? (cash / total) * 100 : 0,
      color: '#00c896',
    },
    {
      key: 'retirement',
      label: 'CPF & SRS',
      valueSgd: retirement,
      pct: total > 0 ? (retirement / total) * 100 : 0,
      color: '#a78bfa',
    },
  ];
  return segments.filter((s) => s.valueSgd > 0);
}

export function computeCurrencyAllocation(
  holdings: readonly Holding[],
  accounts: readonly AccountItem[],
): CurrencyAllocationSegment[] {
  const map = new Map<CurrencyCode, number>();
  for (const h of holdings) {
    if (h.marketValueSgd <= 0) continue;
    map.set(h.currency, (map.get(h.currency) ?? 0) + h.marketValueSgd);
  }
  for (const a of accounts) {
    if (!LIQUID_KINDS.has(a.kind) && !RETIREMENT_KINDS.has(a.kind)) continue;
    if (a.balanceSgd <= 0) continue;
    const code: CurrencyCode = a.currency ?? 'SGD';
    map.set(code, (map.get(code) ?? 0) + a.balanceSgd);
  }

  const total = Array.from(map.values()).reduce((sum, v) => sum + v, 0);
  return Array.from(map.entries())
    .map(([currency, valueSgd]) => ({
      currency,
      valueSgd,
      pct: total > 0 ? (valueSgd / total) * 100 : 0,
      color: CURRENCY_COLORS[currency] ?? '#94a3b8',
    }))
    .sort((a, b) => b.valueSgd - a.valueSgd);
}

export function computeRealizedGainSgd(
  txns: readonly InvestmentTxn[],
  fxMap: Partial<Record<CurrencyCode, number>>,
): number {
  const sorted = [...txns].sort(
    (a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id),
  );
  const lots = new Map<string, { shares: number; costNative: number }>();
  let realizedSgd = 0;

  for (const t of sorted) {
    const ticker = t.exchangeTicker.trim().toUpperCase();
    if (!ticker || t.shares <= 0) continue;
    const state = lots.get(ticker) ?? { shares: 0, costNative: 0 };
    const fx = fxMap[t.currency] ?? (t.currency === 'SGD' ? 1 : 1);

    if (t.action === 'BUY') {
      state.shares += t.shares;
      state.costNative += t.shares * t.pricePerShare + (t.fee || 0);
      lots.set(ticker, state);
    } else if (t.action === 'SELL') {
      const avgCost = state.shares > 0 ? state.costNative / state.shares : 0;
      const soldShares = Math.min(t.shares, state.shares || t.shares);
      const proceeds = soldShares * t.pricePerShare - (t.fee || 0);
      const gainNative = proceeds - soldShares * avgCost;
      realizedSgd += gainNative * fx;
      state.shares = Math.max(0, state.shares - soldShares);
      state.costNative = Math.max(0, state.costNative - soldShares * avgCost);
      lots.set(ticker, state);
    }
  }

  return Math.round((realizedSgd + Number.EPSILON) * 100) / 100;
}
