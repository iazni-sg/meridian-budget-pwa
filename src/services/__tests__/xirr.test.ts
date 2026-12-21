import { describe, expect, it } from 'vitest';
import type { Holding, InvestmentTxn, PriceHistoryMap } from '../../types/finance';
import {
  buildInvestmentXirrCashflows,
  computeXirr,
  formatXirrDisplay,
  type XirrCashflow,
} from '../xirr';

function npv(cashflows: ReadonlyArray<XirrCashflow>, rate: number): number {
  const times = cashflows.map((c) => Date.parse(`${c.date}T00:00:00Z`));
  const t0 = Math.min(...times);
  return cashflows.reduce((sum, c, idx) => {
    const years = (times[idx] - t0) / (365 * 86_400_000);
    return sum + c.amount / (1 + rate) ** years;
  }, 0);
}

describe('xirr pure engine', () => {
  it('computes +10.00% for a 1-year lump sum investment', () => {
    const res = computeXirr([
      { date: '2025-01-01', amount: -1000 },
      { date: '2026-01-01', amount: 1100 },
    ]);
    expect(res.status).toBe('ok');
    expect(res.ratePct).toBeCloseTo(10.0, 2);
    expect(res.holdingDays).toBe(365);
    expect(formatXirrDisplay(res)).toBe('+10.0% p.a.');
  });

  it('converges accurately for multi-tranche DCA plus dividends (NPV ~ 0)', () => {
    const flows: XirrCashflow[] = [
      { date: '2025-01-01', amount: -1000 },
      { date: '2025-04-01', amount: -500 },
      { date: '2025-06-15', amount: 45 },
      { date: '2025-07-01', amount: -500 },
      { date: '2025-12-15', amount: 60 },
      { date: '2026-01-01', amount: 2150 },
    ];
    const res = computeXirr(flows);
    expect(res.status).toBe('ok');
    expect(res.ratePct).not.toBeNull();
    expect(Math.abs(npv(flows, (res.ratePct ?? 0) / 100))).toBeLessThan(0.5);
  });

  it('computes -20.00% for a negative 1-year return', () => {
    const res = computeXirr([
      { date: '2025-01-01', amount: -1000 },
      { date: '2026-01-01', amount: 800 },
    ]);
    expect(res.status).toBe('ok');
    expect(res.ratePct).toBeCloseTo(-20.0, 2);
    expect(formatXirrDisplay(res)).toBe('-20.0% p.a.');
  });

  it('gates holding periods shorter than 90 days as too_short', () => {
    const res = computeXirr([
      { date: '2026-10-15', amount: -1000 },
      { date: '2026-12-01', amount: 1050 },
    ]);
    expect(res.status).toBe('too_short');
    expect(res.ratePct).toBeNull();
    expect(res.holdingDays).toBe(47);
    expect(formatXirrDisplay(res)).toBe('— (<90d)');
  });

  it('returns insufficient_flows for single or same-sign cashflows', () => {
    const single = computeXirr([{ date: '2025-01-01', amount: -1000 }]);
    expect(single.status).toBe('insufficient_flows');
    expect(single.ratePct).toBeNull();
    expect(formatXirrDisplay(single)).toBe('—');

    const sameSign = computeXirr([
      { date: '2025-01-01', amount: -1000 },
      { date: '2026-01-01', amount: -500 },
    ]);
    expect(sameSign.status).toBe('insufficient_flows');
    expect(sameSign.ratePct).toBeNull();
  });

  it('aggregates same-day flows and ignores zero/invalid dates', () => {
    const res = computeXirr([
      { date: '2025-01-01', amount: -600 },
      { date: '2025-01-01', amount: -400 },
      { date: '2025-05-01', amount: 0 },
      { date: 'not-a-date', amount: 999 },
      { date: '2026-01-01', amount: 1100 },
    ]);
    expect(res.status).toBe('ok');
    expect(res.ratePct).toBeCloseTo(10.0, 2);
  });

  it('handles multi-sign-change cashflows via bisection fallback to root nearest 0', () => {
    const flows: XirrCashflow[] = [
      { date: '2024-01-01', amount: -1000 },
      { date: '2024-07-01', amount: 1400 },
      { date: '2025-01-01', amount: -900 },
      { date: '2026-01-01', amount: 700 },
    ];
    const res = computeXirr(flows);
    expect(res.status).toBe('ok');
    expect(res.ratePct).not.toBeNull();
    expect(Math.abs(npv(flows, (res.ratePct ?? 0) / 100))).toBeLessThan(1);
    expect(Math.abs(res.ratePct ?? 0)).toBeLessThan(50);
  });

  it('normalizes -0 to 0', () => {
    const res = computeXirr([
      { date: '2025-01-01', amount: -1000 },
      { date: '2026-01-01', amount: 1000 },
    ]);
    expect(res.status).toBe('ok');
    expect(Object.is(res.ratePct, -0)).toBe(false);
    expect(res.ratePct).toBe(0);
    expect(formatXirrDisplay(res)).toBe('+0.0% p.a.');
  });
});

