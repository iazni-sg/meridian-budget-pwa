import {
  extractDriveFolderId,
  validateAppsScriptBridgeUrl,
  validateBridgeSecret,
} from '../security/validation';
import type {
  AppDataState,
  AppsScriptBridgeConfig,
  BudgetCategory,
  DriveStatementFile,
} from '../types/finance';
import { buildDriveFolderUrl, MAX_DRIVE_FILE_BYTES } from './driveStatements';
import { buildPriceHistoryRows } from './priceHistory';
import type { FetchedWorkbook } from './sheetsApi';
import {
  ALL_WORKBOOK_TABS,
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
  TAB_HEADERS,
  V3_TAB_HEADERS,
} from './sheetsSchema';

interface BridgeEnsureTabSpec {
  name: string;
  hidden?: boolean;
  headers?: string[];
}

interface BridgeClearRangeSpec {
  tab: string;
  startRow: number;
  startCol: number;
  numCols: number;
}

interface BridgeUpdateBlockSpec {
  tab: string;
  startRow: number;
  startCol: number;
  values: (string | number | boolean)[][];
}

interface BridgePingResponse {
  ok: true;
  spreadsheetId: string;
  title: string;
  url: string;
  tabTitles: string[];
  driveReady: boolean;
  allowedFolderLocked?: boolean;
}

interface BridgeFetchWorkbookResponse {
  ok: true;
  spreadsheetId: string;
  title: string;
  url: string;
  tabTitles: string[];
  rawTabs: Record<string, string[][]>;
}

interface BridgeSyncResponse {
  ok: true;
  spreadsheetId: string;
  title: string;
  url?: string;
  lastSyncedAt: string;
}

interface BridgeVerifyFolderResponse {
  ok: true;
  folderId: string;
  folderName: string;
  folderUrl: string;
}

interface BridgeListDriveFilesResponse {
  ok: true;
  folderId: string;
  folderName: string;
  folderUrl: string;
  files: DriveStatementFile[];
}

interface BridgeDownloadDriveFileResponse {
  ok: true;
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  base64: string;
}

function redactSecret(message: string, secret: string): string {
  const cleanSecret = secret.trim();
  if (!cleanSecret) return message;
  return message.split(cleanSecret).join('[REDACTED]');
}

async function bridgePost<T extends { ok: true }>(
  webAppUrl: string,
  secret: string,
  action: string,
  payload: Record<string, unknown> = {},
): Promise<T> {
  const cleanUrl = validateAppsScriptBridgeUrl(webAppUrl);
  if (!cleanUrl) {
    throw new Error(
      'Enter a valid https://script.google.com/macros/s/.../exec Web App URL.',
    );
  }
  const cleanSecret = secret.trim();
  if (!validateBridgeSecret(cleanSecret)) {
    throw new Error(
      'Bridge secret must be 32–256 non-whitespace characters.',
    );
  }

  let response: Response;
  try {
    response = await fetch(cleanUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify({
        secret: cleanSecret,
        action,
        ...payload,
      }),
      redirect: 'follow',
    });
  } catch (err) {
    const rawMsg =
      err instanceof Error ? err.message : 'Network error contacting Apps Script bridge.';
    throw new Error(redactSecret(rawMsg, cleanSecret));
  }

  if (!response.ok) {
    throw new Error(
      `Apps Script bridge returned HTTP ${response.status}. Confirm Web App deployment access is set cleanly.`,
    );
  }

  let json: (T & { error?: string }) | { ok?: boolean; error?: string };
  try {
    json = (await response.json()) as { ok?: boolean; error?: string };
  } catch {
    throw new Error(
      'Apps Script bridge returned non-JSON output. Ensure the Web App is deployed with latest code and executed as "Me".',
    );
  }

  if (!json || json.ok !== true) {
    const errText = redactSecret(
      typeof json?.error === 'string' && json.error.trim()
        ? json.error.trim()
        : 'Apps Script bridge request rejected.',
      cleanSecret,
    );
    throw new Error(errText);
  }

  return json as T;
}

export async function pingAppsScriptBridge(
  webAppUrl: string,
  secret: string,
): Promise<BridgePingResponse> {
  return bridgePost<BridgePingResponse>(webAppUrl, secret, 'ping');
}

