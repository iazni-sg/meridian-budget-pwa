import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HomeTab } from '../HomeTab';
import { OverviewTab } from '../OverviewTab';
import { FinanceProvider, useFinance } from '../../store/financeStore';
import { APP_PREFS_KEY, VAULT_DATA_KEY } from '../../security/pinLock';
import type { Transaction } from '../../types/finance';

function makeTxn(overrides: Partial<Transaction>): Transaction {
  return {
    id: 'txn-test',
    date: '2026-12-15',
    type: 'Expense',
    category: 'Groceries',
    amountSgd: 10,
    note: 'Synthetic item',
    ...overrides,
  };
}

function seedVault(txns: Transaction[], prefs: Record<string, unknown> = {}) {
  localStorage.setItem(
    APP_PREFS_KEY,
    JSON.stringify({ mode: 'demo', activeMonth: '2026-12', ...prefs }),
  );
  localStorage.setItem(
    VAULT_DATA_KEY,
    JSON.stringify({
      transactions: txns,
      budgets: [],
      recurring: [],
      investmentTxns: [],
      holdingsMeta: [],
      accounts: [],
      merchantRules: [],
      importLogs: [],
    }),
  );
}

function HomeHarness() {
  const { activeMonth } = useFinance();
  return (
    <div>
      <output data-testid="active-month">{activeMonth}</output>
      <HomeTab onOpenQuickAdd={() => {}} onOpenSplit={() => {}} />
    </div>
  );
}

function HomeDashboardHarness() {
  const { activeMonth } = useFinance();
  return (
    <div>
      <output data-testid="active-month">{activeMonth}</output>
      <OverviewTab onOpenQuickAdd={() => {}} />
    </div>
  );
}

function renderHome() {
  return render(
    <FinanceProvider>
      <HomeHarness />
    </FinanceProvider>,
  );
}

