import { extractSpreadsheetId } from '../security/validation';
import type { AppDataState, SheetRecord } from '../types/finance';
import {
  buildBudgetFormulaRow,
  buildHoldingsFormulaRows,
  EDITABLE_TABS,
  INPUT_COLUMN_RANGES,
  parseWorkbookRawTabs,
  REQUIRED_TABS,
  serializeAppDataToTabRows,
  TAB_FULL_RANGES,
  TAB_HEADERS,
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

  for (const tab of REQUIRED_TABS) {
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

  updates.push({
    range: 'Holdings!A2',
    majorDimension: 'ROWS',
    values: buildHoldingsFormulaRows(40),
  });

  return updates;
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

  const presentRequiredTabs = REQUIRED_TABS.filter((tab) => tabTitles.includes(tab));
  const rawTabs: Record<string, string[][]> = {};

  if (presentRequiredTabs.length > 0) {
    const params = new URLSearchParams({
      majorDimension: 'ROWS',
      valueRenderOption: 'UNFORMATTED_VALUE',
      dateTimeRenderOption: 'FORMATTED_STRING',
    });
    for (const tab of presentRequiredTabs) {
      params.append('ranges', `${tab}!${TAB_FULL_RANGES[tab]}`);
    }

    const batchUrl = `${SHEETS_API_BASE}/${encodeURIComponent(id)}/values:batchGet?${params.toString()}`;
    const batch = await sheetsFetch<BatchGetResponse>(batchUrl, token, {
      method: 'GET',
    });

    const valueRanges = batch.valueRanges ?? [];
    for (let i = 0; i < presentRequiredTabs.length; i++) {
      const tab = presentRequiredTabs[i];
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

  const created = await sheetsFetch<SpreadsheetMetadataResponse>(SHEETS_API_BASE, token, {
    method: 'POST',
    body: JSON.stringify({
      properties: { title: cleanTitle },
      sheets: REQUIRED_TABS.map((tab) => ({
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
    tabCount: REQUIRED_TABS.length,
  };
}

export async function syncAllInputTabs(
  spreadsheetId: string,
  token: string,
  data: AppDataState,
): Promise<{ spreadsheetId: string; lastSyncedAt: string }> {
  const id = resolveSpreadsheetId(spreadsheetId);
  const base = `${SHEETS_API_BASE}/${encodeURIComponent(id)}`;

  // Clear ONLY input column ranges (never Budgets!E:F and never Holdings)
  const clearRanges = EDITABLE_TABS.map(
    (tab) => `${tab}!${INPUT_COLUMN_RANGES[tab]}`,
  );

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

  for (const tab of EDITABLE_TABS) {
    const rows = serialized[tab];
    if (rows.length > 0) {
      updates.push({
        range: `${tab}!${INPUT_COLUMN_RANGES[tab]}`,
        majorDimension: 'ROWS',
        values: rows,
      });
    }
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
      ranges: REQUIRED_TABS.map((tab) => `${tab}!A1:Z`),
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
