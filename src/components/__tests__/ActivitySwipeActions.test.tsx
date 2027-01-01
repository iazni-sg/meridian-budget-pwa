import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APP_PREFS_KEY, VAULT_DATA_KEY } from '../../security/pinLock';
import { FinanceProvider } from '../../store/financeStore';
import type { Transaction } from '../../types/finance';
import { HomeTab } from '../HomeTab';

function makeTxn(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: 'txn-swipe-1',
    date: '2026-12-15',
    type: 'Expense',
    category: 'Groceries',
    amountSgd: 10,
    note: 'Swipe Test Txn',
    ...overrides,
  };
}

function seedVault(txns: Transaction[]) {
  localStorage.setItem(
    APP_PREFS_KEY,
    JSON.stringify({ mode: 'demo', activeMonth: '2026-12' }),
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

function renderActivity(onOpenQuickAdd = vi.fn()) {
  render(
    <FinanceProvider>
      <HomeTab
        onOpenQuickAdd={onOpenQuickAdd}
        onOpenSplit={() => {}}
      />
    </FinanceProvider>,
  );
  return { onOpenQuickAdd };
}

function rowButton(): HTMLButtonElement {
  const title = screen.getByText('Swipe Test Txn');
  const button = title.closest('button');
  if (!button) throw new Error('Swipe row button not found');
  return button as HTMLButtonElement;
}

function touch(
  el: HTMLElement,
  type: 'start' | 'move' | 'end',
  x: number,
  y: number,
) {
  const point = { clientX: x, clientY: y, identifier: 1 };
  if (type === 'start') {
    fireEvent.touchStart(el, { touches: [point], changedTouches: [point] });
  } else if (type === 'move') {
    fireEvent.touchMove(el, { touches: [point], changedTouches: [point] });
  } else {
    fireEvent.touchEnd(el, { touches: [], changedTouches: [point] });
  }
}

function swipe(el: HTMLElement, fromX: number, fromY: number, toX: number, toY: number) {
  touch(el, 'start', fromX, fromY);
  touch(el, 'move', toX, toY);
  touch(el, 'end', toX, toY);
}

describe('Track F9b — Activity feed touch swipe actions', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 15, 12, 0, 0));
    seedVault([makeTxn()]);
  });

  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
  });

  it('reveals existing row actions on a horizontal left swipe past threshold', () => {
    const { onOpenQuickAdd } = renderActivity();
    const row = rowButton();
    expect(document.querySelector('.feed-txn-actions')).toBeNull();

    swipe(row, 300, 200, 230, 205);

    const actions = document.querySelector('.feed-txn-actions');
    expect(actions).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Edit' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Split/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Delete/ })).toBeTruthy();

    // Synthetic click immediately after touch swipe is suppressed.
    fireEvent.click(row);
    expect(document.querySelector('.feed-txn-actions')).toBeTruthy();
    // Next tap remains the accessible toggle fallback.
    fireEvent.click(row);
    expect(document.querySelector('.feed-txn-actions')).toBeNull();

    // Swipe again and actuate the existing Edit action.
    swipe(row, 300, 200, 230, 205);
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(onOpenQuickAdd).toHaveBeenCalledTimes(1);
    expect(onOpenQuickAdd.mock.calls[0][0]).toMatchObject({
      id: 'txn-swipe-1',
      note: 'Swipe Test Txn',
    });
  });

  it('ignores short swipes and vertical-dominant gestures', () => {
    renderActivity();
    const row = rowButton();

    swipe(row, 300, 200, 270, 202);
    expect(document.querySelector('.feed-txn-actions')).toBeNull();

    touch(row, 'start', 300, 200);
    touch(row, 'move', 300, 250);
    touch(row, 'move', 230, 250);
    touch(row, 'end', 230, 250);
    expect(document.querySelector('.feed-txn-actions')).toBeNull();
  });

  it('keeps tap-to-expand working and mouse/desktop unaffected', () => {
    renderActivity();
    const row = rowButton();

    fireEvent.mouseDown(row, { clientX: 300, clientY: 200 });
    fireEvent.mouseMove(row, { clientX: 220, clientY: 205 });
    fireEvent.mouseUp(row, { clientX: 220, clientY: 205 });
    expect(document.querySelector('.feed-txn-actions')).toBeNull();

    fireEvent.click(row);
    expect(document.querySelector('.feed-txn-actions')).toBeTruthy();
    fireEvent.click(row);
    expect(document.querySelector('.feed-txn-actions')).toBeNull();
  });

  it('collapses a selected row on a horizontal right swipe', () => {
    renderActivity();
    const row = rowButton();
    fireEvent.click(row);
    expect(document.querySelector('.feed-txn-actions')).toBeTruthy();

    swipe(row, 100, 200, 170, 203);
    expect(document.querySelector('.feed-txn-actions')).toBeNull();
  });

  it('does not swallow a tap after the swipe click-suppression window expires', () => {
    renderActivity();
    const row = rowButton();

    swipe(row, 300, 200, 220, 203);
    expect(document.querySelector('.feed-txn-actions')).toBeTruthy();

    // Real touch swipes often produce no synthetic click; a later tap must still work.
    vi.setSystemTime(Date.now() + 500);
    fireEvent.click(row);
    expect(document.querySelector('.feed-txn-actions')).toBeNull();
  });

  it('cancels swipe on multi-touch and keeps aria-expanded synchronized', () => {
    renderActivity();
    const row = rowButton();
    expect(row.getAttribute('aria-expanded')).toBe('false');

    // Multi-touch gesture (e.g. pinch-zoom) must not reveal actions.
    fireEvent.touchStart(row, {
      touches: [
        { clientX: 300, clientY: 200, identifier: 1 },
        { clientX: 200, clientY: 200, identifier: 2 },
      ],
      changedTouches: [{ clientX: 300, clientY: 200, identifier: 1 }],
    });
    fireEvent.touchMove(row, {
      touches: [
        { clientX: 220, clientY: 200, identifier: 1 },
        { clientX: 260, clientY: 200, identifier: 2 },
      ],
      changedTouches: [{ clientX: 220, clientY: 200, identifier: 1 }],
    });
    fireEvent.touchEnd(row, {
      touches: [],
      changedTouches: [{ clientX: 220, clientY: 200, identifier: 1 }],
    });
    expect(document.querySelector('.feed-txn-actions')).toBeNull();
    expect(row.getAttribute('aria-expanded')).toBe('false');

    // Adding a second finger mid-swipe also cancels.
    touch(row, 'start', 300, 200);
    fireEvent.touchMove(row, {
      touches: [
        { clientX: 220, clientY: 200, identifier: 1 },
        { clientX: 250, clientY: 200, identifier: 2 },
      ],
      changedTouches: [{ clientX: 220, clientY: 200, identifier: 2 }],
    });
    touch(row, 'end', 220, 200);
    expect(document.querySelector('.feed-txn-actions')).toBeNull();

    // Valid swipe updates aria-expanded to true.
    swipe(row, 300, 200, 220, 202);
    expect(row.getAttribute('aria-expanded')).toBe('true');
  });
});
