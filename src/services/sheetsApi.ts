import { extractSpreadsheetId } from '../security/validation';
import type {
  AppDataState,
  BudgetCategory,
  PriceHistoryMap,
  SheetRecord,
} from '../types/finance';
import { buildPriceHistoryRows } from './priceHistory';
import {
  ALL_WORKBOOK_TABS,
  ALL_WORKBOOK_V3_TABS,
  buildBudgetFormulaRow,
  buildHoldingsFormulaRows,
  EDITABLE_V2_TABS,
  OPTIONAL_V2_TABS,
  parseWorkbookRawTabs,
  serializeAppDataToTabRows,
  serializeBudgetOptionalCols,
  serializeGoalRows,
  serializeNetWorthLogRows,
  serializeSettingsRows,
  TAB_FULL_RANGES,
  TAB_HEADERS,
  V2_INPUT_COLUMN_RANGES,
  V3_INPUT_COLUMN_RANGES,
  V3_TAB_FULL_RANGES,
  V3_TAB_HEADERS,
  type OptionalV3TabName,
  type WorkbookTabName,
} from './sheetsSchema';

const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';

export class SheetsApiError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = 'SheetsApiError';
    this.status = status;
    this.code = code;
  }
}

export interface FetchedWorkbook {
  spreadsheetId: string;
  title: string;
  url: string;
  tabTitles: string[];
  rawTabs: Record<string, string[][]>;
  data: AppDataState;
}

interface SpreadsheetMetadataResponse {
  spreadsheetId?: string;
  spreadsheetUrl?: string;
  properties?: { title?: string };
  sheets?: Array<{
    properties?: { sheetId?: number; title?: string };
  }>;
}

interface BatchGetResponse {
  spreadsheetId?: string;
  valueRanges?: Array<{
    range?: string;
    values?: unknown[][];
  }>;
}

interface GoogleErrorPayload {
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
}

function mapStatusToErrorCode(status: number, googleStatus?: string): string {
  if (status === 401) return 'UNAUTHENTICATED';
  if (status === 403) return 'PERMISSION_DENIED';
  if (status === 404) return 'NOT_FOUND';
  if (status === 429) return 'RATE_LIMITED';
  if (status === 400) return googleStatus || 'BAD_REQUEST';
  if (status >= 500) return 'UPSTREAM_ERROR';
  return googleStatus || 'SHEETS_API_ERROR';
}

async function sheetsFetch<T>(
  url: string,
  token: string,
  init?: RequestInit,
): Promise<T> {
  if (!token || !token.trim()) {
    throw new SheetsApiError('Google OAuth token is missing.', 401, 'UNAUTHENTICATED');
  }

  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Network error calling Google Sheets API.';
    throw new SheetsApiError(msg, 0, 'NETWORK_ERROR');
  }

  if (!response.ok) {
    let payload: GoogleErrorPayload | null = null;
    try {
      payload = (await response.json()) as GoogleErrorPayload;
    } catch {
      payload = null;
    }
    const message =
      payload?.error?.message ||
      `Google Sheets API request failed with HTTP ${response.status}.`;
    const code = mapStatusToErrorCode(response.status, payload?.error?.status);
    throw new SheetsApiError(message, response.status, code);
  }

  return (await response.json()) as T;
}

function resolveSpreadsheetId(input: string): string {
  const id = extractSpreadsheetId(input);
  if (!id) {
    throw new SheetsApiError(
      'Invalid Google Spreadsheet ID or URL.',
      400,
      'INVALID_SPREADSHEET_ID',
    );
  }
  return id;
}

