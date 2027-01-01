import { sanitizeCsvField } from '../security/sanitize';
import type { AppDataState } from '../types/finance';
import {
  ALL_WORKBOOK_V3_TABS,
  TAB_HEADERS,
  V3_TAB_HEADERS,
  type AnyWorkbookTabName,
  type OptionalV3TabName,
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

export interface ExportTabCsvOptions {
  /** Override the YYYY-MM month used for monthly budget rollups (deterministic fixtures). */
  currentMonth?: string;
  /** Override the ISO timestamp written to exported Settings rows (deterministic fixtures). */
  nowIso?: string;
}

export function exportTabCsv(
  tabName: string,
  data: AppDataState,
  options?: ExportTabCsvOptions,
): string {
  if (!ALL_WORKBOOK_V3_TABS.includes(tabName as AnyWorkbookTabName)) {
    throw new Error(`Unsupported worksheet tab for CSV export: "${tabName}".`);
  }

  const tab = tabName as AnyWorkbookTabName;
  const headers =
    tab in TAB_HEADERS
      ? TAB_HEADERS[tab as WorkbookTabName]
      : V3_TAB_HEADERS[tab as OptionalV3TabName];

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
          t.subcategory ?? '',
          t.owner ?? '',
        ]),
      );

    case 'Budgets': {
      const currentMonth =
        options?.currentMonth ?? new Date().toISOString().slice(0, 7);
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
            b.rollover ? 'TRUE' : 'FALSE',
            b.flexGroup ?? '',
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
          r.type ?? 'Expense',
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
          a.currency ?? 'SGD',
          a.nativeBalance ?? (a.currency && a.currency !== 'SGD' ? '' : a.balanceSgd),
          a.owner ?? '',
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

    case 'Settings': {
      const nowIso = options?.nowIso ?? new Date().toISOString();
      return formatCsvRows(
        headers,
        Object.entries(data.settings ?? {}).map(([key, value]) => [
          key,
          value,
          nowIso,
        ]),
      );
    }

    case 'NetWorth_Log':
      return formatCsvRows(
        headers,
        (data.netWorthLog ?? []).map((entry) => [
          entry.date,
          entry.netWorthSgd,
          entry.cashAndSavingsSgd,
          entry.investmentsSgd,
          entry.liabilitiesSgd,
          entry.source,
        ]),
      );

    case 'Price_History':
      return formatCsvRows(
        headers,
        Object.values(data.priceHistory ?? {}).map((series) => [
          series.exchangeTicker,
          series.currency,
          series.points.slice(-90).map((p) => `${p.date}:${p.close}`).join(';'),
          '',
          '',
          JSON.stringify(series.manualPoints ?? []),
          series.lastUpdated ?? '',
        ]),
      );

    case 'Goals':
      return formatCsvRows(
        headers,
        (data.goals ?? []).map((g) => [
          g.id,
          g.name,
          g.kind,
          g.targetSgd,
          g.currentSgd,
          g.monthlyContributionSgd,
          g.targetDate ?? '',
          g.aprPct ?? '',
          g.minPaymentSgd ?? '',
          g.linkedCategory ?? '',
          g.note ?? '',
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
