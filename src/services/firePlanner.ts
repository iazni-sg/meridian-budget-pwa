import type { MonthlySummary, NetWorthSummary } from '../types/finance';

export type FireHouseholdMode = 'individual' | 'couple';

export interface FireAssumptions {
  withdrawalRatePct: number;
  expectedNominalReturnPct: number;
  inflationRatePct: number;
  maxHorizonYears: number;
}

export interface FireMemberInput {
  currentAge: number;
  investableNetWorthSgd?: number;
  monthlyIncomeSgd?: number;
  monthlyExpensesSgd?: number;
  monthlySavingsSgd?: number;
}

export interface FirePlannerInput {
  mode: FireHouseholdMode;
  currentAge: number;
  investableNetWorthSgd: number;
  monthlyIncomeSgd: number;
  monthlyExpensesSgd: number;
  monthlySavingsSgd?: number;
  partner?: FireMemberInput;
  targetRetirementAge?: number;
  assumptions?: Partial<FireAssumptions>;
}

export interface FireAggregateSeedOptions {
  mode?: FireHouseholdMode;
  currentAge: number;
  partner?: FireMemberInput;
  targetRetirementAge?: number;
  includeRetirementWealth?: boolean;
  savingsSource?: 'net_surplus' | 'explicit_savings';
  assumptions?: Partial<FireAssumptions>;
}

export type FireReachabilityStatus =
  | 'already_fi'
  | 'reachable'
  | 'unreachable_no_progress'
  | 'unreachable_horizon'
  | 'invalid_inputs';

export interface FireProjectionPoint {
  year: number;
  age: number;
  partnerAge: number | null;
  netWorthSgd: number;
  fireNumberSgd: number;
  fiProgressPct: number;
}

export interface FireRetirementAgeSolveResult {
  targetRetirementAge: number;
  yearsAvailable: number;
  projectedNetWorthAtTargetSgd: number;
  gapAtTargetSgd: number;
  feasible: boolean;
  alreadyMetAtTargetAge: boolean;
  requiredMonthlySavingsSgd: number | null;
  additionalMonthlySavingsSgd: number | null;
  requiredRealReturnPct: number | null;
  requiredNominalReturnPct: number | null;
  warnings: string[];
}

export interface FirePlanResult {
  mode: FireHouseholdMode;
  status: FireReachabilityStatus;
  assumptions: FireAssumptions;
  realReturnPct: number | null;
  currentAge: number;
  partnerAge: number | null;
  currentNetWorthSgd: number;
  monthlyIncomeSgd: number;
  monthlyExpensesSgd: number;
  annualExpensesSgd: number;
  monthlySavingsSgd: number;
  savingsRatePct: number;
  fireNumberSgd: number | null;
  remainingGapSgd: number | null;
  fiProgressPct: number;
  yearsToFi: number | null;
  projectedFiAge: number | null;
  projectedPartnerFiAge: number | null;
  targetSolve: FireRetirementAgeSolveResult | null;
  trajectory: FireProjectionPoint[];
  warnings: string[];
}

export const DEFAULT_FIRE_ASSUMPTIONS: FireAssumptions = {
  withdrawalRatePct: 4,
  expectedNominalReturnPct: 6.5,
  inflationRatePct: 2.5,
  maxHorizonYears: 100,
};

const ZERO_RATE_EPSILON = 1e-12;
const RETURN_SEARCH_MIN_PCT = -50;
const RETURN_SEARCH_MAX_PCT = 100;
const RETURN_SEARCH_STEPS = 150;
const BISECTION_ITERATIONS = 64;

function round2(value: number): number {
  const rounded = Number(value.toFixed(2));
  return rounded === 0 ? 0 : rounded;
}

function round4(value: number): number {
  const rounded = Number(value.toFixed(4));
  return rounded === 0 ? 0 : rounded;
}