export async function fetchWorkbookViaBridge(
  cfg: AppsScriptBridgeConfig,
): Promise<FetchedWorkbook> {
  const res = await bridgePost<BridgeFetchWorkbookResponse>(
    cfg.webAppUrl,
    cfg.secret,
    'fetchWorkbook',
  );
  const rawTabs = res.rawTabs ?? {};
  const data = parseWorkbookRawTabs(rawTabs);
  return {
    spreadsheetId: res.spreadsheetId,
    title: res.title || 'Meridian Workbook',
    url:
      res.url ||
      `https://docs.google.com/spreadsheets/d/${res.spreadsheetId}/edit`,
    tabTitles: Array.isArray(res.tabTitles) ? res.tabTitles : Object.keys(rawTabs),
    rawTabs,
    data,
  };
}

export async function syncWorkbookViaBridge(
  cfg: AppsScriptBridgeConfig,
  data: AppDataState,
  options?: {
    settings?: Record<string, string>;
    includePriceHistory?: boolean;
    customBenchmarks?: readonly string[];
  },
): Promise<{ spreadsheetId: string; title: string; url?: string; lastSyncedAt: string }> {
  const ensureTabs: BridgeEnsureTabSpec[] = ALL_WORKBOOK_TABS.map((tab) => ({
    name: tab,
    headers: [...TAB_HEADERS[tab]],
  }));

  const serialized = serializeAppDataToTabRows(data);

  const clearRanges: BridgeClearRangeSpec[] = [
    ...EDITABLE_V2_TABS.map((tab) => ({
      tab,
      startRow: 2,
      startCol: 1,
      numCols: tab === 'Budgets' ? 4 : TAB_HEADERS[tab].length,
    })),
    {
      tab: 'Budgets',
      startRow: 2,
      startCol: 7,
      numCols: 2,
    },
    {
      tab: 'Budgets',
      startRow: 2 + data.budgets.length,
      startCol: 5,
      numCols: 2,
    },
  ];

  const updates: BridgeUpdateBlockSpec[] = [
    {
      tab: 'Transactions',
      startRow: 1,
      startCol: 1,
      values: [[...TAB_HEADERS.Transactions]],
    },
    {
      tab: 'Budgets',
      startRow: 1,
      startCol: 1,
      values: [[...TAB_HEADERS.Budgets]],
    },
    {
      tab: 'Recurring',
      startRow: 1,
      startCol: 1,
      values: [[...TAB_HEADERS.Recurring]],
    },
    {
      tab: 'Accounts',
      startRow: 1,
      startCol: 1,
      values: [[...TAB_HEADERS.Accounts]],
    },
  ];

  for (const tab of EDITABLE_V2_TABS) {
    const rows = serialized[tab];
    if (rows.length > 0) {
      updates.push({
        tab,
        startRow: 2,
        startCol: 1,
        values: rows,
      });
    }
  }

  if (data.budgets.length > 0) {
    updates.push({
      tab: 'Budgets',
      startRow: 2,
      startCol: 5,
      values: data.budgets.map((b, idx) => {
        const row = buildBudgetFormulaRow(idx + 2, b);
        return [row[4], row[5]];
      }),
    });
    updates.push({
      tab: 'Budgets',
      startRow: 2,
      startCol: 7,
      values: serializeBudgetOptionalCols(data.budgets),
    });
  }

  if (options?.settings) {
    const settingsRows = serializeSettingsRows(options.settings);
    if (settingsRows.length > 0) {
      ensureTabs.push({
        name: 'Settings',
        headers: [...V3_TAB_HEADERS.Settings],
      });
      clearRanges.push({
        tab: 'Settings',
        startRow: 2,
        startCol: 1,
        numCols: V3_TAB_HEADERS.Settings.length,
      });
      updates.push({
        tab: 'Settings',
        startRow: 1,
        startCol: 1,
        values: [[...V3_TAB_HEADERS.Settings], ...settingsRows],
      });
    }
  }

  if (data.netWorthLog && data.netWorthLog.length > 0) {
    const nwRows = serializeNetWorthLogRows(data.netWorthLog);
    if (nwRows.length > 0) {
      ensureTabs.push({
        name: 'NetWorth_Log',
        headers: [...V3_TAB_HEADERS.NetWorth_Log],
      });
      clearRanges.push({
        tab: 'NetWorth_Log',
        startRow: 2,
        startCol: 1,
        numCols: V3_TAB_HEADERS.NetWorth_Log.length,
      });
      updates.push({
        tab: 'NetWorth_Log',
        startRow: 1,
        startCol: 1,
        values: [[...V3_TAB_HEADERS.NetWorth_Log], ...nwRows],
      });
    }
  }

  if (data.goals && data.goals.length > 0) {
    const goalRows = serializeGoalRows(data.goals);
    if (goalRows.length > 0) {
      ensureTabs.push({
        name: 'Goals',
        headers: [...V3_TAB_HEADERS.Goals],
      });
      clearRanges.push({
        tab: 'Goals',
        startRow: 2,
        startCol: 1,
        numCols: V3_TAB_HEADERS.Goals.length,
      });
      updates.push({
        tab: 'Goals',
        startRow: 1,
        startCol: 1,
        values: [[...V3_TAB_HEADERS.Goals], ...goalRows],
      });
    }
  }

  if (options?.includePriceHistory !== false && data.holdingsMeta.length > 0) {
    const priceRows = buildPriceHistoryRows(
      data.holdingsMeta.map((h) => h.exchangeTicker),
      data.priceHistory,
      undefined,
      options?.customBenchmarks,
    );
    if (priceRows.length > 0) {
      ensureTabs.push({
        name: 'Price_History',
        hidden: true,
        headers: [...V3_TAB_HEADERS.Price_History],
      });
      clearRanges.push({
        tab: 'Price_History',
        startRow: 2,
        startCol: 1,
        numCols: V3_TAB_HEADERS.Price_History.length,
      });
      updates.push({
        tab: 'Price_History',
        startRow: 1,
        startCol: 1,
        values: [[...V3_TAB_HEADERS.Price_History], ...priceRows],
      });
    }
  }

  const res = await bridgePost<BridgeSyncResponse>(
    cfg.webAppUrl,
    cfg.secret,
    'syncWorkbook',
    {
      ensureTabs,
      clearRanges,
      updates,
    },
  );

  return {
    spreadsheetId: res.spreadsheetId,
    title: res.title,
    url: res.url,
    lastSyncedAt: res.lastSyncedAt || new Date().toISOString(),
  };
}

