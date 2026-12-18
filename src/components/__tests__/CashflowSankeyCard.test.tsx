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

describe('CashflowSankeyCard magnitude encoding', () => {
  it('shows the actual SGD spent per bucket, not just the target percentage', () => {
    render(<CashflowSankeyCard monthlySummary={summary({})} />);

    const card = document.querySelector('#card-overview-sankey') as HTMLElement;
    // Fixture actuals: Needs 2665, Wants 1430, Savings 975
    expect(card.textContent).toContain('S$2,665.00');
    expect(card.textContent).toContain('S$1,430.00');
    expect(card.textContent).toContain('S$975.00');
  });

  it('scales ribbon thickness to actual spend so a bigger bucket draws thicker', () => {
    render(<CashflowSankeyCard monthlySummary={summary({})} />);

    const heightOf = (bucket: string) =>
      Number(
        document
          .querySelector(`[data-sankey-band="${bucket}"]`)
          ?.getAttribute('data-band-height'),
      );

    // Needs (2665) must be visibly thicker than Savings (975).
    expect(heightOf('Needs')).toBeGreaterThan(heightOf('Savings'));
    expect(heightOf('Needs')).toBeCloseTo(heightOf('Wants') * (2665 / 1430), 0);
  });

  it('blurs every Sankey amount with Stealth Mode', () => {
    render(<CashflowSankeyCard monthlySummary={summary({})} />);

    const amounts = document.querySelectorAll('.sankey-label-amount');
    expect(amounts).toHaveLength(4);
    expect(document.querySelectorAll('.sankey-label-amount.stealth-value')).toHaveLength(4);
  });

  it('connects each bucket ribbon from the Total node to its right-hand node', () => {
    render(<CashflowSankeyCard monthlySummary={summary({})} />);

    const ribbons = document.querySelectorAll('[data-sankey-band]');
    expect(ribbons).toHaveLength(3);
    ribbons.forEach((ribbon) => {
      const d = ribbon.getAttribute('d') ?? '';
      expect(d.startsWith('M 314 ')).toBe(true);
      expect(d).toContain('476 ');
    });
  });
});
