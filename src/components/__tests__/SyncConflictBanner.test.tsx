import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { FinanceProvider, useFinance } from '../../store/financeStore';
import { SyncConflictBanner } from '../SyncConflictBanner';

function ConflictHarness() {
  const { simulateSyncConflict, data, snapshots } = useFinance();
  return (
    <div>
      <button type="button" id="trigger-conflict" onClick={simulateSyncConflict}>
        Simulate
      </button>
      <SyncConflictBanner />
      <div data-testid="has-remote-txn">
        {data.transactions.some((t) => t.id === 'txn-remote-conflict-demo')
          ? 'yes'
          : 'no'}
      </div>
      <div data-testid="snapshot-labels">
        {snapshots.map((s) => s.label).join('|')}
      </div>
    </div>
  );
}

describe('SyncConflictBanner', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('renders conflict counts and merges remote records while saving a Pre-Conflict Merge snapshot', async () => {
    render(
      <FinanceProvider>
        <ConflictHarness />
      </FinanceProvider>,
    );

    expect(screen.queryByRole('region', { name: /offline sync conflict/i })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Simulate' }));

    const banner = await screen.findByRole('region', {
      name: /offline sync conflict/i,
    });
    expect(banner.textContent).toContain('+1 remote');
    expect(banner.textContent).toContain('1 both edited');

    fireEvent.click(screen.getByRole('button', { name: /smart merge/i }));

    await waitFor(() => {
      expect(screen.queryByRole('region', { name: /offline sync conflict/i })).toBeNull();
      expect(screen.getByTestId('has-remote-txn').textContent).toBe('yes');
      expect(screen.getByTestId('snapshot-labels').textContent).toContain(
        'Pre-Conflict Merge',
      );
    });
  });
});
