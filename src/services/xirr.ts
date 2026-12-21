import type {
  DisplayCurrency,
  Holding,
  InvestmentTxn,
  PriceHistoryMap,
} from '../types/finance';
import { convertCurrencyAtDate } from './portfolioPerformance';

export interface XirrCashflow {
  date: string; // YYYY-MM-DD
  amount: number; // Negative = outflow (buy / initial value), Positive = inflow (sell / dividend / terminal value)
}

export type XirrStatus =
  | 'ok'
  | 'too_short'
  | 'insufficient_flows'
  | 'no_convergence';

export interface XirrResult {
  ratePct: number | null;
  status: XirrStatus;
  holdingDays: number;
}

const MS_PER_DAY = 86_400_000;
const DAYS_PER_YEAR = 365;
const MIN_RATE = -0.9999;
const MAX_RATE = 10;
const BRACKET_GRID: readonly number[] = [
  -0.999, -0.95, -0.9, -0.75, -0.5, -0.25, -0.1, -0.02, 0, 0.02, 0.05, 0.1, 0.2,
  0.5, 1, 2, 5, 10,
];

function parseIsoUtcMs(isoDate: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const ms = Date.UTC(year, month - 1, day);
  const dt = new Date(ms);
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return ms;
}

interface NormalizedFlow {
  tYears: number;
  amount: number;
}

function evalNpvAndDeriv(
  flows: ReadonlyArray<NormalizedFlow>,
  rate: number,
): { npv: number; deriv: number } {
  const base = 1 + rate;
  if (!(base > 0) || !Number.isFinite(base)) {
    return { npv: Number.NaN, deriv: Number.NaN };
  }
  let npv = 0;
  let deriv = 0;
  for (let i = 0; i < flows.length; i += 1) {
    const f = flows[i];
    const disc = base ** f.tYears;
    if (!Number.isFinite(disc) || disc === 0) {
      return { npv: Number.NaN, deriv: Number.NaN };
    }
    npv += f.amount / disc;
    if (f.tYears !== 0) {
      deriv += (-f.tYears * f.amount) / (disc * base);
    }
  }
  return { npv, deriv };
}

function evalNpv(flows: ReadonlyArray<NormalizedFlow>, rate: number): number {
  return evalNpvAndDeriv(flows, rate).npv;
}

export function computeXirr(
  cashflows: ReadonlyArray<XirrCashflow>,
  options?: { minHoldingDays?: number },
): XirrResult {
  const minHoldingDays = options?.minHoldingDays ?? 90;

  const byMs = new Map<number, number>();
  for (const cf of cashflows) {
    if (!Number.isFinite(cf.amount) || Math.abs(cf.amount) < 1e-9) continue;
    const ms = parseIsoUtcMs(cf.date);
    if (ms === null) continue;
    byMs.set(ms, (byMs.get(ms) ?? 0) + cf.amount);
  }

  const aggregated = Array.from(byMs.entries())
    .map(([ms, amount]) => ({ ms, amount }))
    .filter((f) => Number.isFinite(f.amount) && Math.abs(f.amount) >= 1e-9)
    .sort((a, b) => a.ms - b.ms);

  if (aggregated.length < 2) {
    const holdingDays =
      aggregated.length === 2
        ? Math.round((aggregated[1].ms - aggregated[0].ms) / MS_PER_DAY)
        : 0;
    return { ratePct: null, status: 'insufficient_flows', holdingDays };
  }

  let hasPositive = false;
  let hasNegative = false;
  let absSum = 0;
  for (const f of aggregated) {
    if (f.amount > 0) hasPositive = true;
    if (f.amount < 0) hasNegative = true;
    absSum += Math.abs(f.amount);
  }

  const firstMs = aggregated[0].ms;
  const lastMs = aggregated[aggregated.length - 1].ms;
  const holdingDays = Math.round((lastMs - firstMs) / MS_PER_DAY);

  if (!hasPositive || !hasNegative) {
    return { ratePct: null, status: 'insufficient_flows', holdingDays };
  }

  if (holdingDays < minHoldingDays) {
    return { ratePct: null, status: 'too_short', holdingDays };
  }

  const flows: NormalizedFlow[] = aggregated.map((f) => ({
    tYears: (f.ms - firstMs) / (DAYS_PER_YEAR * MS_PER_DAY),
    amount: f.amount,
  }));

  const tol = 1e-6 * Math.max(1, absSum);

  const finalize = (rate: number): XirrResult => {
    const rawPct = rate * 100;
    if (!Number.isFinite(rawPct) || rawPct < -99.9 || rawPct > 1000) {
      return { ratePct: null, status: 'no_convergence', holdingDays };
    }
    const rounded = Number(rawPct.toFixed(2));
    return {
      ratePct: rounded === 0 ? 0 : rounded,
      status: 'ok',
      holdingDays,
    };
  };

  // Detect multiple sign changes in cumulative flows so we prefer root nearest 0
  let signChanges = 0;
  for (let i = 1; i < flows.length; i += 1) {
    if (Math.sign(flows[i].amount) !== Math.sign(flows[i - 1].amount)) {
      signChanges += 1;
    }
  }

  // Primary: damped Newton-Raphson for standard single sign-change cashflows
  if (signChanges === 1) {
    let r = 0.1;
    for (let i = 0; i < 60; i += 1) {
      const { npv, deriv } = evalNpvAndDeriv(flows, r);
      if (!Number.isFinite(npv) || !Number.isFinite(deriv)) break;
      if (Math.abs(npv) < tol) {
        return finalize(r);
      }
      if (Math.abs(deriv) < 1e-12) break;
      let step = npv / deriv;
      // Dampen large steps to stay inside valid domain (-0.9999, 10)
      let nextR = r - step;
      let damp = 0;
      while (
        (!Number.isFinite(nextR) || nextR <= MIN_RATE || nextR >= MAX_RATE) &&
        damp < 10
      ) {
        step *= 0.5;
        nextR = r - step;
        damp += 1;
      }
      if (!Number.isFinite(nextR) || nextR <= MIN_RATE || nextR >= MAX_RATE) {
        break;
      }
      r = nextR;
      if (Math.abs(step) < 1e-10) {
        const check = evalNpv(flows, r);
        if (Number.isFinite(check) && Math.abs(check) < tol) {
          return finalize(r);
        }
        break;
      }
    }
  }

  // Fallback (and primary for multi-sign-change flows): bracket scan + bisection nearest 0
  let bestBracket: { lo: number; hi: number; dist: number; fLo: number } | null =
    null;

  let prevR = BRACKET_GRID[0];
  let prevF = evalNpv(flows, prevR);
  if (Number.isFinite(prevF) && Math.abs(prevF) < tol) {
    return finalize(prevR);
  }

  for (let i = 1; i < BRACKET_GRID.length; i += 1) {
    const curR = BRACKET_GRID[i];
    const curF = evalNpv(flows, curR);
    if (Number.isFinite(curF) && Math.abs(curF) < tol) {
      return finalize(curR);
    }
    if (
      Number.isFinite(prevF) &&
      Number.isFinite(curF) &&
      Math.sign(prevF) !== Math.sign(curF)
    ) {
      const mid = (prevR + curR) / 2;
      const dist = Math.abs(mid);
      if (!bestBracket || dist < bestBracket.dist) {
        bestBracket = { lo: prevR, hi: curR, dist, fLo: prevF };
      }
    }
    prevR = curR;
    prevF = curF;
  }

  if (!bestBracket) {
    return { ratePct: null, status: 'no_convergence', holdingDays };
  }

  let lo = bestBracket.lo;
  let hi = bestBracket.hi;
  let fLo = bestBracket.fLo;

  for (let iter = 0; iter < 100; iter += 1) {
    const mid = (lo + hi) / 2;
    const fMid = evalNpv(flows, mid);
    if (!Number.isFinite(fMid)) break;
    if (Math.abs(fMid) < tol || Math.abs(hi - lo) < 1e-9) {
      return finalize(mid);
    }
    if (Math.sign(fMid) === Math.sign(fLo)) {
      lo = mid;
      fLo = fMid;
    } else {
      hi = mid;
    }
  }

  const finalMid = (lo + hi) / 2;
  const finalNpv = evalNpv(flows, finalMid);
  if (Number.isFinite(finalNpv) && Math.abs(finalNpv) < tol * 10) {
    return finalize(finalMid);
  }
  return { ratePct: null, status: 'no_convergence', holdingDays };
}

