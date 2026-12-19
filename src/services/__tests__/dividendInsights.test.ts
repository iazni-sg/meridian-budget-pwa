import { describe, expect, it } from 'vitest';
import type { Holding, InvestmentTxn } from '../../types/finance';
import { computeDividendInsights } from '../dividendInsights';

describe('computeDividendInsights', () => {
  const holdings: Holding[] = [
    {
      exchangeTicker: 'SGX:D05',
      name: 'DBS Group Holdings',
      currency: 'SGD',
      shares: 200,
      avgCostNative: 35,
      livePriceNative: 42,
      dayChangeNative: 0,
      dayChangePct: 0,
      high52Native: 44,
      low52Native: 31,
      peRatio: null,
      marketCapDisplay: '—',
      fxToSgd: 1,
      marketValueSgd: 8400,
      costBasisSgd: 7000,
      totalGainSgd: 1400,
      totalGainPct: 20,
      dayChangeSgd: 0,
      dividendsNative: 216,
      dividendsSgd: 216,
      sparkline30d: [],
      fromLiveFormula: false,
    },
    {
      exchangeTicker: 'NYSE:VOO',
      name: 'Vanguard S&P 500 ETF',
      currency: 'USD',
      shares: 10,
      avgCostNative: 500,
      livePriceNative: 550,
      dayChangeNative: 0,
      dayChangePct: 0,
      high52Native: 560,
      low52Native: 450,
      peRatio: null,
      marketCapDisplay: '—',
      fxToSgd: 1.34,
      marketValueSgd: 7370,
      costBasisSgd: 6700,
      totalGainSgd: 670,
      totalGainPct: 10,
      dayChangeSgd: 0,
      dividendsNative: 50,
      dividendsSgd: 67,
      sparkline30d: [],
      fromLiveFormula: false,
    },
  ];

  const txns: InvestmentTxn[] = [
    {
      id: 'd1',
      date: '2026-08-25',
      action: 'DIVIDEND',
      exchangeTicker: 'SGX:D05',
      shares: 1,
      pricePerShare: 216,
      fee: 0,
      currency: 'SGD',
      note: 'DBS dividend',
    },
    {
      id: 'd2',
      date: '2026-10-02',
      action: 'DIVIDEND',
      exchangeTicker: 'NYSE:VOO',
      shares: 1,
      pricePerShare: 50,
      fee: 5,
      currency: 'USD',
      note: 'VOO net after WHT',
    },
    {
      id: 'd3',
      date: '2025-11-10',
      action: 'DIVIDEND',
      exchangeTicker: 'SGX:D05',
      shares: 1,
      pricePerShare: 100,
      fee: 0,
      currency: 'SGD',
      note: 'Prior year DBS dividend',
    },
    {
      id: 'b1',
      date: '2026-01-10',
      action: 'BUY',
      exchangeTicker: 'SGX:D05',
      shares: 200,
      pricePerShare: 35,
      fee: 0,
      currency: 'SGD',
      note: 'Not a dividend',
    },
  ];

  it('builds a 12-month heatmap, net-of-fee SGD totals, and per-holding Yield-on-Cost', () => {
    const res = computeDividendInsights({
      investmentTxns: txns,
      holdings,
      year: 2026,
      asOfDate: '2026-12-12',
    });

    expect(res.selectedYear).toBe(2026);
    expect(res.availableYears).toEqual([2026, 2025]);
    expect(res.months).toHaveLength(12);

    const aug = res.months[7];
    const oct = res.months[9];
    expect(aug.shortLabel).toBe('Aug');
    expect(aug.amountSgd).toBeCloseTo(216, 2);
    expect(aug.intensity).toBe(4);
    expect(oct.shortLabel).toBe('Oct');
    // (50 - 5) * 1.34 = 60.30
    expect(oct.amountSgd).toBeCloseTo(60.3, 2);
    expect(res.annualTotalSgd).toBeCloseTo(276.3, 2);
    expect(res.monthlyAvgSgd).toBeCloseTo(276.3 / 12, 2);
    // TTM from 2025-12-12 to 2026-12-12 excludes 2025-11-10
    expect(res.ttmTotalSgd).toBeCloseTo(276.3, 2);

    const dbsRow = res.byHolding.find((r) => r.exchangeTicker === 'SGX:D05');
    expect(dbsRow).toBeDefined();
    expect(dbsRow!.yieldOnCostPct).toBeCloseTo((216 / 7000) * 100, 2);
    expect(dbsRow!.currentYieldPct).toBeCloseTo((216 / 8400) * 100, 2);
  });

  it('handles empty dividend ledgers cleanly with zero intensities', () => {
    const res = computeDividendInsights({
      investmentTxns: [],
      holdings: [],
      asOfDate: '2026-12-12',
    });
    expect(res.selectedYear).toBe(2026);
    expect(res.annualTotalSgd).toBe(0);
    expect(res.ttmTotalSgd).toBe(0);
    expect(res.months.every((m) => m.amountSgd === 0 && m.intensity === 0)).toBe(true);
    expect(res.byHolding).toEqual([]);
  });
});