export async function ensureSchemaV2ViaBridge(
  cfg: AppsScriptBridgeConfig,
  budgets: BudgetCategory[],
): Promise<{ upgraded: boolean; addedTabs: string[] }> {
  const ensureTabs: BridgeEnsureTabSpec[] = OPTIONAL_V2_TABS.map((tab) => ({
    name: tab,
    headers: [...TAB_HEADERS[tab]],
  }));
  const updates: BridgeUpdateBlockSpec[] = [
    {
      tab: 'Transactions',
      startRow: 1,
      startCol: 1,
      values: [[...TAB_HEADERS.Transactions]],
    },
    {
      tab: 'Recurring',
      startRow: 1,
      startCol: 1,
      values: [[...TAB_HEADERS.Recurring]],
    },
  ];
  if (budgets.length > 0) {
    updates.push({
      tab: 'Budgets',
      startRow: 2,
      startCol: 5,
      values: budgets.map((b, idx) => {
        const row = buildBudgetFormulaRow(idx + 2, b);
        return [row[4], row[5]];
      }),
    });
  }

  await bridgePost<BridgeSyncResponse>(cfg.webAppUrl, cfg.secret, 'syncWorkbook', {
    ensureTabs,
    clearRanges: [],
    updates,
  });

  return {
    upgraded: true,
    addedTabs: [...OPTIONAL_V2_TABS],
  };
}

export async function repairWorkbookViaBridge(
  cfg: AppsScriptBridgeConfig,
  missingTabs: string[],
  cleanData: AppDataState,
): Promise<{ spreadsheetId: string; repairedAt: string }> {
  const ensureTabs: BridgeEnsureTabSpec[] = ALL_WORKBOOK_TABS.map((tab) => ({
    name: tab,
    headers: [...TAB_HEADERS[tab]],
  })).filter((item) => missingTabs.includes(item.name));

  const clearRanges: BridgeClearRangeSpec[] = ALL_WORKBOOK_TABS.map((tab) => ({
    tab,
    startRow: 1,
    startCol: 1,
    numCols: 26,
  }));

  const serialized = serializeAppDataToTabRows(cleanData);
  const updates: BridgeUpdateBlockSpec[] = ALL_WORKBOOK_TABS.map((tab) => ({
    tab,
    startRow: 1,
    startCol: 1,
    values: [[...TAB_HEADERS[tab]]],
  }));

  for (const tab of EDITABLE_V2_TABS) {
    const rows = serialized[tab];
    if (rows.length > 0) {
      updates.push({
        tab,
        startRow: 2,
        startCol: 1,
        values: rows,
      });
    }
  }
  if (cleanData.budgets.length > 0) {
    updates.push({
      tab: 'Budgets',
      startRow: 2,
      startCol: 5,
      values: cleanData.budgets.map((b, idx) => {
        const row = buildBudgetFormulaRow(idx + 2, b);
        return [row[4], row[5]];
      }),
    });
    updates.push({
      tab: 'Budgets',
      startRow: 2,
      startCol: 7,
      values: serializeBudgetOptionalCols(cleanData.budgets),
    });
  }
  updates.push({
    tab: 'Holdings',
    startRow: 2,
    startCol: 1,
    values: buildHoldingsFormulaRows(40),
  });

  const res = await bridgePost<BridgeSyncResponse>(
    cfg.webAppUrl,
    cfg.secret,
    'repairWorkbook',
    {
      ensureTabs,
      clearRanges,
      updates,
    },
  );

  return {
    spreadsheetId: res.spreadsheetId,
    repairedAt: res.lastSyncedAt || new Date().toISOString(),
  };
}

