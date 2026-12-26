import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { MonthlySummary, NetWorthSummary } from '../../types/finance';
import type { AccountItem } from '../../types/finance';
import type { InsurancePolicy } from '../../services/insurancePolicies';
import { FinanceProvider } from '../../store/financeStore';
import { SgPlanningFireCard } from '../SgPlanningFireCard';

const summary: MonthlySummary = {
  yearMonth: '2026-12',
  totalIncomeSgd: 8000,
  totalExpensesSgd: 4000,
  totalSavingsSgd: 1500,
  netCashflowSgd: 4000,
  savingsRatePct: 50,
  buckets: [],
  categories: [],
};

const netWorth: NetWorthSummary = {
  cashAndSavingsSgd: 50000,
  investmentsSgd: 100000,
  liabilitiesSgd: 10000,
  retirementSgd: 120000,
  liquidNetWorthSgd: 140000,
  netWorthSgd: 260000,
};

const accounts: AccountItem[] = [
  { id: 'oa', name: 'CPF OA', kind: 'CPF_OA', balanceSgd: 42000, institution: 'CPF', updatedAt: '2026-12-11' },
  { id: 'sa', name: 'CPF SA', kind: 'CPF_SA', balanceSgd: 25000, institution: 'CPF', updatedAt: '2026-12-11' },
  { id: 'ma', name: 'CPF MA', kind: 'CPF_MA', balanceSgd: 18000, institution: 'CPF', updatedAt: '2026-12-11' },
  { id: 'srs', name: 'SRS', kind: 'SRS', balanceSgd: 30000, institution: 'DBS', updatedAt: '2026-12-11' },
];

const policies: InsurancePolicy[] = [
  {
    id: 'p1',
    insurer: 'Synthetic Insurer',
    policyName: 'Sample ILP',
    policyType: 'ILP',
    status: 'Active',
    premiumAmountSgd: 1200,
    premiumFrequency: 'Annual',
    nextRenewalDate: '2027-06-01',
    sumAssuredSgd: 200000,
    cashSurrenderValueSgd: 5000,
    isIlp: true,
  },
  {
    id: 'p2',
    insurer: 'Synthetic Insurer',
    policyName: 'Term Life',
    policyType: 'Term Life',
    status: 'Active',
    premiumAmountSgd: 600,
    premiumFrequency: 'Annual',
    nextRenewalDate: '2027-06-01',
    sumAssuredSgd: 500000,
    isIlp: false,
  },
];

function renderCard(overrides: Partial<React.ComponentProps<typeof SgPlanningFireCard>> = {}) {
  return render(
    <FinanceProvider>
      <SgPlanningFireCard
        accounts={accounts}
        policies={policies}
        monthlySummary={summary}
        netWorth={netWorth}
        {...overrides}
      />
    </FinanceProvider>,
  );
}

