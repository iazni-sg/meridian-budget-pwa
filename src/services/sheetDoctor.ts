import { unsanitizeDisplay } from '../security/sanitize';
import { validateExchangeTicker, validateISODate } from '../security/validation';
import type {
  AppDataState,
  HealthIssue,
  SheetHealthReport,
  SheetRecord,
} from '../types/finance';
import { createFreshSpreadsheet, repairSpreadsheetTabs } from './sheetsApi';
import {
  ALL_WORKBOOK_TABS,
  isFormulaErrorCell,
  normalizeAccountKind,
  normalizeBudgetBucket,
  normalizeCurrencyCode,
  normalizeInvestmentAction,
  normalizeRecurringFrequency,
  normalizeTransactionType,
  OPTIONAL_V2_TABS,
  parseNumberCell,
  parseWorkbookRawTabs,
  REQUIRED_TABS,
  TAB_HEADERS,
  V1_TRANSACTION_HEADERS,
  V3_TAB_HEADERS,
} from './sheetsSchema';

function getCell(row: string[], index: number): string {
  return String(row[index] ?? '').trim();
}

function isBlankRow(row: string[]): boolean {
  return row.every((cell) => String(cell ?? '').trim() === '');
}

function headersMatch(actual: string[] | undefined, expected: string[]): boolean {
  if (!actual || actual.length < expected.length) return false;
  for (let i = 0; i < expected.length; i++) {
    if (String(actual[i] ?? '').trim().toLowerCase() !== expected[i].toLowerCase()) {
      return false;
    }
  }
  return true;
}

function deduplicateById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  const result: T[] = [];
  for (const item of items) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    result.push(item);
  }
  return result;
}

export function salvageCleanData(rawTabs: Record<string, string[][]>): AppDataState {
  const parsed = parseWorkbookRawTabs(rawTabs);

  const seenTickers = new Set<string>();
  const holdingsMeta = parsed.holdingsMeta.filter((h) => {
    if (seenTickers.has(h.exchangeTicker)) return false;
    seenTickers.add(h.exchangeTicker);
    return true;
  });

  return {
    transactions: deduplicateById(parsed.transactions),
    budgets: deduplicateById(parsed.budgets),
    recurring: deduplicateById(parsed.recurring),
    investmentTxns: deduplicateById(parsed.investmentTxns),
    holdingsMeta,
    accounts: deduplicateById(parsed.accounts),
    merchantRules: deduplicateById(parsed.merchantRules),
    importLogs: deduplicateById(parsed.importLogs),
    ...(parsed.settings ? { settings: parsed.settings } : {}),
    ...(parsed.netWorthLog ? { netWorthLog: parsed.netWorthLog } : {}),
    ...(parsed.priceHistory ? { priceHistory: parsed.priceHistory } : {}),
    ...(parsed.goals ? { goals: deduplicateById(parsed.goals) } : {}),
  };
}

