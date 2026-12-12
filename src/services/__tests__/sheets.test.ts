import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppDataState } from '../../types/finance';
import { exportAllTabsCsvBundle, exportTabCsv } from '../csvExport';
import {
  createBlankTemplateData,
  createCorruptedDemoRawTabs,
  createStarterSingaporeData,
} from '../demoData';
import {
  getValidToken,
  isSignedIn,
  signInWithGoogle,
  signOutGoogle,
} from '../googleAuth';
import {
  cloneCleanToNewSheet,
  diagnoseWorkbook,
  repairSpreadsheetInPlace,
  salvageCleanData,
} from '../sheetDoctor';
import {
  createFreshSpreadsheet,
  fetchWorkbook,
  SheetsApiError,
  syncAllInputTabs,
} from '../sheetsApi';
import {
  buildBudgetFormulaRow,
  buildHoldingsFormulaRows,
  INPUT_COLUMN_RANGES,
  parseWorkbookRawTabs,
  REQUIRED_TABS,
  serializeAppDataToTabRows,
  TAB_HEADERS,
} from '../sheetsSchema';
import {
  createSnapshotRecord,
  exportWorkbookJson,
  loadSnapshots,
  MAX_SNAPSHOTS,
  parseImportedWorkbookJson,
  saveSnapshots,
} from '../snapshots';

function appDataToHealthyRawTabs(data: AppDataState): Record<string, string[][]> {
  const serialized = serializeAppDataToTabRows(data);
  return {
    Transactions: [
      [...TAB_HEADERS.Transactions],
      ...serialized.Transactions.map((r) => r.map(String)),
    ],
    Budgets: [
      [...TAB_HEADERS.Budgets],
      ...data.budgets.map((b, idx) => [
        b.id,
        b.category,
        b.bucket,
        String(b.monthlyLimitSgd),
        String(idx * 10),
        String(b.monthlyLimitSgd - idx * 10),
      ]),
    ],
    Recurring: [
      [...TAB_HEADERS.Recurring],
      ...serialized.Recurring.map((r) => r.map((v) => (v === true ? 'TRUE' : v === false ? 'FALSE' : String(v)))),
    ],
    Investment_Txns: [
      [...TAB_HEADERS.Investment_Txns],
      ...serialized.Investment_Txns.map((r) => r.map(String)),
    ],
    Holdings: [
      [...TAB_HEADERS.Holdings],
      ...data.holdingsMeta.map((h) => [
        h.exchangeTicker,
        h.name,
        h.currency,
        String(h.shares),
        String(h.avgCostNative),
        String(h.livePriceNative),
        String(h.dayChangeNative),
        String(h.dayChangePct),
        String(h.high52Native),
        String(h.low52Native),
        h.peRatio === null ? '' : String(h.peRatio),
        h.marketCapDisplay,
        String(h.fxToSgd),
        String(h.marketValueSgd),
        String(h.totalGainSgd),
        String(h.dividendsNative),
        h.sparkline30d.join(','),
      ]),
    ],
    Accounts: [
      [...TAB_HEADERS.Accounts],
      ...serialized.Accounts.map((r) => r.map(String)),
    ],
  };
}