export async function initializeWorkbookViaBridge(
  cfg: AppsScriptBridgeConfig,
  cleanData: AppDataState,
  options?: {
    settings?: Record<string, string>;
    includePriceHistory?: boolean;
    customBenchmarks?: readonly string[];
  },
): Promise<{
  spreadsheetId: string;
  title: string;
  url?: string;
  initializedAt: string;
}> {
  const ensureTabs: BridgeEnsureTabSpec[] = ALL_WORKBOOK_TABS.map((tab) => ({
    name: tab,
    headers: [...TAB_HEADERS[tab]],
  }));

  const clearRanges: BridgeClearRangeSpec[] = ALL_WORKBOOK_TABS.map((tab) => ({
    tab,
    startRow: 1,
    startCol: 1,
    numCols: 26,
  }));

  const serialized = serializeAppDataToTabRows(cleanData);
  const updates: BridgeUpdateBlockSpec[] = ALL_WORKBOOK_TABS.map((tab) => ({
    tab,
    startRow: 1,
    startCol: 1,
    values: [[...TAB_HEADERS[tab]]],
  }));

  for (const tab of EDITABLE_V2_TABS) {
    const rows = serialized[tab];
    if (rows.length > 0) {
      updates.push({
        tab,
        startRow: 2,
        startCol: 1,
        values: rows,
      });
    }
  }
  if (cleanData.budgets.length > 0) {
    updates.push({
      tab: 'Budgets',
      startRow: 2,
      startCol: 5,
      values: cleanData.budgets.map((b, idx) => {
        const row = buildBudgetFormulaRow(idx + 2, b);
        return [row[4], row[5]];
      }),
    });
    updates.push({
      tab: 'Budgets',
      startRow: 2,
      startCol: 7,
      values: serializeBudgetOptionalCols(cleanData.budgets),
    });
  }
  updates.push({
    tab: 'Holdings',
    startRow: 2,
    startCol: 1,
    values: buildHoldingsFormulaRows(40),
  });

  if (options?.settings) {
    const settingsRows = serializeSettingsRows(options.settings);
    if (settingsRows.length > 0) {
      ensureTabs.push({
        name: 'Settings',
        headers: [...V3_TAB_HEADERS.Settings],
      });
      clearRanges.push({
        tab: 'Settings',
        startRow: 1,
        startCol: 1,
        numCols: 26,
      });
      updates.push({
        tab: 'Settings',
        startRow: 1,
        startCol: 1,
        values: [[...V3_TAB_HEADERS.Settings], ...settingsRows],
      });
    }
  }

  if (cleanData.netWorthLog && cleanData.netWorthLog.length > 0) {
    const nwRows = serializeNetWorthLogRows(cleanData.netWorthLog);
    if (nwRows.length > 0) {
      ensureTabs.push({
        name: 'NetWorth_Log',
        headers: [...V3_TAB_HEADERS.NetWorth_Log],
      });
      clearRanges.push({
        tab: 'NetWorth_Log',
        startRow: 1,
        startCol: 1,
        numCols: 26,
      });
      updates.push({
        tab: 'NetWorth_Log',
        startRow: 1,
        startCol: 1,
        values: [[...V3_TAB_HEADERS.NetWorth_Log], ...nwRows],
      });
    }
  }

  if (cleanData.goals && cleanData.goals.length > 0) {
    const goalRows = serializeGoalRows(cleanData.goals);
    if (goalRows.length > 0) {
      ensureTabs.push({
        name: 'Goals',
        headers: [...V3_TAB_HEADERS.Goals],
      });
      clearRanges.push({
        tab: 'Goals',
        startRow: 1,
        startCol: 1,
        numCols: 26,
      });
      updates.push({
        tab: 'Goals',
        startRow: 1,
        startCol: 1,
        values: [[...V3_TAB_HEADERS.Goals], ...goalRows],
      });
    }
  }

  if (
    options?.includePriceHistory !== false &&
    cleanData.holdingsMeta.length > 0
  ) {
    const priceRows = buildPriceHistoryRows(
      cleanData.holdingsMeta.map((h) => h.exchangeTicker),
      cleanData.priceHistory,
      undefined,
      options?.customBenchmarks,
    );
    if (priceRows.length > 0) {
      ensureTabs.push({
        name: 'Price_History',
        hidden: true,
        headers: [...V3_TAB_HEADERS.Price_History],
      });
      clearRanges.push({
        tab: 'Price_History',
        startRow: 1,
        startCol: 1,
        numCols: 26,
      });
      updates.push({
        tab: 'Price_History',
        startRow: 1,
        startCol: 1,
        values: [[...V3_TAB_HEADERS.Price_History], ...priceRows],
      });
    }
  }

  const res = await bridgePost<BridgeSyncResponse>(
    cfg.webAppUrl,
    cfg.secret,
    'repairWorkbook',
    {
      ensureTabs,
      clearRanges,
      updates,
    },
  );

  return {
    spreadsheetId: res.spreadsheetId,
    title: res.title || 'Meridian Workbook',
    url: res.url,
    initializedAt: res.lastSyncedAt || new Date().toISOString(),
  };
}

