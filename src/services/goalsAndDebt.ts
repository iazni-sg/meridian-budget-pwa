import type {
  AccountItem,
  BudgetCategory,
  GoalItem,
  RecurringItem,
  Transaction,
} from '../types/finance';
import { computeMonthlyRecurringTotal, shiftYearMonth } from '../utils/calculations';

export interface GoalPacingResult {
  progressPct: number;
  remainingSgd: number;
  monthsToTarget: number | null;
  requiredMonthlySgd: number | null;
  projectedCompletionYm: string | null;
  onTrack: boolean;
}

export interface EmergencyFundRunway {
  liquidCashSgd: number;
  monthlyEssentialBurnSgd: number;
  targetMonths: number;
  targetSgd: number;
  monthsCovered: number;
  shortfallSgd: number;
  status: 'funded' | 'building' | 'critical';
  burnSource: 'transactions' | 'budgets_recurring';
}

export type DebtStrategy = 'snowball' | 'avalanche';

export interface DebtScheduleRow {
  month: number;
  totalRemainingSgd: number;
  interestPaidSgd: number;
  principalPaidSgd: number;
}

export interface DebtSimulationResult {
  strategy: DebtStrategy;
  totalMonths: number;
  totalInterestSgd: number;
  totalPaidSgd: number;
  payoffOrder: string[];
  unpayable: boolean;
  schedule: DebtScheduleRow[];
}

export interface DebtStrategyComparison {
  snowball: DebtSimulationResult;
  avalanche: DebtSimulationResult;
  interestSavedByAvalancheSgd: number;
  monthsSavedByAvalanche: number;
}

const DEBT_MONTH_CAP = 600;

function round2(n: number): number {
  return Number((Number.isFinite(n) ? n : 0).toFixed(2));
}

function getCurrentIsoDate(referenceDate?: string): string {
  if (referenceDate && /^\d{4}-\d{2}-\d{2}/.test(referenceDate)) {
    return referenceDate.slice(0, 10);
  }
  return new Date().toISOString().slice(0, 10);
}

function diffMonths(fromYm: string, toYm: string): number {
  const [fy, fm] = fromYm.split('-').map(Number);
  const [ty, tm] = toYm.split('-').map(Number);
  if (!Number.isFinite(fy) || !Number.isFinite(fm) || !Number.isFinite(ty) || !Number.isFinite(tm)) {
    return 0;
  }
  return (ty - fy) * 12 + (tm - fm);
}

export function computeGoalPacing(
  goal: GoalItem,
  referenceDate?: string,
): GoalPacingResult {
  const target = Math.max(0, Number.isFinite(goal.targetSgd) ? goal.targetSgd : 0);
  const current = Math.max(0, Number.isFinite(goal.currentSgd) ? goal.currentSgd : 0);
  const monthly = Math.max(
    0,
    Number.isFinite(goal.monthlyContributionSgd) ? goal.monthlyContributionSgd : 0,
  );

  const refYm = getCurrentIsoDate(referenceDate).slice(0, 7);
  const progressPct =
    target > 0 ? Math.min(100, Math.max(0, round2((current / target) * 100))) : 100;
  const remainingSgd = round2(Math.max(0, target - current));

  let requiredMonthlySgd: number | null = null;
  let monthsUntilTargetDate: number | null = null;
  if (goal.targetDate && /^\d{4}-\d{2}/.test(goal.targetDate)) {
    const targetYm = goal.targetDate.slice(0, 7);
    monthsUntilTargetDate = Math.max(0, diffMonths(refYm, targetYm));
    requiredMonthlySgd =
      remainingSgd <= 0
        ? 0
        : monthsUntilTargetDate > 0
          ? round2(remainingSgd / monthsUntilTargetDate)
          : remainingSgd;
  }

  if (remainingSgd <= 0) {
    return {
      progressPct: 100,
      remainingSgd: 0,
      monthsToTarget: 0,
      requiredMonthlySgd: 0,
      projectedCompletionYm: refYm,
      onTrack: true,
    };
  }

  if (monthly <= 0) {
    return {
      progressPct,
      remainingSgd,
      monthsToTarget: null,
      requiredMonthlySgd,
      projectedCompletionYm: null,
      onTrack: false,
    };
  }

  const monthsToTarget = Math.ceil(remainingSgd / monthly);
  const projectedCompletionYm = shiftYearMonth(refYm, monthsToTarget);
  const onTrack =
    monthsUntilTargetDate !== null
      ? monthsToTarget <= monthsUntilTargetDate
      : true;

  return {
    progressPct,
    remainingSgd,
    monthsToTarget,
    requiredMonthlySgd,
    projectedCompletionYm,
    onTrack,
  };
}

