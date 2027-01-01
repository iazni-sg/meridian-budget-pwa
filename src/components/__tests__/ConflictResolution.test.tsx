import { useState } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APP_PREFS_KEY, SNAPSHOTS_KEY, VAULT_DATA_KEY } from '../../security/pinLock';
import { createBlankTemplateData } from '../../services/demoData';
import {
  ledgerConflictPairKey,
  parseDismissedConflictPairs,
} from '../../services/statementReconciler';
import { FinanceProvider, useFinance } from '../../store/financeStore';
import type {
  AppDataState,
  ResolveLedgerConflictInput,
  Transaction,
} from '../../types/finance';
import { BankImportModal } from '../BankImportModal';
import { ConflictCleanupModal } from '../ConflictCleanupModal';
import { HomeTab } from '../HomeTab';
import { OverviewTab } from '../OverviewTab';

function makeTxn(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: 'txn-synth',
    date: '2027-01-10',
    type: 'Expense',
    category: 'Hawker & Dining',
    amountSgd: 12.5,
    note: 'Synthetic note',
    ...overrides,
  };
}

function makeConflictSeed(overrides?: {
  manual?: Partial<Transaction>;
  bank?: Partial<Transaction>;
}) {
  const manual = makeTxn({
    id: 'tap-synth-1',
    date: '2027-01-10',
    category: 'Hawker & Dining',
    note: 'Synthetic Tap Kopi',
    account: 'Synthetic Card A',
    ...(overrides?.manual ?? {}),
  });
  const bank = makeTxn({
    id: 'bank-synth-1',
    date: '2027-01-12',
    category: 'Groceries',
    note: 'SYNTHETIC BANK MERCHANT',
    account: 'Synthetic Card A',
    externalRef: 'bank-ref-synth-1',
    importSource: 'Synthetic Bank CSV',
    entryStatus: 'Cleared',
    ...(overrides?.bank ?? {}),
  });
  const data = createBlankTemplateData();
  data.budgets = [
    { id: 'bgt-dining', category: 'Hawker & Dining', bucket: 'Wants', monthlyLimitSgd: 420 },
  ];
  data.transactions = [manual, bank];
  return { data, manual, bank };
}

function seedVault(data: AppDataState) {
  localStorage.setItem(
    APP_PREFS_KEY,
    JSON.stringify({ mode: 'demo', activeMonth: '2027-01' }),
  );
  localStorage.setItem(VAULT_DATA_KEY, JSON.stringify(data));
}

function StoreHarness({ input }: { input: ResolveLedgerConflictInput }) {
  const { data, snapshots, resolveLedgerConflict } = useFinance();
  const [result, setResult] = useState('idle');
  return (
    <div>
      <button
        type="button"
        onClick={() => {
          void resolveLedgerConflict(input).then((ok) => setResult(String(ok)));
        }}
      >
        Resolve Conflict
      </button>
      <output data-testid="result">{result}</output>
      <output data-testid="txns">
        {data.transactions
          .map(
            (t) =>
              `${t.id}|${t.date}|${t.category}|${t.note}|${t.externalRef ?? ''}|${t.entryStatus ?? ''}`,
          )
          .join(';')}
      </output>
      <output data-testid="snapshots">
        {snapshots
          .map((s) => `${s.label}|${s.source}|${s.data.transactions.length}`)
          .join(';')}
      </output>
      <output data-testid="settings">
        {data.settings?.conflict_dismissed_pairs ?? ''}
      </output>
    </div>
  );
}

async function resolveAndWait(input: ResolveLedgerConflictInput) {
  render(
    <FinanceProvider>
      <StoreHarness input={input} />
    </FinanceProvider>,
  );
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  fireEvent.click(screen.getByRole('button', { name: 'Resolve Conflict' }));
  await waitFor(() => expect(screen.getByTestId('result').textContent).toBe('true'));
}

