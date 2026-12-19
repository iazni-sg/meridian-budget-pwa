import { describe, expect, it } from 'vitest';
import {
  buildCompactGoogleFinanceFormula,
  buildPriceHistoryRows,
  createDemoPriceHistory,
  mergePricePoints,
  parseCompactPriceSeries,
  parseManualPriceLogJson,
  serializeManualPriceLogJson,
} from '../priceHistory';
import {
  computeBenchmarkPerformance,
  lookupCloseOnOrBefore,
} from '../portfolioPerformance';

describe('priceHistory helpers', () => {
  it('merges points, de-duplicating by date and dropping invalid closes', () => {
    const merged = mergePricePoints(
      [{ date: '2026-01-02', close: 10 }],
      [
        { date: '2026-01-02', close: 11 },
        { date: '2026-01-01', close: 9 },
        { date: 'bad', close: 5 },
        { date: '2026-01-03', close: -1 },
      ],
    );
    expect(merged).toEqual([
      { date: '2026-01-01', close: 9 },
      { date: '2026-01-02', close: 11 },
    ]);
  });

  it('parses compact series and manual log JSON round-trip', () => {
    const pts = parseCompactPriceSeries('2026-01-01:10.5;2026-01-02:11');
    expect(pts).toEqual([
      { date: '2026-01-01', close: 10.5 },
      { date: '2026-01-02', close: 11 },
    ]);
    expect(parseCompactPriceSeries('#N/A')).toEqual([]);
    const json = serializeManualPriceLogJson(pts);
    expect(parseManualPriceLogJson(json)).toEqual(pts);
  });

  it('builds a single-call GOOGLEFINANCE LET/BYROW formula', () => {
    const f = buildCompactGoogleFinanceFormula('LON:CSPX', 90);
    expect(f).toContain('LET(');
    expect(f).toContain('BYROW(');
    expect(f.match(/GOOGLEFINANCE\(/g)).toHaveLength(1);
  });

  it('builds rows including benchmarks and FX series', () => {
    const rows = buildPriceHistoryRows(['NYSE:VOO']);
    const tickers = rows.map((r) => String(r[0]));
    expect(tickers).toContain('NYSE:VOO');
    expect(tickers).toContain('LON:CSPX');
    expect(tickers).toContain('CURRENCY:USDSGD');
    expect(rows.every((r) => r.length === 7)).toBe(true);
  });

  it('demo history has no VALU point before inception', () => {
    const h = createDemoPriceHistory([]);
    const valu = h['LON:VALU'];
    if (valu) {
      expect(valu.points.every((p) => p.date >= '2026-08-18')).toBe(true);
    }
  });
});

describe('benchmark performance', () => {
  const history = createDemoPriceHistory([]);

  it('looks up the close on or before a date', () => {
    const pts = [
      { date: '2026-01-01', close: 1 },
      { date: '2026-01-05', close: 2 },
    ];
    expect(lookupCloseOnOrBefore(pts, '2026-01-04')).toBe(1);
    expect(lookupCloseOnOrBefore(pts, '2026-01-05')).toBe(2);
  });

  it('marks VALU ineligible when the range starts before inception', () => {
    const r = computeBenchmarkPerformance({
      benchmarkId: 'LON:VALU',
      dates: ['2026-01-01', '2026-12-01'],
      priceHistory: history,
      currency: 'SGD',
    });
    expect(r.eligible).toBe(false);
  });

  it('includes CURRENCY:EURSGD and custom benchmarks in rows and computes custom benchmark performance', () => {
    const rows = buildPriceHistoryRows(['NYSE:VOO'], undefined, '2026-12-12', ['SGX:ES3']);
    const tickers = rows.map((r) => String(r[0]));
    expect(tickers).toContain('CURRENCY:EURSGD');
    expect(tickers).toContain('SGX:ES3');

    const custom = computeBenchmarkPerformance({
      benchmarkId: 'SGX:ES3',
      dates: ['2026-09-01', '2026-12-01'],
      priceHistory: history,
      currency: 'SGD',
    });
    expect(custom.eligible).toBe(true);
    expect(custom.shortLabel).toBe('ES3');
    expect(custom.points).toHaveLength(2);
  });
});