function monthlyRealRate(realReturnPct: number): number {
  return Math.pow(1 + realReturnPct / 100, 1 / 12) - 1;
}

function projectAtMonths(
  currentNetWorthSgd: number,
  monthlySavingsSgd: number,
  rm: number,
  months: number,
): number {
  if (months <= 0) return currentNetWorthSgd;
  if (Math.abs(rm) < ZERO_RATE_EPSILON) {
    return currentNetWorthSgd + monthlySavingsSgd * months;
  }
  const growth = Math.pow(1 + rm, months);
  return currentNetWorthSgd * growth + monthlySavingsSgd * ((growth - 1) / rm);
}

function computeFiProgressPct(netWorthSgd: number, fireNumberSgd: number): number {
  if (fireNumberSgd === 0) {
    return netWorthSgd >= 0 ? 100 : 0;
  }
  return Math.max(0, round2((netWorthSgd / fireNumberSgd) * 100));
}

export function computeRealReturnPct(
  expectedNominalReturnPct: number,
  inflationRatePct: number,
): number | null {
  if (
    !Number.isFinite(expectedNominalReturnPct) ||
    !Number.isFinite(inflationRatePct) ||
    expectedNominalReturnPct <= -100 ||
    inflationRatePct <= -100
  ) {
    return null;
  }
  return ((1 + expectedNominalReturnPct / 100) / (1 + inflationRatePct / 100) - 1) * 100;
}

export function computeFireNumber(
  annualExpensesSgd: number,
  withdrawalRatePct: number,
): number | null {
  if (
    !Number.isFinite(annualExpensesSgd) ||
    !Number.isFinite(withdrawalRatePct) ||
    annualExpensesSgd < 0 ||
    withdrawalRatePct <= 0 ||
    withdrawalRatePct > 100
  ) {
    return null;
  }
  if (annualExpensesSgd === 0) return 0;
  return round2(annualExpensesSgd / (withdrawalRatePct / 100));
}

export function projectNetWorthAtYears(
  currentNetWorthSgd: number,
  monthlySavingsSgd: number,
  realReturnPct: number,
  years: number,
): number {
  if (
    !Number.isFinite(currentNetWorthSgd) ||
    !Number.isFinite(monthlySavingsSgd) ||
    !Number.isFinite(realReturnPct) ||
    !Number.isFinite(years) ||
    years <= 0 ||
    realReturnPct <= -100
  ) {
    return currentNetWorthSgd;
  }
  return projectAtMonths(
    currentNetWorthSgd,
    monthlySavingsSgd,
    monthlyRealRate(realReturnPct),
    years * 12,
  );
}

function solveYearsToFi(
  currentNetWorthSgd: number,
  monthlySavingsSgd: number,
  fireNumberSgd: number,
  rm: number,
  maxHorizonYears: number,
): { status: Exclude<FireReachabilityStatus, 'invalid_inputs'>; yearsToFi: number | null } {
  if (currentNetWorthSgd >= fireNumberSgd) {
    return { status: 'already_fi', yearsToFi: 0 };
  }

  if (Math.abs(rm) < ZERO_RATE_EPSILON) {
    if (monthlySavingsSgd <= 0) {
      return { status: 'unreachable_no_progress', yearsToFi: null };
    }
    const years = (fireNumberSgd - currentNetWorthSgd) / (12 * monthlySavingsSgd);
    if (!Number.isFinite(years) || years < 0) {
      return { status: 'unreachable_no_progress', yearsToFi: null };
    }
    if (years > maxHorizonYears) {
      return { status: 'unreachable_horizon', yearsToFi: null };
    }
    return { status: 'reachable', yearsToFi: years };
  }

  const denominator = currentNetWorthSgd * rm + monthlySavingsSgd;
  const numerator = fireNumberSgd * rm + monthlySavingsSgd;

  if (denominator <= 0 || numerator <= 0) {
    return { status: 'unreachable_no_progress', yearsToFi: null };
  }

  const ratio = numerator / denominator;
  if (!Number.isFinite(ratio) || ratio <= 0) {
    return { status: 'unreachable_no_progress', yearsToFi: null };
  }

  const months = Math.log(ratio) / Math.log(1 + rm);
  const years = months / 12;

  if (!Number.isFinite(years) || years < 0) {
    return { status: 'unreachable_no_progress', yearsToFi: null };
  }
  if (years > maxHorizonYears) {
    return { status: 'unreachable_horizon', yearsToFi: null };
  }
  return { status: 'reachable', yearsToFi: years };
}

