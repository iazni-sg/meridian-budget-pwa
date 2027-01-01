import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppDataState } from '../../types/finance';
import { exportAllTabsCsvBundle, exportTabCsv } from '../csvExport';
import {
  createBlankTemplateData,
  createCorruptedDemoRawTabs,
  createStarterSingaporeData,
} from '../demoData';
import {
  authorizeGoogleDriveReadOnly,
  getTokenSessionSnapshot,
  getValidToken,
  hasDriveReadScope,
  hydrateTokenSession,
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
  ensureSchemaV2,
  fetchWorkbook,
  SheetsApiError,
  syncAllInputTabs,
} from '../sheetsApi';
import {
  ALL_WORKBOOK_TABS,
  buildBudgetFormulaRow,
  buildHoldingsFormulaRows,
  INPUT_COLUMN_RANGES,
  parseWorkbookRawTabs,
  REQUIRED_TABS,
  serializeAppDataToTabRows,
  TAB_HEADERS,
  V1_TRANSACTION_HEADERS,
  V2_INPUT_COLUMN_RANGES,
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
    Merchant_Rules: [
      [...TAB_HEADERS.Merchant_Rules],
      ...serialized.Merchant_Rules.map((r) =>
        r.map((v) => (v === true ? 'TRUE' : v === false ? 'FALSE' : String(v))),
      ),
    ],
    Import_Log: [
      [...TAB_HEADERS.Import_Log],
      ...serialized.Import_Log.map((r) => r.map(String)),
    ],
  };
}

