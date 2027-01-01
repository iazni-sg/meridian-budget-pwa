import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { createServer } from 'vite';

const OUT_DIR = path.resolve('fixtures/starter-workbook');
const CSV_DIR = path.join(OUT_DIR, 'csv');
const FIXED_TIMESTAMP = '2026-12-19T00:00:00.000Z';

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      const mask = -(crc & 1);
      crc = (crc >>> 1) ^ (0xedb88320 & mask);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  // Deterministic DOS timestamp: 2026-12-19 00:00:00
  const dosTime = 0x0000;
  const dosDate = ((2026 - 1980) << 9) | (12 << 5) | 19;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const dataBuf = Buffer.isBuffer(entry.data)
      ? entry.data
      : Buffer.from(entry.data, 'utf8');
    const deflated = zlib.deflateRawSync(dataBuf, { level: 6 });
    const useDeflate = deflated.length < dataBuf.length;
    const payload = useDeflate ? deflated : dataBuf;
    const method = useDeflate ? 8 : 0;
    const crc = crc32(dataBuf);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(dataBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, payload);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(dataBuf.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + payload.length;
  }

  const centralDirBuf = Buffer.concat(centralParts);
  const endRecord = Buffer.alloc(22);
  endRecord.writeUInt32LE(0x06054b50, 0);
  endRecord.writeUInt16LE(0, 4);
  endRecord.writeUInt16LE(0, 6);
  endRecord.writeUInt16LE(entries.length, 8);
  endRecord.writeUInt16LE(entries.length, 10);
  endRecord.writeUInt32LE(centralDirBuf.length, 12);
  endRecord.writeUInt32LE(offset, 16);
  endRecord.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDirBuf, endRecord]);
}

function escapeXml(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function colLetter(colIndexZeroBased) {
  let n = colIndexZeroBased + 1;
  let s = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function buildWorksheetXml(rows, options = {}) {
  const xmlRows = [];
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    if (!Array.isArray(row)) continue;
    const cells = [];
    for (let c = 0; c < row.length; c++) {
      const val = row[c];
      if (val === undefined || val === null || val === '') continue;
      const ref = `${colLetter(c)}${r + 1}`;
      if (
        options.allowFormulas &&
        typeof val === 'string' &&
        val.startsWith('=')
      ) {
        const formulaBody = val.slice(1);
        cells.push(`<c r="${ref}"><f>${escapeXml(formulaBody)}</f></c>`);
      } else if (typeof val === 'boolean') {
        cells.push(`<c r="${ref}" t="b"><v>${val ? 1 : 0}</v></c>`);
      } else if (typeof val === 'number' && Number.isFinite(val)) {
        cells.push(`<c r="${ref}"><v>${val}</v></c>`);
      } else {
        cells.push(
          `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(
            String(val),
          )}</t></is></c>`,
        );
      }
    }
    if (cells.length > 0) {
      xmlRows.push(`<row r="${r + 1}">${cells.join('')}</row>`);
    }
  }
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetViews>
    <sheetView workbookViewId="0">
      <pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>
    </sheetView>
  </sheetViews>
  <sheetData>${xmlRows.join('')}</sheetData>
</worksheet>`;
}

function buildXlsxBuffer(sheets) {
  const sheetContentTypes = sheets
    .map(
      (_, i) =>
        `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
    )
    .join('');

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  ${sheetContentTypes}
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const wbSheetsXml = sheets
    .map(
      (s, i) =>
        `<sheet name="${escapeXml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"${
          s.hidden ? ' state="hidden"' : ''
        }/>`,
    )
    .join('');

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>${wbSheetsXml}</sheets>
</workbook>`;

  const sheetRels = sheets
    .map(
      (_, i) =>
        `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
    )
    .join('');
  const stylesRelId = `rId${sheets.length + 1}`;
  const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${sheetRels}
  <Relationship Id="${stylesRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="1"><font><sz val="10"/><name val="Calibri"/></font></fonts>
  <fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>
  <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs>
