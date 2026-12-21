import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { FinanceProvider, useFinance } from '../../store/financeStore';
import type { Holding, InvestmentTxn } from '../../types/finance';
import { AccountsInvestTab } from '../AccountsInvestTab';
import { BudgetsGoalsTab } from '../BudgetsGoalsTab';
import { TickerDetailModal } from '../TickerDetailModal';

function RemapHarness() {
  const { data, snapshots, addTransaction } = useFinance();
  return (
    <div>
      <button
        type="button"
        onClick={() => {
          addTransaction({
            date: '2026-12-05',
            type: 'Expense',
            category: 'MRT & Transport',
            amountSgd: 18.5,
            note: 'Shell Fuel',
            entryStatus: 'Cleared',
          });
          addTransaction({
            date: '2026-12-06',
            type: 'Expense',
            category: 'Hawker & Dining',
            amountSgd: 9.2,
            note: 'Kopitiam',
            entryStatus: 'Cleared',
          });
        }}
      >
        Seed Legacy Txns
      </button>
      <div data-testid="budget-cats">
        {data.budgets.map((b) => b.category).join('|')}
      </div>
      <div data-testid="txn-cats">
        {data.transactions.map((t) => `${t.note}:${t.category}`).join('|')}
      </div>
      <div data-testid="snap-labels">
        {snapshots.map((s) => s.label).join('|')}
      </div>
      <BudgetsGoalsTab />
    </div>
  );
}

const sampleHolding: Holding = {
  exchangeTicker: 'LON:CSPX',
  name: 'iShares Core S&P 500 UCITS ETF',
  currency: 'USD',
  shares: 10,
  avgCostNative: 500,
  livePriceNative: 550,
  dayChangeNative: 2,
  dayChangePct: 0.36,
  high52Native: 560,
  low52Native: 470,
  peRatio: null,
  marketCapDisplay: '—',
  fxToSgd: 1.32,
  marketValueSgd: 7260,
  costBasisSgd: 6600,
  totalGainSgd: 660,
  totalGainPct: 10,
  dayChangeSgd: 26.4,
  dividendsNative: 0,
  dividendsSgd: 0,
  sparkline30d: [],
  fromLiveFormula: false,
};

describe('Categories remapper & XIRR UI wiring', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('remaps legacy categories to Standard 15 preset and records a Pre-Category Remap snapshot', async () => {
    render(
      <FinanceProvider>
        <RemapHarness />
      </FinanceProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Seed Legacy Txns' }));

    const openBtn = await screen.findByRole('button', { name: /Clean \/ Map/i });
    fireEvent.click(openBtn);

    expect(await screen.findByRole('dialog')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Standard 15 Categories' }));
    const applyBtn = screen.getByRole('button', { name: /Apply \(/i });
    fireEvent.click(applyBtn);

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    await waitFor(() => {
      expect(screen.getByTestId('txn-cats').textContent).toContain('Shell Fuel:Transport');
      expect(screen.getByTestId('txn-cats').textContent).toContain('Kopitiam:Dining');
    });

    expect(screen.getByTestId('budget-cats').textContent).toContain('Transport');
    expect(screen.getByTestId('budget-cats').textContent).toContain('Dining');
    expect(screen.getByTestId('budget-cats').textContent).not.toContain('MRT & Transport');
    expect(screen.getByTestId('budget-cats').textContent).not.toContain('Hawker & Dining');
    expect(screen.getByTestId('snap-labels').textContent).toContain('Pre-Category Remap');
  });

  it('renders portfolio XIRR KPI in AccountsInvestTab', async () => {
    const { container } = render(
      <FinanceProvider>
        <AccountsInvestTab />
      </FinanceProvider>,
    );

    await waitFor(() => {
      const el = container.querySelector('#kpi-portfolio-xirr');
      expect(el).not.toBeNull();
      expect(el?.textContent).toMatch(/(% p\.a\.|— \(<90d\)|—)/);
    });
  });

  it('renders per-holding XIRR as % p.a. when >= 90d and — (<90d) when < 90d', () => {
    const longTxns: InvestmentTxn[] = [
      {
        id: 'l1',
        date: '2025-01-01',
        action: 'BUY',
        exchangeTicker: 'LON:CSPX',
        shares: 10,
        pricePerShare: 500,
        fee: 0,
        currency: 'USD',
        note: '',
      },
    ];

    const { container, rerender } = render(
      <TickerDetailModal
        holding={sampleHolding}
        transactions={longTxns}
        priceHistory={{
          'LON:CSPX': {
            exchangeTicker: 'LON:CSPX',
            currency: 'USD',
            points: [
              { date: '2025-01-01', close: 500 },
              { date: '2026-01-01', close: 550 },
            ],
          },
        }}
        onClose={() => {}}
        onQuickLogTrade={() => {}}
      />,
    );

    const longEl = container.querySelector('#ticker-detail-xirr');
    expect(longEl?.textContent).toMatch(/[+-]\d+\.\d+% p\.a\./);

    const shortTxns: InvestmentTxn[] = [
      {
        id: 's1',
        date: '2026-11-15',
        action: 'BUY',
        exchangeTicker: 'LON:CSPX',
        shares: 10,
        pricePerShare: 500,
        fee: 0,
        currency: 'USD',
        note: '',
      },
    ];

    rerender(
      <TickerDetailModal
        holding={sampleHolding}
        transactions={shortTxns}
        priceHistory={{
          'LON:CSPX': {
            exchangeTicker: 'LON:CSPX',
            currency: 'USD',
            points: [
              { date: '2026-11-15', close: 500 },
              { date: '2026-12-10', close: 550 },
            ],
          },
        }}
        onClose={() => {}}
        onQuickLogTrade={() => {}}
      />,
    );

    const shortEl = container.querySelector('#ticker-detail-xirr');
    expect(shortEl?.textContent).toBe('— (<90d)');
  });
});
