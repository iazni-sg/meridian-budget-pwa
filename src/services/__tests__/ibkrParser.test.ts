import { describe, expect, it } from 'vitest';
import {
  buildIbkrImportPlan,
  detectStatementPeriod,
  mapIbkrSymbolToGoogleFinance,
  parseCsvRows,
  parseIbkrActivityCsv,
} from '../ibkrParser';
import type { InvestmentTxn } from '../../types/finance';

const SYNTHETIC_YTD_CSV = `\uFEFFStatement,Header,Field Name,Field Value
Statement,Data,BrokerName,Interactive Brokers
Statement,Data,Title,Activity Statement
Statement,Data,Period,"January 1, 2026 - December 10, 2026"
Account Information,Header,Field Name,Field Value
Account Information,Data,Name,Synthetic Tester
Account Information,Data,Account,U0000000
Open Positions,Header,DataDiscriminator,Asset Category,Currency,Symbol,Quantity,Mult,Cost Price,Cost Basis,Close Price,Value,Unrealized P/L,Code
Open Positions,Data,Summary,Stocks,USD,CSPX,10,1,600,6000,750,7500,1500,
Open Positions,Data,Summary,Stocks,GBP,IART,5,1,25,125,30,150,25,
Open Positions,Data,Summary,Stocks,HKD,700,100,1,380,38000,410,41000,3000,
Open Positions,Total,,Stocks,USD,,10,,600,6000,750,7500,1500,
Trades,Header,DataDiscriminator,Asset Category,Currency,Symbol,Date/Time,Quantity,T. Price,C. Price,Proceeds,Comm/Fee,Basis,Realized P/L,MTM P/L,Code
Trades,Data,Order,Forex,SGD,USD.SGD,"2026-02-01, 09:00:00",1000,1.34,0,-1340,-2,0,0,0,
Trades,Data,Order,Stocks,USD,CSPX,"2026-03-04, 11:27:41",10,600,605,-6000,-1.7,6001.7,0,50,O
Trades,Data,Order,Stocks,USD,AAPL,"2026-06-10, 14:00:00",-4,220,218,880,-1.0,-800,79,-8,C
Dividends,Header,Currency,Date,Description,Amount
Dividends,Data,USD,2026-05-15,AAPL(US0378331005) Cash Dividend USD 0.25 per Share,25.50
Dividends,Data,CNH,2026-08-20,700(KYG875721634) Cash Dividend CNH 0.50 per Share,50.00
Dividends,Data,Total,,,75.50
Financial Instrument Information,Header,Asset Category,Symbol,Description,Conid,Security ID,Underlying,Listing Exch,Multiplier,Type,Code
Financial Instrument Information,Data,Stocks,CSPX,ISHARES CORE S&P 500 UCITS,111,IE00B5BMR087,,LSEETF,1,ETF,
Financial Instrument Information,Data,Stocks,IART,SYNTHETIC UK ETF,222,IE0000000002,,LSEETF,1,ETF,
Financial Instrument Information,Data,Stocks,700,TENCENT HOLDINGS LTD,333,KYG875721634,,SEHK,1,COMMON,
Financial Instrument Information,Data,Stocks,AAPL,=SUM(1+1) APPLE INC,444,US0378331005,,NASDAQ,1,COMMON,
`;