describe('SgPlanningFireCard', () => {
  it('renders a compact segmented card defaulting to FIRE with four tabs', () => {
    renderCard();
    expect(document.getElementById('card-sg-planning-fire')).toBeTruthy();
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((t) => t.textContent?.trim())).toEqual(['FIRE', 'CPF', 'ILP', 'Later']);
    expect(document.getElementById('btn-f10-tab-fire')?.getAttribute('aria-selected')).toBe('true');
    expect(document.getElementById('btn-f10-tab-cpf')?.getAttribute('aria-selected')).toBe('false');
    expect(screen.getByText(/FIRE number/i)).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('NaN');
  });

  it('switches between FIRE, CPF, ILP and Later panels with required labels', () => {
    renderCard();
    fireEvent.click(document.getElementById('btn-f10-tab-cpf')!);
    expect(document.getElementById('btn-f10-tab-cpf')?.getAttribute('aria-selected')).toBe('true');
    expect(screen.getAllByText(/Beta/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/BRS target/i)).toBeInTheDocument();

    fireEvent.click(document.getElementById('btn-f10-tab-ilp')!);
    expect(screen.getByText(/Educational illustration only/i)).toBeInTheDocument();
    expect(screen.getAllByText(/not financial advice/i).length).toBeGreaterThan(0);

    fireEvent.click(document.getElementById('btn-f10-tab-later')!);
    expect(screen.getByText(/Official 2026 table/i)).toBeInTheDocument();
    expect(screen.getByText(/Estimate \(CPF rule\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Illustrative model/i)).toBeInTheDocument();
    expect(screen.getAllByText(/SRS/i).length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toContain('NaN');
  });

  it('keeps property equity toggle off by default and labelled non-liquid in Later', () => {
    renderCard();
    fireEvent.click(document.getElementById('btn-f10-tab-later')!);
    const toggle = document.getElementById('chk-f10-include-property') as HTMLInputElement;
    expect(toggle).toBeTruthy();
    expect(toggle.checked).toBe(false);
    expect(screen.getByText(/Non-liquid/i)).toBeInTheDocument();
    fireEvent.change(document.getElementById('input-f10-property-value')!, {
      target: { value: '600000' },
    });
    fireEvent.click(toggle);
    expect(toggle.checked).toBe(true);
    expect(document.body.textContent).not.toContain('NaN');
  });

  it('shows honest empty states when CPF accounts, policies or SRS are absent', () => {
    renderCard({ accounts: [], policies: [] });
    fireEvent.click(document.getElementById('btn-f10-tab-cpf')!);
    expect(screen.getByText(/No CPF OA\/SA\/MA balances/i)).toBeInTheDocument();
    fireEvent.click(document.getElementById('btn-f10-tab-ilp')!);
    expect(screen.getByText(/No insurance policies/i)).toBeInTheDocument();
    fireEvent.click(document.getElementById('btn-f10-tab-later')!);
    expect(screen.getByText(/No SRS account/i)).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('NaN');
  });

  it('shows insufficient FIRE inputs empty state without fake zeros', () => {
    renderCard({
      monthlySummary: { ...summary, totalIncomeSgd: 0, totalExpensesSgd: 0 },
      netWorth: { ...netWorth, liquidNetWorthSgd: 0 },
    });
    expect(screen.getByText(/Insufficient FIRE inputs/i)).toBeInTheDocument();
  });

  it('wraps SGD currency figures in .stealth-value across all four tabs', () => {
    renderCard();
    for (const tabId of ['btn-f10-tab-fire', 'btn-f10-tab-cpf', 'btn-f10-tab-ilp', 'btn-f10-tab-later']) {
      fireEvent.click(document.getElementById(tabId)!);
      const panel = document.querySelector('.f10-panel');
      expect(panel).toBeTruthy();
      const stealthNodes = Array.from(panel!.querySelectorAll('.stealth-value'));
      expect(stealthNodes.length).toBeGreaterThan(0);
      expect(stealthNodes.some((n) => /S\$/.test(n.textContent ?? ''))).toBe(true);
    }
    expect(screen.getByText(/Liquid portfolio only — excludes CPF LIFE & SRS payouts/i)).toBeInTheDocument();
  });

  it('excludes MediSave (CPF_MA) from CPF LIFE payouts and uses CPF_RA when present', () => {
    // 1. MediSave-only accounts show empty CPF LIFE state
    const { unmount } = renderCard({
      accounts: [{ id: 'ma', name: 'CPF MA', kind: 'CPF_MA', balanceSgd: 50000, institution: 'CPF', updatedAt: '2026-12-11' }],
    });
    fireEvent.click(document.getElementById('btn-f10-tab-later')!);
    expect(screen.getByText(/No CPF OA\/SA\/RA balances for a CPF LIFE payout/i)).toBeInTheDocument();
    unmount();

    // 2. Changing CPF_MA does not alter CPF LIFE payouts when min(OA, 20k)+SA >= S$60k (extra-interest cap saturated)
    const oaSaCapped: AccountItem[] = [
      { id: 'oa', name: 'CPF OA', kind: 'CPF_OA', balanceSgd: 20000, institution: 'CPF', updatedAt: '2026-12-11' },
      { id: 'sa', name: 'CPF SA', kind: 'CPF_SA', balanceSgd: 40000, institution: 'CPF', updatedAt: '2026-12-11' },
    ];
    const withoutMa = renderCard({ accounts: oaSaCapped });
    fireEvent.click(document.getElementById('btn-f10-tab-later')!);
    const panelWithoutMa = document.getElementById('f10-panel-later')!.textContent;
    withoutMa.unmount();

    const withLargeMa = renderCard({
      accounts: [
        ...oaSaCapped,
        { id: 'ma-big', name: 'CPF MA', kind: 'CPF_MA', balanceSgd: 80000, institution: 'CPF', updatedAt: '2026-12-11' },
      ],
    });
    fireEvent.click(document.getElementById('btn-f10-tab-later')!);
    const panelWithMa = document.getElementById('f10-panel-later')!.textContent;
    expect(panelWithMa).toBe(panelWithoutMa);
    withLargeMa.unmount();

    // 3. Explicit CPF_RA takes precedence over projected OA+SA
    renderCard({
      accounts: [
        ...oaSaCapped,
        { id: 'ra', name: 'CPF RA', kind: 'CPF_RA', balanceSgd: 220400, institution: 'CPF', updatedAt: '2026-12-11' },
      ],
    });
    fireEvent.click(document.getElementById('btn-f10-tab-later')!);
    expect(screen.getByText(/Basis: RA balance/i)).toBeInTheDocument();
  });
});
