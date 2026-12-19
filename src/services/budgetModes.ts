import type {
  AccountItem,
  BudgetCategory,
  FlexGroup,
  MonthlySummary,
  RecurringItem,
  Transaction,
} from '../types/finance';
import { shiftYearMonth } from '../utils/calculations';

export interface RolloverBalanceInfo {
  carryInSgd: number;
  effectiveLimitSgd: number;
  remainingWithRolloverSgd: number;
}

export interface FlexGroupTotals {
  budgetedSgd: number;
  actualSgd: number;
  remainingSgd: number;
  pctUsed: number;
  categories: string[];
}

export interface FlexBudgetSummary {
  groups: Record<FlexGroup | 'savings', FlexGroupTotals>;
  safeFlexibleRemainingSgd: number;
  incomeSgd: number;
}

export interface AgeOfMoneyResult {
  days: number | null;
  bucketCount: number;
  hasEnoughHistory: boolean;
}

export interface SpendingPacePoint {
  day: number;
  date: string;
  ceilingSgd: number;
  actualCumulativeSgd: number | null;
}

export interface SpendingPaceSeries {
  yearMonth: string;
  daysInMonth: number;
  monthlyBudgetLimitSgd: number;
  elapsedDays: number;
  spentToDateSgd: number;
  projectedEndOfMonthSgd: number;
  onPace: boolean;
  points: SpendingPacePoint[];
}

function round2(n: number): number {
  return Number((Number.isFinite(n) ? n : 0).toFixed(2));
}