describe('sheetsSchema & formula builders', () => {
  it('defines all 6 required tabs and input-only column ranges excluding Budgets!E:F and Holdings', () => {
    expect(REQUIRED_TABS).toEqual([
      'Transactions',
      'Budgets',
      'Recurring',
      'Investment_Txns',
      'Holdings',
      'Accounts',
    ]);
    expect(INPUT_COLUMN_RANGES).toEqual({
      Transactions: 'A2:H',
      Budgets: 'A2:D',
      Recurring: 'A2:H',
      Investment_Txns: 'A2:I',
      Accounts: 'A2:G',
    });
    expect('Holdings' in INPUT_COLUMN_RANGES).toBe(false);
  });

  it('builds budget formula row tracking non-Income expenses and savings', () => {
    const row = buildBudgetFormulaRow(2, {
      id: 'bgt-1',
      category: '=HDB',
      bucket: 'Needs',
      monthlyLimitSgd: 1800,
    });
    expect(row[0]).toBe('bgt-1');
    expect(row[1]).toBe("'=HDB");
    expect(row[2]).toBe('Needs');
    expect(row[3]).toBe(1800);
    expect(String(row[4])).toContain('SUMIFS(');
    expect(String(row[4])).toContain('"<>Income"');
    expect(String(row[4])).toContain('B2');
    expect(row[5]).toBe('=D2-E2');
  });

  it('builds Holdings formula rows with UNIQUE/FILTER spill in A2 and GOOGLEFINANCE guards', () => {
    const rows = buildHoldingsFormulaRows(5);
    expect(rows).toHaveLength(5);
    expect(rows[0][0]).toBe(
      '=IFERROR(UNIQUE(FILTER(Investment_Txns!D2:D, Investment_Txns!D2:D<>"")), "")',
    );
    expect(rows[1][0]).toBe('');
    expect(String(rows[0][1])).toContain('IF(A2="","",');
    expect(String(rows[0][5])).toContain('GOOGLEFINANCE(A2,"price")');
    expect(String(rows[0][12])).toContain('CURRENCY:');
    expect(String(rows[4][16])).toContain('IF(A6="","",');
  });

  it('parseWorkbookRawTabs parses all 6 tabs and ignores blank rows and Holdings formula errors', () => {
    const starter = createStarterSingaporeData();
    const rawTabs = appDataToHealthyRawTabs(starter);

    // Inject blank rows and formula errors (#N/A, #LOADING..., #REF!) in Holdings
    rawTabs.Transactions.push(['', '', '', '', '', '', '', '']);
    rawTabs.Holdings.push([
      'NYSE:SPY',
      '#LOADING...',
      'USD',
      '10',
      '500',
      '#N/A',
      '#REF!',
      '#LOADING...',
      '#N/A',
      '#N/A',
      '#N/A',
      '#N/A',
      '1.34',
      '#VALUE!',
      '#REF!',
      '0',
      '#N/A',
    ]);
    // Spilled blank row or #N/A ticker row
    rawTabs.Holdings.push(['', '""', '""', '""']);
    rawTabs.Holdings.push(['#N/A', '#N/A']);

    const parsed = parseWorkbookRawTabs(rawTabs);
    expect(parsed.transactions).toHaveLength(starter.transactions.length);
    expect(parsed.budgets).toHaveLength(starter.budgets.length);
    expect(parsed.recurring).toHaveLength(starter.recurring.length);
    expect(parsed.investmentTxns).toHaveLength(starter.investmentTxns.length);
    expect(parsed.accounts).toHaveLength(starter.accounts.length);
    expect(parsed.holdingsMeta).toHaveLength(starter.holdingsMeta.length + 1);

    const spy = parsed.holdingsMeta.find((h) => h.exchangeTicker === 'NYSE:SPY');
    expect(spy).toBeDefined();
    expect(spy?.name).toBe('NYSE:SPY');
    expect(spy?.livePriceNative).toBe(0);
    expect(spy?.peRatio).toBeNull();
    expect(spy?.sparkline30d).toEqual([]);
    expect(spy?.fromLiveFormula).toBe(true);
  });

  it('sanitizes formula-like text on serialization and unsanitizes cleanly on parse', () => {
    const data = createBlankTemplateData();
    data.transactions.push({
      id: 'txn-sec',
      date: '2026-12-11',
      type: 'Expense',
      category: '+Transport',
      amountSgd: 12,
      note: '=CMD|calc',
    });

    const rawTabs = appDataToHealthyRawTabs(data);
    expect(rawTabs.Transactions[1][3]).toBe("'+Transport");
    expect(rawTabs.Transactions[1][5]).toBe("'=CMD|calc");

    const reparsed = parseWorkbookRawTabs(rawTabs);
    expect(reparsed.transactions[0].category).toBe('+Transport');
    expect(reparsed.transactions[0].note).toBe('=CMD|calc');
  });
});