function buildFullWorkbookValueUpdates(
  data: AppDataState,
): Array<{ range: string; majorDimension: 'ROWS'; values: (string | number | boolean)[][] }> {
  const updates: Array<{
    range: string;
    majorDimension: 'ROWS';
    values: (string | number | boolean)[][];
  }> = [];

  for (const tab of ALL_WORKBOOK_TABS) {
    updates.push({
      range: `${tab}!A1`,
      majorDimension: 'ROWS',
      values: [[...TAB_HEADERS[tab]]],
    });
  }

  const serialized = serializeAppDataToTabRows(data);

  if (serialized.Transactions.length > 0) {
    updates.push({
      range: 'Transactions!A2',
      majorDimension: 'ROWS',
      values: serialized.Transactions,
    });
  }

  if (data.budgets.length > 0) {
    updates.push({
      range: 'Budgets!A2',
      majorDimension: 'ROWS',
      values: data.budgets.map((b, idx) => buildBudgetFormulaRow(idx + 2, b)),
    });
    updates.push({
      range: 'Budgets!G2',
      majorDimension: 'ROWS',
      values: serializeBudgetOptionalCols(data.budgets),
    });
  }

  if (serialized.Recurring.length > 0) {
    updates.push({
      range: 'Recurring!A2',
      majorDimension: 'ROWS',
      values: serialized.Recurring,
    });
  }

  if (serialized.Investment_Txns.length > 0) {
    updates.push({
      range: 'Investment_Txns!A2',
      majorDimension: 'ROWS',
      values: serialized.Investment_Txns,
    });
  }

  if (serialized.Accounts.length > 0) {
    updates.push({
      range: 'Accounts!A2',
      majorDimension: 'ROWS',
      values: serialized.Accounts,
    });
  }

  if (serialized.Merchant_Rules.length > 0) {
    updates.push({
      range: 'Merchant_Rules!A2',
      majorDimension: 'ROWS',
      values: serialized.Merchant_Rules,
    });
  }

  if (serialized.Import_Log.length > 0) {
    updates.push({
      range: 'Import_Log!A2',
      majorDimension: 'ROWS',
      values: serialized.Import_Log,
    });
  }

  updates.push({
    range: 'Holdings!A2',
    majorDimension: 'ROWS',
    values: buildHoldingsFormulaRows(40),
  });

  return updates;
}

function getAnyTabFullRange(tab: (typeof ALL_WORKBOOK_V3_TABS)[number]): string {
  if (tab in TAB_FULL_RANGES) {
    return TAB_FULL_RANGES[tab as WorkbookTabName];
  }
  return V3_TAB_FULL_RANGES[tab as OptionalV3TabName];
}

