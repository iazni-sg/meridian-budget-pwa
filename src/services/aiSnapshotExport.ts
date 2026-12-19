import type { MonthlySummary } from '../types/finance';
import { sanitizeForSheetCell } from '../security/sanitize';
import type { FlexBudgetSummary } from './budgetModes';

export interface AiSnapshotOptions {
  includeExactAmounts?: boolean;
  includeCategoryNames?: boolean;
  flex?: Record<string, FlexBudgetSummary>;
}

export interface AiSnapshotCategory {
  category: string;
  bucket: string;
  pctOfSpend: number | null;
  pctOfIncome: number | null;
  spentSgd?: number;
}

export interface AiSnapshotBucket {
  targetPct: number;
  pctOfIncome: number | null;
}

export interface AiSnapshotMonth {
  yearMonth: string;
  savingsRatePct: number | null;
  netCashflowPctOfIncome: number | null;
  spendChangePctVsPrevMonth: number | null;
  totalIncomeSgd?: number;
  totalExpensesSgd?: number;
  totalSavingsSgd?: number;
  netCashflowSgd?: number;
  buckets: Record<'Needs' | 'Wants' | 'Savings', AiSnapshotBucket>;
  categories: AiSnapshotCategory[];
  flex?: Record<string, { pctOfIncome: number | null; spentSgd?: number }>;
}

export interface AiSnapshot {
  months: AiSnapshotMonth[];
}

function round2(n: number): number {
  return Number.isFinite(n) ? Number(n.toFixed(2)) : 0;
}

function pctOf(part: number, whole: number): number | null {
  if (!Number.isFinite(part) || !Number.isFinite(whole) || whole === 0) return null;
  return round2((part / whole) * 100);
}

function pctChange(current: number, previous: number): number | null {
  if (!Number.isFinite(current) || !Number.isFinite(previous) || previous === 0) return null;
  return round2(((current - previous) / Math.abs(previous)) * 100);
}

function isConsecutiveMonth(previous: string, current: string): boolean {
  const parse = (value: string): number | null => {
    const match = /^(\d{4})-(\d{2})$/.exec(value);
    return match ? Number(match[1]) * 12 + Number(match[2]) : null;
  };
  const prev = parse(previous);
  const curr = parse(current);
  return prev !== null && curr !== null && curr - prev === 1;
}

function escapeMarkdownCell(value: string): string {
  return sanitizeForSheetCell(value).replace(/\|/g, '\\|').replace(/[\r\n]+/g, ' ');
}

