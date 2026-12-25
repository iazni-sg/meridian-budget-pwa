import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FinanceProvider, useFinance } from '../../store/financeStore';
import { OverviewTab } from '../OverviewTab';
import { QuickAddModal } from '../QuickAddModal';
import { SheetsVaultTab } from '../SheetsVaultTab';
import { SNAPSHOTS_KEY } from '../../security/pinLock';
import { createStarterSingaporeData } from '../../services/demoData';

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

const DISPLAY_TIMESTAMP_OPTIONS = {
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
} as const;

const SYNTHETIC_SHEET = {
  spreadsheetId: 'mock-sheet-refactor-0000001',
  title: 'Synthetic Pilot Sheet',
  url: 'https://docs.google.com/spreadsheets/d/mock-sheet-refactor-0000001/edit',
  lastSyncedAt: '2026-06-15T04:30:00Z',
  tabCount: 8,
};

const SYNTHETIC_DRIVE_FOLDER = {
  folderId: 'mock-drive-folder-0001',
  folderName: 'Synthetic Statements',
  folderUrl: 'https://drive.google.com/drive/folders/mock-drive-folder-0001',
  includeSubfolders: true,
  autoScanOnOpen: false,
  linkedAt: '2026-06-01T00:00:00Z',
  lastScannedAt: '2026-06-15T04:35:00Z',
  seenFiles: {},
};

const SYNTHETIC_SNAPSHOT_CREATED_AT = '2026-06-15T04:45:00Z';