export async function fetchWorkbook(
  spreadsheetId: string,
  token: string,
): Promise<FetchedWorkbook> {
  const id = resolveSpreadsheetId(spreadsheetId);
  const metaUrl = `${SHEETS_API_BASE}/${encodeURIComponent(id)}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties(sheetId,title)`;
  const meta = await sheetsFetch<SpreadsheetMetadataResponse>(metaUrl, token, {
    method: 'GET',
  });

  const title = meta.properties?.title || 'Meridian Workbook';
  const url =
    meta.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${id}/edit`;
  const tabTitles = (meta.sheets ?? [])
    .map((s) => s.properties?.title ?? '')
    .filter((t) => t.length > 0);

  const presentTabs = ALL_WORKBOOK_V3_TABS.filter((tab) =>
    tabTitles.includes(tab),
  );
  const rawTabs: Record<string, string[][]> = {};

  if (presentTabs.length > 0) {
    const params = new URLSearchParams({
      majorDimension: 'ROWS',
      valueRenderOption: 'UNFORMATTED_VALUE',
      dateTimeRenderOption: 'FORMATTED_STRING',
    });
    for (const tab of presentTabs) {
      params.append('ranges', `${tab}!${getAnyTabFullRange(tab)}`);
    }

    const batchUrl = `${SHEETS_API_BASE}/${encodeURIComponent(id)}/values:batchGet?${params.toString()}`;
    const batch = await sheetsFetch<BatchGetResponse>(batchUrl, token, {
      method: 'GET',
    });

    const valueRanges = batch.valueRanges ?? [];
    for (let i = 0; i < presentTabs.length; i++) {
      const tab = presentTabs[i];
      const rows = valueRanges[i]?.values ?? [];
      rawTabs[tab] = rows.map((row) =>
        (Array.isArray(row) ? row : []).map((cell) =>
          cell === null || cell === undefined ? '' : String(cell),
        ),
      );
    }
  }

  const data = parseWorkbookRawTabs(rawTabs);

  return {
    spreadsheetId: id,
    title,
    url,
    tabTitles,
    rawTabs,
    data,
  };
}

export async function createFreshSpreadsheet(
  token: string,
  title: string,
  data: AppDataState,
): Promise<SheetRecord> {
  const cleanTitle = title.trim() || 'Meridian Personal Finance';
  const hasSettings = Boolean(data.settings && Object.keys(data.settings).length > 0);
  const tabsToCreate = hasSettings
    ? [...ALL_WORKBOOK_V3_TABS]
    : [...ALL_WORKBOOK_TABS];

  const created = await sheetsFetch<SpreadsheetMetadataResponse>(SHEETS_API_BASE, token, {
    method: 'POST',
    body: JSON.stringify({
      properties: { title: cleanTitle },
      sheets: tabsToCreate.map((tab) => ({
        properties: {
          title: tab,
          gridProperties: { frozenRowCount: 1 },
        },
      })),
    }),
  });

  const spreadsheetId = created.spreadsheetId;
  if (!spreadsheetId) {
    throw new SheetsApiError(
      'Google Sheets API did not return a spreadsheetId.',
      500,
      'MISSING_SPREADSHEET_ID',
    );
  }

  const updates = buildFullWorkbookValueUpdates(data);
  if (hasSettings && data.settings) {
    updates.push({
      range: 'Settings!A1',
      majorDimension: 'ROWS',
      values: [[...V3_TAB_HEADERS.Settings], ...serializeSettingsRows(data.settings)],
    });
    if (data.goals && data.goals.length > 0) {
      updates.push({
        range: 'Goals!A1',
        majorDimension: 'ROWS',
        values: [[...V3_TAB_HEADERS.Goals], ...serializeGoalRows(data.goals)],
      });
    }
  }

  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: updates,
      }),
    },
  );

  return {
    spreadsheetId,
    title: created.properties?.title || cleanTitle,
    url:
      created.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
    lastSyncedAt: new Date().toISOString(),
    tabCount: tabsToCreate.length,
  };
}

/**
 * Lazily ensures the optional Schema v3 Settings tab exists and writes preference rows
 * (layout_config, theme_mode, density_mode) without altering existing v1/v2 tabs.
 */
export async function syncOptionalSettingsTab(
  spreadsheetId: string,
  token: string,
  settings: Record<string, string>,
): Promise<void> {
  const rows = serializeSettingsRows(settings);
  if (rows.length === 0) return;

  const id = resolveSpreadsheetId(spreadsheetId);
  const base = `${SHEETS_API_BASE}/${encodeURIComponent(id)}`;

  const meta = await sheetsFetch<SpreadsheetMetadataResponse>(
    `${base}?fields=sheets.properties(sheetId,title)`,
    token,
    { method: 'GET' },
  );
  const existingTitles = new Set(
    (meta.sheets ?? []).map((s) => s.properties?.title ?? '').filter(Boolean),
  );

  if (!existingTitles.has('Settings')) {
    await sheetsFetch(`${base}:batchUpdate`, token, {
      method: 'POST',
      body: JSON.stringify({
        requests: [
          {
            addSheet: {
              properties: {
                title: 'Settings',
                gridProperties: { frozenRowCount: 1 },
              },
            },
          },
        ],
      }),
    });
  }

  await sheetsFetch(`${base}/values:batchClear`, token, {
    method: 'POST',
    body: JSON.stringify({
      ranges: [`Settings!${V3_INPUT_COLUMN_RANGES.Settings}`],
    }),
  });

  await sheetsFetch(`${base}/values:batchUpdate`, token, {
    method: 'POST',
    body: JSON.stringify({
      valueInputOption: 'USER_ENTERED',
      data: [
        {
          range: 'Settings!A1',
          majorDimension: 'ROWS',
          values: [[...V3_TAB_HEADERS.Settings], ...rows],
        },
      ],
    }),
  });
}

/**
 * Lazily ensures the optional Schema v3 NetWorth_Log tab exists and persists
 * chronological Net Worth checkpoints without altering existing v1/v2 workbook tabs.
 */
export async function syncOptionalNetWorthLogTab(
  spreadsheetId: string,
  token: string,
  entries: NonNullable<AppDataState['netWorthLog']>,
): Promise<void> {
  const rows = serializeNetWorthLogRows(entries);
  if (rows.length === 0) return;

  const id = resolveSpreadsheetId(spreadsheetId);
  const base = `${SHEETS_API_BASE}/${encodeURIComponent(id)}`;

  const meta = await sheetsFetch<SpreadsheetMetadataResponse>(
    `${base}?fields=sheets.properties(sheetId,title)`,
    token,
    { method: 'GET' },
  );
  const existingTitles = new Set(
    (meta.sheets ?? []).map((s) => s.properties?.title ?? '').filter(Boolean),
  );

  if (!existingTitles.has('NetWorth_Log')) {
    await sheetsFetch(`${base}:batchUpdate`, token, {
      method: 'POST',
      body: JSON.stringify({
        requests: [
          {
            addSheet: {
              properties: {
                title: 'NetWorth_Log',
                gridProperties: { frozenRowCount: 1 },
              },
            },
          },
        ],
      }),
    });
  }

  await sheetsFetch(`${base}/values:batchClear`, token, {
    method: 'POST',
    body: JSON.stringify({
      ranges: [`NetWorth_Log!${V3_INPUT_COLUMN_RANGES.NetWorth_Log}`],
    }),
  });

  await sheetsFetch(`${base}/values:batchUpdate`, token, {
    method: 'POST',
    body: JSON.stringify({
      valueInputOption: 'USER_ENTERED',
      data: [
        {
          range: 'NetWorth_Log!A1',
          majorDimension: 'ROWS',
          values: [[...V3_TAB_HEADERS.NetWorth_Log], ...rows],
        },
      ],
    }),
  });
}

/**
 * Lazily ensures a hidden Schema v3 Price_History tab exists and populates GOOGLEFINANCE
 * historical query formulas plus preserved ManualLog_JSON snapshots without touching core ledger tabs.
 */
export async function syncOptionalPriceHistoryTab(
  spreadsheetId: string,
  token: string,
  holdingsTickers: readonly string[],
  existingPriceHistory?: PriceHistoryMap,
  customBenchmarks?: readonly string[],
): Promise<void> {
  const rows = buildPriceHistoryRows(
    holdingsTickers,
    existingPriceHistory,
    undefined,
    customBenchmarks,
  );
  if (rows.length === 0) return;

  const id = resolveSpreadsheetId(spreadsheetId);
  const base = `${SHEETS_API_BASE}/${encodeURIComponent(id)}`;

  const meta = await sheetsFetch<SpreadsheetMetadataResponse>(
    `${base}?fields=sheets.properties(sheetId,title)`,
    token,
    { method: 'GET' },
  );
  const existingTitles = new Set(
    (meta.sheets ?? []).map((s) => s.properties?.title ?? '').filter(Boolean),
  );

  if (!existingTitles.has('Price_History')) {
    await sheetsFetch(`${base}:batchUpdate`, token, {
      method: 'POST',
      body: JSON.stringify({
        requests: [
          {
            addSheet: {
              properties: {
                title: 'Price_History',
                hidden: true,
                gridProperties: { frozenRowCount: 1 },
              },
            },
          },
        ],
      }),
    });
  }

  await sheetsFetch(`${base}/values:batchClear`, token, {
    method: 'POST',
    body: JSON.stringify({
      ranges: [`Price_History!${V3_INPUT_COLUMN_RANGES.Price_History}`],
    }),
  });

  await sheetsFetch(`${base}/values:batchUpdate`, token, {
    method: 'POST',
    body: JSON.stringify({
      valueInputOption: 'USER_ENTERED',
      data: [
        {
          range: 'Price_History!A1',
          majorDimension: 'ROWS',
          values: [[...V3_TAB_HEADERS.Price_History], ...rows],
        },
      ],
    }),
  });
}

/**
 * Lazily ensures the optional Schema v3 Goals tab exists and syncs savings, sinking fund,
 * and debt payoff goal rows without altering existing v1/v2 tabs.
 */
export async function syncOptionalGoalsTab(
  spreadsheetId: string,
  token: string,
  goals: NonNullable<AppDataState['goals']>,
): Promise<void> {
  const id = resolveSpreadsheetId(spreadsheetId);
  const base = `${SHEETS_API_BASE}/${encodeURIComponent(id)}`;

  const meta = await sheetsFetch<SpreadsheetMetadataResponse>(
    `${base}?fields=sheets.properties(sheetId,title)`,
    token,
    { method: 'GET' },
  );
  const existingTitles = new Set(
    (meta.sheets ?? []).map((s) => s.properties?.title ?? '').filter(Boolean),
  );

  if (!existingTitles.has('Goals')) {
    if (goals.length === 0) return;
    await sheetsFetch(`${base}:batchUpdate`, token, {
      method: 'POST',
      body: JSON.stringify({
        requests: [
          {
            addSheet: {
              properties: {
                title: 'Goals',
                gridProperties: { frozenRowCount: 1 },
              },
            },
          },
        ],
      }),
    });
  }

  await sheetsFetch(`${base}/values:batchClear`, token, {
    method: 'POST',
    body: JSON.stringify({
      ranges: [`Goals!${V3_INPUT_COLUMN_RANGES.Goals}`],
    }),
  });

  await sheetsFetch(`${base}/values:batchUpdate`, token, {
    method: 'POST',
    body: JSON.stringify({
      valueInputOption: 'USER_ENTERED',
      data: [
        {
          range: 'Goals!A1',
          majorDimension: 'ROWS',
          values: [[...V3_TAB_HEADERS.Goals], ...serializeGoalRows(goals)],
        },
      ],
    }),
  });
}

/**
 * Non-destructively upgrades an existing Schema v1 workbook to Schema v2/v3:
 * adds missing Merchant_Rules / Import_Log tabs, extends Transactions!A1:M1 header,
 * Budgets!A1:H1 header, Recurring!A1:I1 header, and upgrades Budgets SUMIFS formulas
 * to guard blank rows and exclude Transfer & Excluded entries.
 */
export async function ensureSchemaV2(
  spreadsheetId: string,
  token: string,
  budgets: BudgetCategory[],
): Promise<{ upgraded: boolean; addedTabs: string[] }> {
  const id = resolveSpreadsheetId(spreadsheetId);
  const base = `${SHEETS_API_BASE}/${encodeURIComponent(id)}`;

  const meta = await sheetsFetch<SpreadsheetMetadataResponse>(
    `${base}?fields=sheets.properties(sheetId,title)`,
    token,
    { method: 'GET' },
  );
  const existingTitles = new Set(
    (meta.sheets ?? []).map((s) => s.properties?.title ?? '').filter(Boolean),
  );

  const addedTabs = OPTIONAL_V2_TABS.filter((tab) => !existingTitles.has(tab));
  if (addedTabs.length > 0) {
    await sheetsFetch(`${base}:batchUpdate`, token, {
      method: 'POST',
      body: JSON.stringify({
        requests: addedTabs.map((title) => ({
          addSheet: {
            properties: {
              title,
              gridProperties: { frozenRowCount: 1 },
            },
          },
        })),
      }),
    });
  }

  const checkParams = new URLSearchParams({
    majorDimension: 'ROWS',
    valueRenderOption: 'FORMULA',
  });
  checkParams.append('ranges', 'Transactions!A1:N1');
  const checksBudgetFormula = existingTitles.has('Budgets') && budgets.length > 0;
  if (checksBudgetFormula) {
    checkParams.append('ranges', 'Budgets!E2:E2');
  }
  const recRangeIdx = checksBudgetFormula ? 2 : 1;
  if (existingTitles.has('Recurring')) {
    checkParams.append('ranges', 'Recurring!A1:I1');
  }
  const budgetHeaderRangeIdx =
    recRangeIdx + (existingTitles.has('Recurring') ? 1 : 0);
  if (existingTitles.has('Budgets')) {
    checkParams.append('ranges', 'Budgets!A1:H1');
  }
  const accountsHeaderRangeIdx =
    budgetHeaderRangeIdx + (existingTitles.has('Budgets') ? 1 : 0);
  if (existingTitles.has('Accounts')) {
    checkParams.append('ranges', 'Accounts!A1:J1');
  }

  const checkResp = await sheetsFetch<BatchGetResponse>(
    `${base}/values:batchGet?${checkParams.toString()}`,
    token,
    { method: 'GET' },
  );

  const txnHeaderRow = checkResp.valueRanges?.[0]?.values?.[0] ?? [];
  const needsTxnHeader = txnHeaderRow.length < TAB_HEADERS.Transactions.length;

  const budgetFormulaCell = checksBudgetFormula
    ? String(checkResp.valueRanges?.[1]?.values?.[0]?.[0] ?? '')
    : '';
  const needsBudgetFormulaUpgrade =
    checksBudgetFormula &&
    (!budgetFormulaCell.includes('Transfer') || !budgetFormulaCell.includes('IF(B2=""'));

  const recHeaderRow = existingTitles.has('Recurring')
    ? checkResp.valueRanges?.[recRangeIdx]?.values?.[0] ?? []
    : [];
  const needsRecHeader =
    existingTitles.has('Recurring') &&
    recHeaderRow.length > 0 &&
    recHeaderRow.length < TAB_HEADERS.Recurring.length;

  const budgetHeaderRow = existingTitles.has('Budgets')
    ? checkResp.valueRanges?.[budgetHeaderRangeIdx]?.values?.[0] ?? []
    : [];
  const needsBudgetHeader =
    existingTitles.has('Budgets') &&
    budgetHeaderRow.length > 0 &&
    budgetHeaderRow.length < TAB_HEADERS.Budgets.length;

  const accountsHeaderRow = existingTitles.has('Accounts')
    ? checkResp.valueRanges?.[accountsHeaderRangeIdx]?.values?.[0] ?? []
    : [];
  const needsAccountsHeader =
    existingTitles.has('Accounts') &&
    accountsHeaderRow.length > 0 &&
    accountsHeaderRow.length < TAB_HEADERS.Accounts.length;

  const headerAndFormulaUpdates: Array<{
    range: string;
    majorDimension: 'ROWS';
    values: (string | number | boolean)[][];
  }> = [];

  if (needsTxnHeader) {
    headerAndFormulaUpdates.push({
      range: 'Transactions!A1',
      majorDimension: 'ROWS',
      values: [[...TAB_HEADERS.Transactions]],
    });
  }

  if (needsBudgetHeader) {
    headerAndFormulaUpdates.push({
      range: 'Budgets!A1',
      majorDimension: 'ROWS',
      values: [[...TAB_HEADERS.Budgets]],
    });
  }

  if (needsRecHeader) {
    headerAndFormulaUpdates.push({
      range: 'Recurring!A1',
      majorDimension: 'ROWS',
      values: [[...TAB_HEADERS.Recurring]],
    });
  }

  if (needsAccountsHeader) {
    headerAndFormulaUpdates.push({
      range: 'Accounts!A1',
      majorDimension: 'ROWS',
      values: [[...TAB_HEADERS.Accounts]],
    });
  }

  for (const tab of addedTabs) {
    headerAndFormulaUpdates.push({
      range: `${tab}!A1`,
      majorDimension: 'ROWS',
      values: [[...TAB_HEADERS[tab]]],
    });
  }

  if (needsBudgetFormulaUpgrade) {
    headerAndFormulaUpdates.push({
      range: `Budgets!E2:F${1 + budgets.length}`,
      majorDimension: 'ROWS',
      values: budgets.map((b, idx) => {
        const row = buildBudgetFormulaRow(idx + 2, b);
        return [row[4], row[5]];
      }),
    });
  }

  if (headerAndFormulaUpdates.length > 0) {
    await sheetsFetch(`${base}/values:batchUpdate`, token, {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: headerAndFormulaUpdates,
      }),
    });
  }

  return {
    upgraded: addedTabs.length > 0 || headerAndFormulaUpdates.length > 0,
    addedTabs: [...addedTabs],
  };
}

export async function syncAllInputTabs(
  spreadsheetId: string,
  token: string,
  data: AppDataState,
): Promise<{ spreadsheetId: string; lastSyncedAt: string }> {
  const id = resolveSpreadsheetId(spreadsheetId);
  const base = `${SHEETS_API_BASE}/${encodeURIComponent(id)}`;

  await ensureSchemaV2(id, token, data.budgets);

  // Clear input column ranges plus trailing unused Budgets!E:F formula rows and optional G:H cols
  const clearRanges: string[] = [
    ...EDITABLE_V2_TABS.map((tab) => `${tab}!${V2_INPUT_COLUMN_RANGES[tab]}`),
    `Budgets!E${2 + data.budgets.length}:F`,
    'Budgets!G2:H',
  ];

  await sheetsFetch(`${base}/values:batchClear`, token, {
    method: 'POST',
    body: JSON.stringify({ ranges: clearRanges }),
  });

  const serialized = serializeAppDataToTabRows(data);
  const updates: Array<{
    range: string;
    majorDimension: 'ROWS';
    values: (string | number | boolean)[][];
  }> = [];

  for (const tab of EDITABLE_V2_TABS) {
    const rows = serialized[tab];
    if (rows.length > 0) {
      updates.push({
        range: `${tab}!${V2_INPUT_COLUMN_RANGES[tab]}`,
        majorDimension: 'ROWS',
        values: rows,
      });
    }
  }

  if (data.budgets.length > 0) {
    updates.push({
      range: `Budgets!E2:F${1 + data.budgets.length}`,
      majorDimension: 'ROWS',
      values: data.budgets.map((b, idx) => {
        const row = buildBudgetFormulaRow(idx + 2, b);
        return [row[4], row[5]];
      }),
    });
    updates.push({
      range: `Budgets!G2:H${1 + data.budgets.length}`,
      majorDimension: 'ROWS',
      values: serializeBudgetOptionalCols(data.budgets),
    });
  }

  if (updates.length > 0) {
    await sheetsFetch(`${base}/values:batchUpdate`, token, {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: updates,
      }),
    });
  }

  return {
    spreadsheetId: id,
    lastSyncedAt: new Date().toISOString(),
  };
}

export async function repairSpreadsheetTabs(
  spreadsheetId: string,
  token: string,
  missingTabs: string[],
  cleanData: AppDataState,
): Promise<{ spreadsheetId: string; repairedAt: string }> {
  const id = resolveSpreadsheetId(spreadsheetId);
  const base = `${SHEETS_API_BASE}/${encodeURIComponent(id)}`;

  if (missingTabs.length > 0) {
    await sheetsFetch(`${base}:batchUpdate`, token, {
      method: 'POST',
      body: JSON.stringify({
        requests: missingTabs.map((title) => ({
          addSheet: {
            properties: {
              title,
              gridProperties: { frozenRowCount: 1 },
            },
          },
        })),
      }),
    });
  }

  await sheetsFetch(`${base}/values:batchClear`, token, {
    method: 'POST',
    body: JSON.stringify({
      ranges: ALL_WORKBOOK_TABS.map((tab) => `${tab}!A1:Z`),
    }),
  });

  const updates = buildFullWorkbookValueUpdates(cleanData);
  await sheetsFetch(`${base}/values:batchUpdate`, token, {
    method: 'POST',
    body: JSON.stringify({
      valueInputOption: 'USER_ENTERED',
      data: updates,
    }),
  });

  return {
    spreadsheetId: id,
    repairedAt: new Date().toISOString(),
  };
}
