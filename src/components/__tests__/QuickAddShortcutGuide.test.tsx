import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FinanceProvider, useFinance } from '../../store/financeStore';
import { QuickAddModal } from '../QuickAddModal';
import { SheetsVaultTab } from '../SheetsVaultTab';

function QuickAddGuessHarness() {
  const { data } = useFinance();
  return (
    <div>
      <QuickAddModal
        isOpen
        urlPrefill={{
          amountSgd: 6.8,
          type: 'Expense',
          note: 'Starbucks Coffee',
          account: 'Synthetic Apple Pay Card',
          source: 'Apple Pay',
        }}
        onClose={() => {}}
        onOpenSplit={() => {}}
      />
      <div data-testid="saved-txns">
        {data.transactions
          .map((t) => `${t.note}:${t.category}:${t.importSource ?? ''}`)
          .join('|')}
      </div>
    </div>
  );
}

describe('Track F11b — Apple Pay / iOS Shortcuts guide & auto-category', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('renders a compact collapsible guide with copyable URL/JSON templates and no stored secrets', async () => {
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

    const guide = document.querySelector(
      '#apple-pay-shortcuts-guide',
    ) as HTMLDetailsElement | null;
    expect(guide).toBeTruthy();
    expect(guide?.tagName).toBe('DETAILS');
    expect(guide?.open).toBe(false);
    expect(guide?.textContent).toMatch(/Apple Pay/i);
    expect(guide?.textContent).toMatch(/iOS Shortcuts/i);

    const summary = guide?.querySelector('summary') as HTMLElement;
    fireEvent.click(summary);
    expect(guide?.open).toBe(true);

    const urlBtn = document.querySelector('#btn-copy-shortcut-url') as HTMLButtonElement;
    const jsonBtn = document.querySelector('#btn-copy-shortcut-json') as HTMLButtonElement;
    expect(urlBtn).toBeTruthy();
    expect(jsonBtn).toBeTruthy();

    fireEvent.click(urlBtn);
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    const urlTemplate = writeText.mock.calls[0][0] as string;
    expect(urlTemplate).toContain('quickAdd=1&amount=[Amount]&merchant=[Merchant]&card=[Card]');
    expect(urlTemplate).toMatch(/source=Apple(%20| )Pay/);
    expect(urlTemplate).toContain('date=[Date]');

    fireEvent.click(jsonBtn);
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(2));
    const jsonTemplate = writeText.mock.calls[1][0] as string;
    const parsed = JSON.parse(jsonTemplate) as Record<string, string>;
    expect(parsed.action).toBe('appendQuickAdd');
    expect(parsed.shortcutToken).toBe('[MERIDIAN_SHORTCUT_TOKEN]');
    expect(parsed.amount).toBe('[Amount]');
    expect(parsed.merchant).toBe('[Merchant]');
    expect(parsed.externalRef).toBeUndefined();
    expect(jsonTemplate).not.toContain('externalRef');
    expect(JSON.stringify(localStorage)).not.toContain('MERIDIAN_SHORTCUT_TOKEN');
    expect(screen.getAllByText(/append-only/i).length).toBeGreaterThan(0);
    expect(guide?.textContent).toMatch(/no\s+read\/fetch\/sync\/repair\/Drive access/i);
    expect(guide?.textContent).toMatch(/never reuse a static idempotency key per purchase/i);
  });

  it('guesses category from merchantRules/budgets when ?quickAdd=1 prefill has no category', async () => {
    render(
      <FinanceProvider>
        <QuickAddGuessHarness />
      </FinanceProvider>,
    );

    const selected = document.querySelector('.qa-cat-tile.is-selected');
    expect(selected?.textContent).toContain('Hawker & Dining');

    fireEvent.click(document.querySelector('#btn-quickadd-submit') as HTMLButtonElement);
    await waitFor(() => {
      expect(screen.getByTestId('saved-txns').textContent).toContain(
        'Starbucks Coffee:Hawker & Dining:Apple Pay',
      );
    });
  });

  it('preserves GitHub Pages subpath in the Apple Pay Shortcut URL template', async () => {
    const origPath = window.location.pathname;
    window.history.replaceState({}, '', '/meridian-budget-pwa/');
    try {
      render(
        <FinanceProvider>
          <SheetsVaultTab />
        </FinanceProvider>,
      );
      const guide = document.querySelector('#apple-pay-shortcuts-guide') as HTMLDetailsElement;
      fireEvent.click(guide.querySelector('summary') as HTMLElement);
      const tpl = document.querySelector('#shortcut-url-template')?.textContent ?? '';
      expect(tpl).toContain('/meridian-budget-pwa/?quickAdd=1&amount=[Amount]');
    } finally {
      window.history.replaceState({}, '', origPath);
    }
  });
});
