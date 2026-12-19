// @vitest-environment node
import { describe, expect, it } from 'vitest';
import starterJsonRaw from '../../../fixtures/starter-workbook/meridian-starter-test-workbook.json?raw';
import starterXlsxDataUrl from '../../../fixtures/starter-workbook/meridian-starter-test-workbook.xlsx?inline';
import { diagnoseWorkbook } from '../sheetDoctor';
import {
  ALL_WORKBOOK_V3_TABS,
  parseWorkbookRawTabs,
} from '../sheetsSchema';
import { parseImportedWorkbookJson } from '../snapshots';

const starterCsvModules = import.meta.glob<string>(
  '../../../fixtures/starter-workbook/csv/*.csv',
  { query: '?raw', eager: true, import: 'default' },
);

function parseCsvLine(line: string): string[] {
  const fields: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      fields.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  fields.push(cur);
  return fields;
}

function parseCsv(text: string): string[][] {
  return text
    .replace(/\r\n/g, '\n')
    .split('\n')
    .filter((line) => line.length > 0)
    .map(parseCsvLine);
}

function decodeBase64ToBytes(dataUrl: string): Uint8Array {
  const commaIdx = dataUrl.indexOf(',');
  const b64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function readZipEntries(bytes: Uint8Array): Promise<Record<string, string>> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder('utf-8');
  const entries: Record<string, string> = {};
  let offset = 0;
  while (offset + 30 <= bytes.byteLength) {
    const sig = view.getUint32(offset, true);
    if (sig !== 0x04034b50) break;
    const method = view.getUint16(offset + 8, true);
    const compSize = view.getUint32(offset + 18, true);
    const nameLen = view.getUint16(offset + 26, true);
    const extraLen = view.getUint16(offset + 28, true);
    const nameBytes = bytes.subarray(offset + 30, offset + 30 + nameLen);
    const name = decoder.decode(nameBytes);
    const dataStart = offset + 30 + nameLen + extraLen;
    const raw = bytes.subarray(dataStart, dataStart + compSize);
    if (method === 8) {
      const stream = new Blob([new Uint8Array(raw)])
        .stream()
        .pipeThrough(new DecompressionStream('deflate-raw'));
      entries[name] = await new Response(stream).text();
    } else if (method === 0) {
      entries[name] = decoder.decode(raw);
    } else {
      entries[name] = '';
    }
    offset = dataStart + compSize;
  }
  return entries;
}

const GENERIC_PII_PATTERN =
  /[A-Za-z0-9._%+-]+@gmail\.com|notion\.so|app\.notion\.com|docs\.google\.com\/spreadsheets\/d\/[A-Za-z0-9-_]{20,}/i;

describe('synthetic 12-tab starter workbook fixture', () => {
  it('validates meridian-starter-test-workbook.json with rollover budgets and goals preserved', () => {
    expect(GENERIC_PII_PATTERN.test(starterJsonRaw)).toBe(false);

    const parsed = parseImportedWorkbookJson(starterJsonRaw);
    expect(parsed.data.transactions.length).toBeGreaterThan(0);
    expect(parsed.data.budgets.some((b) => b.rollover === true)).toBe(true);
    expect(parsed.data.goals?.length).toBeGreaterThanOrEqual(3);
    expect(parsed.data.recurring.length).toBeGreaterThan(0);
    expect(parsed.data.accounts.length).toBeGreaterThanOrEqual(8);
    expect(parsed.data.accounts.some((a) => a.kind === 'CPF_OA')).toBe(true);
    expect(parsed.data.accounts.some((a) => a.kind === 'SRS')).toBe(true);
    expect(
      parsed.data.accounts.some(
        (a) => a.currency === 'USD' && typeof a.nativeBalance === 'number' && a.nativeBalance > 0,
      ),
    ).toBe(true);
    expect(parsed.data.transactions.some((t) => t.owner === 'Partner')).toBe(true);
    expect(parsed.data.transactions.some((t) => t.owner === 'Joint')).toBe(true);
    expect(parsed.data.holdingsMeta.length).toBeGreaterThan(0);
    expect(parsed.data.settings?.budget_mode).toBe('50-30-20');
  });

  it('parses all 12 OWASP-sanitized CSV tabs and scores 100/100 in Sheet Doctor', () => {
    const rawTabs: Record<string, string[][]> = {};
    for (const tab of ALL_WORKBOOK_V3_TABS) {
      const matchingKey = Object.keys(starterCsvModules).find((k) =>
        k.endsWith(`/${tab}.csv`),
      );
      expect(matchingKey).toBeDefined();
      const csvText = matchingKey ? starterCsvModules[matchingKey] : '';
      expect(GENERIC_PII_PATTERN.test(csvText)).toBe(false);
      rawTabs[tab] = parseCsv(csvText);
    }

    const parsed = parseWorkbookRawTabs(rawTabs);
    expect(parsed.transactions.length).toBeGreaterThan(0);
    expect(parsed.goals?.length).toBeGreaterThanOrEqual(3);
    expect(parsed.budgets.some((b) => b.rollover === true)).toBe(true);
    expect(parsed.accounts.some((a) => a.kind === 'CPF_OA')).toBe(true);
    expect(parsed.accounts.some((a) => a.currency === 'USD' && (a.nativeBalance ?? 0) > 0)).toBe(
      true,
    );
    expect(parsed.transactions.some((t) => Boolean(t.owner))).toBe(true);

    const report = diagnoseWorkbook(rawTabs, [...ALL_WORKBOOK_V3_TABS]);
    expect(report.status).toBe('healthy');
    expect(report.score).toBe(100);
  });

  it('ships a valid 12-tab OOXML .xlsx with live SUMIFS and GOOGLEFINANCE <f> formulas and zero PII', async () => {
    expect(starterXlsxDataUrl.startsWith('data:')).toBe(true);
    const bytes = decodeBase64ToBytes(starterXlsxDataUrl);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    expect(view.getUint32(0, true)).toBe(0x04034b50);

    const entries = await readZipEntries(bytes);
    expect(entries['[Content_Types].xml']).toContain('spreadsheetml.sheet.main+xml');
    expect(entries['xl/workbook.xml']).toBeDefined();

    for (const tab of ALL_WORKBOOK_V3_TABS) {
      expect(entries['xl/workbook.xml']).toContain(`name="${tab}"`);
    }
    expect(entries['xl/workbook.xml']).toContain('name="Price_History"');
    expect(entries['xl/workbook.xml']).toContain('state="hidden"');

    // Budgets = sheet2.xml, Holdings = sheet5.xml
    expect(entries['xl/worksheets/sheet2.xml']).toContain('<f>');
    expect(entries['xl/worksheets/sheet2.xml']).toContain('SUMIFS(');
    expect(entries['xl/worksheets/sheet5.xml']).toContain('<f>');
    expect(entries['xl/worksheets/sheet5.xml']).toContain('GOOGLEFINANCE(');

    for (const xml of Object.values(entries)) {
      expect(GENERIC_PII_PATTERN.test(xml)).toBe(false);
    }
  });
});
