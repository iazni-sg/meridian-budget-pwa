import { computePropertyEquityBucket, type PropertyEquityInput } from './propertyEquity';

/**
 * Pure beta retirement drawdown simulator with deterministic sequence-of-returns
 * stress scenarios and min/median/max bands.
 *
 * Educational illustration only — not financial advice. Returns are synthetic
 * stress paths, not forecasts or probabilities. Property equity is included only
 * behind the explicit `includePropertyEquity` toggle.
 */

export interface DrawdownAssumptions {
  expectedNominalReturnPct: number;
  inflationRatePct: number;
  inflationAdjustedSpending: boolean;
  incomeFloorInflationAdjusted: boolean;
  incomeFloorGrowthPct: number;
  retirementStartAge: number;
  horizonYears: number;
}

export const DEFAULT_RETIREMENT_DECUMULATION_ASSUMPTIONS: DrawdownAssumptions = {
  expectedNominalReturnPct: 6.5,
  inflationRatePct: 2.5,
  inflationAdjustedSpending: true,
  incomeFloorInflationAdjusted: true,
  incomeFloorGrowthPct: 0,
  retirementStartAge: 65,
  horizonYears: 30,
};

export interface DrawdownStressScenario {
  id: string;
  label: string;
  description: string;
  returnsPct: ReadonlyArray<number>;
}

export interface RetirementDrawdownInput {
  liquidPortfolioSgd: number;
  annualSpendingSgd: number;
  incomeFloorSgd?: number;
  retirementStartAge?: number;
  horizonYears?: number;
  includePropertyEquity?: boolean;
  propertyEquity?: PropertyEquityInput;
  assumptions?: Partial<DrawdownAssumptions>;
  stressScenarios?: ReadonlyArray<DrawdownStressScenario>;
}

export interface DrawdownYearPoint {
  yearOffset: number;
  age: number;
  startingBalanceSgd: number;
  returnPct: number;
  investmentReturnSgd: number;
  spendingNeedSgd: number;
  incomeFloorSgd: number;
  portfolioWithdrawalSgd: number;
  shortfallSgd: number;
  endingBalanceSgd: number;
}

export interface DrawdownScenarioResult {
  id: string;
  label: string;
  description: string;
  returnsPct: number[];
  yearly: DrawdownYearPoint[];
  finalBalanceSgd: number;
  totalWithdrawalsSgd: number;
  totalShortfallSgd: number;
  maxAnnualShortfallSgd: number;
  depletedAtAge: number | null;
  survivesHorizon: boolean;
}

export interface DrawdownStressBandPoint {
  yearOffset: number;
  age: number;
  minEndingBalanceSgd: number;
  medianEndingBalanceSgd: number;
  maxEndingBalanceSgd: number;
}

export interface RetirementDrawdownResult {
  beta: true;
  educationalOnly: true;
  status: 'ok' | 'invalid_inputs';
  disclaimer: string;
  assumptions: DrawdownAssumptions;
  liquidPortfolioSgd: number;
  propertyEquitySgd: number;
  propertyEquityIncluded: boolean;
  startingDrawdownPortfolioSgd: number;
  annualSpendingSgd: number;
  incomeFloorSgd: number;
  scenarios: DrawdownScenarioResult[];
  stressBands: DrawdownStressBandPoint[];
  warnings: string[];
}

const DRAWDOWN_DISCLAIMER =
  'Beta educational illustration only — not financial advice. Sequence-of-returns stress paths are ' +
  'deterministic what-if scenarios, not forecasts or probabilities; verify assumptions and products ' +
  'with a licensed adviser if needed.';

const EARLY_BEAR_SHOCKS_PCT = [-20, -10] as const;
const LATE_BEAR_SHOCKS_PCT = [-10, -20] as const;
const SUSTAINED_LOW_DRAG_PCT = 2;
const MIN_RETURN_PCT = -99.99;
const MAX_HORIZON_YEARS = 100;

function round2(value: number): number {
  const rounded = Number(value.toFixed(2));
  return rounded === 0 ? 0 : rounded;
}

function isFiniteNonNegative(value: number): boolean {
  return Number.isFinite(value) && value >= 0;
}