describe('sheetsSchema & formula builders', () => {
  it('defines Schema v2 tabs and input-only column ranges excluding Budgets!E:F and Holdings', () => {
    expect(REQUIRED_TABS).toEqual([
      'Transactions',
      'Budgets',
      'Recurring',
      'Investment_Txns',
      'Holdings',
      'Accounts',
    ]);
    expect(ALL_WORKBOOK_TABS).toEqual([
      ...REQUIRED_TABS,
      'Merchant_Rules',
      'Import_Log',
    ]);
    expect(INPUT_COLUMN_RANGES).toEqual({
      Transactions: 'A2:N',
      Budgets: 'A2:D',
      Recurring: 'A2:I',
      Investment_Txns: 'A2:I',
      Accounts: 'A2:J',
    });
    expect(V2_INPUT_COLUMN_RANGES.Merchant_Rules).toBe('A2:F');
    expect(V2_INPUT_COLUMN_RANGES.Import_Log).toBe('A2:I');
    expect('Holdings' in INPUT_COLUMN_RANGES).toBe(false);
  });

  it('builds budget formula row tracking non-Income expenses and excluding Transfer/Excluded', () => {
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
    expect(String(row[4])).toContain('IF(B2=""');
    expect(String(row[4])).toContain('SUMIFS(');
    expect(String(row[4])).toContain('"<>Income"');
    expect(String(row[4])).toContain('"<>Transfer"');
    expect(String(row[4])).toContain('"<>Excluded"');
    expect(String(row[4])).toContain('B2');
    expect(row[5]).toBe('=IF(B2="","",D2-E2)');
  });

  it('builds Holdings formula rows with UNIQUE/FILTER zero-share exclusion in A2 and GOOGLEFINANCE guards', () => {
    const rows = buildHoldingsFormulaRows(5);
    expect(rows).toHaveLength(5);
    expect(rows[0][0]).toBe(
      '=IFERROR(LET(t, UNIQUE(FILTER(Investment_Txns!D2:D, Investment_Txns!D2:D<>"")), FILTER(t, BYROW(t, LAMBDA(x, SUMIFS(Investment_Txns!$E$2:$E,Investment_Txns!$D$2:$D,x,Investment_Txns!$C$2:$C,"BUY")-SUMIFS(Investment_Txns!$E$2:$E,Investment_Txns!$D$2:$D,x,Investment_Txns!$C$2:$C,"SELL")>0.0001)))), "")',
    );
    expect(rows[1][0]).toBe('');
    expect(String(rows[0][1])).toContain('IF(A2="","",');
    expect(String(rows[0][5])).toContain('GOOGLEFINANCE(A2,"price")');
    expect(String(rows[0][12])).toContain('CURRENCY:');
    expect(String(rows[4][16])).toContain('IF(A6="","",');
  });

  it('parseWorkbookRawTabs parses Schema v2 tabs, DIVIDEND shares=0, and ignores Holdings formula errors', () => {
    const starter = createStarterSingaporeData();
    starter.investmentTxns.push({
      id: 'inv-div-zero',
      date: '2026-12-10',
      action: 'DIVIDEND',
      exchangeTicker: 'NYSE:VOO',
      shares: 0,
      pricePerShare: 18.5,
      fee: 0,
      currency: 'USD',
      note: '[IBKR] Dividend',
    });
    const rawTabs = appDataToHealthyRawTabs(starter);

    // Inject blank rows and formula errors (#N/A, #LOADING..., #REF!) in Holdings
    rawTabs.Transactions.push(['', '', '', '', '', '', '', '', '', '', '', '']);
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
    expect(parsed.merchantRules).toHaveLength(starter.merchantRules.length);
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
  it('scores a healthy Schema v2 8-tab workbook at 100 with zero issues', () => {
    const starter = createStarterSingaporeData();
    const rawTabs = appDataToHealthyRawTabs(starter);
    const report = diagnoseWorkbook(rawTabs, [...ALL_WORKBOOK_TABS]);

    expect(report.status).toBe('healthy');
    expect(report.score).toBe(100);
    expect(report.issues).toEqual([]);
    expect(report.missingTabs).toEqual([]);
    expect(report.corruptedRows).toBe(0);
    expect(report.salvageableRows).toBe(report.totalRowsScanned);
  });

  it('recognizes a legacy v1 6-tab sheet as healthy with SCHEMA_UPGRADE_AVAILABLE info notice', () => {
    const starter = createStarterSingaporeData();
    const v2Tabs = appDataToHealthyRawTabs(starter);
    const v1Tabs: Record<string, string[][]> = {
      Transactions: [
        [...V1_TRANSACTION_HEADERS],
        ...v2Tabs.Transactions.slice(1).map((r) => r.slice(0, 8)),
      ],
      Budgets: v2Tabs.Budgets,
      Recurring: v2Tabs.Recurring,
      Investment_Txns: v2Tabs.Investment_Txns,
      Holdings: v2Tabs.Holdings,
      Accounts: v2Tabs.Accounts,
    };

    const report = diagnoseWorkbook(v1Tabs, [...REQUIRED_TABS]);
    expect(report.status).toBe('healthy');
    expect(report.score).toBe(100);
    expect(report.issues.some((i) => i.code === 'SCHEMA_UPGRADE_AVAILABLE')).toBe(true);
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
    const report = diagnoseWorkbook(rawTabs, [...ALL_WORKBOOK_TABS]);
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
      'ID,Date,Type,Category,Amount_SGD,Note,RecurringID,SplitGroupID,Account,ImportSource,ExternalRef,EntryStatus,Subcategory,Owner',
    );
    // Formula payloads must start with leading apostrophe (inside quotes if containing commas)
    expect(lines[1]).toContain('"\'=HYPERLINK(""http://evil.example"",""Click"")"');
    expect(lines[1]).toContain('"\'+SUM(1,2)"');
    expect(lines[2]).toContain("'@ADMIN");
    expect(lines[2]).toContain("'-1+1");
  });

  it('uses optional currentMonth/nowIso for deterministic Budgets and Settings CSV output', () => {
    const starter = createStarterSingaporeData();
    const decCsv = exportTabCsv('Budgets', starter, { currentMonth: '2026-12' });
    const janCsv = exportTabCsv('Budgets', starter, { currentMonth: '2027-01' });
    expect(decCsv).toContain('bgt-hdb,HDB / Rent,Needs,1800,1800,0,FALSE,');
    expect(janCsv).toContain('bgt-hdb,HDB / Rent,Needs,1800,0,1800,FALSE,');
    const settingsCsv = exportTabCsv(
      'Settings',
      { ...starter, settings: { theme_mode: 'dark' } },
      { nowIso: '2026-12-19T00:00:00.000Z' },
    );
    expect(settingsCsv).toContain('theme_mode,dark,2026-12-19T00:00:00.000Z');
  });

  it('exports all 8 Schema v2 tabs in exportAllTabsCsvBundle and rejects unknown tab names', () => {
    const starter = createStarterSingaporeData();
    const bundle = exportAllTabsCsvBundle(starter);
    expect(Object.keys(bundle)).toEqual([...ALL_WORKBOOK_TABS]);
    expect(bundle.Holdings).toContain('NYSE:VOO');
    expect(bundle.Accounts).toContain('DBS Multiplier');
    expect(bundle.Merchant_Rules).toContain('FAIRPRICE');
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
    const fetchMock = vi
      .fn()
      // 1. ensureSchemaV2 metadata GET
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          sheets: ALL_WORKBOOK_TABS.map((title) => ({ properties: { title } })),
        }),
      })
      // 2. ensureSchemaV2 header/formula check GET
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          valueRanges: [
            { values: [[...TAB_HEADERS.Transactions]] },
            {
              values: [
                [
                  '=IF(B2="","",SUMIFS(Transactions!$E$2:$E, Transactions!$L$2:$L, "<>Transfer"))',
                ],
              ],
            },
          ],
        }),
      })
      // 3. batchClear
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({}),
      })
      // 4. batchUpdate
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({}),
      });
    vi.stubGlobal('fetch', fetchMock);

    const starter = createStarterSingaporeData();
    await syncAllInputTabs('1AbCdEfGhIjKlMnOpQrStUvWxYz123456', 'mock-token', starter);

    expect(fetchMock).toHaveBeenCalledTimes(4);
    const clearBody = JSON.parse(String(fetchMock.mock.calls[2][1]?.body));
    expect(clearBody.ranges).toEqual([
      'Transactions!A2:N',
      'Budgets!A2:D',
      'Recurring!A2:I',
      'Investment_Txns!A2:I',
      'Accounts!A2:J',
      'Merchant_Rules!A2:F',
      'Import_Log!A2:I',
      `Budgets!E${2 + starter.budgets.length}:F`,
      'Budgets!G2:H',
    ]);
    expect(clearBody.ranges.some((r: string) => r.includes('Holdings'))).toBe(false);

    const updateBody = JSON.parse(String(fetchMock.mock.calls[3][1]?.body));
    expect(updateBody.valueInputOption).toBe('USER_ENTERED');
    const updatedRanges = updateBody.data.map((d: { range: string }) => d.range);
    expect(updatedRanges).toEqual([
      'Transactions!A2:N',
      'Budgets!A2:D',
      'Recurring!A2:I',
      'Investment_Txns!A2:I',
      'Accounts!A2:J',
      'Merchant_Rules!A2:F',
      `Budgets!E2:F${1 + starter.budgets.length}`,
      `Budgets!G2:H${1 + starter.budgets.length}`,
    ]);
    const budgetsPayload = updateBody.data.find(
      (d: { range: string }) => d.range === 'Budgets!A2:D',
    );
    expect(budgetsPayload.values[0]).toHaveLength(4);
  });

  it('ensureSchemaV2 adds Merchant_Rules & Import_Log, extends Transactions!A1:L1, and updates Budgets SUMIFS', async () => {
    const fetchMock = vi
      .fn()
      // 1. Metadata GET (legacy v1 6-tab sheet)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          sheets: REQUIRED_TABS.map((title) => ({ properties: { title } })),
        }),
      })
      // 2. batchUpdate addSheet
      .mockResolvedValueOnce({ ok: true, json: async () => ({}) })
      // 3. header + formula check GET
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          valueRanges: [
            { values: [[...V1_TRANSACTION_HEADERS]] },
            { values: [['=SUMIFS(Transactions!$E$2:$E, Transactions!$D$2:$D, B2)']] },
          ],
        }),
      })
      // 4. values:batchUpdate headers + Budgets!E2:F
      .mockResolvedValueOnce({ ok: true, json: async () => ({}) });
    vi.stubGlobal('fetch', fetchMock);

    const starter = createStarterSingaporeData();
    const res = await ensureSchemaV2(
      '1AbCdEfGhIjKlMnOpQrStUvWxYz123456',
      'mock-token',
      starter.budgets,
    );

    expect(res.upgraded).toBe(true);
    expect(res.addedTabs).toEqual(['Merchant_Rules', 'Import_Log']);
    const writeBody = JSON.parse(String(fetchMock.mock.calls[3][1]?.body));
    const ranges = writeBody.data.map((d: { range: string }) => d.range);
    expect(ranges).toContain('Transactions!A1');
    expect(ranges).toContain('Merchant_Rules!A1');
    expect(ranges).toContain('Import_Log!A1');
    expect(ranges.some((r: string) => r.startsWith('Budgets!E2:F'))).toBe(true);
  });

  it('createFreshSpreadsheet populates 8 Schema v2 tabs, headers, budget formulas, and Holdings formulas', async () => {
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
    expect(record.tabCount).toBe(8);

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

    expect(result.missingTabsCreated).toEqual(['Accounts', 'Merchant_Rules', 'Import_Log']);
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

  it('requests incremental drive.readonly only via authorizeGoogleDriveReadOnly and validates granted scope', async () => {
    (window as unknown as { google?: unknown }).google = {
      accounts: {
        oauth2: {
          initTokenClient: vi.fn((cfg: {
            scope: string;
            include_granted_scopes?: boolean;
            callback: (r: { access_token: string; expires_in: number; scope?: string }) => void;
          }) => {
            expect(cfg.scope).toContain('https://www.googleapis.com/auth/spreadsheets');
            expect(cfg.scope).toContain('https://www.googleapis.com/auth/drive.readonly');
            expect(cfg.include_granted_scopes).toBe(true);
            return {
              requestAccessToken: () =>
                cfg.callback({
                  access_token: 'drive-mem-token',
                  expires_in: 3600,
                  scope:
                    'https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive.readonly',
                }),
            };
          }),
          revoke: vi.fn(),
        },
      },
    };

    expect(hasDriveReadScope()).toBe(false);
    const tok = await authorizeGoogleDriveReadOnly('12345-abc.apps.googleusercontent.com');
    expect(tok).toBe('drive-mem-token');
    expect(hasDriveReadScope()).toBe(true);

    signOutGoogle();
    expect(hasDriveReadScope()).toBe(false);

    // Rejects partial consent where user unchecked drive.readonly
    (window as unknown as { google?: unknown }).google = {
      accounts: {
        oauth2: {
          initTokenClient: vi.fn((cfg: {
            callback: (r: { access_token: string; expires_in: number; scope?: string }) => void;
          }) => ({
            requestAccessToken: () =>
              cfg.callback({
                access_token: 'sheets-only-token',
                expires_in: 3600,
                scope: 'https://www.googleapis.com/auth/spreadsheets',
              }),
          })),
          revoke: vi.fn(),
        },
      },
    };

    await expect(
      authorizeGoogleDriveReadOnly('12345-abc.apps.googleusercontent.com'),
    ).rejects.toThrow(/Drive read-only permission was not granted/i);
  });

  it('starter Singapore data covers 2026-11 and 2026-12, 11 budgets, 6 recurring, 4 holdings, 8 accounts', () => {
    const starter = createStarterSingaporeData();
    expect(starter.budgets).toHaveLength(11);
    expect(starter.recurring).toHaveLength(6);
    expect(starter.accounts).toHaveLength(8);
    expect(starter.holdingsMeta).toHaveLength(4);
    expect(starter.transactions.some((t) => t.date.startsWith('2026-12'))).toBe(true);
    expect(starter.transactions.some((t) => t.date.startsWith('2026-11'))).toBe(true);
    expect(starter.transactions.some((t) => Boolean(t.splitGroupId))).toBe(true);
  });
});

