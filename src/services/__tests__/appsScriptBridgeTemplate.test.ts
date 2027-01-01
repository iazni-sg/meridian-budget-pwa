/// <reference types="node" />
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { MERIDIAN_APPS_SCRIPT_TEMPLATE } from '../appsScriptBridgeTemplate';

const TEST_SHORTCUT_TOKEN = 'MeridianShortcutToken_ForUnitTests_256BitValue77';

interface HarnessOptions {
  properties?: Record<string, string>;
  hasTransactionsSheet?: boolean;
}

interface HarnessCall {
  method: string;
  args: unknown[];
}

function createAppsScriptHarness(options: HarnessOptions = {}) {
  const properties: Record<string, string> = { ...(options.properties ?? {}) };
  const calls: HarnessCall[] = [];
  const rows: unknown[][] = [];
  const cacheStore = new Map<string, string>();
  let uuidCounter = 0;
  let activeSpreadsheetAccesses = 0;

  const forbidden = (method: string) => {
    calls.push({ method, args: [] });
    throw new Error(`Forbidden Apps Script API called: ${method}`);
  };

  const sheet = {
    appendRow: (row: unknown[]) => {
      calls.push({ method: 'sheet.appendRow', args: [row] });
      rows.push(row);
    },
    getRange: () => forbidden('sheet.getRange'),
    getValues: () => forbidden('sheet.getValues'),
    getLastRow: () => forbidden('sheet.getLastRow'),
    clearContent: () => forbidden('sheet.clearContent'),
    setValues: () => forbidden('sheet.setValues'),
  };

  const ss = {
    getSheetByName: (name: string) => {
      calls.push({ method: 'ss.getSheetByName', args: [name] });
      if (name === 'Transactions' && options.hasTransactionsSheet !== false) {
        return sheet;
      }
      return null;
    },
    insertSheet: () => forbidden('ss.insertSheet'),
    getSheets: () => forbidden('ss.getSheets'),
    getId: () => forbidden('ss.getId'),
    getName: () => forbidden('ss.getName'),
    getUrl: () => forbidden('ss.getUrl'),
    getSpreadsheetTimeZone: () => 'Asia/Singapore',
  };

  const cache = {
    get: (key: string) => {
      calls.push({ method: 'cache.get', args: [key] });
      return cacheStore.get(key) ?? null;
    },
    put: (key: string, value: string, ttl: number) => {
      calls.push({ method: 'cache.put', args: [key, value, ttl] });
      cacheStore.set(key, value);
    },
  };

  const context = {
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (name: string) => properties[name] ?? null,
      }),
    },
    CacheService: {
      getScriptCache: () => cache,
    },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => {
        activeSpreadsheetAccesses += 1;
        return ss;
      },
    },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (text: string) => {
        const output = {
          text,
          mimeType: '',
          setMimeType(mime: string) {
            output.mimeType = mime;
            return output;
          },
        };
        return output;
      },
    },
    Utilities: {
      getUuid: () => {
        uuidCounter += 1;
        return `00000000-0000-4000-8000-${String(uuidCounter).padStart(12, '0')}`;
      },
      formatDate: () => '2027-01-01',
    },
    DriveApp: new Proxy(
      {},
      {
        get: () => {
          throw new Error('DriveApp must not be accessed by appendQuickAdd');
        },
      },
    ),
    Date,
    JSON,
    Math,
    String,
    Number,
    Array,
    Error,
    Boolean,
  };

  vm.createContext(context);
  vm.runInContext(MERIDIAN_APPS_SCRIPT_TEMPLATE, context);

  const post = (payload: unknown): Record<string, unknown> => {
    const doPost = (
      context as unknown as {
        doPost: (event: unknown) => { text: string };
      }
    ).doPost;
    const result = doPost({
      postData: {
        contents: typeof payload === 'string' ? payload : JSON.stringify(payload),
      },
    });
    return JSON.parse(result.text) as Record<string, unknown>;
  };

  return {
    post,
    rows,
    calls,
    properties,
    get activeSpreadsheetAccesses() {
      return activeSpreadsheetAccesses;
    },
  };
}