export function buildDefaultDrawdownScenarios(
  expectedNominalReturnPct: number,
  horizonYears: number = DEFAULT_RETIREMENT_DECUMULATION_ASSUMPTIONS.horizonYears,
): DrawdownStressScenario[] {
  const expected = Number.isFinite(expectedNominalReturnPct)
    ? Math.max(MIN_RETURN_PCT, expectedNominalReturnPct)
    : 0;
  const horizon =
    Number.isFinite(horizonYears) && horizonYears >= 1 ? Math.floor(horizonYears) : 1;
  const fill = (count: number, value: number): number[] =>
    Array.from({ length: Math.max(0, count) }, () => round2(value));

  const earlyBear =
    horizon === 1
      ? [EARLY_BEAR_SHOCKS_PCT[0]]
      : [
          EARLY_BEAR_SHOCKS_PCT[0],
          EARLY_BEAR_SHOCKS_PCT[1],
          ...fill(horizon - 2, expected),
        ];

  let lateBear: number[];
  if (horizon === 1) {
    lateBear = [LATE_BEAR_SHOCKS_PCT[1]];
  } else {
    lateBear = [...fill(horizon - 2, expected), ...LATE_BEAR_SHOCKS_PCT];
  }

  return [
    {
      id: 'baseline',
      label: 'Baseline',
      description: 'Constant expected nominal return every year.',
      returnsPct: fill(horizon, expected),
    },
    {
      id: 'early_bear',
      label: 'Early bear',
      description: 'Two down years at the start (-20%, -10%), then the expected return.',
      returnsPct: earlyBear.map((v) => round2(v)),
    },
    {
      id: 'late_bear',
      label: 'Late bear',
      description: 'The same two down years (-10%, -20%) moved to the end of the horizon.',
      returnsPct: lateBear.map((v) => round2(v)),
    },
    {
      id: 'sustained_low',
      label: 'Sustained low',
      description: `Expected nominal return reduced by ${SUSTAINED_LOW_DRAG_PCT} percentage points every year.`,
      returnsPct: fill(horizon, Math.max(MIN_RETURN_PCT, expected - SUSTAINED_LOW_DRAG_PCT)),
    },
  ];
}

function resolveScenarioReturns(
  scenario: DrawdownStressScenario,
  horizonYears: number,
): number[] | null {
  if (!Array.isArray(scenario.returnsPct) || scenario.returnsPct.length === 0) return null;
  const valid = scenario.returnsPct.every(
    (value) => Number.isFinite(value) && value > -100 && value <= 1000,
  );
  if (!valid) return null;
  const returns: number[] = [];
  for (let offset = 0; offset < horizonYears; offset += 1) {
    const value =
      scenario.returnsPct[Math.min(offset, scenario.returnsPct.length - 1)];
    returns.push(round2(value));
  }
  return returns;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return round2(sorted[mid]);
  return round2((sorted[mid - 1] + sorted[mid]) / 2);
}