import {
  createDefaultLayoutConfig,
  getOrderedVisibleCards,
  moveArrayItem,
  parseLayoutConfigJson,
  sanitizeLayoutConfig,
  serializeLayoutConfig,
} from '../layoutConfig';
import { serializeSettingsRows, V3_TAB_HEADERS } from '../sheetsSchema';

describe('layoutConfig & optional Schema v3 Settings tab', () => {
  it('defaults Overview to centre slot index 2 and protects card/tab invariants', () => {
    const def = createDefaultLayoutConfig();
    expect(def.tabOrder).toEqual([
      'home',
      'accounts',
      'overview',
      'budgets',
      'vault',
    ]);
    expect(def.tabOrder[2]).toBe('overview');
    expect(def.heroTab).toBe('home');

    const moved = moveArrayItem(def.tabOrder, 2, 0);
    expect(moved[0]).toBe('overview');

    // Sanitizes malformed inputs & never allows all cards on a tab to be hidden
    const sanitized = sanitizeLayoutConfig({
      tabOrder: ['overview', 'overview', 'invalid' as unknown as 'vault'],
      hiddenCards: {
        overview: [
          'activity-summary',
          'activity-scheduled',
          'activity-feed',
        ],
      },
    });
    expect(sanitized.tabOrder).toHaveLength(5);
    expect(new Set(sanitized.tabOrder).size).toBe(5);
    expect(getOrderedVisibleCards(sanitized, 'overview').length).toBeGreaterThanOrEqual(
      1,
    );

    const json = serializeLayoutConfig(sanitized);
    expect(parseLayoutConfigJson(json)?.tabOrder).toEqual(sanitized.tabOrder);
  });

  it('parses and exports optional Settings tab safely while leaving v1/v2 sheets healthy when absent', () => {
    const starter = createStarterSingaporeData();
    const rawTabs = {
      Transactions: [[...TAB_HEADERS.Transactions]],
      Budgets: [[...TAB_HEADERS.Budgets]],
      Recurring: [[...TAB_HEADERS.Recurring]],
      Investment_Txns: [[...TAB_HEADERS.Investment_Txns]],
      Holdings: [[...TAB_HEADERS.Holdings]],
      Accounts: [[...TAB_HEADERS.Accounts]],
      Merchant_Rules: [[...TAB_HEADERS.Merchant_Rules]],
      Import_Log: [[...TAB_HEADERS.Import_Log]],
      Settings: [
        [...V3_TAB_HEADERS.Settings],
        ['theme_mode', 'light', '2026-12-12T00:00:00Z'],
        ['=formula_key', '+malicious', '2026-12-12T00:00:00Z'],
      ],
    };

    const parsed = parseWorkbookRawTabs(rawTabs);
    expect(parsed.settings?.theme_mode).toBe('light');

    const serialized = serializeSettingsRows({ '=k': '=SUM(1,2)' });
    expect(serialized[0][0]).toBe("'=k");
    expect(serialized[0][1]).toBe("'=SUM(1,2)");

    const csv = exportTabCsv('Settings', {
      ...starter,
      settings: { theme_mode: 'dark', test_payload: '=CMD' },
    });
    expect(csv.split('\n')[0]).toBe('Key,Value,UpdatedAt');
    expect(csv).toContain("'=CMD");

    // Bad Settings header warns if Settings tab is present, while absent Settings does not penalize v2
    const healthyV2Report = diagnoseWorkbook(rawTabs, [...ALL_WORKBOOK_TABS]);
    expect(healthyV2Report.status).toBe('healthy');

    rawTabs.Settings[0] = ['BadHeader'];
    const v3WarnReport = diagnoseWorkbook(rawTabs, [
      ...ALL_WORKBOOK_TABS,
      'Settings',
    ]);
    expect(
      v3WarnReport.issues.some((i) => i.tab === 'Settings' && i.code === 'INVALID_HEADER'),
    ).toBe(true);
  });

  it('round-trips Transactions!M Subcategory & optional NetWorth_Log while keeping Schema v2 sheets score 100', () => {
    const starter = createStarterSingaporeData();
    starter.transactions[0] = {
      ...starter.transactions[0],
      subcategory: 'Monthly Base Salary',
    };
    const serialized = serializeAppDataToTabRows(starter);
    expect(serialized.Transactions[0][12]).toBe('Monthly Base Salary');

    const rawV3 = {
      Transactions: [
        [...TAB_HEADERS.Transactions],
        ...serialized.Transactions.map((r) => r.map((c) => String(c))),
      ],
      Budgets: [
        [...TAB_HEADERS.Budgets],
        ...serialized.Budgets.map((r) => [...r.map((c) => String(c)), '0', '0']),
      ],
      Recurring: [
        [...TAB_HEADERS.Recurring],
        ...serialized.Recurring.map((r) => r.map((c) => String(c))),
      ],
      Investment_Txns: [
        [...TAB_HEADERS.Investment_Txns],
        ...serialized.Investment_Txns.map((r) => r.map((c) => String(c))),
      ],
      Holdings: [[...TAB_HEADERS.Holdings]],
      Accounts: [
        [...TAB_HEADERS.Accounts],
        ...serialized.Accounts.map((r) => r.map((c) => String(c))),
      ],
      Merchant_Rules: [
        [...TAB_HEADERS.Merchant_Rules],
        ...serialized.Merchant_Rules.map((r) => r.map((c) => String(c))),
      ],
      Import_Log: [[...TAB_HEADERS.Import_Log]],
      NetWorth_Log: [
        [...V3_TAB_HEADERS.NetWorth_Log],
        ['2025-12-31', '52120', '31800', '21400', '1080', 'backfill'],
        ['2026-11-30', '67890', '40350', '28240', '700', 'auto'],
      ],
    };

    const parsed = parseWorkbookRawTabs(rawV3);
    expect(parsed.transactions[0].subcategory).toBe('Monthly Base Salary');
    expect(parsed.netWorthLog).toHaveLength(2);
    expect(parsed.netWorthLog?.[0].netWorthSgd).toBe(52120);

    const nwCsv = exportTabCsv('NetWorth_Log', parsed);
    expect(nwCsv).toContain('Date,NetWorth_SGD,CashSavings_SGD,Investments_SGD,Liabilities_SGD,Source');
    expect(nwCsv).toContain('2025-12-31,52120,31800,21400,1080,backfill');

    // Legacy 12-column Schema v2 Transactions header remains healthy (score 100)
    const rawV2 = {
      ...rawV3,
      Transactions: rawV3.Transactions.map((r) => r.slice(0, 12)),
    };
    const v2Report = diagnoseWorkbook(rawV2, [...ALL_WORKBOOK_TABS]);
    expect(v2Report.status).toBe('healthy');
    expect(v2Report.score).toBe(100);
  });

  it('round-trips Recurring Type column (Income/Expense/Savings) and keeps legacy 8-col Recurring healthy', () => {
    const base = createStarterSingaporeData();
    const withIncomeAndSavings = {
      ...base,
      recurring: [
        ...base.recurring,
        {
          id: 'rec-inc-test',
          name: 'Salary Monthly',
          category: 'Salary',
          type: 'Income' as const,
          amountSgd: 7100,
          frequency: 'Monthly' as const,
          nextDueDate: '2027-01-01',
          active: true,
        },
        {
          id: 'rec-sav-test',
          name: 'IBKR DCA',
          category: 'ETF Investing',
          type: 'Savings' as const,
          amountSgd: 1200,
          frequency: 'Monthly' as const,
          nextDueDate: '2027-01-05',
          active: true,
        },
      ],
    };

    const rawTabs = appDataToHealthyRawTabs(withIncomeAndSavings);
    expect(rawTabs.Recurring[0]).toHaveLength(9);
    expect(rawTabs.Recurring[0][8]).toBe('Type');

    const reparsed = parseWorkbookRawTabs(rawTabs);
    const inc = reparsed.recurring.find((r) => r.id === 'rec-inc-test');
    const sav = reparsed.recurring.find((r) => r.id === 'rec-sav-test');
    expect(inc?.type).toBe('Income');
    expect(sav?.type).toBe('Savings');

    const recCsv = exportTabCsv('Recurring', reparsed);
    expect(recCsv).toContain('ID,Name,Category,Amount_SGD,Frequency,NextDueDate,Active,Note,Type');
    expect(recCsv).toContain('rec-inc-test,Salary Monthly,Salary,7100,Monthly,2027-01-01,TRUE,,Income');

    // Legacy 8-column Recurring!A1:H remains healthy (0 penalty)
    const legacyRecurringTabs = {
      ...rawTabs,
      Recurring: rawTabs.Recurring.map((r) => r.slice(0, 8)),
    };
    const legacyDiag = diagnoseWorkbook(legacyRecurringTabs, [...ALL_WORKBOOK_TABS]);
    expect(legacyDiag.status).toBe('healthy');
    expect(legacyDiag.score).toBe(100);
  });

  it('hydrates cached OAuth sessions in memory only without touching Web Storage and rejects expired tokens', () => {
    signOutGoogle();
    localStorage.clear();
    sessionStorage.clear();

    const ok = hydrateTokenSession({
      accessToken: 'cached-mem-token',
      expiresAt: Date.now() + 10 * 60_000,
      grantedScopes: [
        'https://www.googleapis.com/auth/spreadsheets',
        'https://www.googleapis.com/auth/drive.readonly',
      ],
    });
    expect(ok).toBe(true);
    expect(getValidToken()).toBe('cached-mem-token');
    expect(hasDriveReadScope()).toBe(true);
    expect(getTokenSessionSnapshot()?.accessToken).toBe('cached-mem-token');
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);

    signOutGoogle();
    const expiredOk = hydrateTokenSession({
      accessToken: 'nearly-expired-token',
      expiresAt: Date.now() + 5_000,
      grantedScopes: ['https://www.googleapis.com/auth/spreadsheets'],
    });
    expect(expiredOk).toBe(false);
    expect(getValidToken()).toBeNull();
  });

  it('round-trips Goals tab, Budgets!G:H (Rollover & FlexGroup), Goals CSV, and keeps legacy 6-col Budgets at 100/100', () => {
    const starter = createStarterSingaporeData();
    const rawTabs = appDataToHealthyRawTabs(starter);
    expect(rawTabs.Budgets[0]).toHaveLength(8);
    expect(rawTabs.Budgets[0][6]).toBe('Rollover');
    expect(rawTabs.Budgets[0][7]).toBe('FlexGroup');

    // Fill optional G:H columns on Holiday Trips row
    const holidayIdx = rawTabs.Budgets.findIndex((r, i) => i > 0 && r[1] === 'Holiday Trips');
    expect(holidayIdx).toBeGreaterThan(0);
    rawTabs.Budgets[holidayIdx][6] = 'TRUE';
    rawTabs.Budgets[holidayIdx][7] = 'non_monthly';

    rawTabs.Goals = [
      ['ID', 'Name', 'Kind', 'Target_SGD', 'Current_SGD', 'MonthlyContribution_SGD', 'TargetDate', 'APR_Pct', 'MinPayment_SGD', 'LinkedCategory', 'Note'],
      ['g-1', 'Japan Trip', 'sinking', '4000', '1800', '350', '2027-09-30', '', '', 'Holiday Trips', 'Flights & rail'],
      ['g-2', 'Bike Loan', 'debt', '6800', '3200', '260', '', '4.5', '260', '', 'Low APR'],
    ];

    const parsed = parseWorkbookRawTabs(rawTabs);
    const holidayBudget = parsed.budgets.find((b) => b.category === 'Holiday Trips');
    expect(holidayBudget?.rollover).toBe(true);
    expect(holidayBudget?.flexGroup).toBe('non_monthly');
    expect(parsed.goals).toHaveLength(2);
    expect(parsed.goals?.[1].aprPct).toBe(4.5);

    const goalsCsv = exportTabCsv('Goals', parsed);
    expect(goalsCsv).toContain('ID,Name,Kind,Target_SGD,Current_SGD,MonthlyContribution_SGD');
    expect(goalsCsv).toContain('g-1,Japan Trip,sinking,4000,1800,350,2027-09-30');

    // Legacy 6-column Budgets!A1:F remains healthy with score 100
    const legacyBudgetsTabs = {
      ...rawTabs,
      Budgets: rawTabs.Budgets.map((r) => r.slice(0, 6)),
    };
    const diag = diagnoseWorkbook(legacyBudgetsTabs, [...ALL_WORKBOOK_TABS]);
    expect(diag.status).toBe('healthy');
    expect(diag.score).toBe(100);
    expect(
      diag.issues.some(
        (i) => i.tab === 'Budgets' && i.code === 'SCHEMA_UPGRADE_AVAILABLE' && i.severity === 'info',
      ),
    ).toBe(true);
  });

  it('round-trips Track F4 CPF/SRS kinds, FX nativeBalance, Owner tags, and keeps legacy 7-col Accounts / 13-col Transactions at 100/100', () => {
    const rawTabs = appDataToHealthyRawTabs(createStarterSingaporeData());
    rawTabs.Transactions = [
      [...TAB_HEADERS.Transactions],
      [
        't-owner',
        '2026-12-01',
        'Expense',
        'Groceries',
        '80',
        'Joint shop',
        '',
        '',
        'DBS',
        'Manual',
        '',
        'Cleared',
        'Supermarket',
        'Joint',
      ],
    ];
    rawTabs.Accounts = [
      [...TAB_HEADERS.Accounts],
      ['a-cpf', 'CPF Ordinary', 'CPF_OA', '42000', 'CPF Board', '2026-12-10', 'Housing/Invest', 'SGD', '42000', 'Self'],
      ['a-wise', 'Wise USD', 'Cash', '1340', 'Wise', '2026-12-10', 'Travel USD', 'USD', '1000', 'Joint'],
    ];

    const parsed = parseWorkbookRawTabs(rawTabs);
    expect(parsed.transactions[0].owner).toBe('Joint');
    expect(parsed.accounts[0].kind).toBe('CPF_OA');
    expect(parsed.accounts[0].owner).toBe('Self');
    expect(parsed.accounts[1].currency).toBe('USD');
    expect(parsed.accounts[1].nativeBalance).toBe(1000);
    expect(parsed.accounts[1].owner).toBe('Joint');

    const serialized = serializeAppDataToTabRows(parsed);
    expect(serialized.Transactions[0][13]).toBe('Joint');
    expect(serialized.Accounts[1][7]).toBe('USD');
    expect(serialized.Accounts[1][8]).toBe(1000);
    expect(serialized.Accounts[1][9]).toBe('Joint');

    const legacyTabs = {
      ...rawTabs,
      Transactions: rawTabs.Transactions.map((r) => r.slice(0, 13)),
      Accounts: rawTabs.Accounts.map((r) => r.slice(0, 7)),
    };
    const diag = diagnoseWorkbook(legacyTabs, [...ALL_WORKBOOK_TABS]);
    expect(diag.status).toBe('healthy');
    expect(diag.score).toBe(100);
    expect(
      diag.issues.some((i) => i.tab === 'Transactions' && i.code === 'SCHEMA_UPGRADE_AVAILABLE' && i.severity === 'info'),
    ).toBe(true);
    expect(
      diag.issues.some((i) => i.tab === 'Accounts' && i.code === 'SCHEMA_UPGRADE_AVAILABLE' && i.severity === 'info'),
    ).toBe(true);
  });
});