function solveRequiredRealReturnPct(
  currentNetWorthSgd: number,
  monthlySavingsSgd: number,
  fireNumberSgd: number,
  yearsAvailable: number,
): number | null {
  const f = (realPct: number): number =>
    projectNetWorthAtYears(currentNetWorthSgd, monthlySavingsSgd, realPct, yearsAvailable) -
    fireNumberSgd;

  if (Math.abs(f(0)) < 1e-9) {
    return 0;
  }

  const stepSize = (RETURN_SEARCH_MAX_PCT - RETURN_SEARCH_MIN_PCT) / RETURN_SEARCH_STEPS;
  for (let i = 0; i < RETURN_SEARCH_STEPS; i += 1) {
    let lo = RETURN_SEARCH_MIN_PCT + i * stepSize;
    let hi = lo + stepSize;
    const fLo = f(lo);
    if (Math.abs(fLo) < 1e-9) {
      return round4(lo);
    }
    const fHi = f(hi);
    if (fLo < 0 && fHi >= 0) {
      for (let iter = 0; iter < BISECTION_ITERATIONS; iter += 1) {
        const mid = (lo + hi) / 2;
        if (f(mid) >= 0) {
          hi = mid;
        } else {
          lo = mid;
        }
      }
      return round4((lo + hi) / 2);
    }
  }

  return null;
}