describe('Track F11c — financeStore conflict resolution', () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    localStorage.clear();
  });

  it('persists Not a Dup dismissals in Settings.conflict_dismissed_pairs without deleting transactions or snapshotting', async () => {
    const { data, manual, bank } = makeConflictSeed();
    seedVault(data);

    await resolveAndWait({
      manualTransactionId: manual.id,
      bankTransactionId: bank.id,
      action: 'not_dup',
    });

    expect(screen.getByTestId('txns').textContent).toContain('tap-synth-1');
    expect(screen.getByTestId('txns').textContent).toContain('bank-synth-1');
    expect(screen.getByTestId('snapshots').textContent).toBe('');
    const pairs = parseDismissedConflictPairs(
      screen.getByTestId('settings').textContent,
    );
    expect(pairs).toContain(ledgerConflictPairKey(manual, bank));
  });

  it('creates a mandatory Pre-Conflict Cleanup snapshot before hybrid merge and preserves tap fields', async () => {
    const { data, manual, bank } = makeConflictSeed();
    seedVault(data);

    await resolveAndWait({
      manualTransactionId: manual.id,
      bankTransactionId: bank.id,
      action: 'merge',
    });

    expect(screen.getByTestId('snapshots').textContent).toContain(
      'Pre-Conflict Cleanup|pre-repair|2',
    );
    const txns = screen.getByTestId('txns').textContent ?? '';
    expect(txns).toContain('tap-synth-1');
    expect(txns).not.toContain('bank-synth-1');
    expect(txns).toContain(
      'tap-synth-1|2027-01-10|Hawker & Dining|Synthetic Tap Kopi|bank-ref-synth-1|Cleared',
    );
    await waitFor(() => {
      const storedSnapshots = JSON.parse(
        localStorage.getItem(SNAPSHOTS_KEY) ?? '[]',
      ) as Array<{ label: string }>;
      expect(storedSnapshots.some((s) => s.label === 'Pre-Conflict Cleanup')).toBe(true);
    });
  });

  it('supports the optional Use bank post date merge toggle', async () => {
    const { data, manual, bank } = makeConflictSeed();
    seedVault(data);

    await resolveAndWait({
      manualTransactionId: manual.id,
      bankTransactionId: bank.id,
      action: 'merge',
      useBankPostDate: true,
    });

    expect(screen.getByTestId('txns').textContent).toContain(
      'tap-synth-1|2027-01-12|Hawker & Dining|Synthetic Tap Kopi|bank-ref-synth-1|Cleared',
    );
  });

  it('creates a mandatory Pre-Conflict Cleanup snapshot before Delete and removes the duplicate bank txn', async () => {
    const { data, manual, bank } = makeConflictSeed();
    seedVault(data);

    await resolveAndWait({
      manualTransactionId: manual.id,
      bankTransactionId: bank.id,
      action: 'delete',
      deleteTarget: 'bank',
    });

    expect(screen.getByTestId('snapshots').textContent).toContain(
      'Pre-Conflict Cleanup|pre-repair|2',
    );
    const txns = screen.getByTestId('txns').textContent ?? '';
    expect(txns).toContain('tap-synth-1');
    expect(txns).not.toContain('bank-synth-1');
  });

  it('rebuilds merge from latest state after snapshot persistence so concurrent edits are preserved', async () => {
    const { data } = makeConflictSeed();
    seedVault(data);

    function RaceHarness() {
      const { data: liveData, snapshots, resolveLedgerConflict, addTransaction } =
        useFinance();
      const [result, setResult] = useState('idle');
      return (
        <div>
          <button
            type="button"
            onClick={() => {
              const pending = resolveLedgerConflict({
                manualTransactionId: 'tap-synth-1',
                bankTransactionId: 'bank-synth-1',
                action: 'merge',
              });
              addTransaction({
                date: '2027-01-15',
                type: 'Expense',
                category: 'Groceries',
                amountSgd: 9.9,
                note: 'Concurrent Edit',
                entryStatus: 'Cleared',
              });
              void pending.then((ok) => setResult(String(ok)));
            }}
          >
            Race Merge
          </button>
          <output data-testid="race-result">{result}</output>
          <output data-testid="race-txns">
            {liveData.transactions.map((t) => `${t.id}|${t.note}`).join(';')}
          </output>
          <output data-testid="race-snapshots">
            {snapshots.map((s) => `${s.label}|${s.data.transactions.length}`).join(';')}
          </output>
        </div>
      );
    }

    render(
      <FinanceProvider>
        <RaceHarness />
      </FinanceProvider>,
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    fireEvent.click(screen.getByRole('button', { name: 'Race Merge' }));
    await waitFor(() =>
      expect(screen.getByTestId('race-result').textContent).toBe('true'),
    );
    const txns = screen.getByTestId('race-txns').textContent ?? '';
    expect(txns).toContain('tap-synth-1|Synthetic Tap Kopi');
    expect(txns).toContain('Concurrent Edit');
    expect(txns).not.toContain('bank-synth-1');
    expect(screen.getByTestId('race-snapshots').textContent).toContain(
      'Pre-Conflict Cleanup|2',
    );
  });
});