function getDaysInMonth(yearMonth: string): number {
  const [y, m] = yearMonth.split('-').map(Number);
  if (!Number.isFinite(y) || !Number.isFinite(m) || m < 1 || m > 12) return 30;
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

function isCountedExpense(t: Transaction): boolean {
  return (
    t.type === 'Expense' &&
    t.entryStatus !== 'Transfer' &&
    t.entryStatus !== 'Excluded'
  );
}

function isCountedOutflow(t: Transaction): boolean {
  return (
    (t.type === 'Expense' || t.type === 'Savings') &&
    t.entryStatus !== 'Transfer' &&
    t.entryStatus !== 'Excluded'
  );
}

function parseIsoDayMs(isoDate: string): number {
  const parts = isoDate.slice(0, 10).split('-').map(Number);
  if (parts.length !== 3 || parts.some((p) => !Number.isFinite(p))) return NaN;
  return Date.UTC(parts[0], parts[1] - 1, parts[2]);
}

export function inferFlexGroup(
  category: BudgetCategory,
  recurring: ReadonlyArray<RecurringItem>,
): FlexGroup {
  if (
    category.flexGroup === 'fixed' ||
    category.flexGroup === 'non_monthly' ||
    category.flexGroup === 'flexible'
  ) {
    return category.flexGroup;
  }
  if (category.rollover) {
    return 'non_monthly';
  }
  const catLower = category.category.trim().toLowerCase();
  const hasActiveRecurring = recurring.some(
    (r) =>
      r.active &&
      (r.type ?? 'Expense') === 'Expense' &&
      r.category.trim().toLowerCase() === catLower,
  );
  if (hasActiveRecurring) {
    return 'fixed';
  }
  return 'flexible';
}

/**
 * Accumulates positive leftover allowance `(monthlyLimitSgd - spentSgd)` across
 * the prior `lookbackMonths` months for categories with `rollover: true`.
 * Excluded/Transfer transactions are ignored so goal drawdowns don't eat carry-in.
 */
export function computeRolloverBalances(
  budgets: ReadonlyArray<BudgetCategory>,
  transactions: ReadonlyArray<Transaction>,
  targetYearMonth: string,
  lookbackMonths = 6,
): Record<string, RolloverBalanceInfo> {
  const result: Record<string, RolloverBalanceInfo> = {};
  let earliestTxnYm: string | null = null;
  for (const t of transactions) {
    if (typeof t.date === 'string' && /^\d{4}-\d{2}/.test(t.date)) {
      const ym = t.date.slice(0, 7);
      if (earliestTxnYm === null || ym < earliestTxnYm) {
        earliestTxnYm = ym;
      }
    }
  }

  const priorMonths: string[] = [];
  if (earliestTxnYm !== null && earliestTxnYm < targetYearMonth) {
    for (let i = lookbackMonths; i >= 1; i--) {
      const ym = shiftYearMonth(targetYearMonth, -i);
      if (ym >= earliestTxnYm) {
        priorMonths.push(ym);
      }
    }
  }

  for (const b of budgets) {
    if (!b.rollover) continue;
    const catLower = b.category.trim().toLowerCase();
    let carry = 0;

    for (const ym of priorMonths) {
      const spent = transactions
        .filter(
          (t) =>
            isCountedOutflow(t) &&
            t.date.startsWith(ym) &&
            t.category.trim().toLowerCase() === catLower,
        )
        .reduce((sum, t) => sum + Math.max(0, t.amountSgd), 0);
      carry = Math.max(0, carry + (b.monthlyLimitSgd - spent));
    }

    const currentSpent = transactions
      .filter(
        (t) =>
          isCountedOutflow(t) &&
          t.date.startsWith(targetYearMonth) &&
          t.category.trim().toLowerCase() === catLower,
      )
      .reduce((sum, t) => sum + Math.max(0, t.amountSgd), 0);

    const carryInSgd = round2(carry);
    const effectiveLimitSgd = round2(b.monthlyLimitSgd + carryInSgd);
    result[b.id] = {
      carryInSgd,
      effectiveLimitSgd,
      remainingWithRolloverSgd: round2(effectiveLimitSgd - currentSpent),
    };
  }

  return result;
}

export function computeFlexBudgetSummary(params: {
  yearMonth: string;
  monthlySummary: MonthlySummary;
  budgets: ReadonlyArray<BudgetCategory>;
  transactions: ReadonlyArray<Transaction>;
  recurring: ReadonlyArray<RecurringItem>;
}): FlexBudgetSummary {
  const { monthlySummary, budgets, recurring } = params;
  const makeEmpty = (): FlexGroupTotals => ({
    budgetedSgd: 0,
    actualSgd: 0,
    remainingSgd: 0,
    pctUsed: 0,
    categories: [],
  });

  const groups: Record<FlexGroup | 'savings', FlexGroupTotals> = {
    fixed: makeEmpty(),
    non_monthly: makeEmpty(),
    flexible: makeEmpty(),
    savings: makeEmpty(),
  };

  const budgetMap = new Map(budgets.map((b) => [b.id, b]));
  for (const catSummary of monthlySummary.categories) {
    const budget = budgetMap.get(catSummary.id);
    if (!budget) continue;
    const key: FlexGroup | 'savings' =
      budget.bucket === 'Savings' ? 'savings' : inferFlexGroup(budget, recurring);
    groups[key].budgetedSgd += Math.max(0, catSummary.monthlyLimitSgd);
    groups[key].actualSgd += Math.max(0, catSummary.spentSgd);
    groups[key].categories.push(catSummary.category);
  }

  if ((monthlySummary.unbudgetedSpentSgd ?? 0) > 0) {
    groups.flexible.actualSgd += monthlySummary.unbudgetedSpentSgd ?? 0;
  }

  for (const key of ['fixed', 'non_monthly', 'flexible', 'savings'] as const) {
    const g = groups[key];
    g.budgetedSgd = round2(g.budgetedSgd);
    g.actualSgd = round2(g.actualSgd);
    g.remainingSgd = round2(g.budgetedSgd - g.actualSgd);
    g.pctUsed =
      g.budgetedSgd > 0
        ? Math.min(100, Math.max(0, round2((g.actualSgd / g.budgetedSgd) * 100)))
        : g.actualSgd > 0
          ? 100
          : 0;
  }

  return {
    groups,
    safeFlexibleRemainingSgd: groups.flexible.remainingSgd,
    incomeSgd: round2(monthlySummary.totalIncomeSgd),
  };
}

/**
 * Estimates FIFO Age of Money in days by queueing cleared Income inflows
 * (oldest first) and consuming them with non-transfer outflows.
 */
export function computeAgeOfMoney(
  transactions: ReadonlyArray<Transaction>,
  _accounts: ReadonlyArray<AccountItem>,
  _referenceDate?: string,
): AgeOfMoneyResult {
  const relevant = transactions
    .filter(
      (t) =>
        t.entryStatus !== 'Transfer' &&
        t.entryStatus !== 'Excluded' &&
        Number.isFinite(t.amountSgd) &&
        t.amountSgd > 0 &&
        Number.isFinite(parseIsoDayMs(t.date)),
    )
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date));

  const queue: Array<{ dateMs: number; remaining: number }> = [];
  const ages: Array<{ days: number; weight: number }> = [];

  for (const t of relevant) {
    const dayMs = parseIsoDayMs(t.date);
    if (t.type === 'Income') {
      queue.push({ dateMs: dayMs, remaining: t.amountSgd });
      continue;
    }
    if (t.type === 'Expense' || t.type === 'Savings') {
      let need = t.amountSgd;
      while (need > 0.005 && queue.length > 0) {
        const head = queue[0];
        const take = Math.min(head.remaining, need);
        const ageDays = Math.max(0, (dayMs - head.dateMs) / 86_400_000);
        ages.push({ days: ageDays, weight: take });
        head.remaining -= take;
        need -= take;
        if (head.remaining <= 0.005) {
          queue.shift();
        }
      }
    }
  }

  if (ages.length === 0) {
    return { days: null, bucketCount: 0, hasEnoughHistory: false };
  }

  // Average over the most recent consumed cash slice (last ~10 FIFO matches)
  const recent = ages.slice(-10);
  const totalWeight = recent.reduce((s, x) => s + x.weight, 0);
  if (totalWeight <= 0) {
    return { days: null, bucketCount: 0, hasEnoughHistory: false };
  }
  const weightedDays = recent.reduce((s, x) => s + x.days * x.weight, 0) / totalWeight;
  return {
    days: Math.round(weightedDays),
    bucketCount: recent.length,
    hasEnoughHistory: true,
  };
}

