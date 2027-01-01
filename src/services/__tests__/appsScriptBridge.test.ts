import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  appendQuickAddViaBridge,
  buildQuickAddShortcutJsonTemplate,
  downloadDriveFileViaBridge,
  fetchWorkbookViaBridge,
  initializeWorkbookViaBridge,
  listDriveStatementFilesViaBridge,
  pingAppsScriptBridge,
  syncWorkbookViaBridge,
  validateAppendQuickAddInput,
  validateQuickAddShortcutToken,
  verifyDriveFolderViaBridge,
} from '../appsScriptBridge';
import { createStarterSingaporeData } from '../demoData';
import { ALL_WORKBOOK_TABS } from '../sheetsSchema';

const TEST_BRIDGE_URL =
  'https://script.google.com/macros/s/AKfycbxTestBridgeId1234567890abcdef/exec';
const TEST_SECRET = 'MeridianSecretKey_ForUnitTests_256BitValue99';
const TEST_SHORTCUT_TOKEN = 'MeridianShortcutToken_ForUnitTests_256BitValue77';

describe('appsScriptBridge', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sends CORS simple text/plain POST payloads and verifies bridge ping', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          spreadsheetId: 'sheet-123',
          title: 'Family Workbook',
          url: 'https://docs.google.com/spreadsheets/d/sheet-123/edit',
          tabTitles: ['Transactions', 'Recurring'],
          driveReady: true,
          allowedFolderLocked: true,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const res = await pingAppsScriptBridge(TEST_BRIDGE_URL, TEST_SECRET);
    expect(res.spreadsheetId).toBe('sheet-123');
    expect(res.driveReady).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [calledUrl, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(calledUrl).toBe(TEST_BRIDGE_URL);
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({
      'Content-Type': 'text/plain;charset=utf-8',
    });
    expect(JSON.parse(String(init.body))).toEqual({
      secret: TEST_SECRET,
      action: 'ping',
    });
  });

  it('rejects non-script.google.com URLs and weak secrets before network calls', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      pingAppsScriptBridge('https://evil.example.com/exec', TEST_SECRET),
    ).rejects.toThrow(/script\.google\.com/);
    await expect(pingAppsScriptBridge(TEST_BRIDGE_URL, 'short')).rejects.toThrow(
      /32/,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('redacts bridge secret from thrown transport and server errors', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValue(new Error(`Request failed with token=${TEST_SECRET}`));
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      pingAppsScriptBridge(TEST_BRIDGE_URL, TEST_SECRET),
    ).rejects.toThrow(/\[REDACTED\]/);

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            ok: false,
            error: `Bad secret ${TEST_SECRET}`,
          }),
          { status: 200 },
        ),
      ),
    );

    try {
      await pingAppsScriptBridge(TEST_BRIDGE_URL, TEST_SECRET);
      expect.unreachable('Expected error');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      expect(msg).not.toContain(TEST_SECRET);
      expect(msg).toContain('[REDACTED]');
    }
  });

  it('fetches and syncs workbooks including Settings and hidden Price_History', async () => {
    const starter = createStarterSingaporeData();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            spreadsheetId: 'sheet-abc',
            title: 'Meridian Live',
            url: 'https://docs.google.com/spreadsheets/d/sheet-abc/edit',
            tabTitles: ['Transactions', 'Budgets', 'Recurring'],
            rawTabs: {
              Transactions: [
                [
                  'ID',
                  'Date',
                  'Type',
                  'Category',
                  'Amount_SGD',
                  'Note',
                  'RecurringID',
                  'SplitGroupID',
                  'Account',
                  'ImportSource',
                  'ExternalRef',
                  'EntryStatus',
                  'Subcategory',
                ],
                [
                  't1',
                  '2026-12-10',
                  'Expense',
                  'Food & Dining',
                  '12.50',
                  'Hawker lunch',
                  '',
                  '',
                  'DBS Multiplier',
                  '',
                  '',
                  'Cleared',
                  'Hawker',
                ],
              ],
            },
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            spreadsheetId: 'sheet-abc',
            title: 'Meridian Live',
            lastSyncedAt: '2026-12-15T06:00:00.000Z',
          }),
          { status: 200 },
        ),
      );
    vi.stubGlobal('fetch', fetchMock);

    const cfg = { webAppUrl: TEST_BRIDGE_URL, secret: TEST_SECRET };
    const wb = await fetchWorkbookViaBridge(cfg);
    expect(wb.spreadsheetId).toBe('sheet-abc');
    expect(wb.data.transactions[0]?.note).toBe('Hawker lunch');

    const syncRes = await syncWorkbookViaBridge(cfg, starter, {
      settings: { theme_mode: 'dark' },
      includePriceHistory: true,
    });
    expect(syncRes.lastSyncedAt).toBe('2026-12-15T06:00:00.000Z');

    const [, syncInit] = fetchMock.mock.calls[1] as [string, RequestInit];
    const body = JSON.parse(String(syncInit.body)) as {
      action: string;
      ensureTabs: Array<{ name: string; hidden?: boolean }>;
      updates: Array<{ tab: string }>;
    };
    expect(body.action).toBe('syncWorkbook');
    for (const tab of ALL_WORKBOOK_TABS) {
      expect(body.ensureTabs.some((t) => t.name === tab)).toBe(true);
    }
    expect(body.ensureTabs.some((t) => t.name === 'Settings')).toBe(true);
    expect(
      body.ensureTabs.some((t) => t.name === 'Price_History' && t.hidden === true),
    ).toBe(true);
    expect(body.updates.some((u) => u.tab === 'Recurring')).toBe(true);
  });

  it('bootstraps a blank workbook via repairWorkbook with all 8 tabs, formulas, and optional v3 tabs', async () => {
    const starter = createStarterSingaporeData();
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ok: true,
          spreadsheetId: 'sheet-blank-1',
          title: 'Untitled spreadsheet',
          url: 'https://docs.google.com/spreadsheets/d/sheet-blank-1/edit',
          lastSyncedAt: '2026-12-19T00:00:00.000Z',
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const cfg = { webAppUrl: TEST_BRIDGE_URL, secret: TEST_SECRET };
    const res = await initializeWorkbookViaBridge(cfg, starter, {
      settings: { theme_mode: 'dark', density_mode: 'standard' },
      includePriceHistory: true,
    });
    expect(res.spreadsheetId).toBe('sheet-blank-1');
    expect(res.title).toBe('Untitled spreadsheet');
    expect(res.initializedAt).toBe('2026-12-19T00:00:00.000Z');

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(String(init.body)) as {
      action: string;
      ensureTabs: Array<{ name: string; hidden?: boolean; headers?: string[] }>;
      clearRanges: Array<{ tab: string; startRow: number; startCol: number; numCols: number }>;
      updates: Array<{
        tab: string;
        startRow: number;
        startCol: number;
        values: (string | number | boolean)[][];
      }>;
    };

    expect(body.action).toBe('repairWorkbook');
    for (const tab of ALL_WORKBOOK_TABS) {
      expect(body.ensureTabs.some((t) => t.name === tab)).toBe(true);
      expect(body.clearRanges.some((r) => r.tab === tab)).toBe(true);
      expect(
        body.updates.some((u) => u.tab === tab && u.startRow === 1 && u.startCol === 1),
      ).toBe(true);
    }
    expect(body.ensureTabs.some((t) => t.name === 'Settings')).toBe(true);
    expect(body.clearRanges.some((r) => r.tab === 'Settings')).toBe(true);
    expect(body.updates.some((u) => u.tab === 'Settings')).toBe(true);
    expect(
      body.ensureTabs.some((t) => t.name === 'Price_History' && t.hidden === true),
    ).toBe(true);
    expect(body.clearRanges.some((r) => r.tab === 'Price_History')).toBe(true);
    if (starter.netWorthLog && starter.netWorthLog.length > 0) {
      expect(body.ensureTabs.some((t) => t.name === 'NetWorth_Log')).toBe(true);
      expect(body.clearRanges.some((r) => r.tab === 'NetWorth_Log')).toBe(true);
      expect(body.updates.some((u) => u.tab === 'NetWorth_Log')).toBe(true);
    }

    const budgetsFormulaUpdate = body.updates.find(
      (u) => u.tab === 'Budgets' && u.startRow === 2 && u.startCol === 5,
    );
    expect(budgetsFormulaUpdate).toBeDefined();
    expect(budgetsFormulaUpdate?.values).toHaveLength(starter.budgets.length);
    expect(String(budgetsFormulaUpdate?.values[0]?.[0] ?? '')).toContain('=IF(');

    const holdingsFormulaUpdate = body.updates.find(
      (u) => u.tab === 'Holdings' && u.startRow === 2 && u.startCol === 1,
    );
    expect(holdingsFormulaUpdate).toBeDefined();
    expect(holdingsFormulaUpdate?.values).toHaveLength(40);
    expect(String(holdingsFormulaUpdate?.values[0]?.[0] ?? '')).toContain('=');

    const txnDataUpdate = body.updates.find(
      (u) => u.tab === 'Transactions' && u.startRow === 2 && u.startCol === 1,
    );
    expect(txnDataUpdate).toBeDefined();
    expect(txnDataUpdate?.values.length).toBe(starter.transactions.length);
  });

  it('verifies, lists, and downloads Google Drive statements via bridge', async () => {
    const base64Csv = btoa('Date,Description,Amount\n2026-12-01,NETFLIX,21.98\n');
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            folderId: '1AbC_FolderIdExample9876543210',
            folderName: 'SG Statements',
            folderUrl: 'https://drive.google.com/drive/folders/1AbC_FolderIdExample9876543210',
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            folderId: '1AbC_FolderIdExample9876543210',
            folderName: 'SG Statements',
            folderUrl: 'https://drive.google.com/drive/folders/1AbC_FolderIdExample9876543210',
            files: [
              {
                id: 'file-1',
                name: 'uob_dec.csv',
                mimeType: 'text/csv',
                sizeBytes: 42,
                modifiedTime: '2026-12-10T00:00:00.000Z',
              },
            ],
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            id: 'file-1',
            name: 'uob_dec.csv',
            mimeType: 'text/csv',
            sizeBytes: 42,
            base64: base64Csv,
          }),
          { status: 200 },
        ),
      );
    vi.stubGlobal('fetch', fetchMock);

    const cfg = { webAppUrl: TEST_BRIDGE_URL, secret: TEST_SECRET };
    const folder = await verifyDriveFolderViaBridge(
      cfg,
      'https://drive.google.com/drive/folders/1AbC_FolderIdExample9876543210',
    );
    expect(folder.folderName).toBe('SG Statements');

    const listed = await listDriveStatementFilesViaBridge(cfg, folder.folderId);
    expect(listed.files).toHaveLength(1);

    const file = await downloadDriveFileViaBridge(
      cfg,
      folder.folderId,
      listed.files[0],
    );
    expect(file.name).toBe('uob_dec.csv');
    expect(await file.text()).toContain('NETFLIX');
  });

  it('validates shortcut tokens and sanitizes appendQuickAdd payloads', () => {
    expect(validateQuickAddShortcutToken(TEST_SHORTCUT_TOKEN)).toBe(true);
    expect(validateQuickAddShortcutToken('short')).toBe(false);
    expect(validateQuickAddShortcutToken('has whitespace in token value 1234567890')).toBe(false);
    expect(validateQuickAddShortcutToken('')).toBe(false);

    const result = validateAppendQuickAddInput({
      amount: 'S$4.50',
      merchant: '=Synthetic Cafe',
      card: '+Card',
      source: 'Apple Pay',
      date: '2027-01-10',
      type: 'expense',
      category: '@Dining',
      note: '-Note',
      externalRef: '=ref',
      owner: 'Owner Synth',
    });
    expect(result.valid).toBe(true);
    expect(result.normalized).toMatchObject({
      amount: 4.5,
      merchant: "'=Synthetic Cafe",
      card: "'+Card",
      source: 'Apple Pay',
      date: '2027-01-10',
      type: 'Expense',
      category: "'@Dining",
      note: "'-Note",
      externalRef: "'=ref",
      owner: 'Owner Synth',
    });

    const defaults = validateAppendQuickAddInput({
      amount: 7,
      merchant: 'Synthetic Merchant',
    });
    expect(defaults.valid).toBe(true);
    expect(defaults.normalized?.source).toBe('Apple Pay');
    expect(defaults.normalized?.type).toBe('Expense');

    for (const bad of [
      {},
      { amount: 0, merchant: 'Synthetic' },
      { amount: -5, merchant: 'Synthetic' },
      { amount: 2_000_000, merchant: 'Synthetic' },
      { amount: 5, merchant: '   ' },
      { amount: 5, merchant: 'Synthetic', date: '2027-02-31' },
      { amount: 5, merchant: 'Synthetic', type: 'Transfer' },
    ]) {
      expect(validateAppendQuickAddInput(bad).valid).toBe(false);
    }
  });

  it('builds a zero-PII JSON template for iOS Shortcuts background append without static externalRef', () => {
    const template = buildQuickAddShortcutJsonTemplate();
    const parsed = JSON.parse(template) as Record<string, string>;
    expect(parsed).toEqual({
      action: 'appendQuickAdd',
      shortcutToken: '[MERIDIAN_SHORTCUT_TOKEN]',
      amount: '[Amount]',
      merchant: '[Merchant]',
      card: '[Card]',
      source: 'Apple Pay',
      date: '[Date]',
    });
    expect(parsed.externalRef).toBeUndefined();
    expect(template).not.toContain('externalRef');
    expect(template).not.toContain('applepay-');
    expect(template).not.toMatch(/@|[0-9]{12,}/);
  });

  it('posts appendQuickAdd with shortcutToken (never bridge secret) and supports duplicate retries', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            appended: true,
            duplicate: false,
            transactionId: 'txn-synth-1',
            externalRef: 'applepay-synth-1',
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            appended: false,
            duplicate: true,
            externalRef: 'applepay-synth-1',
          }),
          { status: 200 },
        ),
      );
    vi.stubGlobal('fetch', fetchMock);

    const input = {
      amount: 7.5,
      merchant: 'Synthetic Merchant',
      card: 'Synthetic Card',
      source: 'Apple Pay',
      date: '2027-01-10',
      externalRef: 'applepay-synth-1',
    };
    const first = await appendQuickAddViaBridge(
      TEST_BRIDGE_URL,
      TEST_SHORTCUT_TOKEN,
      input,
    );
    expect(first).toEqual({
      ok: true,
      appended: true,
      duplicate: false,
      transactionId: 'txn-synth-1',
      externalRef: 'applepay-synth-1',
    });

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({
      'Content-Type': 'text/plain;charset=utf-8',
    });
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(body).toMatchObject({
      action: 'appendQuickAdd',
      shortcutToken: TEST_SHORTCUT_TOKEN,
      amount: 7.5,
      merchant: 'Synthetic Merchant',
      card: 'Synthetic Card',
      source: 'Apple Pay',
      date: '2027-01-10',
      externalRef: 'applepay-synth-1',
      type: 'Expense',
    });
    expect(body.secret).toBeUndefined();

    const second = await appendQuickAddViaBridge(
      TEST_BRIDGE_URL,
      TEST_SHORTCUT_TOKEN,
      input,
    );
    expect(second.ok).toBe(true);
    expect(second.appended).toBe(false);
    expect(second.duplicate).toBe(true);
  });

  it('rejects invalid URL/token/payload before network and redacts shortcut tokens from errors', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      appendQuickAddViaBridge('https://evil.example.com/exec', TEST_SHORTCUT_TOKEN, {
        amount: 5,
        merchant: 'Synthetic',
      }),
    ).rejects.toThrow(/script\.google\.com/);
    await expect(
      appendQuickAddViaBridge(TEST_BRIDGE_URL, 'short', {
        amount: 5,
        merchant: 'Synthetic',
      }),
    ).rejects.toThrow(/32/);
    await expect(
      appendQuickAddViaBridge(TEST_BRIDGE_URL, TEST_SHORTCUT_TOKEN, {
        amount: 0,
        merchant: 'Synthetic',
      }),
    ).rejects.toThrow(/amount/i);
    expect(fetchMock).not.toHaveBeenCalled();

    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockRejectedValue(new Error(`Request failed token=${TEST_SHORTCUT_TOKEN}`)),
    );
    await expect(
      appendQuickAddViaBridge(TEST_BRIDGE_URL, TEST_SHORTCUT_TOKEN, {
        amount: 5,
        merchant: 'Synthetic',
      }),
    ).rejects.toThrow(/\[REDACTED\]/);

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({ ok: false, error: `Bad token ${TEST_SHORTCUT_TOKEN}` }),
          { status: 200 },
        ),
      ),
    );
    try {
      await appendQuickAddViaBridge(TEST_BRIDGE_URL, TEST_SHORTCUT_TOKEN, {
        amount: 5,
        merchant: 'Synthetic',
      });
      expect.unreachable('Expected error');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      expect(msg).not.toContain(TEST_SHORTCUT_TOKEN);
      expect(msg).toContain('[REDACTED]');
    }
  });

  it('parses real iOS Apple Pay currency strings (SGD 7.80, S$ 7.80, $ 12.50)', () => {
    expect(
      validateAppendQuickAddInput({ amount: 'SGD 7.80', merchant: 'Test' }).normalized?.amount,
    ).toBe(7.8);
    expect(
      validateAppendQuickAddInput({ amount: 'S$ 7.80', merchant: 'Test' }).normalized?.amount,
    ).toBe(7.8);
    expect(
      validateAppendQuickAddInput({ amount: '$ 12.50', merchant: 'Test' }).normalized?.amount,
    ).toBe(12.5);
  });
});
