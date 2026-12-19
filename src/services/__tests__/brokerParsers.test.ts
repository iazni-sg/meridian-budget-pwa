import { describe, expect, it } from 'vitest';
import {
  brokerTradeFingerprint,
  dedupeBrokerTrades,
  mapExchangeTicker,
  parseBrokerCsv,
} from '../brokerParsers';

const MOOMOO_CSV = [
  'Moomoo SG - Trade History (synthetic)',
  'Stock Code,Stock Name,Side,Order Time,Executed Price,Executed Quantity,Fee,Currency,Exchange',
  'NVDA,NVIDIA Corp,Buy,2026-12-01 10:30:00,175.50,10,1.20,USD,NASDAQ',
  '0700.HK,Tencent Holdings,Sell,2026-12-02,480.00,5,2.00,HKD,HKEX',
  'D05,DBS Group,Holdings,2026-12-03,44.10,0,0,SGD,SGX',
].join('\n');

describe('brokerParsers (Track F6, beta)', () => {
  it('parses Moomoo rows past a preamble, mapping exchanges and actions', () => {
    const result = parseBrokerCsv(MOOMOO_CSV, 'Moomoo');
    expect(result.source).toBe('Moomoo');
    expect(result.beta).toBe(true);
    expect(result.trades).toHaveLength(2);
    expect(result.trades[0]).toMatchObject({ action: 'BUY', symbol: 'NVDA', exchangeTicker: 'NASDAQ:NVDA', shares: 10, pricePerShare: 175.5, fee: 1.2, currency: 'USD', needsExchangeReview: false });
    expect(result.trades[1].exchangeTicker).toBe('HKG:0700');
    expect(result.skippedRows).toBe(1);
  });

  it('parses Syfe-style rows with DD/MM/YYYY dates', () => {
    const csv = [
      'Date,Type,Security,Quantity,Price,Fee,Currency',
      '03/12/2026,Buy,CSPX,2,520.00,0.50,USD',
    ].join('\n');
    const result = parseBrokerCsv(csv, 'Syfe', { tickerOverrides: { CSPX: 'LON:CSPX' } });
    expect(result.trades).toHaveLength(1);
    expect(result.trades[0].date).toBe('2026-12-03');
    expect(result.trades[0].exchangeTicker).toBe('LON:CSPX');
  });

  it('maps Endowus dividends and skips contributions as non-trades', () => {
    const csv = [
      'Date,Transaction Type,Fund,Amount,Currency',
      '2026-12-05,Dividend,Synth Global Equity Fund,25.40,SGD',
      '2026-12-06,Contribution,Synth Global Equity Fund,500.00,SGD',
    ].join('\n');
    const result = parseBrokerCsv(csv, 'Endowus');
    expect(result.trades).toHaveLength(1);
    expect(result.trades[0].action).toBe('DIVIDEND');
    expect(result.trades[0].amountNative).toBe(25.4);
    expect(result.trades[0].needsExchangeReview).toBe(true);
    expect(result.skippedRows).toBe(1);
  });

  it('maps exchange suffixes and falls back to review-needed symbols', () => {
    expect(mapExchangeTicker('AAPL', 'NASDAQ')).toEqual({ exchangeTicker: 'NASDAQ:AAPL', needsReview: false });
    expect(mapExchangeTicker('9988.HK', undefined)).toEqual({ exchangeTicker: 'HKG:9988', needsReview: false });
    expect(mapExchangeTicker('D05.SI', undefined).exchangeTicker).toBe('SGX:D05');
    expect(mapExchangeTicker('SYNTHFUND', undefined)).toEqual({ exchangeTicker: 'SYNTHFUND', needsReview: true });
    expect(mapExchangeTicker('CSPX', 'LSE')).toEqual({ exchangeTicker: 'LON:CSPX', needsReview: false });
  });

  it('produces stable fingerprints and dedupes re-uploaded rows', () => {
    const first = parseBrokerCsv(MOOMOO_CSV, 'Moomoo');
    const second = parseBrokerCsv(MOOMOO_CSV, 'Moomoo');
    expect(second.trades.map((t) => t.id)).toEqual(first.trades.map((t) => t.id));
    expect(brokerTradeFingerprint(first.trades[0])).toBe(first.trades[0].id);
    const deduped = dedupeBrokerTrades(second.trades, first.trades.map((t) => t.id));
    expect(deduped.trades).toEqual([]);
    expect(deduped.skippedDuplicates).toBe(2);
  });

  it('sanitizes formula-like names and skips invalid dates', () => {
    const csv = [
      'Date,Side,Symbol,Quantity,Price',
      '2026-02-31,Buy,=EVIL,1,10',
      '2026-12-01,Buy,VOO,1,600',
    ].join('\n');
    const result = parseBrokerCsv(csv, 'Syfe', { tickerOverrides: { VOO: 'NYSE:VOO' } });
    expect(result.trades).toHaveLength(1);
    expect(result.skippedRows).toBe(1);
    const evil = parseBrokerCsv(['Date,Side,Symbol,Name,Quantity,Price', '2026-12-01,Buy,VOO,=EVIL Corp,1,600'].join('\n'), 'Moomoo', { tickerOverrides: { VOO: 'NYSE:VOO' } });
    expect(evil.trades[0].note.startsWith("'=")).toBe(true);
  });

  it('returns an empty beta result for empty input', () => {
    const result = parseBrokerCsv('', 'Endowus');
    expect(result.trades).toEqual([]);
    expect(result.warnings.length).toBeGreaterThan(0);
  });
});