describe('sheetDoctor diagnoseWorkbook & salvageCleanData', () => {
  it('scores a healthy starter workbook at 100 with zero issues', () => {
    const starter = createStarterSingaporeData();
    const rawTabs = appDataToHealthyRawTabs(starter);
    const report = diagnoseWorkbook(rawTabs, [...REQUIRED_TABS]);

    expect(report.status).toBe('healthy');
    expect(report.score).toBe(100);
    expect(report.issues).toEqual([]);
    expect(report.missingTabs).toEqual([]);
    expect(report.corruptedRows).toBe(0);
    expect(report.salvageableRows).toBe(report.totalRowsScanned);
  });

  it('detects missing tabs, #REF!, bad dates, invalid tickers, NaN numbers, and duplicate IDs', () => {
    const corrupted = createCorruptedDemoRawTabs();
    const presentTabs = Object.keys(corrupted);
    const report = diagnoseWorkbook(corrupted, presentTabs);

    expect(report.status).toBe('corrupted');
    expect(report.score).toBeLessThan(60);
    expect(report.missingTabs).toEqual(['Accounts']);

    const codes = new Set(report.issues.map((i) => i.code));
    expect(codes.has('MISSING_TAB')).toBe(true);
    expect(codes.has('FORMULA_ERROR')).toBe(true);
    expect(codes.has('INVALID_DATE')).toBe(true);
    expect(codes.has('INVALID_TICKER')).toBe(true);
    expect(codes.has('INVALID_NUMBER')).toBe(true);
    expect(codes.has('DUPLICATE_ID')).toBe(true);
    expect(report.corruptedRows).toBeGreaterThan(0);
    expect(report.salvageableRows).toBeGreaterThan(0);
  });

  it('detects invalid header rows', () => {
    const rawTabs = appDataToHealthyRawTabs(createBlankTemplateData());
    rawTabs.Transactions = [['Wrong', 'Headers', 'Only']];
    const report = diagnoseWorkbook(rawTabs, [...REQUIRED_TABS]);
    expect(report.issues.some((i) => i.code === 'INVALID_HEADER' && i.tab === 'Transactions')).toBe(
      true,
    );
  });

  it('salvageCleanData recovers valid rows, deduplicates IDs, normalizes tickers, and skips unrecoverable rows', () => {
    const corrupted = createCorruptedDemoRawTabs();
    const salvaged = salvageCleanData(corrupted);

    // Valid txn-ok-1 + first txn-ok-2; duplicate txn-ok-2 and bad-date row skipped
    expect(salvaged.transactions.map((t) => t.id)).toEqual(['txn-ok-1', 'txn-ok-2']);
    expect(salvaged.transactions[1].note).toBe('NTUC FairPrice');

    // Both budgets salvaged (even bgt-ref-2 whose E/F had #REF! because A:D are intact)
    expect(salvaged.budgets.map((b) => b.id)).toEqual(['bgt-ok-1', 'bgt-ref-2']);

    // Recurring recovered
    expect(salvaged.recurring).toHaveLength(1);

    // Investment_Txns: nyse:voo normalized to NYSE:VOO; AAPL + NaN row dropped
    expect(salvaged.investmentTxns).toHaveLength(1);
    expect(salvaged.investmentTxns[0].exchangeTicker).toBe('NYSE:VOO');

    // Missing Accounts tab yields empty array cleanly
    expect(salvaged.accounts).toEqual([]);
  });
});

describe('csvExport OWASP sanitization', () => {
  it('neutralizes formula injection triggers in exported CSV cells', () => {
    const data = createBlankTemplateData();
    data.transactions.push({
      id: 'txn-1',
      date: '2026-12-11',
      type: 'Expense',
      category: '=HYPERLINK("http://evil.example","Click")',
      amountSgd: 25.5,
      note: '+SUM(1,2)',
    });
    data.transactions.push({
      id: 'txn-2',
      date: '2026-12-11',
      type: 'Expense',
      category: '@ADMIN',
      amountSgd: 10,
      note: '-1+1',
    });

    const csv = exportTabCsv('Transactions', data);
    const lines = csv.split('\n');
    expect(lines[0]).toBe(
      'ID,Date,Type,Category,Amount_SGD,Note,RecurringID,SplitGroupID',
    );
    // Formula payloads must start with leading apostrophe (inside quotes if containing commas)
    expect(lines[1]).toContain('"\'=HYPERLINK(""http://evil.example"",""Click"")"');
    expect(lines[1]).toContain('"\'+SUM(1,2)"');
    expect(lines[2]).toContain("'@ADMIN");
    expect(lines[2]).toContain("'-1+1");
  });

  it('exports all 6 tabs in exportAllTabsCsvBundle and rejects unknown tab names', () => {
    const starter = createStarterSingaporeData();
    const bundle = exportAllTabsCsvBundle(starter);
    expect(Object.keys(bundle)).toEqual([...REQUIRED_TABS]);
    expect(bundle.Holdings).toContain('NYSE:VOO');
    expect(bundle.Accounts).toContain('DBS Multiplier');
    expect(() => exportTabCsv('UnknownTab', starter)).toThrow();
  });
});