export function solveForTargetRetirementAge(params: {
  currentAge: number;
  targetRetirementAge: number;
  currentNetWorthSgd: number;
  monthlySavingsSgd: number;
  fireNumberSgd: number;
  realReturnPct: number;
  inflationRatePct: number;
}): FireRetirementAgeSolveResult {
  const {
    currentAge,
    targetRetirementAge,
    currentNetWorthSgd,
    monthlySavingsSgd,
    fireNumberSgd,
    realReturnPct,
    inflationRatePct,
  } = params;

  const warnings: string[] = [];
  const rawYears = targetRetirementAge - currentAge;
  const yearsAvailable = rawYears > 0 ? round2(rawYears) : 0;

  if (
    !Number.isFinite(currentAge) ||
    !Number.isFinite(targetRetirementAge) ||
    !Number.isFinite(currentNetWorthSgd) ||
    !Number.isFinite(monthlySavingsSgd) ||
    !Number.isFinite(fireNumberSgd) ||
    !Number.isFinite(realReturnPct) ||
    !Number.isFinite(inflationRatePct) ||
    realReturnPct <= -100 ||
    inflationRatePct <= -100
  ) {
    return {
      targetRetirementAge,
      yearsAvailable: 0,
      projectedNetWorthAtTargetSgd: currentNetWorthSgd,
      gapAtTargetSgd: round2(fireNumberSgd - currentNetWorthSgd),
      feasible: false,
      alreadyMetAtTargetAge: false,
      requiredMonthlySavingsSgd: null,
      additionalMonthlySavingsSgd: null,
      requiredRealReturnPct: null,
      requiredNominalReturnPct: null,
      warnings: ['Invalid inputs provided to retirement-age solver.'],
    };
  }

  if (rawYears <= 0) {
    const metNow = currentNetWorthSgd >= fireNumberSgd;
    if (!metNow) {
      warnings.push('Target retirement age is at or before current age while below FI target.');
    }
    return {
      targetRetirementAge,
      yearsAvailable: 0,
      projectedNetWorthAtTargetSgd: round2(currentNetWorthSgd),
      gapAtTargetSgd: round2(fireNumberSgd - currentNetWorthSgd),
      feasible: metNow,
      alreadyMetAtTargetAge: metNow,
      requiredMonthlySavingsSgd: null,
      additionalMonthlySavingsSgd: null,
      requiredRealReturnPct: null,
      requiredNominalReturnPct: null,
      warnings,
    };
  }

  const rm = monthlyRealRate(realReturnPct);
  const months = rawYears * 12;
  const projectedNetWorthAtTarget = projectAtMonths(
    currentNetWorthSgd,
    monthlySavingsSgd,
    rm,
    months,
  );
  const gapAtTargetSgd = round2(fireNumberSgd - projectedNetWorthAtTarget);
  const feasible = projectedNetWorthAtTarget >= fireNumberSgd;

  let rawRequiredMonthlySavings: number;
  if (Math.abs(rm) < ZERO_RATE_EPSILON) {
    rawRequiredMonthlySavings = (fireNumberSgd - currentNetWorthSgd) / months;
  } else {
    const growth = Math.pow(1 + rm, months);
    const annuity = (growth - 1) / rm;
    rawRequiredMonthlySavings = (fireNumberSgd - currentNetWorthSgd * growth) / annuity;
  }

  const requiredMonthlySavingsSgd = Number.isFinite(rawRequiredMonthlySavings)
    ? Math.max(0, round2(rawRequiredMonthlySavings))
    : null;
  const additionalMonthlySavingsSgd =
    requiredMonthlySavingsSgd !== null
      ? round2(requiredMonthlySavingsSgd - monthlySavingsSgd)
      : null;

  const requiredRealReturnPct = solveRequiredRealReturnPct(
    currentNetWorthSgd,
    monthlySavingsSgd,
    fireNumberSgd,
    rawYears,
  );
  const requiredNominalReturnPct =
    requiredRealReturnPct !== null
      ? round4(((1 + requiredRealReturnPct / 100) * (1 + inflationRatePct / 100) - 1) * 100)
      : null;

  if (!feasible && requiredRealReturnPct === null) {
    warnings.push(
      'Required annual real return exceeds the searchable range (-50% to 100%); adjust savings or target age.',
    );
  }

  return {
    targetRetirementAge,
    yearsAvailable,
    projectedNetWorthAtTargetSgd: round2(projectedNetWorthAtTarget),
    gapAtTargetSgd,
    feasible,
    alreadyMetAtTargetAge: feasible,
    requiredMonthlySavingsSgd,
    additionalMonthlySavingsSgd,
    requiredRealReturnPct,
    requiredNominalReturnPct,
    warnings,
  };
}