describe('Track F11c — ConflictCleanupModal', () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    localStorage.clear();
  });

  it('renders stealth-value SGD figures, rollback safety badge, and Merge/Delete/Not a Dup actions', async () => {
    const { data } = makeConflictSeed();
    seedVault(data);

    render(
      <FinanceProvider>
        <ConflictCleanupModal isOpen onClose={() => {}} />
      </FinanceProvider>,
    );

    expect(screen.getByRole('dialog', { name: /Conflict Cleanup/i })).toBeTruthy();
    const badge = document.getElementById('conflict-cleanup-rollback-badge');
    expect(badge?.textContent).toMatch(/Pre-Conflict Cleanup|rollback/i);
    const modalText = document.getElementById('modal-conflict-cleanup')?.textContent ?? '';
    expect(modalText).toMatch(/capped at 200|up to 200/i);
    expect(modalText).not.toMatch(/forever/i);

    const amountEls = Array.from(
      document.querySelectorAll('#modal-conflict-cleanup *'),
    ).filter(
      (el) =>
        el.children.length === 0 &&
        /S\$\s?12\.50/.test(el.textContent ?? ''),
    );
    expect(amountEls.length).toBeGreaterThan(0);
    for (const el of amountEls) {
      expect(el.className).toContain('stealth-value');
    }

    expect(document.getElementById('btn-cleanup-merge-tap-synth-1')).toBeTruthy();
    expect(document.getElementById('btn-cleanup-delete-tap-synth-1')).toBeTruthy();
    expect(document.getElementById('btn-cleanup-notdup-tap-synth-1')).toBeTruthy();

    fireEvent.click(document.getElementById('btn-cleanup-merge-tap-synth-1')!);
    await waitFor(() => {
      expect(document.getElementById('modal-conflict-cleanup')?.textContent).toMatch(
        /No duplicate conflicts/i,
      );
    });
  });

  it('aborts cleanup mutation safely and shows an error toast when snapshot persistence fails', async () => {
    const { data } = makeConflictSeed();
    seedVault(data);
    const originalSetItem = Storage.prototype.setItem;
    const spy = vi
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(function applySetItem(
        this: Storage,
        key: string,
        value: string,
      ) {
        if (key === SNAPSHOTS_KEY) {
          throw new Error('Simulated snapshot write failure');
        }
        originalSetItem.call(this, key, value);
      });

    function FailureHarness() {
      const { data: liveData, toasts } = useFinance();
      return (
        <div>
          <ConflictCleanupModal isOpen onClose={() => {}} />
          <output data-testid="fail-txns">
            {liveData.transactions.map((t) => t.id).join(';')}
          </output>
          <output data-testid="fail-toasts">
            {toasts.map((t) => `${t.kind}:${t.text}`).join('|')}
          </output>
        </div>
      );
    }

    try {
      render(
        <FinanceProvider>
          <FailureHarness />
        </FinanceProvider>,
      );
      fireEvent.click(document.getElementById('btn-cleanup-merge-tap-synth-1')!);
      await waitFor(() => {
        expect(screen.getByTestId('fail-toasts').textContent).toMatch(/snapshot/i);
      });
      const txns = screen.getByTestId('fail-txns').textContent ?? '';
      expect(txns).toContain('tap-synth-1');
      expect(txns).toContain('bank-synth-1');
    } finally {
      spy.mockRestore();
    }
  });

  it('is reachable from Smart Insights on OverviewTab and Activity on HomeTab when conflicts exist', async () => {
    const { data } = makeConflictSeed();
    seedVault(data);

    const overviewRender = render(
      <FinanceProvider>
        <OverviewTab onOpenQuickAdd={() => {}} />
      </FinanceProvider>,
    );
    fireEvent.click(document.getElementById('ov-card-insights')!);
    const insightsBtn = await screen.findByRole('button', {
      name: /Review Conflicts/i,
    });
    fireEvent.click(insightsBtn);
    expect(await screen.findByRole('dialog', { name: /Conflict Cleanup/i })).toBeTruthy();
    overviewRender.unmount();

    render(
      <FinanceProvider>
        <HomeTab onOpenQuickAdd={() => {}} onOpenSplit={() => {}} />
      </FinanceProvider>,
    );
    const activityBtn = document.getElementById('btn-open-conflict-cleanup-activity');
    expect(activityBtn).toBeTruthy();
    fireEvent.click(activityBtn!);
    expect(await screen.findByRole('dialog', { name: /Conflict Cleanup/i })).toBeTruthy();
  });
});

