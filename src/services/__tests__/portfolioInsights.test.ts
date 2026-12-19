import { describe, expect, it } from 'vitest';
import type { AccountItem, Holding, InvestmentTxn } from '../../types/finance';
import {
  computeAssetClassAllocation,
  computeCurrencyAllocation,
  computeRealizedGainSgd,
  computeTodayDrivers,
} from '../portfolioInsights';

const SAMPLE_HOLDINGS: Holding[] = [
  {
    exchangeTicker: 'SGX:ES3',
    name: 'SPDR STI ETF',
    currency: 'SGD',
    shares: 1000,
    avgCostNative: 3.2,
    livePriceNative: 3.6,
    dayChangeNative: 0.04,
    dayChangePct: 1.12,
    high52Native: 3.7,
    low52Native: 3.1,
    peRatio: null,
    marketCapDisplay: '',
    fxToSgd: 1,
    marketValueSgd: 3600,
    costBasisSgd: 3200,
    totalGainSgd: 400,
    totalGainPct: 12.5,
    dayChangeSgd: 40,
    dividendsNative: 120,
    dividendsSgd: 120,
    sparkline30d: [],
    fromLiveFormula: false,
  },
  {
    exchangeTicker: 'LON:VWRA',
    name: 'Vanguard FTSE All-World',
    currency: 'USD',
    shares: 100,
    avgCostNative: 110,
    livePriceNative: 120,
    dayChangeNative: -1.5,
    dayChangePct: -1.23,
    high52Native: 130,
    low52Native: 105,
    peRatio: null,
    marketCapDisplay: '',
    fxToSgd: 1.35,
    marketValueSgd: 16200,
    costBasisSgd: 14850,
    totalGainSgd: 1350,
    totalGainPct: 9.09,
    dayChangeSgd: -202.5,
    dividendsNative: 0,
    dividendsSgd: 0,
    sparkline30d: [],
    fromLiveFormula: false,
  },
];

const SAMPLE_ACCOUNTS: AccountItem[] = [
  {
    id: 'a1',
    name: 'DBS Multiplier',
    kind: 'Savings',
    balanceSgd: 10000,
    institution: 'DBS',
    updatedAt: '2026-12-19',
    currency: 'SGD',
  },
  {
    id: 'a2',
    name: 'USD Travel Cash',
    kind: 'Cash',
    balanceSgd: 2700,
    institution: 'Wise',
    updatedAt: '2026-12-19',
    currency: 'USD',
    nativeBalance: 2000,
  },
  {
    id: 'a3',
    name: 'CPF OA',
    kind: 'CPF_OA',
    balanceSgd: 25000,
    institution: 'CPF',
    updatedAt: '2026-12-19',
    currency: 'SGD',
  },
];

describe('portfolioInsights (Yahoo Finance style analytics)', () => {
  it('ranks holdings by absolute SGD day impact and computes exposure weight', () => {
    const drivers = computeTodayDrivers(SAMPLE_HOLDINGS);
    expect(drivers).toHaveLength(2);
    expect(drivers[0].exchangeTicker).toBe('LON:VWRA');
    expect(drivers[0].dayChangeSgd).toBeCloseTo(-202.5, 2);
    expect(drivers[0].weightPct).toBeCloseTo((16200 / 19800) * 100, 1);
    expect(drivers[1].exchangeTicker).toBe('SGX:ES3');
    expect(drivers[1].impactSharePct).toBeCloseTo((40 / 242.5) * 100, 1);
  });

  it('computes asset class allocation separating Equities/ETFs, Cash & Savings, and CPF & SRS', () => {
    const alloc = computeAssetClassAllocation(SAMPLE_HOLDINGS, SAMPLE_ACCOUNTS);
    const byKey = new Map(alloc.map((s) => [s.key, s]));
    expect(byKey.get('equities')?.valueSgd).toBe(19800);
    expect(byKey.get('cash')?.valueSgd).toBe(12700);
    expect(byKey.get('retirement')?.valueSgd).toBe(25000);
    const sumPct = alloc.reduce((acc, s) => acc + s.pct, 0);
    expect(sumPct).toBeCloseTo(100, 1);
  });

  it('computes currency allocation across holdings and cash accounts', () => {
    const fxAlloc = computeCurrencyAllocation(SAMPLE_HOLDINGS, SAMPLE_ACCOUNTS);
    const byCode = new Map(fxAlloc.map((s) => [s.currency, s]));
    expect(byCode.get('SGD')?.valueSgd).toBe(38600);
    expect(byCode.get('USD')?.valueSgd).toBe(18900);
  });

  it('computes realized gain/loss from BUY/SELL ledger using average cost basis', () => {
    const txns: InvestmentTxn[] = [
      {
        id: 't1',
        date: '2026-01-10',
        action: 'BUY',
        exchangeTicker: 'SGX:ES3',
        shares: 100,
        pricePerShare: 3.0,
        fee: 1,
        currency: 'SGD',
        note: '',
      },
      {
        id: 't2',
        date: '2026-06-15',
        action: 'SELL',
        exchangeTicker: 'SGX:ES3',
        shares: 40,
        pricePerShare: 3.5,
        fee: 1,
        currency: 'SGD',
        note: '',
      },
    ];
    // avg cost = (300 + 1) / 100 = 3.01; proceeds = 140 - 1 = 139; cost sold = 40 * 3.01 = 120.40
    expect(computeRealizedGainSgd(txns, { SGD: 1 })).toBeCloseTo(18.6, 2);
  });
});
