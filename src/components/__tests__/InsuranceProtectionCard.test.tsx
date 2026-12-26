import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { InsurancePolicy } from '../../services/insurancePolicies';
import { computeNetWorth } from '../../utils/calculations';
import { InsuranceProtectionCard } from '../InsuranceProtectionCard';

function makePolicy(overrides: Partial<InsurancePolicy>): InsurancePolicy {
  return {
    id: 'pol-1',
    insurer: 'Synthetic Insurer',
    policyName: 'Sample Term Cover',
    policyType: 'Term Life',
    status: 'Active',
    premiumAmountSgd: 1200,
    premiumFrequency: 'Annual',
    nextRenewalDate: '2027-01-15',
    sumAssuredSgd: 500000,
    cashSurrenderValueSgd: 0,
    isIlp: false,
    ...overrides,
  };
}

describe('InsuranceProtectionCard', () => {
  it('renders collapsed summary cleanly with empty policy list', () => {
    render(
      <InsuranceProtectionCard
        policies={[]}
        onSavePolicies={vi.fn()}
        asOfDate="2026-12-25"
      />,
    );

    expect(screen.getByText(/Insurance & Protection/i)).toBeTruthy();
    expect(screen.getByText(/separate from liquid net worth/i)).toBeTruthy();
    expect(document.getElementById('btn-toggle-insurance-card')?.getAttribute('aria-expanded')).toBe(
      'false',
    );
  });

  it('renders collapsed metrics and expands to show reminders and policy rows', () => {
    const policies: InsurancePolicy[] = [
      makePolicy({
        id: 'pol-a',
        policyName: 'Core Term Life',
        policyType: 'Term Life',
        status: 'Active',
        premiumAmountSgd: 1200,
        premiumFrequency: 'Annual',
        nextRenewalDate: '2027-01-10', // 16 days
        sumAssuredSgd: 500000,
      }),
      makePolicy({
        id: 'pol-b',
        policyName: 'Legacy Whole Life',
        policyType: 'Whole Life',
        status: 'Paid-Up',
        premiumAmountSgd: 0,
        premiumFrequency: 'Annual',
        nextRenewalDate: '2027-09-01',
        sumAssuredSgd: 100000,
        cashSurrenderValueSgd: 25000,
      }),
      makePolicy({
        id: 'pol-c',
        policyName: 'Expired Rider',
        policyType: 'Accident',
        status: 'Lapsed',
        premiumAmountSgd: 300,
        premiumFrequency: 'Annual',
        nextRenewalDate: '2027-01-05',
        sumAssuredSgd: 200000,
      }),
    ];

    render(
      <InsuranceProtectionCard
        policies={policies}
        onSavePolicies={vi.fn()}
        asOfDate="2026-12-25"
      />,
    );

    // Total in-force sum assured = 500k + 100k = 600k (Lapsed excluded)
    expect(screen.getByText('S$600,000.00')).toBeTruthy();
    // Non-liquid CSV = 25k
    expect(screen.getByText('S$25,000.00')).toBeTruthy();

    const toggle = document.getElementById('btn-toggle-insurance-card')!;
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');

    expect(screen.getAllByText(/Core Term Life/i)).toHaveLength(2);
    expect(screen.getByText(/Legacy Whole Life/i)).toBeTruthy();
    expect(screen.getByText(/Expired Rider/i)).toBeTruthy();
    expect(screen.getByText(/renews in 16d/i)).toBeTruthy();
  });

  it('redacts 7+ digit policy numbers on add and supports deleting a policy', () => {
    const onSave = vi.fn();
    render(
      <InsuranceProtectionCard
        policies={[makePolicy({ id: 'pol-existing', policyName: 'Keep Me' })]}
        onSavePolicies={onSave}
        asOfDate="2026-12-25"
      />,
    );

    fireEvent.click(document.getElementById('btn-toggle-insurance-card')!);
    fireEvent.click(document.getElementById('btn-add-insurance-policy')!);

    fireEvent.change(document.getElementById('input-pol-insurer')!, {
      target: { value: 'AIA' },
    });
    fireEvent.change(document.getElementById('input-pol-name')!, {
      target: { value: 'Shield Plan G123456789' },
    });
    fireEvent.change(document.getElementById('input-pol-premium')!, {
      target: { value: '900' },
    });
    fireEvent.change(document.getElementById('input-pol-sum-assured')!, {
      target: { value: '100000' },
    });
    fireEvent.change(document.getElementById('input-pol-renewal')!, {
      target: { value: '2027-02-01' },
    });
    fireEvent.change(document.getElementById('input-pol-csv')!, {
      target: { value: '15000' },
    });
    fireEvent.submit(document.getElementById('form-insurance-policy')!);

    expect(onSave).toHaveBeenCalledTimes(1);
    const saved = onSave.mock.calls[0][0] as InsurancePolicy[];
    expect(saved).toHaveLength(2);
    expect(saved[1].policyName).not.toContain('123456789');
    expect(saved[1].policyName).toContain('[redacted]');
    expect(saved[1].cashSurrenderValueSgd).toBe(15000);

    // Delete existing policy
    fireEvent.click(screen.getByRole('button', { name: /Delete Keep Me/i }));
    expect(onSave).toHaveBeenCalledTimes(2);
    expect(onSave.mock.calls[1][0]).toEqual([]);
  });

  it('keeps liquid net worth completely separate from insurance cash surrender value', () => {
    const nw = computeNetWorth(
      [
        {
          id: 'cash-1',
          name: 'Savings',
          institution: 'Synthetic Bank',
          kind: 'Savings',
          balanceSgd: 50000,
          updatedAt: '2026-12-25',
        },
      ],
      30000,
    );
    expect(nw.liquidNetWorthSgd).toBe(80000);
    expect(nw.netWorthSgd).toBe(80000);
  });
});
