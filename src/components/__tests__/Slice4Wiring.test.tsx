import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FinanceProvider, useFinance } from '../../store/financeStore';
import { OverviewTab } from '../OverviewTab';
import { QuickAddModal } from '../QuickAddModal';
import { SheetsVaultTab } from '../SheetsVaultTab';

function OverviewHarness() {
  const { addTransaction } = useFinance();
  return (
    <div>
      <button
        type="button"
        onClick={() => {
          addTransaction({
            date: '2026-10-15',
            type: 'Expense',
            category: 'Subscriptions',
            amountSgd: 10,
            note: 'CloudSync Plan',
            entryStatus: 'Cleared',
          });
          addTransaction({
            date: '2026-11-15',
            type: 'Expense',
            category: 'Subscriptions',
            amountSgd: 15,
            note: 'CloudSync Plan',
            entryStatus: 'Cleared',
          });
          addTransaction({
            date: '2026-11-20',
            type: 'Expense',
            category: 'Shopping',
            amountSgd: 80,
            note: 'MeridianMart Order',
            entryStatus: 'Cleared',
          });
          addTransaction({
            date: '2026-11-22',
            type: 'Income',
            category: 'Refunds & Cashback',
            amountSgd: 80,
            note: 'MeridianMart Order refund',
            entryStatus: 'Cleared',
          });
        }}
      >
        Seed Insights
      </button>
      <OverviewTab onOpenQuickAdd={() => {}} />
    </div>
  );
}

describe('Slice 4a UI wiring', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('renders Smart Insights card on Overview and opens sheet with price hike and linked refund', async () => {
    render(
      <FinanceProvider>
        <OverviewHarness />
      </FinanceProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Seed Insights' }));

    const card = await screen.findByRole('button', { name: /Smart Insights/i });
    expect(card.textContent).toContain('alert');
    expect(card.textContent).toContain('refund match');

    fireEvent.click(card);

    expect(await screen.findByRole('dialog', { name: 'Smart Insights' })).toBeTruthy();
    expect(screen.getByText('CloudSync Plan')).toBeTruthy();
    expect(screen.getByText('+50%')).toBeTruthy();
    expect(screen.getByText('MeridianMart Order')).toBeTruthy();
  });

  it('renders AI Snapshot Export in Vault Backup tab with exact amounts unchecked by default', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    render(
      <FinanceProvider>
        <SheetsVaultTab />
      </FinanceProvider>,
    );

    fireEvent.click(screen.getByRole('tab', { name: /Backup/i }));

    const checkbox = (await screen.findByLabelText(
      /Include exact SGD amounts/i,
    )) as HTMLInputElement;
    expect(checkbox.checked).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: /Copy Markdown/i }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    const ratioOnlyMd = writeText.mock.calls[0][0] as string;
    expect(ratioOnlyMd).toContain('Savings rate:');
    expect(ratioOnlyMd).not.toMatch(/S\$\s?\d/);
    expect(screen.getByText('Ratios only')).toBeTruthy();

    fireEvent.click(checkbox);
    expect(checkbox.checked).toBe(true);
    expect(screen.getByText('SGD included')).toBeTruthy();

    const capturedBlobs: Blob[] = [];
    const createObjectUrl = vi.fn((blob: Blob) => {
      capturedBlobs.push(blob);
      return 'blob:test';
    });
    const revokeObjectUrl = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', {
      value: createObjectUrl,
      configurable: true,
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      value: revokeObjectUrl,
      configurable: true,
    });

    fireEvent.click(screen.getByRole('button', { name: /Download \.json/i }));
    await waitFor(() => expect(capturedBlobs.length).toBe(1));
    const jsonText = await capturedBlobs[0].text();
    expect(jsonText).toContain('"totalExpensesSgd"');
  });

  it('prefills QuickAddModal from urlPrefill and saves the transaction cleanly', async () => {
    const onClose = vi.fn();

    function QuickAddHarness() {
      const { data } = useFinance();
      return (
        <div>
          <QuickAddModal
            isOpen
            urlPrefill={{
              amountSgd: 18.5,
              type: 'Expense',
              note: 'Shortcut Kopi',
              category: 'Hawker & Dining',
            }}
            onClose={onClose}
            onOpenSplit={() => {}}
          />
          <div data-testid="saved-notes">
            {data.transactions.map((t) => `${t.note}:${t.amountSgd}`).join('|')}
          </div>
        </div>
      );
    }

    render(
      <FinanceProvider>
        <QuickAddHarness />
      </FinanceProvider>,
    );

    const amountInput = document.querySelector('#quickadd-amount') as HTMLInputElement;
    const noteInput = document.querySelector('#quickadd-note') as HTMLInputElement;
    expect(amountInput.value).toBe('18.5');
    expect(noteInput.value).toBe('Shortcut Kopi');

    fireEvent.click(document.querySelector('#btn-quickadd-submit') as HTMLButtonElement);
    await waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('saved-notes').textContent).toContain('Shortcut Kopi:18.5');
    });
  });
});
