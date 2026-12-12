import { sanitizeCsvField } from '../security/sanitize';
import type { AppDataState } from '../types/finance';
import {
  ALL_WORKBOOK_TABS,
  TAB_HEADERS,
  type WorkbookTabName,
} from './sheetsSchema';

function formatCsvRows(
  headers: string[],
  rows: (string | number)[][],
): string {
  const allRows = [headers, ...rows];
  return allRows
    .map((row) => row.map((cell) => sanitizeCsvField(cell)).join(','))
    .join('\n');
}

export function exportTabCsv(tabName: string, data: AppDataState): string {
  if (!ALL_WORKBOOK_TABS.includes(tabName as WorkbookTabName)) {
    throw new Error(`Unsupported worksheet tab for CSV export: "${tabName}".`);
  }

  const tab = tabName as WorkbookTabName;
  const headers = TAB_HEADERS[tab];

  switch (tab) {
    case 'Transactions':
      return formatCsvRows(
        headers,
        data.transactions.map((t) => [
          t.id,
          t.date,
          t.type,
          t.category,
          t.amountSgd,
          t.note,
          t.recurringId ?? '',
          t.splitGroupId ?? '',
          t.account ?? '',
          t.importSource ?? '',
          t.externalRef ?? '',
          t.entryStatus ?? 'Cleared',
        ]),
      );

    case 'Budgets': {
      const currentMonth = new Date().toISOString().slice(0, 7);
      return formatCsvRows(
        headers,
        data.budgets.map((b) => {
          const spent = data.transactions
            .filter(
              (t) =>
                t.type !== 'Income' &&
                t.entryStatus !== 'Transfer' &&
                t.entryStatus !== 'Excluded' &&
                t.category === b.category &&
                t.date.startsWith(currentMonth),
            )
            .reduce((sum, t) => sum + t.amountSgd, 0);
          const remaining = Number((b.monthlyLimitSgd - spent).toFixed(2));
          return [
            b.id,
            b.category,
            b.bucket,
            b.monthlyLimitSgd,
            Number(spent.toFixed(2)),
            remaining,
          ];
        }),
      );
    }

    case 'Recurring':
      return formatCsvRows(
        headers,
        data.recurring.map((r) => [
          r.id,
          r.name,
          r.category,
          r.amountSgd,
          r.frequency,
          r.nextDueDate,
          r.active ? 'TRUE' : 'FALSE',
          r.note ?? '',
        ]),
      );

    case 'Investment_Txns':
      return formatCsvRows(
        headers,
        data.investmentTxns.map((inv) => [
          inv.id,
          inv.date,
          inv.action,
          inv.exchangeTicker,
          inv.shares,
          inv.pricePerShare,
          inv.fee,
          inv.currency,
          inv.note,
        ]),
      );

    case 'Holdings':
      return formatCsvRows(
        headers,
        data.holdingsMeta.map((h) => [
          h.exchangeTicker,
          h.name,
          h.currency,
          h.shares,
          h.avgCostNative,
          h.livePriceNative,
          h.dayChangeNative,
          h.dayChangePct,
          h.high52Native,
          h.low52Native,
          h.peRatio ?? '',
          h.marketCapDisplay,
          h.fxToSgd,
          h.marketValueSgd,
          h.totalGainSgd,
          h.dividendsNative,
          h.sparkline30d.join(','),
        ]),
      );

    case 'Accounts':
      return formatCsvRows(
        headers,
        data.accounts.map((a) => [
          a.id,
          a.name,
          a.kind,
          a.balanceSgd,
          a.institution,
          a.updatedAt,
          a.note ?? '',
        ]),
      );

    case 'Merchant_Rules':
      return formatCsvRows(
        headers,
        (data.merchantRules ?? []).map((rule) => [
          rule.id,
          rule.pattern,
          rule.category,
          rule.type,
          rule.entryStatus ?? 'Cleared',
          rule.active ? 'TRUE' : 'FALSE',
        ]),
      );

    case 'Import_Log':
      return formatCsvRows(
        headers,
        (data.importLogs ?? []).map((log) => [
          log.id,
          log.timestamp,
          log.sourceType,
          log.institution,
          log.statementPeriod,
          log.addedCount,
          log.editedCount,
          log.removedCount,
          log.snapshotId,
        ]),
      );
  }
}

export function exportAllTabsCsvBundle(
  data: AppDataState,
): Record<WorkbookTabName, string> {
  return {
    Transactions: exportTabCsv('Transactions', data),
    Budgets: exportTabCsv('Budgets', data),
    Recurring: exportTabCsv('Recurring', data),
    Investment_Txns: exportTabCsv('Investment_Txns', data),
    Holdings: exportTabCsv('Holdings', data),
    Accounts: exportTabCsv('Accounts', data),
    Merchant_Rules: exportTabCsv('Merchant_Rules', data),
    Import_Log: exportTabCsv('Import_Log', data),
  };
}