export function computeRetirementDrawdown(
  input: RetirementDrawdownInput,
): RetirementDrawdownResult {
  const assumptions: DrawdownAssumptions = {
    expectedNominalReturnPct:
      input.assumptions?.expectedNominalReturnPct ??
      DEFAULT_RETIREMENT_DECUMULATION_ASSUMPTIONS.expectedNominalReturnPct,
    inflationRatePct:
      input.assumptions?.inflationRatePct ??
      DEFAULT_RETIREMENT_DECUMULATION_ASSUMPTIONS.inflationRatePct,
    inflationAdjustedSpending:
      input.assumptions?.inflationAdjustedSpending ??
      DEFAULT_RETIREMENT_DECUMULATION_ASSUMPTIONS.inflationAdjustedSpending,
    incomeFloorInflationAdjusted:
      input.assumptions?.incomeFloorInflationAdjusted ??
      DEFAULT_RETIREMENT_DECUMULATION_ASSUMPTIONS.incomeFloorInflationAdjusted,
    incomeFloorGrowthPct:
      input.assumptions?.incomeFloorGrowthPct ??
      DEFAULT_RETIREMENT_DECUMULATION_ASSUMPTIONS.incomeFloorGrowthPct,
    retirementStartAge:
      input.retirementStartAge ??
      input.assumptions?.retirementStartAge ??
      DEFAULT_RETIREMENT_DECUMULATION_ASSUMPTIONS.retirementStartAge,
    horizonYears:
      input.horizonYears ??
      input.assumptions?.horizonYears ??
      DEFAULT_RETIREMENT_DECUMULATION_ASSUMPTIONS.horizonYears,
  };

  const incomeFloorInput = input.incomeFloorSgd ?? 0;
  const includeProperty = input.includePropertyEquity === true;
  const warnings: string[] = [];

  if (!isFiniteNonNegative(input.liquidPortfolioSgd)) {
    warnings.push('Liquid portfolio must be a finite non-negative number.');
  }
  if (!isFiniteNonNegative(input.annualSpendingSgd)) {
    warnings.push('Annual spending must be a finite non-negative number.');
  }
  if (!isFiniteNonNegative(incomeFloorInput)) {
    warnings.push('Income floor must be a finite non-negative number.');
  }
  if (
    !Number.isFinite(assumptions.retirementStartAge) ||
    assumptions.retirementStartAge < 0 ||
    assumptions.retirementStartAge > 120
  ) {
    warnings.push('Retirement start age must be a finite number between 0 and 120.');
  }
  if (
    !Number.isFinite(assumptions.horizonYears) ||
    !Number.isInteger(assumptions.horizonYears) ||
    assumptions.horizonYears < 1 ||
    assumptions.horizonYears > MAX_HORIZON_YEARS
  ) {
    warnings.push(`Horizon must be a whole number of years between 1 and ${MAX_HORIZON_YEARS}.`);
  }
  if (
    !Number.isFinite(assumptions.expectedNominalReturnPct) ||
    assumptions.expectedNominalReturnPct <= -100
  ) {
    warnings.push('Expected nominal return must be finite and greater than -100%.');
  }
  if (
    !Number.isFinite(assumptions.inflationRatePct) ||
    assumptions.inflationRatePct <= -100
  ) {
    warnings.push('Inflation rate must be finite and greater than -100%.');
  }
  if (
    !Number.isFinite(assumptions.incomeFloorGrowthPct) ||
    assumptions.incomeFloorGrowthPct <= -100
  ) {
    warnings.push('Income floor growth must be finite and greater than -100%.');
  }

  const rawScenarios =
    input.stressScenarios && input.stressScenarios.length > 0
      ? input.stressScenarios
      : buildDefaultDrawdownScenarios(assumptions.expectedNominalReturnPct, assumptions.horizonYears);
  if (input.stressScenarios && input.stressScenarios.length === 0) {
    warnings.push('At least one stress scenario is required when stressScenarios is supplied.');
  }

  const scenarioReturns: Array<{ scenario: DrawdownStressScenario; returns: number[] }> = [];
  if (warnings.length === 0) {
    for (const scenario of rawScenarios) {
      if (
        !scenario ||
        typeof scenario.id !== 'string' ||
        scenario.id.length === 0 ||
        typeof scenario.label !== 'string' ||
        typeof scenario.description !== 'string'
      ) {
        warnings.push('Each stress scenario needs an id, label and description.');
        continue;
      }
      const returns = resolveScenarioReturns(scenario, assumptions.horizonYears);
      if (!returns) {
        warnings.push(
          `Stress scenario "${scenario.id}" needs at least one finite return above -100%.`,
        );
        continue;
      }
      scenarioReturns.push({ scenario, returns });
    }
  }

  let propertyEquitySgd = 0;
  let propertyEquityIncluded = false;
  const extraWarnings: string[] = [];
  if (includeProperty) {
    if (input.propertyEquity) {
      const bucket = computePropertyEquityBucket({
        ...input.propertyEquity,
        includeInRetirementPlan: true,
      });
      extraWarnings.push(...bucket.warnings);
      if (bucket.status === 'ok') {
        propertyEquitySgd = bucket.netEquitySgd;
        propertyEquityIncluded = true;
      }
    } else {
      extraWarnings.push('Property equity toggle is on but no property equity input was supplied.');
    }
  } else if (input.propertyEquity) {
    extraWarnings.push(
      'Property equity was supplied but includePropertyEquity is off; it is excluded from the starting drawdown portfolio.',
    );
  }
  if (propertyEquityIncluded) {
    extraWarnings.push(
      'Property equity is included behind the explicit includePropertyEquity toggle and assumed fully drawable; it is illiquid, so this assumption is optimistic.',
    );
  }

  const invalid = warnings.length > 0 || scenarioReturns.length === 0;
  if (invalid) {
    if (scenarioReturns.length === 0 && warnings.length === 0) {
      warnings.push('No valid stress scenarios are available.');
    }
    return {
      beta: true,
      educationalOnly: true,
      status: 'invalid_inputs',
      disclaimer: DRAWDOWN_DISCLAIMER,
      assumptions,
      liquidPortfolioSgd: Number.isFinite(input.liquidPortfolioSgd)
        ? Math.max(0, round2(input.liquidPortfolioSgd))
        : 0,
      propertyEquitySgd: 0,
      propertyEquityIncluded: false,
      startingDrawdownPortfolioSgd: 0,
      annualSpendingSgd: Number.isFinite(input.annualSpendingSgd)
        ? Math.max(0, round2(input.annualSpendingSgd))
        : 0,
      incomeFloorSgd: Number.isFinite(incomeFloorInput) ? Math.max(0, round2(incomeFloorInput)) : 0,
      scenarios: [],
      stressBands: [],
      warnings: [...warnings, ...extraWarnings],
    };
  }

  const liquidPortfolioSgd = round2(input.liquidPortfolioSgd);
  const annualSpendingSgd = round2(input.annualSpendingSgd);
  const incomeFloorSgd = round2(incomeFloorInput);
  const startingDrawdownPortfolioSgd = round2(liquidPortfolioSgd + propertyEquitySgd);
  const allWarnings = [...warnings, ...extraWarnings];
  let floorExceedsSpending = false;

  const scenarios: DrawdownScenarioResult[] = scenarioReturns.map(({ scenario, returns }) => {
    const yearly: DrawdownYearPoint[] = [];
    let balance = startingDrawdownPortfolioSgd;
    let totalWithdrawalsSgd = 0;
    let totalShortfallSgd = 0;
    let maxAnnualShortfallSgd = 0;
    let depletedAtAge: number | null = null;

    for (let offset = 0; offset < assumptions.horizonYears; offset += 1) {
      const age = round2(assumptions.retirementStartAge + offset);
      const inflationFactor = Math.pow(1 + assumptions.inflationRatePct / 100, offset);
      const floorGrowthFactor = Math.pow(1 + assumptions.incomeFloorGrowthPct / 100, offset);
      const spendingNeedSgd = round2(
        annualSpendingSgd * (assumptions.inflationAdjustedSpending ? inflationFactor : 1),
      );
      const floorFactor =
        floorGrowthFactor * (assumptions.incomeFloorInflationAdjusted ? inflationFactor : 1);
      const floorSgd = round2(incomeFloorSgd * floorFactor);
      if (floorSgd > spendingNeedSgd) floorExceedsSpending = true;
      const withdrawalNeed = round2(Math.max(0, spendingNeedSgd - floorSgd));
      const startingBalanceSgd = balance;
      const portfolioWithdrawalSgd = round2(Math.min(startingBalanceSgd, withdrawalNeed));
      const shortfallSgd = round2(Math.max(0, withdrawalNeed - portfolioWithdrawalSgd));
      const afterWithdrawal = round2(startingBalanceSgd - portfolioWithdrawalSgd);
      const returnPct = returns[offset];
      const investmentReturnSgd = round2(afterWithdrawal * (returnPct / 100));
      const endingBalanceSgd = Math.max(0, round2(afterWithdrawal + investmentReturnSgd));

      yearly.push({
        yearOffset: offset,
        age,
        startingBalanceSgd,
        returnPct,
        investmentReturnSgd,
        spendingNeedSgd,
        incomeFloorSgd: floorSgd,
        portfolioWithdrawalSgd,
        shortfallSgd,
        endingBalanceSgd,
      });

      totalWithdrawalsSgd = round2(totalWithdrawalsSgd + portfolioWithdrawalSgd);
      totalShortfallSgd = round2(totalShortfallSgd + shortfallSgd);
      maxAnnualShortfallSgd = Math.max(maxAnnualShortfallSgd, shortfallSgd);
      if (
        depletedAtAge === null &&
        endingBalanceSgd === 0 &&
        (shortfallSgd > 0 || startingBalanceSgd > 0)
      ) {
        depletedAtAge = age;
      }
      balance = endingBalanceSgd;
    }

    return {
      id: scenario.id,
      label: scenario.label,
      description: scenario.description,
      returnsPct: returns,
      yearly,
      finalBalanceSgd: yearly.length > 0 ? yearly[yearly.length - 1].endingBalanceSgd : balance,
      totalWithdrawalsSgd,
      totalShortfallSgd,
      maxAnnualShortfallSgd: round2(maxAnnualShortfallSgd),
      depletedAtAge,
      survivesHorizon: totalShortfallSgd === 0,
    };
  });

  const stressBands: DrawdownStressBandPoint[] = [];
  for (let offset = 0; offset < assumptions.horizonYears; offset += 1) {
    const balances = scenarios.map((s) => s.yearly[offset].endingBalanceSgd);
    stressBands.push({
      yearOffset: offset,
      age: round2(assumptions.retirementStartAge + offset),
      minEndingBalanceSgd: round2(Math.min(...balances)),
      medianEndingBalanceSgd: median(balances),
      maxEndingBalanceSgd: round2(Math.max(...balances)),
    });
  }

  if (floorExceedsSpending) {
    allWarnings.push(
      'Income floor exceeds spending in at least one year; excess floor income is not reinvested in the portfolio.',
    );
  }

  return {
    beta: true,
    educationalOnly: true,
    status: 'ok',
    disclaimer: DRAWDOWN_DISCLAIMER,
    assumptions,
    liquidPortfolioSgd,
    propertyEquitySgd,
    propertyEquityIncluded,
    startingDrawdownPortfolioSgd,
    annualSpendingSgd,
    incomeFloorSgd,
    scenarios,
    stressBands,
    warnings: allWarnings,
  };
}