export function buildFireInputFromAggregates(
  monthlySummaries: MonthlySummary | readonly MonthlySummary[],
  netWorth: NetWorthSummary,
  options: FireAggregateSeedOptions,
): FirePlannerInput {
  const summaries = Array.isArray(monthlySummaries) ? monthlySummaries : [monthlySummaries];
  const count = summaries.length;

  let avgIncome = 0;
  let avgExpenses = 0;
  let avgSavings = 0;

  if (count > 0) {
    let incomeSum = 0;
    let expenseSum = 0;
    let savingsSum = 0;

    for (const s of summaries) {
      const income = Number.isFinite(s.totalIncomeSgd) ? s.totalIncomeSgd : 0;
      const expenses = Number.isFinite(s.totalExpensesSgd) ? s.totalExpensesSgd : 0;
      const explicitSavings = Number.isFinite(s.totalSavingsSgd) ? s.totalSavingsSgd : 0;
      incomeSum += income;
      expenseSum += expenses;
      savingsSum +=
        options.savingsSource === 'explicit_savings' ? explicitSavings : income - expenses;
    }

    avgIncome = round2(incomeSum / count);
    avgExpenses = round2(expenseSum / count);
    avgSavings = round2(savingsSum / count);
  }

  const liquidNetWorth =
    typeof netWorth.liquidNetWorthSgd === 'number' && Number.isFinite(netWorth.liquidNetWorthSgd)
      ? netWorth.liquidNetWorthSgd
      : netWorth.cashAndSavingsSgd + netWorth.investmentsSgd - netWorth.liabilitiesSgd;
  const retirementWealth =
    typeof netWorth.retirementSgd === 'number' && Number.isFinite(netWorth.retirementSgd)
      ? netWorth.retirementSgd
      : 0;
  const investableNetWorthSgd = round2(
    options.includeRetirementWealth ? liquidNetWorth + retirementWealth : liquidNetWorth,
  );

  return {
    mode: options.mode ?? 'individual',
    currentAge: options.currentAge,
    investableNetWorthSgd,
    monthlyIncomeSgd: avgIncome,
    monthlyExpensesSgd: avgExpenses,
    monthlySavingsSgd: avgSavings,
    partner: options.partner,
    targetRetirementAge: options.targetRetirementAge,
    assumptions: options.assumptions,
  };
}

function buildTrajectory(params: {
  status: Exclude<FireReachabilityStatus, 'invalid_inputs'>;
  currentAge: number;
  partnerAge: number | null;
  currentNetWorthSgd: number;
  monthlySavingsSgd: number;
  realReturnPct: number;
  fireNumberSgd: number;
  yearsToFi: number | null;
  maxHorizonYears: number;
}): FireProjectionPoint[] {
  const {
    status,
    currentAge,
    partnerAge,
    currentNetWorthSgd,
    monthlySavingsSgd,
    realReturnPct,
    fireNumberSgd,
    yearsToFi,
    maxHorizonYears,
  } = params;

  const makePoint = (year: number): FireProjectionPoint => {
    const netWorthSgd = round2(
      projectNetWorthAtYears(currentNetWorthSgd, monthlySavingsSgd, realReturnPct, year),
    );
    return {
      year: round2(year),
      age: round2(currentAge + year),
      partnerAge: partnerAge !== null ? round2(partnerAge + year) : null,
      netWorthSgd,
      fireNumberSgd,
      fiProgressPct: computeFiProgressPct(netWorthSgd, fireNumberSgd),
    };
  };

  if (status === 'already_fi') {
    return [makePoint(0)];
  }

  const points: FireProjectionPoint[] = [];
  if (status === 'reachable' && yearsToFi !== null) {
    const lastFullYear = Math.floor(yearsToFi);
    for (let y = 0; y <= lastFullYear; y += 1) {
      points.push(makePoint(y));
    }
    if (yearsToFi > lastFullYear + 1e-6) {
      points.push(makePoint(yearsToFi));
    }
    return points;
  }

  const capYears = Math.max(1, Math.min(Math.floor(maxHorizonYears), 100));
  for (let y = 0; y <= capYears; y += 1) {
    points.push(makePoint(y));
  }
  return points;
}