describe('appsScriptBridgeTemplate — appendQuickAdd security', () => {
  it('appends a sanitized Transactions row using only MERIDIAN_SHORTCUT_TOKEN and no bridge secret', () => {
    const harness = createAppsScriptHarness({
      properties: { MERIDIAN_SHORTCUT_TOKEN: TEST_SHORTCUT_TOKEN },
    });

    const res = harness.post({
      action: 'appendQuickAdd',
      shortcutToken: TEST_SHORTCUT_TOKEN,
      amount: '4.50',
      merchant: 'Synthetic Cafe',
      card: 'Synthetic Card A',
      source: 'Apple Pay',
      date: '2027-01-10',
      category: 'Dining',
      externalRef: 'applepay-synth-1',
      owner: 'Owner Synth',
    });

    expect(res.ok).toBe(true);
    expect(res.appended).toBe(true);
    expect(res.duplicate).toBe(false);
    expect(res.externalRef).toBe('applepay-synth-1');
    expect(String(res.transactionId)).toMatch(/^txn-/);
    expect(harness.rows).toHaveLength(1);
    expect(harness.rows[0]).toEqual([
      res.transactionId,
      '2027-01-10',
      'Expense',
      'Dining',
      4.5,
      'Synthetic Cafe',
      '',
      '',
      'Synthetic Card A',
      'Apple Pay',
      'applepay-synth-1',
      'Cleared',
      '',
      'Owner Synth',
    ]);
    const allowed = new Set([
      'ss.getSheetByName',
      'sheet.appendRow',
      'cache.get',
      'cache.put',
    ]);
    expect(harness.calls.every((call) => allowed.has(call.method))).toBe(true);
    expect(harness.calls.some((call) => call.method === 'sheet.appendRow')).toBe(true);
  });

  it('sanitizes formula injection across every written text cell', () => {
    const harness = createAppsScriptHarness({
      properties: { MERIDIAN_SHORTCUT_TOKEN: TEST_SHORTCUT_TOKEN },
    });

    const res = harness.post({
      action: 'appendQuickAdd',
      shortcutToken: TEST_SHORTCUT_TOKEN,
      amount: 9.9,
      merchant: '=HYPERLINK("https://evil.invalid")',
      card: '+Card',
      category: '@Dining',
      note: '-1+1',
      externalRef: '=ref',
    });

    expect(res.ok).toBe(true);
    const row = harness.rows[0] ?? [];
    expect(String(row[3])).toMatch(/^'/);
    expect(String(row[5])).toMatch(/^'/);
    expect(String(row[8])).toMatch(/^'/);
    expect(String(row[10])).toMatch(/^'/);
    expect(String(row[3]).startsWith("'@")).toBe(true);
    expect(String(row[5]).startsWith("'-")).toBe(true);
    expect(String(row[8]).startsWith("'+")).toBe(true);
    expect(String(row[10]).startsWith("'=")).toBe(true);

    const merchantFallbackHarness = createAppsScriptHarness({
      properties: { MERIDIAN_SHORTCUT_TOKEN: TEST_SHORTCUT_TOKEN },
    });
    const fallbackRes = merchantFallbackHarness.post({
      action: 'appendQuickAdd',
      shortcutToken: TEST_SHORTCUT_TOKEN,
      amount: 3.5,
      merchant: '=SUM(A1:A2)',
      externalRef: 'applepay-fallback-1',
    });
    expect(fallbackRes.ok).toBe(true);
    expect(String(merchantFallbackHarness.rows[0]?.[5]).startsWith("'=")).toBe(true);
  });

  it('ignores duplicate webhook retries by recent externalRef idempotency', () => {
    const harness = createAppsScriptHarness({
      properties: { MERIDIAN_SHORTCUT_TOKEN: TEST_SHORTCUT_TOKEN },
    });
    const payload = {
      action: 'appendQuickAdd',
      shortcutToken: TEST_SHORTCUT_TOKEN,
      amount: 12.5,
      merchant: 'Synthetic Merchant',
      externalRef: 'applepay-retry-1',
    };

    const first = harness.post(payload);
    const second = harness.post(payload);

    expect(first.ok).toBe(true);
    expect(first.appended).toBe(true);
    expect(second.ok).toBe(true);
    expect(second.appended).toBe(false);
    expect(second.duplicate).toBe(true);
    expect(harness.rows).toHaveLength(1);
    expect(
      harness.calls.filter((call) => call.method === 'sheet.appendRow'),
    ).toHaveLength(1);
  });

  it('rejects missing/wrong shortcut tokens and short configured tokens without touching the sheet', () => {
    const noToken = createAppsScriptHarness({
      properties: { MERIDIAN_SHORTCUT_TOKEN: TEST_SHORTCUT_TOKEN },
    });
    expect(
      noToken.post({ action: 'appendQuickAdd', amount: 5, merchant: 'Synthetic' }).ok,
    ).toBe(false);
    expect(
      noToken.post({
        action: 'appendQuickAdd',
        shortcutToken: 'wrong-token',
        amount: 5,
        merchant: 'Synthetic',
      }).ok,
    ).toBe(false);
    expect(noToken.activeSpreadsheetAccesses).toBe(0);

    const shortConfig = createAppsScriptHarness({
      properties: { MERIDIAN_SHORTCUT_TOKEN: 'too-short' },
    });
    const res = shortConfig.post({
      action: 'appendQuickAdd',
      shortcutToken: 'too-short',
      amount: 5,
      merchant: 'Synthetic',
    });
    expect(res.ok).toBe(false);
    expect(String(res.error)).toMatch(/MERIDIAN_SHORTCUT_TOKEN/);
    expect(shortConfig.activeSpreadsheetAccesses).toBe(0);

    const bridgeSecretNotAccepted = createAppsScriptHarness({
      properties: {
        MERIDIAN_BRIDGE_SECRET: TEST_SHORTCUT_TOKEN,
        MERIDIAN_SHORTCUT_TOKEN: TEST_SHORTCUT_TOKEN,
      },
    });
    const wrongField = bridgeSecretNotAccepted.post({
      action: 'appendQuickAdd',
      secret: TEST_SHORTCUT_TOKEN,
      amount: 5,
      merchant: 'Synthetic',
    });
    expect(wrongField.ok).toBe(false);
    expect(bridgeSecretNotAccepted.rows).toHaveLength(0);
  });

  it('rejects using a shortcut token for read/fetch/sync/repair or Drive actions', () => {
    for (const action of [
      'ping',
      'fetchWorkbook',
      'syncWorkbook',
      'repairWorkbook',
      'verifyDriveFolder',
      'listDriveFiles',
      'downloadDriveFile',
    ]) {
      const harness = createAppsScriptHarness({
        properties: {
          MERIDIAN_BRIDGE_SECRET: TEST_SHORTCUT_TOKEN,
          MERIDIAN_SHORTCUT_TOKEN: TEST_SHORTCUT_TOKEN,
        },
      });
      const res = harness.post({
        action,
        shortcutToken: TEST_SHORTCUT_TOKEN,
        folderId: 'synthetic-folder-id',
        fileId: 'synthetic-file-id',
      });
      expect(res.ok).toBe(false);
      expect(String(res.error)).toMatch(/only permits appendQuickAdd/i);
      expect(harness.activeSpreadsheetAccesses).toBe(0);
    }
  });

  it('rejects invalid amounts/dates and a missing Transactions tab without creating/repairing sheets', () => {
    const harness = createAppsScriptHarness({
      properties: { MERIDIAN_SHORTCUT_TOKEN: TEST_SHORTCUT_TOKEN },
    });
    const base = {
      action: 'appendQuickAdd',
      shortcutToken: TEST_SHORTCUT_TOKEN,
      amount: 5,
      merchant: 'Synthetic',
    };
    expect(harness.post({ ...base, amount: 0 }).ok).toBe(false);
    expect(harness.post({ ...base, amount: 'abc' }).ok).toBe(false);
    expect(harness.post({ ...base, date: '2027-02-31' }).ok).toBe(false);
    expect(harness.post({ ...base, date: 'not-a-date' }).ok).toBe(false);
    expect(harness.rows).toHaveLength(0);
    expect(harness.calls.some((call) => call.method === 'ss.insertSheet')).toBe(false);

    const missingSheet = createAppsScriptHarness({
      properties: { MERIDIAN_SHORTCUT_TOKEN: TEST_SHORTCUT_TOKEN },
      hasTransactionsSheet: false,
    });
    const res = missingSheet.post(base);
    expect(res.ok).toBe(false);
    expect(String(res.error)).toMatch(/Transactions tab not found/);
    expect(
      missingSheet.calls.some((call) => call.method === 'ss.insertSheet'),
    ).toBe(false);
  });

  it('supports SGD whitespace amounts, defaults category to Shopping, and deduplicates rapid retries without externalRef', () => {
    const harness = createAppsScriptHarness({
      properties: { MERIDIAN_SHORTCUT_TOKEN: TEST_SHORTCUT_TOKEN },
    });
    const payload = {
      action: 'appendQuickAdd',
      shortcutToken: TEST_SHORTCUT_TOKEN,
      amount: 'SGD 7.80',
      merchant: 'Kopitiam Retry Test',
      card: 'UOB Preferred Visa',
      date: '2027-01-12',
    };
    const first = harness.post(payload);
    expect(first.ok).toBe(true);
    expect(first.appended).toBe(true);
    expect(first.duplicate).toBe(false);
    expect(harness.rows).toHaveLength(1);
    expect(harness.rows[0][3]).toBe('Shopping');
    expect(harness.rows[0][4]).toBe(7.8);

    const retry = harness.post(payload);
    expect(retry.ok).toBe(true);
    expect(retry.appended).toBe(false);
    expect(retry.duplicate).toBe(true);
    expect(harness.rows).toHaveLength(1);

    // Distinct purchase still gets appended with a fresh shortcut-* ref
    const different = harness.post({ ...payload, amount: 'S$ 9.50' });
    expect(different.ok).toBe(true);
    expect(different.appended).toBe(true);
    expect(harness.rows).toHaveLength(2);
    expect(harness.rows[1][10]).not.toBe(harness.rows[0][10]);
  });
});