export function diagnoseWorkbook(
  rawTabs: Record<string, string[][]>,
  tabTitles: string[],
): SheetHealthReport {
  const issues: HealthIssue[] = [];
  const missingTabs: string[] = [];
  let issueCounter = 0;

  const pushIssue = (issue: Omit<HealthIssue, 'id'>) => {
    issueCounter += 1;
    issues.push({
      id: `issue-${issueCounter}`,
      ...issue,
    });
  };

  for (const tab of REQUIRED_TABS) {
    if (!tabTitles.includes(tab)) {
      missingTabs.push(tab);
      pushIssue({
        tab,
        severity: 'critical',
        code: 'MISSING_TAB',
        message: `Required worksheet "${tab}" is missing.`,
        repairable: true,
      });
    }
  }

  let totalRowsScanned = 0;
  let salvageableRows = 0;
  let corruptedRows = 0;

  for (const tab of REQUIRED_TABS) {
    if (missingTabs.includes(tab)) continue;
    const rows = rawTabs[tab];
    if (!rows || rows.length === 0) {
      pushIssue({
        tab,
        row: 1,
        severity: 'critical',
        code: 'INVALID_HEADER',
        message: `Worksheet "${tab}" is missing its header row.`,
        repairable: true,
      });
      continue;
    }

    const expectedHeaders = TAB_HEADERS[tab];
    if (!headersMatch(rows[0], expectedHeaders)) {
      if (
        tab === 'Transactions' &&
        headersMatch(rows[0], [...V1_TRANSACTION_HEADERS])
      ) {
        pushIssue({
          tab,
          row: 1,
          severity: 'info',
          code: 'SCHEMA_UPGRADE_AVAILABLE',
          message:
            'Transactions uses Schema v1 headers (A:H). Extra metadata columns will be added cleanly on Sync or Upgrade.',
          repairable: true,
        });
      } else if (
        tab === 'Transactions' &&
        headersMatch(rows[0], expectedHeaders.slice(0, 12))
      ) {
        pushIssue({
          tab,
          row: 1,
          severity: 'info',
          code: 'SCHEMA_UPGRADE_AVAILABLE',
          message:
            'Transactions uses Schema v2 headers (A:L). Optional Subcategory (M) and Owner (N) columns will be added cleanly on Sync.',
          repairable: true,
        });
      } else if (
        tab === 'Transactions' &&
        headersMatch(rows[0], expectedHeaders.slice(0, 13))
      ) {
        pushIssue({
          tab,
          row: 1,
          severity: 'info',
          code: 'SCHEMA_UPGRADE_AVAILABLE',
          message:
            'Transactions uses 13-column headers (A:M). Optional Owner column N will be added cleanly on Sync.',
          repairable: true,
        });
      } else if (
        tab === 'Accounts' &&
        headersMatch(rows[0], expectedHeaders.slice(0, 7))
      ) {
        pushIssue({
          tab,
          row: 1,
          severity: 'info',
          code: 'SCHEMA_UPGRADE_AVAILABLE',
          message:
            'Accounts uses legacy 7-column headers (A:G). Optional Currency, NativeBalance, and Owner columns (H:J) will be added cleanly on Sync.',
          repairable: true,
        });
      } else if (
        tab === 'Budgets' &&
        headersMatch(rows[0], expectedHeaders.slice(0, 6))
      ) {
        pushIssue({
          tab,
          row: 1,
          severity: 'info',
          code: 'SCHEMA_UPGRADE_AVAILABLE',
          message:
            'Budgets uses legacy 6-column headers (A:F). Optional Rollover and FlexGroup columns (G:H) will be added cleanly on Sync.',
          repairable: true,
        });
      } else if (
        tab === 'Recurring' &&
        headersMatch(rows[0], expectedHeaders.slice(0, 8))
      ) {
        pushIssue({
          tab,
          row: 1,
          severity: 'info',
          code: 'SCHEMA_UPGRADE_AVAILABLE',
          message:
            'Recurring uses Schema v1/v2 headers (A:H). Optional Type column I (Expense/Income/Savings) will be added cleanly on Sync.',
          repairable: true,
        });
      } else {
        pushIssue({
          tab,
          row: 1,
          severity: 'critical',
          code: 'INVALID_HEADER',
          message: `Worksheet "${tab}" header row does not match expected schema (${expectedHeaders.join(', ')}).`,
          repairable: true,
        });
      }
    }

    const seenIds = new Set<string>();

    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      if (!row || isBlankRow(row)) continue;

      const rowNum = i + 1;

      if (tab === 'Holdings') {
        const tickerCell = getCell(row, 0);
        // Empty spilled formula slots in Holdings rows 2..41 are expected when empty
        if (!tickerCell) continue;

        totalRowsScanned += 1;
        let rowSalvageable = true;

        if (isFormulaErrorCell(tickerCell)) {
          rowSalvageable = false;
          pushIssue({
            tab,
            row: rowNum,
            column: 'ExchangeTicker',
            severity:
              tickerCell.toUpperCase() === '#N/A' ||
              tickerCell.toUpperCase() === '#LOADING...'
                ? 'info'
                : 'critical',
            code: 'FORMULA_ERROR',
            message: `Holdings row ${rowNum} ExchangeTicker has formula status "${tickerCell}".`,
            repairable: true,
          });
        } else if (!validateExchangeTicker(tickerCell).valid) {
          rowSalvageable = false;
          pushIssue({
            tab,
            row: rowNum,
            column: 'ExchangeTicker',
            severity: 'warning',
            code: 'INVALID_TICKER',
            message: `Holdings row ${rowNum} ticker "${tickerCell}" is missing an EXCHANGE:TICKER prefix.`,
            repairable: false,
          });
        }

        for (let colIdx = 1; colIdx < expectedHeaders.length; colIdx++) {
          const val = getCell(row, colIdx);
          if (isFormulaErrorCell(val)) {
            const upper = val.toUpperCase();
            const transient = upper === '#N/A' || upper === '#LOADING...';
            pushIssue({
              tab,
              row: rowNum,
              column: expectedHeaders[colIdx],
              severity: transient ? 'info' : 'critical',
              code: 'FORMULA_ERROR',
              message: `Holdings row ${rowNum} (${expectedHeaders[colIdx]}) returned "${val}".`,
              repairable: true,
            });
          }
        }

        if (rowSalvageable) {
          salvageableRows += 1;
        } else {
          corruptedRows += 1;
        }
        continue;
      }

      totalRowsScanned += 1;
      let rowCorrupted = false;

      // Scan all expected columns for formula errors
      for (let colIdx = 0; colIdx < expectedHeaders.length; colIdx++) {
        const cellVal = getCell(row, colIdx);
        if (isFormulaErrorCell(cellVal)) {
          const isBudgetFormulaCol = tab === 'Budgets' && colIdx >= 4;
          if (!isBudgetFormulaCol) {
            rowCorrupted = true;
          }
          pushIssue({
            tab,
            row: rowNum,
            column: expectedHeaders[colIdx],
            severity: 'critical',
            code: 'FORMULA_ERROR',
            message: `${tab} row ${rowNum} column "${expectedHeaders[colIdx]}" has formula error "${cellVal}".`,
            repairable: isBudgetFormulaCol,
          });
        }
      }

      const id = getCell(row, 0);
      if (!id) {
        rowCorrupted = true;
        pushIssue({
          tab,
          row: rowNum,
          column: 'ID',
          severity: 'critical',
          code: 'MISSING_FIELD',
          message: `${tab} row ${rowNum} is missing required ID.`,
          repairable: false,
        });
      } else if (!isFormulaErrorCell(id)) {
        if (seenIds.has(id)) {
          rowCorrupted = true;
          pushIssue({
            tab,
            row: rowNum,
            column: 'ID',
            severity: 'warning',
            code: 'DUPLICATE_ID',
            message: `${tab} row ${rowNum} duplicates ID "${id}".`,
            repairable: true,
          });
        } else {
          seenIds.add(id);
        }
      }

      if (tab === 'Transactions') {
        const date = getCell(row, 1);
        const typeStr = getCell(row, 2);
        const category = unsanitizeDisplay(getCell(row, 3));
        const amountStr = getCell(row, 4);

        if (!date) {
          rowCorrupted = true;
          pushIssue({
            tab,
            row: rowNum,
            column: 'Date',
            severity: 'critical',
            code: 'MISSING_FIELD',
            message: `Transactions row ${rowNum} is missing Date.`,
            repairable: false,
          });
        } else if (!isFormulaErrorCell(date) && !validateISODate(date)) {
          rowCorrupted = true;
          pushIssue({
            tab,
            row: rowNum,
            column: 'Date',
            severity: 'critical',
            code: 'INVALID_DATE',
            message: `Transactions row ${rowNum} has invalid ISO date "${date}".`,
            repairable: false,
          });
        }

        if (!typeStr || !normalizeTransactionType(typeStr)) {
          rowCorrupted = true;
          pushIssue({
            tab,
            row: rowNum,
            column: 'Type',
            severity: 'critical',
            code: 'MISSING_FIELD',
            message: `Transactions row ${rowNum} has missing or invalid Type "${typeStr}".`,
            repairable: false,
          });
        }

        if (!category) {
          rowCorrupted = true;
          pushIssue({
            tab,
            row: rowNum,
            column: 'Category',
            severity: 'critical',
            code: 'MISSING_FIELD',
            message: `Transactions row ${rowNum} is missing Category.`,
            repairable: false,
          });
        }

        const amount = parseNumberCell(amountStr);
        if (!amountStr) {
          rowCorrupted = true;
          pushIssue({
            tab,
            row: rowNum,
            column: 'Amount_SGD',
            severity: 'critical',
            code: 'MISSING_FIELD',
            message: `Transactions row ${rowNum} is missing Amount_SGD.`,
            repairable: false,
          });
        } else if (!isFormulaErrorCell(amountStr) && (!Number.isFinite(amount) || amount < 0)) {
          rowCorrupted = true;
          pushIssue({
            tab,
            row: rowNum,
            column: 'Amount_SGD',
            severity: 'critical',
            code: 'INVALID_NUMBER',
            message: `Transactions row ${rowNum} has invalid Amount_SGD "${amountStr}".`,
            repairable: false,
          });
        }
      } else if (tab === 'Budgets') {
        const category = unsanitizeDisplay(getCell(row, 1));
        const bucketStr = getCell(row, 2);
        const limitStr = getCell(row, 3);

        if (!category) {
          rowCorrupted = true;
          pushIssue({
            tab,
            row: rowNum,
            column: 'Category',
            severity: 'critical',
            code: 'MISSING_FIELD',
            message: `Budgets row ${rowNum} is missing Category.`,
            repairable: false,
          });
        }
        if (!bucketStr || !normalizeBudgetBucket(bucketStr)) {
          rowCorrupted = true;
          pushIssue({
            tab,
            row: rowNum,
            column: 'Bucket',
            severity: 'critical',
            code: 'MISSING_FIELD',
            message: `Budgets row ${rowNum} has missing or invalid Bucket "${bucketStr}".`,
            repairable: false,
          });
        }
        const limit = parseNumberCell(limitStr);
        if (!limitStr) {
          rowCorrupted = true;
          pushIssue({
            tab,
            row: rowNum,
            column: 'MonthlyLimit_SGD',
            severity: 'critical',
            code: 'MISSING_FIELD',
            message: `Budgets row ${rowNum} is missing MonthlyLimit_SGD.`,
            repairable: false,
          });
        } else if (!isFormulaErrorCell(limitStr) && (!Number.isFinite(limit) || limit < 0)) {
          rowCorrupted = true;
          pushIssue({
            tab,
            row: rowNum,
            column: 'MonthlyLimit_SGD',
            severity: 'critical',
            code: 'INVALID_NUMBER',
            message: `Budgets row ${rowNum} has invalid MonthlyLimit_SGD "${limitStr}".`,
            repairable: false,
          });
        }
      } else if (tab === 'Recurring') {
        const name = unsanitizeDisplay(getCell(row, 1));
        const category = unsanitizeDisplay(getCell(row, 2));
        const amountStr = getCell(row, 3);
        const freqStr = getCell(row, 4);
        const dueDate = getCell(row, 5);

        if (!name) {
          rowCorrupted = true;
          pushIssue({
            tab,
            row: rowNum,
            column: 'Name',
            severity: 'critical',
            code: 'MISSING_FIELD',
            message: `Recurring row ${rowNum} is missing Name.`,
            repairable: false,
          });
        }
        if (!category) {
          rowCorrupted = true;
          pushIssue({
            tab,
            row: rowNum,
            column: 'Category',
            severity: 'critical',
            code: 'MISSING_FIELD',
            message: `Recurring row ${rowNum} is missing Category.`,
            repairable: false,
          });
        }
        const amount = parseNumberCell(amountStr);
        if (!amountStr) {
          rowCorrupted = true;
          pushIssue({
            tab,
            row: rowNum,
            column: 'Amount_SGD',
            severity: 'critical',
            code: 'MISSING_FIELD',
            message: `Recurring row ${rowNum} is missing Amount_SGD.`,
            repairable: false,
          });
        } else if (!isFormulaErrorCell(amountStr) && (!Number.isFinite(amount) || amount < 0)) {
          rowCorrupted = true;
          pushIssue({
            tab,
            row: rowNum,
            column: 'Amount_SGD',
            severity: 'critical',
            code: 'INVALID_NUMBER',
            message: `Recurring row ${rowNum} has invalid Amount_SGD "${amountStr}".`,
            repairable: false,
          });
        }
        if (!freqStr || !normalizeRecurringFrequency(freqStr)) {
          rowCorrupted = true;
          pushIssue({
            tab,
            row: rowNum,
            column: 'Frequency',
            severity: 'critical',
            code: 'MISSING_FIELD',
            message: `Recurring row ${rowNum} has missing or invalid Frequency "${freqStr}".`,
            repairable: false,
          });
        }
        if (!dueDate) {
          rowCorrupted = true;
          pushIssue({
            tab,
            row: rowNum,
            column: 'NextDueDate',
            severity: 'critical',
            code: 'MISSING_FIELD',
            message: `Recurring row ${rowNum} is missing NextDueDate.`,
            repairable: false,
          });
        } else if (!isFormulaErrorCell(dueDate) && !validateISODate(dueDate)) {
          rowCorrupted = true;
          pushIssue({
            tab,
            row: rowNum,
            column: 'NextDueDate',
            severity: 'critical',
            code: 'INVALID_DATE',
            message: `Recurring row ${rowNum} has invalid NextDueDate "${dueDate}".`,
            repairable: false,
          });
        }
      } else if (tab === 'Investment_Txns') {
        const date = getCell(row, 1);
        const actionStr = getCell(row, 2);
        const tickerStr = getCell(row, 3);
        const sharesStr = getCell(row, 4);
        const priceStr = getCell(row, 5);
        const feeStr = getCell(row, 6);
        const currencyStr = getCell(row, 7);

        if (!date) {
          rowCorrupted = true;
          pushIssue({
            tab,
            row: rowNum,
            column: 'Date',
            severity: 'critical',
            code: 'MISSING_FIELD',
            message: `Investment_Txns row ${rowNum} is missing Date.`,
            repairable: false,
          });
        } else if (!isFormulaErrorCell(date) && !validateISODate(date)) {
          rowCorrupted = true;
          pushIssue({
            tab,
            row: rowNum,
            column: 'Date',
            severity: 'critical',
            code: 'INVALID_DATE',
            message: `Investment_Txns row ${rowNum} has invalid Date "${date}".`,
            repairable: false,
          });
        }

        if (!actionStr || !normalizeInvestmentAction(actionStr)) {
          rowCorrupted = true;
          pushIssue({
            tab,
            row: rowNum,
            column: 'Action',
            severity: 'critical',
            code: 'MISSING_FIELD',
            message: `Investment_Txns row ${rowNum} has invalid Action "${actionStr}".`,
            repairable: false,
          });
        }

        const tickerResult = validateExchangeTicker(tickerStr);
        if (!tickerStr) {
          rowCorrupted = true;
          pushIssue({
            tab,
            row: rowNum,
            column: 'ExchangeTicker',
            severity: 'critical',
            code: 'MISSING_FIELD',
            message: `Investment_Txns row ${rowNum} is missing ExchangeTicker.`,
            repairable: false,
          });
        } else if (!isFormulaErrorCell(tickerStr) && !tickerResult.valid) {
          rowCorrupted = true;
          pushIssue({
            tab,
            row: rowNum,
            column: 'ExchangeTicker',
            severity: 'critical',
            code: 'INVALID_TICKER',
            message:
              tickerResult.error ||
              `Investment_Txns row ${rowNum} ticker "${tickerStr}" must use EXCHANGE:TICKER format.`,
            repairable: false,
          });
        }

        const parsedAction = normalizeInvestmentAction(actionStr);
        const shares = parseNumberCell(sharesStr);
        const validShares =
          parsedAction === 'DIVIDEND'
            ? Number.isFinite(shares) && shares >= 0
            : Number.isFinite(shares) && shares > 0;
        if (!sharesStr) {
          rowCorrupted = true;
          pushIssue({
            tab,
            row: rowNum,
            column: 'Shares',
            severity: 'critical',
            code: 'MISSING_FIELD',
            message: `Investment_Txns row ${rowNum} is missing Shares.`,
            repairable: false,
          });
        } else if (!isFormulaErrorCell(sharesStr) && !validShares) {
          rowCorrupted = true;
          pushIssue({
            tab,
            row: rowNum,
            column: 'Shares',
            severity: 'critical',
            code: 'INVALID_NUMBER',
            message: `Investment_Txns row ${rowNum} has invalid Shares "${sharesStr}".`,
            repairable: false,
          });
        }

        const price = parseNumberCell(priceStr);
        if (!priceStr) {
          rowCorrupted = true;
          pushIssue({
            tab,
            row: rowNum,
            column: 'PricePerShare',
            severity: 'critical',
            code: 'MISSING_FIELD',
            message: `Investment_Txns row ${rowNum} is missing PricePerShare.`,
            repairable: false,
          });
        } else if (!isFormulaErrorCell(priceStr) && (!Number.isFinite(price) || price < 0)) {
          rowCorrupted = true;
          pushIssue({
            tab,
            row: rowNum,
            column: 'PricePerShare',
            severity: 'critical',
            code: 'INVALID_NUMBER',
            message: `Investment_Txns row ${rowNum} has invalid PricePerShare "${priceStr}".`,
            repairable: false,
          });
        }

        if (feeStr && !isFormulaErrorCell(feeStr)) {
          const fee = parseNumberCell(feeStr);
          if (!Number.isFinite(fee) || fee < 0) {
            rowCorrupted = true;
            pushIssue({
              tab,
              row: rowNum,
              column: 'Fee',
              severity: 'warning',
              code: 'INVALID_NUMBER',
              message: `Investment_Txns row ${rowNum} has invalid Fee "${feeStr}".`,
              repairable: false,
            });
          }
        }

        if (currencyStr && !normalizeCurrencyCode(currencyStr)) {
          pushIssue({
            tab,
            row: rowNum,
            column: 'Currency',
            severity: 'warning',
            code: 'MISSING_FIELD',
            message: `Investment_Txns row ${rowNum} has unrecognized Currency "${currencyStr}".`,
            repairable: true,
          });
        }
      } else if (tab === 'Accounts') {
        const name = unsanitizeDisplay(getCell(row, 1));
        const kindStr = getCell(row, 2);
        const balanceStr = getCell(row, 3);
        const institution = unsanitizeDisplay(getCell(row, 4));
        const updatedAt = getCell(row, 5);

        if (!name) {
          rowCorrupted = true;
          pushIssue({
            tab,
            row: rowNum,
            column: 'Name',
            severity: 'critical',
            code: 'MISSING_FIELD',
            message: `Accounts row ${rowNum} is missing Name.`,
            repairable: false,
          });
        }
        if (!kindStr || !normalizeAccountKind(kindStr)) {
          rowCorrupted = true;
          pushIssue({
            tab,
            row: rowNum,
            column: 'Kind',
            severity: 'critical',
            code: 'MISSING_FIELD',
            message: `Accounts row ${rowNum} has invalid Kind "${kindStr}".`,
            repairable: false,
          });
        }
        const balance = parseNumberCell(balanceStr);
        if (!balanceStr) {
          rowCorrupted = true;
          pushIssue({
            tab,
            row: rowNum,
            column: 'Balance_SGD',
            severity: 'critical',
            code: 'MISSING_FIELD',
            message: `Accounts row ${rowNum} is missing Balance_SGD.`,
            repairable: false,
          });
        } else if (!isFormulaErrorCell(balanceStr) && !Number.isFinite(balance)) {
          rowCorrupted = true;
          pushIssue({
            tab,
            row: rowNum,
            column: 'Balance_SGD',
            severity: 'critical',
            code: 'INVALID_NUMBER',
            message: `Accounts row ${rowNum} has invalid Balance_SGD "${balanceStr}".`,
            repairable: false,
          });
        }
        if (!institution) {
          rowCorrupted = true;
          pushIssue({
            tab,
            row: rowNum,
            column: 'Institution',
            severity: 'critical',
            code: 'MISSING_FIELD',
            message: `Accounts row ${rowNum} is missing Institution.`,
            repairable: false,
          });
        }
        if (!updatedAt) {
          rowCorrupted = true;
          pushIssue({
            tab,
            row: rowNum,
            column: 'UpdatedAt',
            severity: 'critical',
            code: 'MISSING_FIELD',
            message: `Accounts row ${rowNum} is missing UpdatedAt.`,
            repairable: false,
          });
        } else if (!isFormulaErrorCell(updatedAt) && !validateISODate(updatedAt)) {
          rowCorrupted = true;
          pushIssue({
            tab,
            row: rowNum,
            column: 'UpdatedAt',
            severity: 'critical',
            code: 'INVALID_DATE',
            message: `Accounts row ${rowNum} has invalid UpdatedAt "${updatedAt}".`,
            repairable: false,
          });
        }
      }

      if (rowCorrupted) {
        corruptedRows += 1;
      } else {
        salvageableRows += 1;
      }
    }
  }

  if (tabTitles.includes('Settings')) {
    const settingsRows = rawTabs.Settings ?? [];
    if (
      settingsRows.length > 0 &&
      !headersMatch(settingsRows[0], V3_TAB_HEADERS.Settings)
    ) {
      pushIssue({
        tab: 'Settings',
        row: 1,
        severity: 'warning',
        code: 'INVALID_HEADER',
        message:
          'Settings tab header should be Key, Value, UpdatedAt.',
        repairable: true,
      });
    }
  }

  if (tabTitles.includes('NetWorth_Log')) {
    const nwRows = rawTabs.NetWorth_Log ?? [];
    if (
      nwRows.length > 0 &&
      !headersMatch(nwRows[0], V3_TAB_HEADERS.NetWorth_Log)
    ) {
      pushIssue({
        tab: 'NetWorth_Log',
        row: 1,
        severity: 'warning',
        code: 'INVALID_HEADER',
        message:
          'NetWorth_Log tab header should be Date, NetWorth_SGD, CashSavings_SGD, Investments_SGD, Liabilities_SGD, Source.',
        repairable: true,
      });
    }
  }

  const missingV2Tabs = OPTIONAL_V2_TABS.filter((tab) => !tabTitles.includes(tab));
  if (missingV2Tabs.length > 0) {
    pushIssue({
      tab: missingV2Tabs[0],
      severity: 'info',
      code: 'SCHEMA_UPGRADE_AVAILABLE',
      message: `Schema v2 tabs (${missingV2Tabs.join(', ')}) are not yet created. Use "Upgrade Sheet to Schema v2" or Sync to add them.`,
      repairable: true,
    });
  }

  let penalty = 0;
  let criticalCount = 0;
  for (const issue of issues) {
    if (issue.code === 'SCHEMA_UPGRADE_AVAILABLE') {
      continue;
    } else if (issue.code === 'MISSING_TAB') {
      penalty += 15;
      criticalCount += 1;
    } else if (issue.code === 'INVALID_HEADER') {
      penalty += 10;
      criticalCount += 1;
    } else if (issue.severity === 'critical') {
      penalty += 8;
      criticalCount += 1;
    } else if (issue.severity === 'warning') {
      penalty += 4;
    } else {
      penalty += 1;
    }
  }

  const score = Math.max(0, Math.min(100, 100 - penalty));
  let status: SheetHealthReport['status'];
  if (missingTabs.length > 0 || score < 60 || criticalCount >= 3) {
    status = 'corrupted';
  } else if (issues.length === 0 || (score >= 90 && criticalCount === 0)) {
    status = 'healthy';
  } else {
    status = 'degraded';
  }

  return {
    checkedAt: new Date().toISOString(),
    score,
    status,
    issues,
    totalRowsScanned,
    salvageableRows,
    corruptedRows,
    missingTabs,
  };
}

export async function repairSpreadsheetInPlace(
  spreadsheetId: string,
  token: string,
  rawTabs: Record<string, string[][]>,
  tabTitles: string[],
): Promise<{
  spreadsheetId: string;
  cleanData: AppDataState;
  missingTabsCreated: string[];
  repairedAt: string;
}> {
  const cleanData = salvageCleanData(rawTabs);
  const missingTabsCreated = ALL_WORKBOOK_TABS.filter((tab) => !tabTitles.includes(tab));
  const result = await repairSpreadsheetTabs(
    spreadsheetId,
    token,
    missingTabsCreated,
    cleanData,
  );

  return {
    spreadsheetId: result.spreadsheetId,
    cleanData,
    missingTabsCreated,
    repairedAt: result.repairedAt,
  };
}

export async function cloneCleanToNewSheet(
  token: string,
  title: string,
  rawTabs: Record<string, string[][]>,
): Promise<{ sheet: SheetRecord; cleanData: AppDataState }> {
  const cleanData = salvageCleanData(rawTabs);
  const sheet = await createFreshSpreadsheet(token, title, cleanData);
  return { sheet, cleanData };
}