</styleSheet>`;

  const entries = [
    { name: '[Content_Types].xml', data: contentTypesXml },
    { name: '_rels/.rels', data: rootRelsXml },
    { name: 'xl/workbook.xml', data: workbookXml },
    { name: 'xl/_rels/workbook.xml.rels', data: workbookRelsXml },
    { name: 'xl/styles.xml', data: stylesXml },
  ];

  sheets.forEach((s, i) => {
    entries.push({
      name: `xl/worksheets/sheet${i + 1}.xml`,
      data: buildWorksheetXml(s.rows, { allowFormulas: s.allowFormulas }),
    });
  });

  return buildZip(entries);
}

async function main() {
  const server = await createServer({
    logLevel: 'silent',
    server: { middlewareMode: true },
  });

  try {
    const demoMod = await server.ssrLoadModule('/src/services/demoData.ts');
    const schemaMod = await server.ssrLoadModule('/src/services/sheetsSchema.ts');
    const csvMod = await server.ssrLoadModule('/src/services/csvExport.ts');
    const snapMod = await server.ssrLoadModule('/src/services/snapshots.ts');
    const layoutMod = await server.ssrLoadModule('/src/services/layoutConfig.ts');
    const priceMod = await server.ssrLoadModule('/src/services/priceHistory.ts');

    const starter = demoMod.createStarterSingaporeData();
    const layoutConfig = layoutMod.createDefaultLayoutConfig();

    const deterministicSettings = {
      theme_mode: 'dark',
      density_mode: 'standard',
      budget_mode: '50-30-20',
      ui_preset: 'full',
      layout_config: layoutMod.serializeLayoutConfig(layoutConfig),
    };
    const starterWithSettings = {
      ...starter,
      settings: deterministicSettings,
    };

    await fs.mkdir(CSV_DIR, { recursive: true });

    // 1. Write deterministic JSON backup matching exportWorkbookJson
    const rawJson = JSON.parse(
      snapMod.exportWorkbookJson(
        starterWithSettings,
        'Meridian Starter Test Workbook (Synthetic)',
      ),
    );
    rawJson.exportedAt = FIXED_TIMESTAMP;
    const jsonPath = path.join(OUT_DIR, 'meridian-starter-test-workbook.json');
    await fs.writeFile(jsonPath, `${JSON.stringify(rawJson, null, 2)}\n`, 'utf8');

    // 2. Write 12 OWASP-sanitized per-tab CSVs (with deterministic Settings UpdatedAt)
    for (const tab of schemaMod.ALL_WORKBOOK_V3_TABS) {
      let csv = csvMod.exportTabCsv(tab, starterWithSettings, {
        currentMonth: FIXED_TIMESTAMP.slice(0, 7),
        nowIso: FIXED_TIMESTAMP,
      });
      if (tab === 'Settings') {
        const lines = [
          schemaMod.V3_TAB_HEADERS.Settings.join(','),
          ...schemaMod
            .serializeSettingsRows(deterministicSettings, FIXED_TIMESTAMP)
            .map((row) =>
              row
                .map((cell) => {
                  const s = String(cell ?? '');
                  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
                })
                .join(','),
            ),
        ];
        csv = lines.join('\n');
      }
      await fs.writeFile(path.join(CSV_DIR, `${tab}.csv`), `${csv}\n`, 'utf8');
    }

    // 3. Build 12-tab OOXML .xlsx with live SUMIFS & GOOGLEFINANCE formulas
    const serialized = schemaMod.serializeAppDataToTabRows(starterWithSettings);
    const budgetRowsXlsx = [
      [...schemaMod.TAB_HEADERS.Budgets],
      ...starterWithSettings.budgets.map((b, idx) => {
        const fRow = schemaMod.buildBudgetFormulaRow(idx + 2, b);
        return [...fRow, Boolean(b.rollover), b.flexGroup ?? ''];
      }),
    ];

    const holdingsRowsXlsx = [
      [...schemaMod.TAB_HEADERS.Holdings],
      ...schemaMod.buildHoldingsFormulaRows(40),
    ];

    const priceHistoryRows = [
      [...schemaMod.V3_TAB_HEADERS.Price_History],
      ...priceMod.buildPriceHistoryRows(
        starterWithSettings.holdingsMeta.map((h) => h.exchangeTicker),
        starterWithSettings.priceHistory,
      ),
    ];

    const xlsxSheets = [
      {
        name: 'Transactions',
        rows: [[...schemaMod.TAB_HEADERS.Transactions], ...serialized.Transactions],
      },
      {
        name: 'Budgets',
        rows: budgetRowsXlsx,
        allowFormulas: true,
      },
      {
        name: 'Recurring',
        rows: [[...schemaMod.TAB_HEADERS.Recurring], ...serialized.Recurring],
      },
      {
        name: 'Investment_Txns',
        rows: [
          [...schemaMod.TAB_HEADERS.Investment_Txns],
          ...serialized.Investment_Txns,
        ],
      },
      {
        name: 'Holdings',
        rows: holdingsRowsXlsx,
        allowFormulas: true,
      },
      {
        name: 'Accounts',
        rows: [[...schemaMod.TAB_HEADERS.Accounts], ...serialized.Accounts],
      },
      {
        name: 'Merchant_Rules',
        rows: [
          [...schemaMod.TAB_HEADERS.Merchant_Rules],
          ...serialized.Merchant_Rules,
        ],
      },
      {
        name: 'Import_Log',
        rows: [[...schemaMod.TAB_HEADERS.Import_Log], ...serialized.Import_Log],
      },
      {
        name: 'Settings',
        rows: [
          [...schemaMod.V3_TAB_HEADERS.Settings],
          ...schemaMod.serializeSettingsRows(
            deterministicSettings,
            FIXED_TIMESTAMP,
          ),
        ],
      },
      {
        name: 'NetWorth_Log',
        rows: [
          [...schemaMod.V3_TAB_HEADERS.NetWorth_Log],
          ...schemaMod.serializeNetWorthLogRows(
            starterWithSettings.netWorthLog ?? [],
          ),
        ],
      },
      {
        name: 'Price_History',
        rows: priceHistoryRows,
        hidden: true,
      },
      {
        name: 'Goals',
        rows: [
          [...schemaMod.V3_TAB_HEADERS.Goals],
          ...schemaMod.serializeGoalRows(starterWithSettings.goals ?? []),
        ],
      },
    ];

    const xlsxBuf = buildXlsxBuffer(xlsxSheets);
    const xlsxPath = path.join(OUT_DIR, 'meridian-starter-test-workbook.xlsx');
    await fs.writeFile(xlsxPath, xlsxBuf);

    // 4. Write concise README for fixtures/starter-workbook/
    const readme = `# Meridian Synthetic 12-Tab Starter Test Workbook