describe('Track F11c — BankImportModal conflict review & hybrid merge', () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    localStorage.clear();
  });

  it('shows Conflicts chip separate from Exact Dup, high-confidence bulk action, expandable comparison and hybrid merge', async () => {
    const manual = makeTxn({
      id: 'tap-import-1',
      date: '2026-12-15',
      category: 'Hawker & Dining',
      amountSgd: 42.8,
      note: 'Synthetic Tap Merchant',
      account: 'UOB Preferred Visa',
    });
    const data = createBlankTemplateData();
    data.budgets = [
      { id: 'bgt-dining', category: 'Hawker & Dining', bucket: 'Wants', monthlyLimitSgd: 420 },
    ];
    data.transactions = [manual];
    seedVault(data);

    function ImportHarness() {
      const { data: liveData, snapshots } = useFinance();
      return (
        <div>
          <BankImportModal isOpen onClose={() => {}} />
          <output data-testid="live-txns">
            {liveData.transactions
              .map(
                (t) =>
                  `${t.id}|${t.date}|${t.category}|${t.note}|${t.externalRef ?? ''}|${t.entryStatus ?? ''}`,
              )
              .join(';')}
          </output>
          <output data-testid="live-snapshots">
            {snapshots.map((s) => `${s.label}:${s.data.transactions.length}`).join(';')}
          </output>
        </div>
      );
    }

    render(
      <FinanceProvider>
        <ImportHarness />
      </FinanceProvider>,
    );

    const csv = [
      'Card,Card Number,Cardholder,Post Date,Trans Date,Description,Ref No.,Amount (SGD),Type',
      'PREFERRED VISA,0000-0000-0000-1234,SYNTHETIC USER,17 DEC,15 DEC,NTUC FAIRPRICE TAP,SYNTHREF001,42.80,Debit',
    ].join('\n');
    const file = new File([csv], 'uob-december-2026.csv', { type: 'text/csv' });
    const input = document.getElementById('input-bank-files') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() => {
      expect(document.getElementById('bank-conflict-panel')).toBeTruthy();
    });
    expect(screen.getByRole('button', { name: /^Conflicts \(1\)$/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Exact Dup \(0\)$/ })).toBeTruthy();

    const bulkBtn = document.getElementById('btn-bank-merge-high-confidence');
    expect(bulkBtn?.textContent).toMatch(/Merge 1 High-Confidence/i);
    expect(bulkBtn?.textContent).toMatch(/Match/);

    const summaryBtn = document.querySelector(
      '#bank-conflict-panel button[aria-expanded]',
    ) as HTMLButtonElement;
    expect(summaryBtn).toBeTruthy();
    fireEvent.click(summaryBtn);
    expect(document.getElementById('bank-conflict-panel')?.textContent).toContain(
      'Synthetic Tap Merchant',
    );
    expect(document.getElementById('bank-conflict-panel')?.textContent).toContain(
      'NTUC FAIRPRICE TAP',
    );
    const postDateToggle = document.querySelector(
      '#bank-conflict-panel input[aria-label="Use bank post date"]',
    ) as HTMLInputElement;
    expect(postDateToggle).toBeTruthy();
    fireEvent.click(postDateToggle);
    expect(postDateToggle.checked).toBe(true);

    const mergeBtn = Array.from(
      document.querySelectorAll('#bank-conflict-panel button'),
    ).find((b) => /Merge & Keep Category/i.test(b.textContent ?? '')) as HTMLButtonElement;
    expect(mergeBtn).toBeTruthy();
    const keepBothBtn = Array.from(
      document.querySelectorAll('#bank-conflict-panel button'),
    ).find((b) => /^Keep Both$/i.test((b.textContent ?? '').trim())) as HTMLButtonElement;
    const skipBtn = Array.from(
      document.querySelectorAll('#bank-conflict-panel button'),
    ).find((b) => /^Skip$/i.test((b.textContent ?? '').trim())) as HTMLButtonElement;
    expect(keepBothBtn).toBeTruthy();
    expect(skipBtn).toBeTruthy();
    fireEvent.click(mergeBtn);
    expect(
      document.getElementById('btn-confirm-bank-import')?.textContent,
    ).toMatch(/Import \(1 conflict merge\)/);

    fireEvent.click(document.getElementById('btn-confirm-bank-import')!);
    await waitFor(() => {
      expect(screen.getByTestId('live-txns').textContent).toContain(
        'tap-import-1|2026-12-17|Hawker & Dining|Synthetic Tap Merchant|SYNTHREF001|Cleared',
      );
    });
    expect(screen.getByTestId('live-txns').textContent).not.toContain('bank-synth-1');
    expect(screen.getByTestId('live-snapshots').textContent).toContain('Pre-Bank Import:1');
  });

  it('keeps Select New and row checkbox synchronized with conflict decisions', async () => {
    const data = createBlankTemplateData();
    data.transactions = [
      makeTxn({
        id: 'tap-sync-1',
        date: '2026-12-15',
        amountSgd: 42.8,
        note: 'Synthetic Tap Groceries',
        account: 'PREFERRED VISA',
      }),
    ];
    seedVault(data);

    render(
      <FinanceProvider>
        <BankImportModal isOpen onClose={() => {}} />
      </FinanceProvider>,
    );

    const csv = [
      'Card,Card Number,Cardholder,Post Date,Trans Date,Description,Ref No.,Amount (SGD),Type',
      'PREFERRED VISA,0000-0000-0000-1234,SYNTHETIC USER,17 DEC,15 DEC,NTUC FAIRPRICE TAP,SYNTHREF002,42.80,Debit',
    ].join('\n');
    const file = new File([csv], 'uob-december-2026.csv', { type: 'text/csv' });
    fireEvent.change(document.getElementById('input-bank-files')!, {
      target: { files: [file] },
    });

    await waitFor(() => {
      expect(document.getElementById('bank-conflict-panel')).toBeTruthy();
    });

    // Click bulk merge, then Select New — row must remain excluded from plain additions
    fireEvent.click(document.getElementById('btn-bank-merge-high-confidence')!);
    const rowCheckbox = document.querySelector(
      '.bank-review-list input[type="checkbox"]',
    ) as HTMLInputElement;
    expect(rowCheckbox.checked).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Select New' }));
    expect(rowCheckbox.checked).toBe(false);
    expect(
      document.getElementById('btn-confirm-bank-import')?.textContent,
    ).toMatch(/Import \(1 conflict merge\)/);

    // Manually re-checking the row flips conflict decision back to Keep Both
    fireEvent.click(rowCheckbox);
    expect(rowCheckbox.checked).toBe(true);
    expect(document.getElementById('bank-conflict-panel')?.textContent).toContain(
      'Keep both',
    );
  });

  it('supports post-date toggle, explicit delete-side buttons, focus restore, and bank_vs_bank labels in ConflictCleanupModal', async () => {
    const data = createBlankTemplateData();
    data.transactions = [
      makeTxn({
        id: 'tap-clean-1',
        date: '2026-12-15',
        amountSgd: 18.5,
        note: 'Synthetic Coffee Tap',
        account: 'UOB Preferred Visa',
      }),
      makeTxn({
        id: 'bank-clean-1',
        date: '2026-12-17',
        amountSgd: 18.5,
        note: 'SYNTHETIC COFFEE BANK',
        account: 'UOB Preferred Visa',
        externalRef: 'BANK-CLEAN-1',
        entryStatus: 'Cleared',
      }),
      makeTxn({
        id: 'bank-dup-a',
        date: '2026-12-20',
        amountSgd: 55.0,
        note: 'SYNTHETIC GROCER',
        account: 'DBS Visa',
        externalRef: 'DBS-PDF-1',
        entryStatus: 'Cleared',
      }),
      makeTxn({
        id: 'bank-dup-b',
        date: '2026-12-21',
        amountSgd: 55.0,
        note: 'SYNTHETIC GROCER',
        account: 'DBS Visa',
        externalRef: 'DBS-CSV-1',
        entryStatus: 'Cleared',
      }),
    ];
    seedVault(data);

    function CleanupHarness() {
      const [open, setOpen] = useState(false);
      const { data: liveData } = useFinance();
      return (
        <div>
          <button type="button" id="trigger-cleanup" onClick={() => setOpen(true)}>
            Open Cleanup
          </button>
          <ConflictCleanupModal isOpen={open} onClose={() => setOpen(false)} />
          <output data-testid="cleanup-txns">
            {liveData.transactions.map((t) => `${t.id}:${t.date}`).join('|')}
          </output>
        </div>
      );
    }

    render(
      <FinanceProvider>
        <CleanupHarness />
      </FinanceProvider>,
    );

    const trigger = document.getElementById('trigger-cleanup') as HTMLButtonElement;
    trigger.focus();
    fireEvent.click(trigger);

    await waitFor(() => {
      expect(document.getElementById('modal-conflict-cleanup')).toBeTruthy();
    });
    expect(document.activeElement?.id).toBe('btn-close-conflict-cleanup');
    expect(screen.getByText('Overlapping Statements')).toBeTruthy();
    expect(document.getElementById('btn-cleanup-delete-tap-tap-clean-1')).toBeTruthy();
    expect(document.getElementById('btn-cleanup-delete-tap-clean-1')?.textContent).toContain(
      'Delete Bank',
    );

    // Toggle post-date and merge tap_vs_bank
    fireEvent.click(document.getElementById('chk-cleanup-postdate-tap-clean-1')!);
    fireEvent.click(document.getElementById('btn-cleanup-merge-tap-clean-1')!);
    await waitFor(() => {
      expect(screen.getByTestId('cleanup-txns').textContent).toContain(
        'tap-clean-1:2026-12-17',
      );
    });
    expect(screen.getByTestId('cleanup-txns').textContent).not.toContain('bank-clean-1');

    // Close modal and assert focus restored to trigger
    fireEvent.click(document.getElementById('btn-close-conflict-cleanup')!);
    await waitFor(() => {
      expect(document.getElementById('modal-conflict-cleanup')).toBeNull();
    });
    expect(document.activeElement?.id).toBe('trigger-cleanup');
  });
});