function timestampOracle(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function seedSyntheticPrefs(overrides: Record<string, unknown> = {}): void {
  localStorage.setItem(
    'meridian_prefs_v1',
    JSON.stringify({
      mode: 'demo',
      activeSheet: null,
      savedSheets: [],
      ...overrides,
    }),
  );
}

function seedSyntheticSnapshot(): {
  transactions: number;
  budgets: number;
  investmentTxns: number;
} {
  const data = createStarterSingaporeData();
  localStorage.setItem(
    SNAPSHOTS_KEY,
    JSON.stringify([
      {
        id: 'snap-synthetic-001',
        label: 'Synthetic Pilot Snapshot',
        createdAt: SYNTHETIC_SNAPSHOT_CREATED_AT,
        source: 'manual',
        sheetTitle: 'Synthetic Pilot Sheet',
        counts: {
          transactions: data.transactions.length,
          budgets: data.budgets.length,
          recurring: data.recurring.length,
          investmentTxns: data.investmentTxns.length,
          accounts: data.accounts.length,
        },
        data,
      },
    ]),
  );
  return {
    transactions: data.transactions.length,
    budgets: data.budgets.length,
    investmentTxns: data.investmentTxns.length,
  };
}

function expectLocaleSpyCall(spy: {
  mock: { calls: unknown[][] };
}): void {
  expect(spy.mock.calls.length).toBeGreaterThan(0);
  for (const call of spy.mock.calls) {
    expect(call[0]).toBeUndefined();
    expect(call[1]).toStrictEqual(DISPLAY_TIMESTAMP_OPTIONS);
    expect(Object.keys(call[1] as Record<string, unknown>).sort()).toEqual([
      'day',
      'hour',
      'minute',
      'month',
    ]);
  }
}

describe('Refactor pilot 2 (A-narrow) pre-move characterization', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('pins saved-sheet lastSyncedAt formatting via oracle + undefined-locale spy (line 1125)', async () => {
    const expected = timestampOracle(SYNTHETIC_SHEET.lastSyncedAt);
    seedSyntheticPrefs({ savedSheets: [SYNTHETIC_SHEET] });

    const spy = vi.spyOn(Date.prototype, 'toLocaleString');
    try {
      render(
        <FinanceProvider>
          <SheetsVaultTab />
        </FinanceProvider>,
      );

      const meta = await screen.findByText(`Synced ${expected}`);
      expect(meta.textContent).toBe(`Synced ${expected}`);
      expect(spy).toHaveBeenCalledWith(undefined, DISPLAY_TIMESTAMP_OPTIONS);
      expectLocaleSpyCall(spy);
    } finally {
      spy.mockRestore();
    }
  });

  it('passes through an unparseable lastSyncedAt unchanged without calling toLocaleString (line 1125)', async () => {
    seedSyntheticPrefs({
      savedSheets: [{ ...SYNTHETIC_SHEET, lastSyncedAt: 'not-a-date' }],
    });

    const spy = vi.spyOn(Date.prototype, 'toLocaleString');
    try {
      render(
        <FinanceProvider>
          <SheetsVaultTab />
        </FinanceProvider>,
      );

      const meta = await screen.findByText('Synced not-a-date');
      expect(meta.textContent).toBe('Synced not-a-date');
      expect(spy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });

  it('passes through an empty lastSyncedAt unchanged without calling toLocaleString (line 1125)', async () => {
    seedSyntheticPrefs({
      savedSheets: [{ ...SYNTHETIC_SHEET, lastSyncedAt: '' }],
    });

    const spy = vi.spyOn(Date.prototype, 'toLocaleString');
    try {
      render(
        <FinanceProvider>
          <SheetsVaultTab />
        </FinanceProvider>,
      );

      const meta = await waitFor(() => {
        const el = document.querySelector('.saved-sheet-meta');
        expect(el).toBeTruthy();
        return el as HTMLElement;
      });
      expect(meta.textContent).toBe('Synced ');
      expect(spy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });

  it('pins drive folder lastScannedAt formatting via oracle + undefined-locale spy (line 1271)', async () => {
    const expected = timestampOracle(SYNTHETIC_DRIVE_FOLDER.lastScannedAt);
    seedSyntheticPrefs({ driveFolder: SYNTHETIC_DRIVE_FOLDER });

    const spy = vi.spyOn(Date.prototype, 'toLocaleString');
    try {
      render(
        <FinanceProvider>
          <SheetsVaultTab />
        </FinanceProvider>,
      );

      const chip = await waitFor(() => {
        const el = document.querySelector('.drive-id-chip');
        expect(el).toBeTruthy();
        return el as HTMLElement;
      });
      expect(chip.textContent).toBe(
        `ID: ${SYNTHETIC_DRIVE_FOLDER.folderId} • Scanned ${expected}`,
      );
      expect(spy).toHaveBeenCalledWith(undefined, DISPLAY_TIMESTAMP_OPTIONS);
      expectLocaleSpyCall(spy);
    } finally {
      spy.mockRestore();
    }
  });

  it('pins drive scan row modifiedTime and exact size strings (lines 1443-1444)', async () => {
    const expectedBankTs = timestampOracle('2026-12-11T09:15:00Z');
    const expectedIbkrTs = timestampOracle('2026-12-11T09:20:00Z');
    seedSyntheticPrefs({
      driveFolder: {
        ...SYNTHETIC_DRIVE_FOLDER,
        lastScannedAt: undefined,
      },
    });

    const spy = vi.spyOn(Date.prototype, 'toLocaleString');
    try {
      render(
        <FinanceProvider>
          <SheetsVaultTab />
        </FinanceProvider>,
      );

      fireEvent.click(screen.getByRole('button', { name: /Scan Demo Folder/i }));

      await waitFor(() => {
        expect(document.querySelectorAll('.drive-scan-row').length).toBe(2);
      });
      const rows = Array.from(document.querySelectorAll('.drive-scan-row'));
      expect(rows[0].querySelector('.drive-scan-meta')?.textContent).toBe(
        `${expectedBankTs} • 201 B • Bank Statements`,
      );
      expect(rows[1].querySelector('.drive-scan-meta')?.textContent).toBe(
        `${expectedIbkrTs} • 606 B • Brokerage`,
      );
      expect(spy).toHaveBeenCalledWith(undefined, DISPLAY_TIMESTAMP_OPTIONS);
      expectLocaleSpyCall(spy);
    } finally {
      spy.mockRestore();
    }
  });

  it('pins snapshot createdAt formatting via oracle + undefined-locale spy (line 1655)', async () => {
    const expected = timestampOracle(SYNTHETIC_SNAPSHOT_CREATED_AT);
    seedSyntheticPrefs();
    const counts = seedSyntheticSnapshot();

    const spy = vi.spyOn(Date.prototype, 'toLocaleString');
    try {
      render(
        <FinanceProvider>
          <SheetsVaultTab />
        </FinanceProvider>,
      );

      fireEvent.click(screen.getByRole('tab', { name: /Backup/i }));
      await screen.findByText('Synthetic Pilot Snapshot');
      const meta = await waitFor(() => {
        const el = document.querySelector('.snapshot-meta');
        expect(el).toBeTruthy();
        return el as HTMLElement;
      });
      expect(meta.textContent).toBe(
        `${expected} • ${counts.transactions} txns, ${counts.budgets} budgets, ${counts.investmentTxns} trades`,
      );
      expect(spy).toHaveBeenCalledWith(undefined, DISPLAY_TIMESTAMP_OPTIONS);
      expectLocaleSpyCall(spy);
    } finally {
      spy.mockRestore();
    }
  });
});