describe('characterization: getCell and isBlankRow via public surfaces (refactor pilot)', () => {
  it('characterization: getCell trims in-range cells and returns empty for out-of-range cells via parseWorkbookRawTabs', () => {
    const rawTabs: Record<string, string[][]> = {
      Transactions: [
        [...TAB_HEADERS.Transactions],
        [
          '  txn-trim-1  ',
          ' 2026-12-05 ',
          ' Expense ',
          '  Groceries  ',
          ' 12.5 ',
          '  Lunch note  ',
          '   ',
          '  split-1  ',
          '  Wallet  ',
        ],
      ],
    };

    const parsed = parseWorkbookRawTabs(rawTabs);
    expect(parsed.transactions).toHaveLength(1);
    const txn = parsed.transactions[0];
    expect(txn.id).toBe('txn-trim-1');
    expect(txn.date).toBe('2026-12-05');
    expect(txn.type).toBe('Expense');
    expect(txn.category).toBe('Groceries');
    expect(txn.amountSgd).toBe(12.5);
    expect(txn.note).toBe('Lunch note');
    expect(txn.splitGroupId).toBe('split-1');
    expect(txn.account).toBe('Wallet');
    expect(txn.recurringId).toBeUndefined();
    expect(txn.importSource).toBeUndefined();
    expect(txn.externalRef).toBeUndefined();
    expect(txn.entryStatus).toBeUndefined();
    expect(txn.subcategory).toBeUndefined();
    expect(txn.owner).toBeUndefined();
  });

  it('characterization: getCell yields empty string for whitespace-only cells via parseWorkbookRawTabs', () => {
    const rawTabs: Record<string, string[][]> = {
      Transactions: [
        [...TAB_HEADERS.Transactions],
        ['txn-ws-1', '2026-12-06', 'Expense', 'Transport', '3.20', '    ', '   ', '   '],
      ],
    };

    const parsed = parseWorkbookRawTabs(rawTabs);
    expect(parsed.transactions).toHaveLength(1);
    expect(parsed.transactions[0].note).toBe('');
    expect(parsed.transactions[0].recurringId).toBeUndefined();
    expect(parsed.transactions[0].splitGroupId).toBeUndefined();
    expect(parsed.transactions[0].account).toBeUndefined();
  });

  it('characterization: isBlankRow skips whitespace-only and [] rows while keeping a mixed row via parseWorkbookRawTabs and diagnoseWorkbook', () => {
    const rawTabs = appDataToHealthyRawTabs(createBlankTemplateData());
    const before = diagnoseWorkbook(rawTabs, [...ALL_WORKBOOK_TABS]);
    rawTabs.Transactions.push(
      ['   ', '   ', '   ', '   ', '   ', '   ', '   ', '   '],
      [],
      ['txn-single-cell'],
    );
    const after = diagnoseWorkbook(rawTabs, [...ALL_WORKBOOK_TABS]);
    expect(after.totalRowsScanned).toBe(before.totalRowsScanned + 1);
    expect(after.totalRowsScanned - before.totalRowsScanned).toBe(1);
    const lastRowNumber = rawTabs.Transactions.length;
    const newRowIssues = after.issues.filter(
      (i) => i.tab === 'Transactions' && i.row !== undefined && i.row >= lastRowNumber - 2,
    );
    expect(newRowIssues.length).toBeGreaterThan(0);
    expect(newRowIssues.every((i) => i.row === lastRowNumber)).toBe(true);

    const parsed = parseWorkbookRawTabs({
      Transactions: [
        [...TAB_HEADERS.Transactions],
        ['   ', '  ', '  ', '  ', '  '],
        [],
        ['  txn-mixed  ', '2026-12-08', ' Income ', ' Bonus ', ' 100 ', '  kept  '],
      ],
    });
    expect(parsed.transactions).toHaveLength(1);
    expect(parsed.transactions[0].id).toBe('txn-mixed');
    expect(parsed.transactions[0].note).toBe('kept');
  });

  it('characterization: salvageCleanData and diagnoseWorkbook keep corrupted demo fixture row counts and first/last rows', () => {
    const corrupted = createCorruptedDemoRawTabs();
    const salvaged = salvageCleanData(corrupted);

    expect(salvaged.transactions).toHaveLength(2);
    expect(salvaged.transactions[0]).toEqual({
      id: 'txn-ok-1',
      date: '2026-12-01',
      type: 'Income',
      category: 'Salary',
      amountSgd: 6500,
      note: 'December salary',
    });
    expect(salvaged.transactions[salvaged.transactions.length - 1]).toEqual({
      id: 'txn-ok-2',
      date: '2026-12-03',
      type: 'Expense',
      category: 'Groceries',
      amountSgd: 94.5,
      note: 'NTUC FairPrice',
    });

    expect(salvaged.budgets).toHaveLength(2);
    expect(salvaged.budgets[0]).toEqual({
      id: 'bgt-ok-1',
      category: 'HDB / Rent',
      bucket: 'Needs',
      monthlyLimitSgd: 1800,
    });
    expect(salvaged.budgets[salvaged.budgets.length - 1]).toEqual({
      id: 'bgt-ref-2',
      category: 'Groceries',
      bucket: 'Needs',
      monthlyLimitSgd: 450,
    });

    expect(salvaged.recurring).toHaveLength(1);
    expect(salvaged.recurring[0]).toEqual({
      id: 'rec-ok-1',
      name: 'Circles.Life Mobile',
      category: 'Utilities & Telco',
      type: 'Expense',
      amountSgd: 18,
      frequency: 'Monthly',
      nextDueDate: '2026-12-15',
      active: true,
      note: '5G plan',
    });

    expect(salvaged.investmentTxns).toHaveLength(1);
    expect(salvaged.investmentTxns[0]).toEqual({
      id: 'inv-ok-1',
      date: '2026-09-10',
      action: 'BUY',
      exchangeTicker: 'NYSE:VOO',
      shares: 8,
      pricePerShare: 525,
      fee: 2,
      currency: 'USD',
      note: 'Lowercase ticker to normalize',
    });

    expect(salvaged.holdingsMeta).toHaveLength(1);
    expect(salvaged.holdingsMeta[0].exchangeTicker).toBe('NYSE:VOO');
    expect(salvaged.holdingsMeta[0].name).toBe('Vanguard S&P 500 ETF');
    expect(salvaged.holdingsMeta[0].currency).toBe('USD');
    expect(salvaged.holdingsMeta[0].shares).toBe(8);
    expect(salvaged.accounts).toEqual([]);
    expect(salvaged.merchantRules).toHaveLength(13);
    expect(salvaged.importLogs).toEqual([]);

    const report = diagnoseWorkbook(corrupted, Object.keys(corrupted));
    expect(report.status).toBe('corrupted');
    expect(report.totalRowsScanned).toBe(10);
    expect(report.salvageableRows).toBe(7);
    expect(report.corruptedRows).toBe(3);
    expect(report.missingTabs).toEqual(['Accounts']);
    expect(report.issues).toHaveLength(9);
    expect(report.issues[0]).toEqual({
      id: 'issue-1',
      tab: 'Accounts',
      severity: 'critical',
      code: 'MISSING_TAB',
      message: 'Required worksheet "Accounts" is missing.',
      repairable: true,
    });
    expect(report.issues[report.issues.length - 1]).toEqual({
      id: 'issue-9',
      tab: 'Merchant_Rules',
      severity: 'info',
      code: 'SCHEMA_UPGRADE_AVAILABLE',
      message:
        'Schema v2 tabs (Merchant_Rules, Import_Log) are not yet created. Use "Upgrade Sheet to Schema v2" or Sync to add them.',
      repairable: true,
    });
    const lastRowIssue = [...report.issues].reverse().find((i) => i.row !== undefined);
    expect(lastRowIssue).toMatchObject({
      tab: 'Holdings',
      row: 2,
      column: 'PE',
      severity: 'info',
      code: 'FORMULA_ERROR',
      message: 'Holdings row 2 (PE) returned "#N/A".',
    });
  });
});