export async function verifyDriveFolderViaBridge(
  cfg: AppsScriptBridgeConfig,
  folderId: string,
): Promise<{ folderId: string; folderName: string; folderUrl: string }> {
  const cleanId = extractDriveFolderId(folderId);
  if (!cleanId) {
    throw new Error('Invalid Google Drive folder ID.');
  }
  const res = await bridgePost<BridgeVerifyFolderResponse>(
    cfg.webAppUrl,
    cfg.secret,
    'verifyDriveFolder',
    { folderId: cleanId },
  );
  const resolvedId = res.folderId || cleanId;
  return {
    folderId: resolvedId,
    folderName: (res.folderName ?? '').trim() || 'Linked Folder',
    folderUrl: res.folderUrl || buildDriveFolderUrl(resolvedId),
  };
}

export async function listDriveStatementFilesViaBridge(
  cfg: AppsScriptBridgeConfig,
  folderId: string,
  opts?: {
    includeSubfolders?: boolean;
    maxDepth?: number;
    maxFiles?: number;
  },
): Promise<{
  folderId: string;
  folderName: string;
  folderUrl: string;
  files: DriveStatementFile[];
}> {
  const cleanId = extractDriveFolderId(folderId);
  if (!cleanId) {
    throw new Error('Invalid Google Drive folder ID.');
  }
  const res = await bridgePost<BridgeListDriveFilesResponse>(
    cfg.webAppUrl,
    cfg.secret,
    'listDriveFiles',
    {
      folderId: cleanId,
      includeSubfolders: opts?.includeSubfolders ?? true,
      maxDepth: opts?.maxDepth ?? 2,
      maxFiles: opts?.maxFiles ?? 100,
    },
  );
  return {
    folderId: res.folderId || cleanId,
    folderName: (res.folderName ?? '').trim() || 'Linked Folder',
    folderUrl: res.folderUrl || buildDriveFolderUrl(cleanId),
    files: Array.isArray(res.files) ? res.files : [],
  };
}

export async function downloadDriveFileViaBridge(
  cfg: AppsScriptBridgeConfig,
  folderId: string,
  file: DriveStatementFile,
): Promise<File> {
  const cleanFolderId = extractDriveFolderId(folderId);
  if (!cleanFolderId) {
    throw new Error('Invalid Google Drive folder ID.');
  }
  const res = await bridgePost<BridgeDownloadDriveFileResponse>(
    cfg.webAppUrl,
    cfg.secret,
    'downloadDriveFile',
    {
      folderId: cleanFolderId,
      fileId: file.id,
    },
  );

  const binary = atob(res.base64 || '');
  if (binary.length > MAX_DRIVE_FILE_BYTES) {
    throw new Error(`"${file.name}" exceeds the 25 MB browser safety limit.`);
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const resolvedName = res.name || file.name;
  const fallbackMime = resolvedName.toLowerCase().endsWith('.pdf')
    ? 'application/pdf'
    : 'text/csv';
  return new File([bytes], resolvedName, {
    type: res.mimeType || file.mimeType || fallbackMime,
  });
}
