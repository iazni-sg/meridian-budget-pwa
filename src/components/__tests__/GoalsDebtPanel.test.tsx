import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { FinanceProvider } from '../../store/financeStore';
import { GoalsDebtPanel } from '../GoalsDebtPanel';

describe('GoalsDebtPanel', () => {
  it('renders Emergency Fund Runway, starter goals, debt simulator, and toggles Snowball/Avalanche', () => {
    localStorage.clear();
    render(
      <FinanceProvider>
        <GoalsDebtPanel />
      </FinanceProvider>,
    );

    expect(screen.getByText('Emergency Fund Runway')).toBeTruthy();
    expect(screen.getByText('Goals & Sinking Funds')).toBeTruthy();
    expect(screen.getByText('Debt Payoff Simulator')).toBeTruthy();
    expect(screen.getByText('Japan Autumn Trip')).toBeTruthy();
    expect(screen.getByText('Motorcycle Loan')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Snowball' }));
    expect(screen.getByRole('button', { name: 'Snowball' }).className).toContain('is-active');

    fireEvent.click(screen.getByRole('button', { name: 'Avalanche' }));
    expect(screen.getByRole('button', { name: 'Avalanche' }).className).toContain('is-active');
  });

  it('adds a goal and logs an Excluded drawdown transaction for a sinking fund', () => {
    localStorage.clear();
    render(
      <FinanceProvider>
        <GoalsDebtPanel />
      </FinanceProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Add Goal/i }));
    fireEvent.change(screen.getByLabelText('Goal Name'), {
      target: { value: 'New Laptop Fund' },
    });
    fireEvent.change(screen.getByLabelText('Target (SGD)'), {
      target: { value: '2400' },
    });
    fireEvent.change(screen.getByLabelText('Monthly Plan (SGD)'), {
      target: { value: '300' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save Goal' }));

    expect(screen.getByText('New Laptop Fund')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Spend' }));
    // Drawdown reduces Japan Autumn Trip from S$1,800.00 to S$1,700.00
    expect(screen.getByText(/S\$1,700\.00/)).toBeTruthy();
  });
});
