import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Holding, InvestmentTxn } from '../../types/finance';
import { DividendCalendarCard } from '../DividendCalendarCard';

describe('DividendCalendarCard', () => {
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
      note: 'DBS interim',
    },
  ];

  it('renders 12-month heatmap, annual total, YoC row, and toggles month payout details', () => {
    render(
      <DividendCalendarCard
        investmentTxns={txns}
        holdings={holdings}
        asOfDate="2026-12-12"
      />,
    );
    expect(screen.getAllByText('S$216.00').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/YoC 3\.09%/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Aug/i }));
    expect(screen.getByText(/Aug 2026 Payouts/i)).toBeInTheDocument();
    expect(screen.getByText(/DBS interim/i)).toBeInTheDocument();
  });
});
