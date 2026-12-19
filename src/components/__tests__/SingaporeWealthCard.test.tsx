import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { AccountItem } from '../../types/finance';
import { SingaporeWealthCard } from '../SingaporeWealthCard';

describe('SingaporeWealthCard', () => {
  const accounts: AccountItem[] = [
    { id: 'cpf-oa', name: 'CPF OA', kind: 'CPF_OA', balanceSgd: 42000, institution: 'CPF Board', updatedAt: '2026-12-11' },
    { id: 'cpf-sa', name: 'CPF SA', kind: 'CPF_SA', balanceSgd: 18500, institution: 'CPF Board', updatedAt: '2026-12-11' },
    { id: 'cpf-ma', name: 'CPF MA', kind: 'CPF_MA', balanceSgd: 14200, institution: 'CPF Board', updatedAt: '2026-12-11' },
    { id: 'srs', name: 'DBS SRS', kind: 'SRS', balanceSgd: 12000, institution: 'DBS Bank', updatedAt: '2026-12-11' },
  ];

  it('renders CPF OA/SA/MA & SRS balances and updates monthly CPF estimate on salary change', () => {
    render(<SingaporeWealthCard accounts={accounts} />);
    expect(screen.getByText('S$86,700.00')).toBeInTheDocument();
    expect(screen.getByText('S$42,000.00')).toBeInTheDocument();
    expect(screen.getByText('S$12,000.00')).toBeInTheDocument();

    const salaryInput = screen.getByLabelText(/Gross Monthly Wage/i);
    fireEvent.change(salaryInput, { target: { value: '10000' } });
    // Capped at S$8,000 -> total 37% = S$2,960
    expect(screen.getByText('S$2,960.00')).toBeInTheDocument();
  });

  it('recalculates SRS headroom and estimated tax saved when toggling residency', () => {
    render(<SingaporeWealthCard accounts={accounts} />);
    expect(screen.getByText('S$11,300.00')).toBeInTheDocument(); // 15300 - 4000
    fireEvent.change(screen.getByLabelText(/Residency/i), {
      target: { value: 'foreigner' },
    });
    expect(screen.getByText('S$31,700.00')).toBeInTheDocument(); // 35700 - 4000
  });
});