describe('Activity feed (HomeTab) current month, Today button and Incoming roll-up', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 15, 12, 0, 0));
  });

  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
  });

  it('opens on the current calendar month even with persisted future activeMonth and latest input month', () => {
    seedVault(
      [
        makeTxn({ id: 'future-apr', date: '2027-04-12', note: 'April future input' }),
        makeTxn({
          id: 'future-apr-income',
          date: '2027-04-02',
          type: 'Income',
          category: 'Salary',
          amountSgd: 7000,
          note: 'April salary',
        }),
      ],
      { activeMonth: '2027-04' },
    );

    renderHome();

    expect(screen.getByTestId('active-month')).toHaveTextContent('2026-12');
    const strip = document.querySelector('#activity-month-strip');
    expect(strip).toBeTruthy();
    expect(strip?.textContent).toContain('Dec');
    expect(screen.getByText(/No transactions for December 2026/)).toBeInTheDocument();
    expect(screen.queryByText(/April future input/)).not.toBeInTheDocument();
  });

  it('adds a Today button in the month-pill strip that returns from any viewed month to the current month', () => {
    seedVault([
      makeTxn({ id: 'dec-today', date: '2026-12-15', note: 'December today lunch' }),
      makeTxn({ id: 'nov-item', date: '2026-11-05', note: 'November manual view item' }),
    ]);

    renderHome();

    const pastPill = screen.getByRole('tab', { name: 'Nov' });
    fireEvent.click(pastPill);
    expect(screen.getByTestId('active-month')).toHaveTextContent('2026-11');
    expect(document.querySelector('#activity-month-strip')?.textContent).toContain('Nov');
    expect(screen.getByText('November manual view item')).toBeInTheDocument();
    expect(screen.queryByText('December today lunch')).not.toBeInTheDocument();

    const todayButton = screen.getByRole('button', {
      name: /Jump to current month \(December 2026\)/i,
    });
    fireEvent.click(todayButton);

    expect(screen.getByTestId('active-month')).toHaveTextContent('2026-12');
    expect(document.querySelector('#activity-month-strip')?.textContent).toContain('Dec');
    expect(screen.getByText('December today lunch')).toBeInTheDocument();
    expect(screen.queryByText('November manual view item')).not.toBeInTheDocument();
  });

  it('keeps the new Home dashboard (OverviewTab) on the current month with a working Today button', () => {
    seedVault([
      makeTxn({ id: 'future-apr', date: '2027-04-12', note: 'April future dashboard item' }),
      makeTxn({ id: 'nov-item', date: '2026-11-05', note: 'November dashboard item' }),
    ], { activeMonth: '2027-04' });

    render(
      <FinanceProvider>
        <HomeDashboardHarness />
      </FinanceProvider>,
    );

    expect(screen.getByTestId('active-month')).toHaveTextContent('2026-12');
    expect(screen.getAllByText('December 2026').length).toBeGreaterThan(0);
    expect(document.querySelector('#activity-month-strip')).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: 'Nov' }));
    expect(screen.getByTestId('active-month')).toHaveTextContent('2026-11');
    fireEvent.click(
      screen.getByRole('button', { name: /Jump to current month \(December 2026\)/i }),
    );
    expect(screen.getByTestId('active-month')).toHaveTextContent('2026-12');
  });

  it('collapses future-dated day groups under an Incoming roll-up by default and expands them on demand', () => {
    seedVault([
      makeTxn({ id: 'today', date: '2026-12-15', note: 'Today visible lunch' }),
      makeTxn({ id: 'yesterday', date: '2026-12-14', note: 'Yesterday visible coffee' }),
      makeTxn({ id: 'future-exp', date: '2026-12-18', amountSgd: 30, note: 'Future dinner expense' }),
      makeTxn({
        id: 'future-inc',
        date: '2026-12-20',
        type: 'Income',
        category: 'Bonus',
        amountSgd: 100,
        note: 'Future bonus income',
      }),
    ]);

    renderHome();

    expect(screen.getByText('Today visible lunch')).toBeInTheDocument();
    expect(screen.getByText('Yesterday visible coffee')).toBeInTheDocument();
    expect(screen.queryByText('Future dinner expense')).not.toBeInTheDocument();
    expect(screen.queryByText('Future bonus income')).not.toBeInTheDocument();

    const incomingButton = screen.getByRole('button', { name: /Incoming/ });
    expect(incomingButton).toHaveAttribute('aria-expanded', 'false');
    expect(incomingButton).toHaveTextContent('2 entries');
    expect(incomingButton).toHaveTextContent('+S$70.00');

    fireEvent.click(incomingButton);

    expect(incomingButton).toHaveAttribute('aria-expanded', 'true');
    expect(incomingButton).toHaveAttribute('aria-controls', 'incoming-feed');
    expect(document.getElementById('incoming-feed')).toBeInTheDocument();
    expect(screen.getByText('Future dinner expense')).toBeInTheDocument();
    expect(screen.getByText('Future bonus income')).toBeInTheDocument();
    expect(screen.getByText('Today visible lunch')).toBeInTheDocument();
  });

  it('does not show a false empty state when an all-future month has only Incoming transactions', () => {
    seedVault([
      makeTxn({ id: 'apr-1', date: '2027-04-12', note: 'April rent future' }),
      makeTxn({ id: 'apr-2', date: '2027-04-20', note: 'April dinner future' }),
    ]);

    renderHome();

    fireEvent.click(screen.getByRole('tab', { name: 'Jan' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Feb' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Mar' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Apr' }));
    expect(screen.getByTestId('active-month')).toHaveTextContent('2027-04');

    const incomingButton = screen.getByRole('button', { name: /Incoming/ });
    expect(incomingButton).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText(/No transactions for April 2027/)).not.toBeInTheDocument();
    expect(screen.queryByText('April rent future')).not.toBeInTheDocument();

    fireEvent.click(incomingButton);
    expect(screen.getByText('April rent future')).toBeInTheDocument();
    expect(screen.getByText('April dinner future')).toBeInTheDocument();
  });

  it('partitions Incoming after type and search filters', () => {
    seedVault([
      makeTxn({ id: 'today-inc', date: '2026-12-15', type: 'Income', category: 'Salary', amountSgd: 1000, note: 'Today salary' }),
      makeTxn({ id: 'future-inc', date: '2026-12-18', type: 'Income', category: 'Salary', amountSgd: 500, note: 'Future salary' }),
      makeTxn({ id: 'future-exp', date: '2026-12-19', type: 'Expense', category: 'Dining', amountSgd: 200, note: 'Future dining' }),
    ]);

    renderHome();

    fireEvent.click(screen.getByRole('button', { name: /Toggle search and filters/ }));
    const typeSelect = screen.getByLabelText('Filter by transaction type');
    fireEvent.change(typeSelect, { target: { value: 'Income' } });

    expect(screen.getByText('Today salary')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Incoming/ })).toHaveTextContent('1 entry');
    expect(screen.getByRole('button', { name: /Incoming/ })).toHaveTextContent('+S$500.00');

    fireEvent.click(screen.getByRole('button', { name: /Incoming/ }));
    expect(screen.getByText('Future salary')).toBeInTheDocument();
    expect(screen.queryByText('Future dining')).not.toBeInTheDocument();

    fireEvent.change(typeSelect, { target: { value: 'Expense' } });
    expect(screen.queryByText('Today salary')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Incoming/ })).toHaveTextContent('1 entry');
    expect(screen.getByRole('button', { name: /Incoming/ })).toHaveTextContent('-S$200.00');

    fireEvent.change(screen.getByPlaceholderText('Search merchant, category, account...'), {
      target: { value: 'no-such-note' },
    });
    expect(screen.queryByRole('button', { name: /Incoming/ })).not.toBeInTheDocument();
    expect(screen.getByText(/No transactions for December 2026 matching your filters/)).toBeInTheDocument();
  });

  it('blurs the Incoming net amount with .stealth-value and wires Today pill on Home OverviewTab', () => {
    seedVault([
      makeTxn({ id: 'dec-today', date: '2026-12-15', note: 'December today lunch' }),
      makeTxn({ id: 'dec-future', date: '2026-12-22', amountSgd: 42, note: 'Future bill' }),
      makeTxn({ id: 'nov-item', date: '2026-11-05', note: 'November item' }),
    ]);

    const { unmount } = renderHome();
    const incomingBtn = document.querySelector('#btn-toggle-incoming');
    const stealthSpan = incomingBtn?.querySelector('.stealth-value');
    expect(stealthSpan).toBeTruthy();
    expect(stealthSpan?.textContent).toContain('-S$42.00');
    unmount();

    render(
      <FinanceProvider>
        <OverviewTab onOpenQuickAdd={() => {}} />
      </FinanceProvider>,
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Nov' }));
    const todayBtn = document.querySelector('#btn-overview-today') as HTMLButtonElement;
    expect(todayBtn).toBeTruthy();
    fireEvent.click(todayBtn);
    expect(screen.getByRole('tab', { name: 'Dec' })).toHaveAttribute('aria-selected', 'true');
  });
});