export function computeSpendingPaceSeries(params: {
  yearMonth: string;
  transactions: ReadonlyArray<Transaction>;
  monthlyBudgetLimitSgd: number;
  referenceDate?: string;
}): SpendingPaceSeries {
  const { yearMonth, transactions, monthlyBudgetLimitSgd, referenceDate } = params;
  const daysInMonth = getDaysInMonth(yearMonth);
  const refIso =
    referenceDate && /^\d{4}-\d{2}-\d{2}/.test(referenceDate)
      ? referenceDate.slice(0, 10)
      : new Date().toISOString().slice(0, 10);
  const refYm = refIso.slice(0, 7);

  let elapsedDays = daysInMonth;
  if (yearMonth === refYm) {
    elapsedDays = Math.min(daysInMonth, Math.max(1, Number(refIso.slice(8, 10)) || 1));
  } else if (yearMonth > refYm) {
    elapsedDays = 0;
  }

  const dailySpend = new Array<number>(daysInMonth + 1).fill(0);
  for (const t of transactions) {
    if (!isCountedExpense(t)) continue;
    if (!t.date.startsWith(yearMonth)) continue;
    const day = Number(t.date.slice(8, 10));
    if (Number.isInteger(day) && day >= 1 && day <= daysInMonth) {
      dailySpend[day] += Math.max(0, t.amountSgd);
    }
  }

  const safeLimit = Math.max(
    0,
    Number.isFinite(monthlyBudgetLimitSgd) ? monthlyBudgetLimitSgd : 0,
  );
  const points: SpendingPacePoint[] = [];
  let running = 0;
  let spentToDate = 0;

  for (let day = 1; day <= daysInMonth; day++) {
    running += dailySpend[day];
    const ceiling = round2((safeLimit * day) / daysInMonth);
    const actual = day <= elapsedDays ? round2(running) : null;
    if (day <= elapsedDays) {
      spentToDate = round2(running);
    }
    const dayStr = String(day).padStart(2, '0');
    points.push({
      day,
      date: `${yearMonth}-${dayStr}`,
      ceilingSgd: ceiling,
      actualCumulativeSgd: actual,
    });
  }

  const projectedEndOfMonthSgd =
    elapsedDays > 0
      ? round2((spentToDate / elapsedDays) * daysInMonth)
      : 0;
  const ceilingToDate =
    elapsedDays > 0 ? (safeLimit * elapsedDays) / daysInMonth : 0;

  return {
    yearMonth,
    daysInMonth,
    monthlyBudgetLimitSgd: round2(safeLimit),
    elapsedDays,
    spentToDateSgd: spentToDate,
    projectedEndOfMonthSgd,
    onPace: safeLimit <= 0 ? spentToDate <= 0 : spentToDate <= ceilingToDate + 0.01,
    points,
  };
}