export function computeFirePlan(input: FirePlannerInput): FirePlanResult {
  const assumptions: FireAssumptions = {
    withdrawalRatePct: input.assumptions?.withdrawalRatePct ?? DEFAULT_FIRE_ASSUMPTIONS.withdrawalRatePct,
    expectedNominalReturnPct:
      input.assumptions?.expectedNominalReturnPct ??
      DEFAULT_FIRE_ASSUMPTIONS.expectedNominalReturnPct,
    inflationRatePct: input.assumptions?.inflationRatePct ?? DEFAULT_FIRE_ASSUMPTIONS.inflationRatePct,
    maxHorizonYears: input.assumptions?.maxHorizonYears ?? DEFAULT_FIRE_ASSUMPTIONS.maxHorizonYears,
  };

  const warnings: string[] = [];

  const partnerActive = input.mode === 'couple' && input.partner !== undefined;
  const partnerNetWorth = partnerActive ? (input.partner?.investableNetWorthSgd ?? 0) : 0;
  const partnerIncome = partnerActive ? (input.partner?.monthlyIncomeSgd ?? 0) : 0;
  const partnerExpenses = partnerActive ? (input.partner?.monthlyExpensesSgd ?? 0) : 0;
  const partnerSavings = partnerActive
    ? (input.partner?.monthlySavingsSgd ?? partnerIncome - partnerExpenses)
    : 0;
  const partnerAge = partnerActive ? (input.partner?.currentAge ?? null) : null;

  const currentNetWorthSgd = input.investableNetWorthSgd + partnerNetWorth;
  const monthlyIncomeSgd = input.monthlyIncomeSgd + partnerIncome;
  const monthlyExpensesSgd = input.monthlyExpensesSgd + partnerExpenses;
  const primarySavings =
    input.monthlySavingsSgd !== undefined
      ? input.monthlySavingsSgd
      : input.monthlyIncomeSgd - input.monthlyExpensesSgd;
  const monthlySavingsSgd = primarySavings + partnerSavings;
  const annualExpensesSgd = monthlyExpensesSgd * 12;

  if (!Number.isFinite(input.currentAge) || input.currentAge < 0) {
    warnings.push('Current age must be a finite non-negative number.');
  }
  if (partnerActive && (partnerAge === null || !Number.isFinite(partnerAge) || partnerAge < 0)) {
    warnings.push('Partner age must be a finite non-negative number.');
  }
  if (!Number.isFinite(input.investableNetWorthSgd) || !Number.isFinite(partnerNetWorth)) {
    warnings.push('Investable net worth must be a finite number.');
  }
  if (
    !Number.isFinite(input.monthlyIncomeSgd) ||
    input.monthlyIncomeSgd < 0 ||
    !Number.isFinite(partnerIncome) ||
    partnerIncome < 0
  ) {
    warnings.push('Monthly income must be a finite non-negative number.');
  }
  if (
    !Number.isFinite(input.monthlyExpensesSgd) ||
    input.monthlyExpensesSgd < 0 ||
    !Number.isFinite(partnerExpenses) ||
    partnerExpenses < 0
  ) {
    warnings.push('Monthly expenses must be a finite non-negative number.');
  }
  if (!Number.isFinite(primarySavings) || !Number.isFinite(partnerSavings)) {
    warnings.push('Monthly savings must be a finite number.');
  }
  if (!Number.isFinite(assumptions.maxHorizonYears) || assumptions.maxHorizonYears <= 0) {
    warnings.push('Max projection horizon must be a finite positive number.');
  }
  if (input.targetRetirementAge !== undefined && !Number.isFinite(input.targetRetirementAge)) {
    warnings.push('Target retirement age must be a finite number.');
  }

  const exactRealReturnPct = computeRealReturnPct(
    assumptions.expectedNominalReturnPct,
    assumptions.inflationRatePct,
  );
  if (exactRealReturnPct === null) {
    warnings.push('Expected nominal return and inflation rate must be finite and greater than -100%.');
  }

  const fireNumberSgd = computeFireNumber(annualExpensesSgd, assumptions.withdrawalRatePct);
  if (fireNumberSgd === null) {
    warnings.push('Withdrawal rate must be between 0% (exclusive) and 100%, with non-negative expenses.');
  }

  const savingsRatePct =
    Number.isFinite(monthlyIncomeSgd) && monthlyIncomeSgd > 0 && Number.isFinite(monthlySavingsSgd)
      ? round2((monthlySavingsSgd / monthlyIncomeSgd) * 100)
      : 0;

  if (warnings.length > 0 || exactRealReturnPct === null || fireNumberSgd === null) {
    return {
      mode: input.mode,
      status: 'invalid_inputs',
      assumptions,
      realReturnPct: exactRealReturnPct !== null ? round2(exactRealReturnPct) : null,
      currentAge: input.currentAge,
      partnerAge,
      currentNetWorthSgd: Number.isFinite(currentNetWorthSgd) ? round2(currentNetWorthSgd) : 0,
      monthlyIncomeSgd: Number.isFinite(monthlyIncomeSgd) ? round2(monthlyIncomeSgd) : 0,
      monthlyExpensesSgd: Number.isFinite(monthlyExpensesSgd) ? round2(monthlyExpensesSgd) : 0,
      annualExpensesSgd: Number.isFinite(annualExpensesSgd) ? round2(annualExpensesSgd) : 0,
      monthlySavingsSgd: Number.isFinite(monthlySavingsSgd) ? round2(monthlySavingsSgd) : 0,
      savingsRatePct,
      fireNumberSgd,
      remainingGapSgd: null,
      fiProgressPct: 0,
      yearsToFi: null,
      projectedFiAge: null,
      projectedPartnerFiAge: null,
      targetSolve: null,
      trajectory: [],
      warnings,
    };
  }

  const rm = monthlyRealRate(exactRealReturnPct);
  const solved = solveYearsToFi(
    currentNetWorthSgd,
    monthlySavingsSgd,
    fireNumberSgd,
    rm,
    assumptions.maxHorizonYears,
  );

  if (solved.status === 'unreachable_no_progress') {
    warnings.push(
      'Current savings and real return do not move net worth toward the FIRE target.',
    );
  } else if (solved.status === 'unreachable_horizon') {
    warnings.push(
      `FIRE target is not reached within the ${assumptions.maxHorizonYears}-year horizon.`,
    );
  }

  const yearsToFiRounded = solved.yearsToFi !== null ? round2(solved.yearsToFi) : null;
  const projectedFiAge =
    yearsToFiRounded !== null ? round2(input.currentAge + yearsToFiRounded) : null;
  const projectedPartnerFiAge =
    yearsToFiRounded !== null && partnerAge !== null ? round2(partnerAge + yearsToFiRounded) : null;

  const targetSolve =
    input.targetRetirementAge !== undefined
      ? solveForTargetRetirementAge({
          currentAge: input.currentAge,
          targetRetirementAge: input.targetRetirementAge,
          currentNetWorthSgd,
          monthlySavingsSgd,
          fireNumberSgd,
          realReturnPct: exactRealReturnPct,
          inflationRatePct: assumptions.inflationRatePct,
        })
      : null;

  const trajectory = buildTrajectory({
    status: solved.status,
    currentAge: input.currentAge,
    partnerAge,
    currentNetWorthSgd,
    monthlySavingsSgd,
    realReturnPct: exactRealReturnPct,
    fireNumberSgd,
    yearsToFi: solved.yearsToFi,
    maxHorizonYears: assumptions.maxHorizonYears,
  });

  return {
    mode: input.mode,
    status: solved.status,
    assumptions,
    realReturnPct: round2(exactRealReturnPct),
    currentAge: input.currentAge,
    partnerAge,
    currentNetWorthSgd: round2(currentNetWorthSgd),
    monthlyIncomeSgd: round2(monthlyIncomeSgd),
    monthlyExpensesSgd: round2(monthlyExpensesSgd),
    annualExpensesSgd: round2(annualExpensesSgd),
    monthlySavingsSgd: round2(monthlySavingsSgd),
    savingsRatePct,
    fireNumberSgd,
    remainingGapSgd: Math.max(0, round2(fireNumberSgd - currentNetWorthSgd)),
    fiProgressPct: computeFiProgressPct(currentNetWorthSgd, fireNumberSgd),
    yearsToFi: yearsToFiRounded,
    projectedFiAge,
    projectedPartnerFiAge,
    targetSolve,
    trajectory,
    warnings,
  };
}
