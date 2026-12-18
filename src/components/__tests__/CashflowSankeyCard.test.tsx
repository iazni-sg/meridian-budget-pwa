import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { MonthlySummary } from '../../types/finance';
import { CashflowSankeyCard } from '../CashflowSankeyCard';

function summary(over: Partial<MonthlySummary>): MonthlySummary {
  return {
    yearMonth: '2026-12',
    totalIncomeSgd: 6500,
    totalExpensesSgd: 4095,
    totalSavingsSgd: 975,
    netCashflowSgd: 1430,
    buckets: [
      { bucket: 'Needs', targetPct: 50, actualPctOfIncome: 41, budgetedSgd: 3250, actualSgd: 2665, remainingSgd: 585, status: 'ok' },
      { bucket: 'Wants', targetPct: 30, actualPctOfIncome: 22, budgetedSgd: 1950, actualSgd: 1430, remainingSgd: 520, status: 'ok' },
      { bucket: 'Savings', targetPct: 20, actualPctOfIncome: 15, budgetedSgd: 1300, actualSgd: 975, remainingSgd: 325, status: 'ok' },
    ],
    categories: [],
    ...over,
  } as unknown as MonthlySummary;
}

describe('CashflowSankeyCard', () => {
  it('renders an empty-state message for a zero-income month', () => {
    render(<CashflowSankeyCard monthlySummary={summary({ totalIncomeSgd: 0, buckets: [] })} />);

    expect(screen.getByText(/No income recorded for this month/i)).toBeInTheDocument();
    expect(document.querySelector('#card-overview-sankey')).toBeInTheDocument();
  });

  it('renders one band path per bucket and shows remaining', () => {
    render(<CashflowSankeyCard monthlySummary={summary({})} />);

    expect(document.querySelectorAll('[data-sankey-band]')).toHaveLength(3);
    expect(document.querySelector('#sankey-focus-readout')?.textContent).toContain('S$1,430.00');
  });

  it('marks overspend remaining distinctly', () => {
    render(
      <CashflowSankeyCard
        monthlySummary={summary({
          totalIncomeSgd: 1000,
          buckets: [
            { bucket: 'Needs', targetPct: 50, actualPctOfIncome: 120, budgetedSgd: 500, actualSgd: 1200, remainingSgd: -700, status: 'over' },
          ] as MonthlySummary['buckets'],
        })}
      />,
    );

    expect(document.querySelector('[data-sankey-overspend="true"]')).toBeInTheDocument();
  });
});