describe('snapshots & workbook JSON import/export', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('round-trips workbook JSON cleanly', () => {
    const starter = createStarterSingaporeData();
    const json = exportWorkbookJson(starter, 'Singapore 2026');
    const imported = parseImportedWorkbookJson(json);

    expect(imported.sheetTitle).toBe('Singapore 2026');
    expect(imported.data.transactions).toHaveLength(starter.transactions.length);
    expect(imported.data.budgets).toHaveLength(starter.budgets.length);
    expect(imported.data.investmentTxns).toHaveLength(starter.investmentTxns.length);
  });

  it('rejects malformed or invalid workbook JSON', () => {
    expect(() => parseImportedWorkbookJson('{not valid json')).toThrow();
    expect(() => parseImportedWorkbookJson('[]')).toThrow();
    expect(() => parseImportedWorkbookJson('{"foo":"bar"}')).toThrow();
    expect(() =>
      parseImportedWorkbookJson(
        JSON.stringify({
          transactions: [
            {
              id: 't1',
              date: '2026-02-30', // invalid calendar date
              type: 'Expense',
              category: 'Food',
              amountSgd: 10,
              note: '',
            },
          ],
          budgets: [],
          recurring: [],
          investmentTxns: [],
          accounts: [],
        }),
      ),
    ).toThrow();
    expect(() =>
      parseImportedWorkbookJson(
        JSON.stringify({
          transactions: [],
          budgets: [],
          recurring: [],
          investmentTxns: [
            {
              id: 'i1',
              date: '2026-12-01',
              action: 'BUY',
              exchangeTicker: 'AAPL', // missing exchange prefix
              shares: 1,
              pricePerShare: 200,
              fee: 0,
              currency: 'USD',
              note: '',
            },
          ],
          accounts: [],
        }),
      ),
    ).toThrow();
  });

  it('persists max 15 snapshots and supports encrypted PIN-protected storage', async () => {
    const starter = createStarterSingaporeData();
    const many = Array.from({ length: 20 }, (_, idx) =>
      createSnapshotRecord(starter, `Snap ${idx + 1}`, 'manual', 'Meridian'),
    );

    await saveSnapshots(many);
    const loadedPlain = await loadSnapshots();
    expect(loadedPlain).toHaveLength(MAX_SNAPSHOTS);
    expect(loadedPlain[0].label).toBe('Snap 1');

    // Now test PIN-encrypted snapshots
    await saveSnapshots(many.slice(0, 3), '246810');
    await expect(loadSnapshots()).rejects.toThrow(/PIN/i);
    await expect(loadSnapshots('999999')).rejects.toThrow();

    const loadedEncrypted = await loadSnapshots('246810');
    expect(loadedEncrypted).toHaveLength(3);
    expect(loadedEncrypted[0].counts.transactions).toBe(starter.transactions.length);
  });
});