export function computeEmergencyFundRunway(params: {
  accounts: ReadonlyArray<AccountItem>;
  budgets: ReadonlyArray<BudgetCategory>;
  transactions: ReadonlyArray<Transaction>;
  recurring: ReadonlyArray<RecurringItem>;
  targetMonths?: number;
  referenceDate?: string;
}): EmergencyFundRunway {
  const {
    accounts,
    budgets,
    transactions,
    recurring,
    targetMonths = 6,
    referenceDate,
  } = params;

  const liquidCashSgd = round2(
    accounts
      .filter((a) => a.kind === 'Cash' || a.kind === 'Savings')
      .reduce((sum, a) => sum + Math.max(0, a.balanceSgd), 0),
  );

  const needsCategories = new Set(
    budgets
      .filter((b) => b.bucket === 'Needs')
      .map((b) => b.category.trim().toLowerCase()),
  );

  const refYm = getCurrentIsoDate(referenceDate).slice(0, 7);
  // Examine up to 3 completed prior months so an in-progress month doesn't bias burn low
  const windowMonths = [
    shiftYearMonth(refYm, -1),
    shiftYearMonth(refYm, -2),
    shiftYearMonth(refYm, -3),
  ];

  const monthlyBurns: number[] = [];
  for (const ym of windowMonths) {
    const sum = transactions
      .filter((t) => {
        if (t.type !== 'Expense') return false;
        if (t.entryStatus === 'Transfer' || t.entryStatus === 'Excluded') return false;
        if (!t.date.startsWith(ym)) return false;
        if (needsCategories.size > 0) {
          return needsCategories.has(t.category.trim().toLowerCase());
        }
        return true;
      })
      .reduce((acc, t) => acc + Math.max(0, t.amountSgd), 0);
    if (sum > 0) {
      monthlyBurns.push(sum);
    }
  }

  let monthlyEssentialBurnSgd = 0;
  let burnSource: 'transactions' | 'budgets_recurring' = 'transactions';

  if (monthlyBurns.length > 0) {
    monthlyEssentialBurnSgd = round2(
      monthlyBurns.reduce((acc, v) => acc + v, 0) / monthlyBurns.length,
    );
  } else {
    burnSource = 'budgets_recurring';
    const needsBudgetSum = budgets
      .filter((b) => b.bucket === 'Needs')
      .reduce((acc, b) => acc + Math.max(0, b.monthlyLimitSgd), 0);
    const recurringExpenseSum = computeMonthlyRecurringTotal(
      recurring.filter((r) => (r.type ?? 'Expense') === 'Expense'),
    );
    monthlyEssentialBurnSgd = round2(Math.max(needsBudgetSum, recurringExpenseSum));
  }

  const safeTargetMonths = Math.max(1, targetMonths);
  const targetSgd = round2(monthlyEssentialBurnSgd * safeTargetMonths);
  const monthsCovered =
    monthlyEssentialBurnSgd > 0
      ? round2(liquidCashSgd / monthlyEssentialBurnSgd)
      : liquidCashSgd > 0
        ? safeTargetMonths
        : 0;
  const shortfallSgd = round2(Math.max(0, targetSgd - liquidCashSgd));

  const status: EmergencyFundRunway['status'] =
    monthsCovered >= safeTargetMonths
      ? 'funded'
      : monthsCovered >= 3
        ? 'building'
        : 'critical';

  return {
    liquidCashSgd,
    monthlyEssentialBurnSgd,
    targetMonths: safeTargetMonths,
    targetSgd,
    monthsCovered,
    shortfallSgd,
    status,
    burnSource,
  };
}

