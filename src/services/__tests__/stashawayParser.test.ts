import { describe, expect, it } from 'vitest';
import { dedupeStashawayTrades, parseStashawayCsv } from '../stashawayParser';

const HEADER = 'Date,Type,Ticker,Name,Quantity,Price,Fee,Amount,Currency';

describe('parseStashawayCsv (beta, synthetic-first)', () => {
  it('parses deposit, buy, dividend and management-fee rows with beta warning', () => {
    const csv = [
      HEADER,
      '01/12/2026,Deposit,,,,-,,1000.00,SGD',
      '02/12/2026,Buy,CSPX,iShares Core S&P 500,10,512.30,1.50,5124.50,USD',
      '15/12/2026,Dividend,GLD,SPDR Gold Shares,,,0,18.40,USD',
      '31/12/2026,Management Fee,,,,,2.10,-2.10,SGD',
    ].join('\n');

    const result = parseStashawayCsv(csv);
    expect(result.source).toBe('StashAway');
    expect(result.beta).toBe(true);
    expect(result.warnings[0]).toContain('beta (synthetic-first');
    expect(result.skippedRows).toBe(0);
    expect(result.trades).toHaveLength(4);

    const [deposit, buy, dividend, fee] = result.trades;
    expect(deposit).toMatchObject({
      date: '2026-12-01',
      action: 'DEPOSIT',
      symbol: '',
      exchangeTicker: '',
      amountNative: 1000,
      currency: 'SGD',
      needsExchangeReview: false,
    });
    expect(buy).toMatchObject({
      date: '2026-12-02',
      action: 'BUY',
      symbol: 'CSPX',
      exchangeTicker: 'LON:CSPX',
      shares: 10,
      pricePerShare: 512.3,
      fee: 1.5,
      currency: 'USD',
      needsExchangeReview: false,
    });
    expect(dividend).toMatchObject({ action: 'DIVIDEND', exchangeTicker: 'NYSE:GLD', amountNative: 18.4 });
    expect(fee).toMatchObject({ action: 'FEE', fee: 2.1, amountNative: 2.1 });
    for (const trade of result.trades) expect(trade.id).toMatch(/^stashaway:[0-9a-f]{8}$/);
  });

  it('flags unknown tickers for exchange review and skips rows without a ticker on trade actions', () => {
    const csv = [
      HEADER,
      '03/12/2026,Buy,XYZQ,Mystery Fund,5,10.00,0,50.00,USD',
      '04/12/2026,Sell,,,,-,,50.00,USD',
      '32/13/2026,Buy,SPY,SPDR S&P 500,1,500.00,0,500.00,USD',
    ].join('\n');

    const result = parseStashawayCsv(csv);
    expect(result.trades).toHaveLength(1);
    expect(result.skippedRows).toBe(2);
    expect(result.trades[0]).toMatchObject({
      symbol: 'XYZQ',
      exchangeTicker: 'XYZQ',
      needsExchangeReview: true,
    });
    expect(result.warnings.join(' ')).toContain('no exchange mapping');
  });

  it('sanitizes formula-injection in the security name', () => {
    const csv = [
      HEADER,
      '05/12/2026,Buy,AGG,=CMD|evil fund,2,100.00,0,200.00,USD',
    ].join('\n');

    const result = parseStashawayCsv(csv);
    expect(result.trades[0].note).toBe("'=CMD|evil fund");
    expect(result.trades[0].exchangeTicker).toBe('NYSE:AGG');
  });

  it('dedupes identical trades within a batch and against existing fingerprints', () => {
    const csv = [
      HEADER,
      '02/12/2026,Buy,CSPX,iShares Core S&P 500,10,512.30,1.50,5124.50,USD',
      '02/12/2026,Buy,CSPX,iShares Core S&P 500,10,512.30,1.50,5124.50,USD',
      '06/12/2026,Withdrawal,,,,,-,250.00,SGD',
    ].join('\n');

    const result = parseStashawayCsv(csv);
    expect(result.trades).toHaveLength(3);
    expect(result.trades[1].id).toBe(result.trades[0].id);

    const deduped = dedupeStashawayTrades(result.trades, [result.trades[2].id]);
    expect(deduped.skippedDuplicates).toBe(2);
    expect(deduped.trades).toHaveLength(1);
    expect(deduped.trades[0].action).toBe('BUY');
  });

  it('returns beta empty results with warnings for empty input and missing headers', () => {
    const empty = parseStashawayCsv('');
    expect(empty).toMatchObject({ beta: true, trades: [], skippedRows: 0 });
    expect(empty.warnings.join(' ')).toContain('Empty input');

    const noHeader = parseStashawayCsv('a,b,c\n1,2,3');
    expect(noHeader.trades).toHaveLength(0);
    expect(noHeader.warnings.join(' ')).toContain('No header row');
  });

  it('preserves fractional ETF shares, sanitizes formula-leading tickers, matches standalone Fee, and skips zero cash rows', () => {
    const csv = [
      HEADER,
      '07/12/2026,Buy,CSPX,iShares Core S&P 500,0.0432,512.30,0.10,22.23,USD',
      '08/12/2026,Buy,=EVIL,Formula Ticker,1,10.00,0,10.00,USD',
      '09/12/2026,Fee,,,,,1.25,-1.25,SGD',
      '10/12/2026,Deposit,,,,0,0,0,SGD',
      '11/12/2026,Withdrawal,,,,,,0,SGD',
    ].join('\n');

    const result = parseStashawayCsv(csv);
    expect(result.skippedRows).toBe(2);
    expect(result.trades).toHaveLength(3);

    const [fracBuy, evilTicker, fee] = result.trades;
    expect(fracBuy.shares).toBe(0.0432);
    expect(evilTicker.symbol).toBe("'=EVIL");
    expect(evilTicker.exchangeTicker).toBe("'=EVIL");
    expect(evilTicker.needsExchangeReview).toBe(true);
    expect(fee).toMatchObject({ action: 'FEE', fee: 1.25, amountNative: 1.25 });
  });
});