describe('sheetsApi input-range protection and error handling', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('syncAllInputTabs clears and writes ONLY input column ranges without touching Budgets!E:F or Holdings', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({}),
    });
    vi.stubGlobal('fetch', fetchMock);

    const starter = createStarterSingaporeData();
    await syncAllInputTabs('1AbCdEfGhIjKlMnOpQrStUvWxYz123456', 'mock-token', starter);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const clearBody = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(clearBody.ranges).toEqual([
      'Transactions!A2:H',
      'Budgets!A2:D',
      'Recurring!A2:H',
      'Investment_Txns!A2:I',
      'Accounts!A2:G',
    ]);
    expect(clearBody.ranges.some((r: string) => r.includes('Holdings'))).toBe(false);

    const updateBody = JSON.parse(String(fetchMock.mock.calls[1][1]?.body));
    expect(updateBody.valueInputOption).toBe('USER_ENTERED');
    const updatedRanges = updateBody.data.map((d: { range: string }) => d.range);
    expect(updatedRanges).toEqual([
      'Transactions!A2:H',
      'Budgets!A2:D',
      'Recurring!A2:H',
      'Investment_Txns!A2:I',
      'Accounts!A2:G',
    ]);
    const budgetsPayload = updateBody.data.find(
      (d: { range: string }) => d.range === 'Budgets!A2:D',
    );
    expect(budgetsPayload.values[0]).toHaveLength(4);
  });

  it('createFreshSpreadsheet populates headers, budget formulas, and Holdings formulas', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          spreadsheetId: '1AbCdEfGhIjKlMnOpQrStUvWxYz123456',
          spreadsheetUrl: 'https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz123456/edit',
          properties: { title: 'My Meridian' },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({}),
      });
    vi.stubGlobal('fetch', fetchMock);

    const starter = createStarterSingaporeData();
    const record = await createFreshSpreadsheet('mock-token', 'My Meridian', starter);
    expect(record.spreadsheetId).toBe('1AbCdEfGhIjKlMnOpQrStUvWxYz123456');
    expect(record.tabCount).toBe(6);

    const batchUpdateBody = JSON.parse(String(fetchMock.mock.calls[1][1]?.body));
    const holdingsEntry = batchUpdateBody.data.find(
      (d: { range: string }) => d.range === 'Holdings!A2',
    );
    expect(holdingsEntry.values).toHaveLength(40);
    expect(holdingsEntry.values[0][0]).toContain('UNIQUE(FILTER(');
  });

  it('fetchWorkbook throws SheetsApiError on invalid spreadsheet ID or API error', async () => {
    await expect(fetchWorkbook('javascript:alert(1)', 'token')).rejects.toBeInstanceOf(
      SheetsApiError,
    );

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 403,
        json: async () => ({ error: { message: 'Forbidden', status: 'PERMISSION_DENIED' } }),
      }),
    );

    await expect(
      fetchWorkbook('1AbCdEfGhIjKlMnOpQrStUvWxYz123456', 'token'),
    ).rejects.toMatchObject({
      status: 403,
      code: 'PERMISSION_DENIED',
    });
  });

  it('repairSpreadsheetInPlace recreates missing tabs and restores headers & clean rows', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({}),
    });
    vi.stubGlobal('fetch', fetchMock);

    const corrupted = createCorruptedDemoRawTabs();
    const result = await repairSpreadsheetInPlace(
      '1AbCdEfGhIjKlMnOpQrStUvWxYz123456',
      'mock-token',
      corrupted,
      Object.keys(corrupted),
    );

    expect(result.missingTabsCreated).toEqual(['Accounts']);
    expect(result.cleanData.transactions).toHaveLength(2);
    expect(fetchMock).toHaveBeenCalledTimes(3); // addSheet, batchClear, batchUpdate

    const addSheetBody = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(addSheetBody.requests[0].addSheet.properties.title).toBe('Accounts');
  });

  it('cloneCleanToNewSheet creates a fresh workbook with salvaged data', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          spreadsheetId: '1CleanClonedSpreadsheetId1234567',
          spreadsheetUrl: 'https://docs.google.com/spreadsheets/d/1CleanClonedSpreadsheetId1234567/edit',
          properties: { title: 'Recovered Ledger' },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({}),
      });
    vi.stubGlobal('fetch', fetchMock);

    const corrupted = createCorruptedDemoRawTabs();
    const res = await cloneCleanToNewSheet('mock-token', 'Recovered Ledger', corrupted);
    expect(res.sheet.spreadsheetId).toBe('1CleanClonedSpreadsheetId1234567');
    expect(res.cleanData.investmentTxns).toHaveLength(1);
    expect(res.cleanData.investmentTxns[0].exchangeTicker).toBe('NYSE:VOO');
  });
});

describe('googleAuth memory-only OAuth & demoData invariants', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  afterEach(() => {
    signOutGoogle();
    localStorage.clear();
    sessionStorage.clear();
    delete (window as unknown as { google?: unknown }).google;
  });

  it('keeps OAuth token strictly in memory and signs out cleanly', async () => {
    const revokeSpy = vi.fn();
    (window as unknown as { google?: unknown }).google = {
      accounts: {
        oauth2: {
          initTokenClient: vi.fn((cfg: {
            scope: string;
            callback: (r: { access_token: string; expires_in: number }) => void;
          }) => {
            expect(cfg.scope).toBe('https://www.googleapis.com/auth/spreadsheets');
            return {
              requestAccessToken: () =>
                cfg.callback({ access_token: 'mem-only-token', expires_in: 3600 }),
            };
          }),
          revoke: revokeSpy,
        },
      },
    };

    expect(isSignedIn()).toBe(false);
    const token = await signInWithGoogle('12345-abc.apps.googleusercontent.com');
    expect(token).toBe('mem-only-token');
    expect(getValidToken()).toBe('mem-only-token');
    expect(isSignedIn()).toBe(true);
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);

    signOutGoogle();
    expect(getValidToken()).toBeNull();
    expect(isSignedIn()).toBe(false);
    expect(revokeSpy).toHaveBeenCalledWith('mem-only-token', expect.any(Function));
  });

  it('starter Singapore data covers 2026-11 and 2026-12, 11 budgets, 5 recurring, 4 holdings, 3 accounts', () => {
    const starter = createStarterSingaporeData();
    expect(starter.budgets).toHaveLength(11);
    expect(starter.recurring).toHaveLength(5);
    expect(starter.accounts).toHaveLength(3);
    expect(starter.holdingsMeta).toHaveLength(4);
    expect(starter.transactions.some((t) => t.date.startsWith('2026-12'))).toBe(true);
    expect(starter.transactions.some((t) => t.date.startsWith('2026-11'))).toBe(true);
    expect(starter.transactions.some((t) => Boolean(t.splitGroupId))).toBe(true);
  });
});