100% synthetic Singapore personal finance test data (**zero real PII**, zero real account numbers, zero private Sheet IDs). Safe to commit, share, and use across all automated and manual tests.

## Contents

- \`meridian-starter-test-workbook.xlsx\` — Valid 12-tab OOXML workbook with live \`<f>\` formulas (\`Budgets!E:F\` \`SUMIFS\` and \`Holdings!A2:Q41\` \`GOOGLEFINANCE\` / ledger rollups; \`Price_History\` hidden).
- \`meridian-starter-test-workbook.json\` — Full Meridian backup payload matching \`exportWorkbookJson\`.
- \`csv/*.csv\` — All 12 Schema v3 worksheet tabs exported with OWASP formula-injection sanitization:
  ${schemaMod.ALL_WORKBOOK_V3_TABS.map((t) => `\`${t}.csv\``).join(', ')}.

## How to Use

### Option A — Import into Google Sheets (Live Formula Testing)
1. Upload \`meridian-starter-test-workbook.xlsx\` to Google Drive.
2. Open it in Google Sheets → **File → Save as Google Sheets**.
3. Wait a few seconds for \`GOOGLEFINANCE\` and \`SUMIFS\` cells to evaluate, then connect via **Apps Script Bridge** or **OAuth** in Meridian.

### Option B — Instant No-API Test in Meridian PWA
1. Open **Sheets → Backup**.
2. Under **Import JSON Backup**, select \`meridian-starter-test-workbook.json\`.
3. Explore Overview, Cashflow Sankey, Goals & Debt, Flex Mode, Spending Pace, Bill Calendar, and Investments with zero Google Cloud setup.

### Regenerate Deterministically
\`\`\`bash
npm run fixtures:starter
\`\`\`

Generated by [\`scripts/generate-starter-sheet.mjs\`](../../scripts/generate-starter-sheet.mjs) with zero extra npm dependencies (Vite SSR + Node \`node:zlib\`).
`;
    await fs.writeFile(path.join(OUT_DIR, 'README.md'), readme, 'utf8');

    console.log(
      `GENERATED_STARTER_FIXTURES: ${xlsxSheets.length} tabs, xlsx=${xlsxBuf.length} bytes, out=${OUT_DIR}`,
    );
  } finally {
    await server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