describe('ibkrParser', () => {
  it('parses RFC 4180 CSV rows with BOM and quoted commas cleanly', () => {
    const rows = parseCsvRows('\uFEFFTrades,Data,Order,"2026-03-04, 11:27:41","Quote ""Test"""\r\n');
    expect(rows).toEqual([
      ['Trades', 'Data', 'Order', '2026-03-04, 11:27:41', 'Quote "Test"'],
    ]);
  });

  it('classifies YTD, Daily, Monthly, and Annual statement periods accurately', () => {
    expect(detectStatementPeriod('January 1, 2026 - December 10, 2026').statementKind).toBe('ytd');
    expect(detectStatementPeriod('December 10, 2026').statementKind).toBe('daily');
    expect(detectStatementPeriod('November 1, 2026 - November 30, 2026').statementKind).toBe('monthly');
    expect(detectStatementPeriod('January 1, 2025 - December 31, 2025').statementKind).toBe('annual');
  });

  it('maps IBKR exchanges to GOOGLEFINANCE format including LSEETF->LON and SEHK->HKG zero-padding', () => {
    expect(mapIbkrSymbolToGoogleFinance('CSPX', 'LSEETF', 'USD')).toEqual({
      exchangeTicker: 'LON:CSPX',
      needsExchangeReview: false,
    });
    expect(mapIbkrSymbolToGoogleFinance('700', 'SEHK', 'HKD')).toEqual({
      exchangeTicker: 'HKG:0700',
      needsExchangeReview: false,
    });
    expect(mapIbkrSymbolToGoogleFinance('DRAM', 'BATS', 'USD')).toEqual({
      exchangeTicker: 'BATS:DRAM',
      needsExchangeReview: false,
    });
  });

  it('parses Open Positions, Trades, and Dividends while skipping Forex and excluding PII', () => {
    const parsed = parseIbkrActivityCsv(SYNTHETIC_YTD_CSV);
    expect(parsed.statementKind).toBe('ytd');
    expect(parsed.endDate).toBe('2026-12-10');
    expect(parsed.skippedForexCount).toBe(1);
    expect(parsed.positions).toHaveLength(3);
    expect(parsed.positions.map((p) => p.exchangeTicker)).toEqual([
      'LON:CSPX',
      'LON:IART',
      'HKG:0700',
    ]);
    expect(parsed.trades).toHaveLength(2);
    expect(parsed.trades[0]).toMatchObject({
      action: 'BUY',
      exchangeTicker: 'LON:CSPX',
      shares: 10,
      fee: 1.7,
    });
    expect(parsed.trades[1]).toMatchObject({
      action: 'SELL',
      exchangeTicker: 'NASDAQ:AAPL',
      shares: 4,
      fee: 1.0,
    });
    expect(parsed.dividends).toHaveLength(2);
    expect(parsed.dividends[1]).toMatchObject({
      exchangeTicker: 'HKG:0700',
      currency: 'CNH',
      amount: 50,
    });
    const serialized = JSON.stringify(parsed);
    expect(serialized).not.toContain('U0000000');
    expect(serialized).not.toContain('Synthetic Tester');
  });

  it('builds holdings snapshot plan keeping non-IBKR manual SGX positions, deduplicating dividends, and neutralizing formula cells', () => {
    const parsed = parseIbkrActivityCsv(SYNTHETIC_YTD_CSV);
    const manualSgx: InvestmentTxn = {
      id: 'manual-sgx-1',
      date: '2026-01-10',
      action: 'BUY',
      exchangeTicker: 'SGX:D05',
      shares: 100,
      pricePerShare: 40,
      fee: 10,
      currency: 'SGD',
      note: 'CDP direct buy',
    };
    const existingDupDiv: InvestmentTxn = {
      id: 'div-dup-1',
      date: '2026-05-15',
      action: 'DIVIDEND',
      exchangeTicker: 'NASDAQ:AAPL',
      shares: 0,
      pricePerShare: 25.5,
      fee: 0,
      currency: 'USD',
      note: '[IBKR] Cash Dividend',
    };

    const plan = buildIbkrImportPlan([manualSgx, existingDupDiv], [], {
      parsed,
      mode: 'holdings_snapshot',
      replaceScope: 'replace_ibkr_only',
      includeDividends: true,
      tickerOverrides: { IART: 'LON:IART' },
    });

    expect(plan.holdingsUpdated).toBe(3);
    expect(plan.dividendsAdded).toBe(1);
    expect(plan.skippedDuplicates).toBe(1);
    expect(plan.nextInvestmentTxns.some((t) => t.id === 'manual-sgx-1')).toBe(true);

    // Trades ledger mode preserves formula-sanitized names
    const tradesPlan = buildIbkrImportPlan([], [], {
      parsed,
      mode: 'trades_ledger',
      replaceScope: 'replace_ibkr_only',
      includeDividends: false,
    });
    const aaplTrade = tradesPlan.nextInvestmentTxns.find(
      (t) => t.exchangeTicker === 'NASDAQ:AAPL',
    );
    expect(aaplTrade?.note.startsWith('[IBKR]')).toBe(true);
  });

  it('rejects non-IBKR CSV files with a helpful error', () => {
    expect(() => parseIbkrActivityCsv('Col1,Col2\nFoo,Bar\n')).toThrow(
      /Interactive Brokers Activity Statement/,
    );
  });

  it('parses custom-date Transaction History CSVs, excludes PII withdrawals/accounts, recovers native fees, and reuses known tickers', () => {
    const SYNTHETIC_TX_HISTORY = `\uFEFFStatement,Header,Field Name,Field Value
Statement,Data,Title,Transaction History
Statement,Data,Period,"June 22, 2021 - December 11, 2026"
Summary,Header,Field Name,Field Value
Summary,Data,Base Currency,SGD
Transaction History,Header,Date,Account,Description,Transaction Type,Symbol,Quantity,Price,Price Currency,Gross Amount ,Commission,Net Amount
Transaction History,Data,2026-11-05,U0000000,Net Amount in Base from Forex Trade: USD.SGD,Forex Trade Component,USD.SGD,100,1.34,SGD,134.00,0,134.00
Transaction History,Data,2026-10-30,U0000000,Disbursement Initiated by Jane Example,Withdrawal,-,-,-,-,-1000,0,-1000
Transaction History,Data,2026-11-20,U0000000,SYNTHETIC SP500 ETF,Buy,CSPX,10,600,USD,-8040.00,-2.68,-8042.68
Transaction History,Data,2026-12-03,U0000000,APPLE INC,Sell,AAPL,-2,200,USD,536.00,-1.34,534.66
Transaction History,Data,2026-10-29,U0000000,AAPL Cash Dividend USD 0.25 per Share,Dividend,AAPL,-,-,-,33.50,0,33.50
Transaction History,Data,2026-10-29,U0000000,AAPL US Tax,Foreign Tax Withholding,AAPL,-,-,-,-10.05,0,-10.05
Transaction History,Data,2024-05-10,U0000000,TRACKER FUND,Dividend,2823,-,-,-,18.20,0,18.20
`;

    const parsed = parseIbkrActivityCsv(SYNTHETIC_TX_HISTORY, {
      CSPX: 'LON:CSPX',
    });

    expect(parsed.statementKind).toBe('transaction_history');
    expect(parsed.baseCurrency).toBe('SGD');
    expect(parsed.positions).toHaveLength(0);
    expect(parsed.skippedForexCount).toBe(1);
    expect(parsed.skippedUnsupportedCount).toBe(2);

    expect(parsed.trades).toHaveLength(2);
    expect(parsed.trades[0]).toMatchObject({
      action: 'BUY',
      exchangeTicker: 'LON:CSPX',
      needsExchangeReview: false,
      shares: 10,
      pricePerShare: 600,
      fee: 2,
      currency: 'USD',
    });
    expect(parsed.trades[1]).toMatchObject({
      action: 'SELL',
      exchangeTicker: 'NASDAQ:AAPL',
      needsExchangeReview: false,
      shares: 2,
      pricePerShare: 200,
      fee: 1,
      currency: 'USD',
    });

    expect(parsed.dividends).toHaveLength(2);
    expect(parsed.dividends[0]).toMatchObject({
      exchangeTicker: 'NASDAQ:AAPL',
      amount: 33.5,
      currency: 'SGD',
    });
    expect(parsed.dividends[1]).toMatchObject({
      exchangeTicker: 'HKG:2823',
      amount: 18.2,
      currency: 'SGD',
    });

    const serialized = JSON.stringify(parsed);
    expect(serialized).not.toContain('U0000000');
    expect(serialized).not.toContain('Jane Example');
  });

  it('allows dividends-only backfill from Transaction History without altering existing holdings', () => {
    const parsed = parseIbkrActivityCsv(SYNTHETIC_YTD_CSV);
    const existingHolding = {
      exchangeTicker: 'LON:CSPX',
      name: 'ISHARES CORE S&P 500',
      currency: 'USD' as const,
      shares: 10,
      avgCostNative: 600,
      livePriceNative: 750,
      dayChangeNative: 0,
      dayChangePct: 0,
      high52Native: 750,
      low52Native: 550,
      peRatio: null,
      marketCapDisplay: '—',
      fxToSgd: 1.34,
      marketValueSgd: 10050,
      costBasisSgd: 8040,
      totalGainSgd: 2010,
      totalGainPct: 25,
      dayChangeSgd: 0,
      dividendsNative: 0,
      dividendsSgd: 0,
      sparkline30d: [],
      fromLiveFormula: false,
    };

    const plan = buildIbkrImportPlan([], [existingHolding], {
      parsed,
      mode: 'trades_ledger',
      replaceScope: 'replace_ibkr_only',
      includeTrades: false,
      includeDividends: true,
    });

    expect(plan.holdingsUpdated).toBe(0);
    expect(plan.dividendsAdded).toBe(2);
    expect(plan.nextInvestmentTxns.every((t) => t.action === 'DIVIDEND')).toBe(true);
    expect(plan.nextHoldingsMeta).toHaveLength(1);
    expect(plan.nextHoldingsMeta[0].shares).toBe(10);
  });
});