export function buildAiSnapshot(summaries: MonthlySummary[], options: AiSnapshotOptions = {}): AiSnapshot {
  const includeExactAmounts = options.includeExactAmounts ?? false;
  const includeCategoryNames = options.includeCategoryNames ?? true;
  const sorted = [...summaries].sort((a, b) => a.yearMonth.localeCompare(b.yearMonth));

  const categoryLabels = new Map<string, string>();
  if (!includeCategoryNames) {
    const names = new Set<string>();
    for (const summary of sorted) {
      for (const category of summary.categories) names.add(category.category);
    }
    let index = 0;
    for (const name of [...names].sort((a, b) => a.localeCompare(b))) {
      index += 1;
      categoryLabels.set(name, `Category ${index}`);
    }
  }

  const months: AiSnapshotMonth[] = sorted.map((summary, i) => {
    const month: AiSnapshotMonth = {
      yearMonth: sanitizeForSheetCell(summary.yearMonth),
      savingsRatePct:
        summary.totalIncomeSgd > 0 && Number.isFinite(summary.savingsRatePct)
          ? round2(summary.savingsRatePct)
          : null,
      netCashflowPctOfIncome: pctOf(summary.netCashflowSgd, summary.totalIncomeSgd),
      spendChangePctVsPrevMonth:
        i === 0 || !isConsecutiveMonth(sorted[i - 1].yearMonth, summary.yearMonth)
          ? null
          : pctChange(summary.totalExpensesSgd, sorted[i - 1].totalExpensesSgd),
      buckets: {
        Needs: { targetPct: 50, pctOfIncome: null },
        Wants: { targetPct: 30, pctOfIncome: null },
        Savings: { targetPct: 20, pctOfIncome: null },
      },
      categories: summary.categories.map((category) => {
        const entry: AiSnapshotCategory = {
          category: includeCategoryNames
            ? sanitizeForSheetCell(category.category)
            : (categoryLabels.get(category.category) ?? 'Category'),
          bucket: sanitizeForSheetCell(category.bucket),
          pctOfSpend: pctOf(category.spentSgd, summary.totalExpensesSgd),
          pctOfIncome: pctOf(category.spentSgd, summary.totalIncomeSgd),
        };
        if (includeExactAmounts) entry.spentSgd = round2(category.spentSgd);
        return entry;
      }),
    };

    for (const bucket of summary.buckets) {
      month.buckets[bucket.bucket] = {
        targetPct: round2(bucket.targetPct),
        pctOfIncome: Number.isFinite(bucket.actualPctOfIncome) ? round2(bucket.actualPctOfIncome) : null,
      };
    }

    if (includeExactAmounts) {
      month.totalIncomeSgd = round2(summary.totalIncomeSgd);
      month.totalExpensesSgd = round2(summary.totalExpensesSgd);
      month.totalSavingsSgd = round2(summary.totalSavingsSgd);
      month.netCashflowSgd = round2(summary.netCashflowSgd);
    }

    const flexForMonth = options.flex?.[summary.yearMonth];
    if (flexForMonth && summary.totalIncomeSgd > 0) {
      const flex: AiSnapshotMonth['flex'] = {};
      for (const [group, totals] of Object.entries(flexForMonth.groups)) {
        flex[group] = { pctOfIncome: pctOf(totals.actualSgd, summary.totalIncomeSgd) };
        if (includeExactAmounts) flex[group].spentSgd = round2(totals.actualSgd);
      }
      month.flex = flex;
    }
    return month;
  });

  return { months };
}

export function buildAiSnapshotJson(summaries: MonthlySummary[], options: AiSnapshotOptions = {}): string {
  return JSON.stringify(buildAiSnapshot(summaries, options), null, 2);
}

function formatMetric(value: number | null | undefined): string {
  return value === null || value === undefined ? 'n/a' : `${value}%`;
}

export function buildAiSnapshotMarkdown(summaries: MonthlySummary[], options: AiSnapshotOptions = {}): string {
  const snapshot = buildAiSnapshot(summaries, options);
  const lines: string[] = [
    '# Meridian Budget — Anonymized AI Snapshot',
    '',
    'Percentages only unless exact amounts were explicitly requested. No merchant notes, account names, or external references are included.',
    '',
  ];
  for (const month of snapshot.months) {
    lines.push(`## ${escapeMarkdownCell(month.yearMonth)}`);
    lines.push('');
    lines.push(`- Savings rate: ${formatMetric(month.savingsRatePct)}`);
    lines.push(`- Net cashflow (% of income): ${formatMetric(month.netCashflowPctOfIncome)}`);
    lines.push(`- Spend change vs previous month: ${formatMetric(month.spendChangePctVsPrevMonth)}`);
    lines.push(
      `- 50/30/20 actual (% of income): Needs ${formatMetric(month.buckets.Needs.pctOfIncome)} / Wants ${formatMetric(month.buckets.Wants.pctOfIncome)} / Savings ${formatMetric(month.buckets.Savings.pctOfIncome)}`,
    );
    if (month.flex) {
      const flexParts = Object.entries(month.flex)
        .map(([group, totals]) => `${escapeMarkdownCell(group)} ${formatMetric(totals.pctOfIncome)}`)
        .join(' / ');
      lines.push(`- Flex allocation (% of income): ${flexParts}`);
    }
    if (month.categories.length > 0) {
      lines.push('');
      lines.push('| Category | Bucket | % of spend | % of income |');
      lines.push('| --- | --- | --- | --- |');
      for (const category of month.categories) {
        lines.push(
          `| ${escapeMarkdownCell(category.category)} | ${escapeMarkdownCell(category.bucket)} | ${formatMetric(category.pctOfSpend)} | ${formatMetric(category.pctOfIncome)} |`,
        );
      }
    }
    lines.push('');
  }
  return lines.join('\n');
}
