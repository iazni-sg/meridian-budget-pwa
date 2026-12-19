import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { AccountItem, Transaction } from '../../types/finance';
import { SpendingPaceCard } from '../SpendingPaceCard';

describe('SpendingPaceCard', () => {
  const accounts: AccountItem[] = [
    {
      id: 'a1',
      name: 'DBS',
      kind: 'Cash',
      balanceSgd: 5000,
      institution: 'DBS',
      updatedAt: '2026-12-19',
    },
  ];

  it('renders finite SVG polylines and Age of Money pill for populated transactions', () => {
    const txns: Transaction[] = [
      { id: 'i1', date: '2026-11-01', type: 'Income', category: 'Salary', amountSgd: 4000, note: 'Pay' },
      { id: 'e1', date: '2026-12-05', type: 'Expense', category: 'Groceries', amountSgd: 450, note: 'NTUC' },
      { id: 'e2', date: '2026-12-12', type: 'Expense', category: 'Hawker & Dining', amountSgd: 250, note: 'Meals' },
    ];
    const { container } = render(
      <SpendingPaceCard
        yearMonth="2026-12"
        transactions={txns}
        accounts={accounts}
        monthlyBudgetLimitSgd={3100}
        referenceDate="2026-12-19"
      />,
    );

    expect(screen.getByText(/Age of Money:/i)).toBeTruthy();
    const svg = container.querySelector('#spending-pace-svg');
    expect(svg).toBeTruthy();
    const polylines = svg?.querySelectorAll('polyline') ?? [];
    expect(polylines.length).toBe(2);
    for (const poly of polylines) {
      const pts = poly.getAttribute('points') ?? '';
      expect(pts.length).toBeGreaterThan(0);
      expect(pts).not.toContain('NaN');
      expect(pts).not.toContain('Infinity');
    }
  });

  it('renders safe empty state with dash Age of Money when no income history exists', () => {
    const { container } = render(
      <SpendingPaceCard
        yearMonth="2026-12"
        transactions={[]}
        accounts={accounts}
        monthlyBudgetLimitSgd={2000}
        referenceDate="2026-12-19"
      />,
    );
    expect(container.querySelector('#age-of-money-pill')?.textContent).toContain('—');
    const svg = container.querySelector('#spending-pace-svg');
    expect(svg).toBeTruthy();
    expect(svg?.innerHTML).not.toContain('NaN');
  });
});