export function buildInvestmentXirrCashflows(opts: {
  txns: ReadonlyArray<InvestmentTxn>;
  terminalValue: number;
  endDate: string;
  startDate?: string;
  startValue?: number;
  currency: DisplayCurrency;
  priceHistory?: PriceHistoryMap;
  holdings?: ReadonlyArray<Holding>;
  tickerFilter?: string;
}): XirrCashflow[] {
  const {
    txns,
    terminalValue,
    endDate,
    startDate,
    startValue,
    currency,
    priceHistory,
    holdings,
    tickerFilter,
  } = opts;

  const filterUpper = tickerFilter?.trim().toUpperCase();
  const windowed = Boolean(startDate);
  const hasStartVal = windowed && (startValue ?? 0) > 1e-6;

  const flows: XirrCashflow[] = [];

  if (hasStartVal && startDate) {
    flows.push({ date: startDate, amount: -(startValue as number) });
  }

  for (const t of txns) {
    if (filterUpper && t.exchangeTicker.trim().toUpperCase() !== filterUpper) {
      continue;
    }
    if (t.date > endDate) continue;
    if (windowed && startDate) {
      if (hasStartVal ? t.date <= startDate : t.date < startDate) {
        continue;
      }
    }

    if (t.action === 'BUY') {
      const totalBuyNative = t.shares * t.pricePerShare + t.fee;
      const amt = convertCurrencyAtDate(
        totalBuyNative,
        t.currency,
        currency,
        t.date,
        priceHistory,
        holdings,
      );
      if (amt > 1e-9) {
        flows.push({ date: t.date, amount: -amt });
      }
    } else if (t.action === 'SELL') {
      const proceedsNative = Math.max(0, t.shares * t.pricePerShare - t.fee);
      const amt = convertCurrencyAtDate(
        proceedsNative,
        t.currency,
        currency,
        t.date,
        priceHistory,
        holdings,
      );
      if (amt > 1e-9) {
        flows.push({ date: t.date, amount: amt });
      }
    } else {
      const netDivNative = Math.max(
        0,
        (t.shares > 1 ? t.shares * t.pricePerShare : t.pricePerShare) - t.fee,
      );
      const amt = convertCurrencyAtDate(
        netDivNative,
        t.currency,
        currency,
        t.date,
        priceHistory,
        holdings,
      );
      if (amt > 1e-9) {
        flows.push({ date: t.date, amount: amt });
      }
    }
  }

  if (Number.isFinite(terminalValue) && terminalValue > 1e-6) {
    flows.push({ date: endDate, amount: terminalValue });
  }

  return flows;
}

export function formatXirrDisplay(result: XirrResult): string {
  if (result.status === 'too_short') return '— (<90d)';
  if (result.status !== 'ok' || result.ratePct === null) return '—';
  const sign = result.ratePct >= 0 ? '+' : '';
  return `${sign}${result.ratePct.toFixed(1)}% p.a.`;
}