export function simulateDebtPayoff(
  debts: ReadonlyArray<GoalItem>,
  extraMonthlySgd: number,
  strategy: DebtStrategy,
): DebtSimulationResult {
  const activeDebts = debts
    .filter((d) => d.kind === 'debt' && d.currentSgd > 0)
    .map((d) => ({
      id: d.id,
      balance: Math.max(0, d.currentSgd),
      aprPct: Math.max(0, Number.isFinite(d.aprPct) ? Number(d.aprPct) : 0),
      minPayment: Math.max(
        0,
        Number.isFinite(d.minPaymentSgd)
          ? Number(d.minPaymentSgd)
          : Math.max(0, d.monthlyContributionSgd),
      ),
      paidOff: false,
    }));

  if (activeDebts.length === 0) {
    return {
      strategy,
      totalMonths: 0,
      totalInterestSgd: 0,
      totalPaidSgd: 0,
      payoffOrder: [],
      unpayable: false,
      schedule: [],
    };
  }

  const safeExtra = Math.max(0, Number.isFinite(extraMonthlySgd) ? extraMonthlySgd : 0);
  let totalInterest = 0;
  let totalPaid = 0;
  const payoffOrder: string[] = [];
  const schedule: DebtScheduleRow[] = [];

  for (let month = 1; month <= DEBT_MONTH_CAP; month++) {
    let monthInterest = 0;
    let monthPrincipal = 0;
    let freedMins = 0;

    // 1. Accrue monthly interest
    for (const d of activeDebts) {
      if (d.paidOff) {
        freedMins += d.minPayment;
        continue;
      }
      const monthlyRate = d.aprPct / 100 / 12;
      const interest = d.balance * monthlyRate;
      d.balance += interest;
      monthInterest += interest;
    }

    // 2. Pay minimums across remaining active debts
    for (const d of activeDebts) {
      if (d.paidOff) continue;
      const payment = Math.min(d.balance, d.minPayment);
      d.balance -= payment;
      totalPaid += payment;
      monthPrincipal += payment;
      if (d.balance <= 0.005) {
        d.balance = 0;
        d.paidOff = true;
        payoffOrder.push(d.id);
      }
    }

    // 3. Apply snowball/avalanche rollover + extra monthly payment
    let extraPool = safeExtra + freedMins;
    const targetOrder = activeDebts
      .filter((d) => !d.paidOff)
      .sort((a, b) => {
        if (strategy === 'snowball') {
          if (Math.abs(a.balance - b.balance) > 0.01) return a.balance - b.balance;
          return b.aprPct - a.aprPct;
        }
        if (Math.abs(b.aprPct - a.aprPct) > 0.001) return b.aprPct - a.aprPct;
        return a.balance - b.balance;
      });

    for (const d of targetOrder) {
      if (extraPool <= 0.005) break;
      const pay = Math.min(d.balance, extraPool);
      d.balance -= pay;
      extraPool -= pay;
      totalPaid += pay;
      monthPrincipal += pay;
      if (d.balance <= 0.005) {
        d.balance = 0;
        d.paidOff = true;
        payoffOrder.push(d.id);
      }
    }

    totalInterest += monthInterest;
    const totalRemaining = activeDebts.reduce((s, d) => s + d.balance, 0);

    schedule.push({
      month,
      totalRemainingSgd: round2(totalRemaining),
      interestPaidSgd: round2(monthInterest),
      principalPaidSgd: round2(Math.max(0, monthPrincipal - monthInterest)),
    });

    if (totalRemaining <= 0.005) {
      return {
        strategy,
        totalMonths: month,
        totalInterestSgd: round2(totalInterest),
        totalPaidSgd: round2(totalPaid),
        payoffOrder,
        unpayable: false,
        schedule,
      };
    }
  }

  return {
    strategy,
    totalMonths: DEBT_MONTH_CAP,
    totalInterestSgd: round2(totalInterest),
    totalPaidSgd: round2(totalPaid),
    payoffOrder,
    unpayable: true,
    schedule,
  };
}

export function compareDebtStrategies(
  debts: ReadonlyArray<GoalItem>,
  extraMonthlySgd: number,
): DebtStrategyComparison {
  const snowball = simulateDebtPayoff(debts, extraMonthlySgd, 'snowball');
  const avalanche = simulateDebtPayoff(debts, extraMonthlySgd, 'avalanche');

  return {
    snowball,
    avalanche,
    interestSavedByAvalancheSgd: round2(
      snowball.totalInterestSgd - avalanche.totalInterestSgd,
    ),
    monthsSavedByAvalanche: snowball.totalMonths - avalanche.totalMonths,
  };
}