describe('buildInvestmentXirrCashflows', () => {
  const priceHistory: PriceHistoryMap = {
    'CURRENCY:USDSGD': {
      exchangeTicker: 'CURRENCY:USDSGD',
      currency: 'SGD',
      lastUpdated: '2026-01-01T00:00:00Z',
      points: [
        { date: '2025-01-01', close: 1.35 },
        { date: '2025-06-01', close: 1.3 },
        { date: '2026-01-01', close: 1.32 },
      ],
    },
  };

  const holdings: Holding[] = [
    {
      exchangeTicker: 'LON:CSPX',
      name: 'iShares Core S&P 500',
      currency: 'USD',
      shares: 10,
      avgCostNative: 500,
      livePriceNative: 550,
      dayChangeNative: 1,
      dayChangePct: 0.18,
      fxToSgd: 1.32,
      costBasisSgd: 6750,
      marketValueSgd: 7260,
      dayChangeSgd: 13.2,
      totalGainSgd: 510,
      totalGainPct: 7.56,
      dividendsNative: 0,
      dividendsSgd: 0,
      peRatio: null,
      marketCapDisplay: '—',
      low52Native: 480,
      high52Native: 560,
      sparkline30d: [],
      fromLiveFormula: false,
    },
  ];

  const txns: InvestmentTxn[] = [
    {
      id: 't1',
      date: '2025-01-01',
      exchangeTicker: 'LON:CSPX',
      action: 'BUY',
      shares: 10,
      pricePerShare: 500,
      fee: 2,
      currency: 'USD',
      note: '',
    },
    {
      id: 't2',
      date: '2025-06-01',
      exchangeTicker: 'LON:CSPX',
      action: 'SELL',
      shares: 2,
      pricePerShare: 520,
      fee: 2,
      currency: 'USD',
      note: '',
    },
    {
      id: 't3',
      date: '2025-06-01',
      exchangeTicker: 'LON:CSPX',
      action: 'DIVIDEND',
      shares: 8,
      pricePerShare: 2.5,
      fee: 1,
      currency: 'USD',
      note: '',
    },
    {
      id: 't4',
      date: '2025-07-01',
      exchangeTicker: 'SGX:ES3',
      action: 'BUY',
      shares: 100,
      pricePerShare: 3.5,
      fee: 1,
      currency: 'SGD',
      note: '',
    },
  ];

  it('matches portfolioPerformance BUY/SELL/DIVIDEND math with historical FX and tickerFilter', () => {
    const flows = buildInvestmentXirrCashflows({
      txns,
      terminalValue: 5800,
      endDate: '2026-01-01',
      currency: 'SGD',
      priceHistory,
      holdings,
      tickerFilter: 'LON:CSPX',
    });

    expect(flows).toHaveLength(4);
    expect(flows[0].amount).toBeCloseTo(-(10 * 500 + 2) * 1.35, 2);
    expect(flows[1].amount).toBeCloseTo((2 * 520 - 2) * 1.3, 2);
    expect(flows[2].amount).toBeCloseTo((8 * 2.5 - 1) * 1.3, 2);
    expect(flows[3]).toEqual({ date: '2026-01-01', amount: 5800 });
  });

  it('handles single-unit DIVIDEND where shares <= 1 without multiplying', () => {
    const flows = buildInvestmentXirrCashflows({
      txns: [
        {
          id: 'd1',
          date: '2025-03-01',
          exchangeTicker: 'SGX:ES3',
          action: 'DIVIDEND',
          shares: 1,
          pricePerShare: 25,
          fee: 0,
          currency: 'SGD',
          note: '',
        },
      ],
      terminalValue: 0,
      endDate: '2026-01-01',
      currency: 'SGD',
    });
    expect(flows).toEqual([{ date: '2025-03-01', amount: 25 }]);
  });

  it('excludes startDate trades when startValue > 0 in windowed mode', () => {
    const flows = buildInvestmentXirrCashflows({
      txns: [
        {
          id: 'w0',
          date: '2025-01-01',
          exchangeTicker: 'SGX:ES3',
          action: 'BUY',
          shares: 100,
          pricePerShare: 3.0,
          fee: 0,
          currency: 'SGD',
          note: '',
        },
        {
          id: 'w1',
          date: '2025-07-01',
          exchangeTicker: 'SGX:ES3',
          action: 'BUY',
          shares: 50,
          pricePerShare: 3.2,
          fee: 0,
          currency: 'SGD',
          note: '',
        },
      ],
      terminalValue: 550,
      endDate: '2026-01-01',
      startDate: '2025-01-01',
      startValue: 300,
      currency: 'SGD',
    });

    expect(flows).toEqual([
      { date: '2025-01-01', amount: -300 },
      { date: '2025-07-01', amount: -160 },
      { date: '2026-01-01', amount: 550 },
    ]);
  });
});
