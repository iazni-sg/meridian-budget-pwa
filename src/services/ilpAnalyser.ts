import {
  computeProtectionSummary,
  sanitizePolicyText,
  type InsurancePolicy,
  type ProtectionSummary,
} from './insurancePolicies';

/**
 * Pure educational ILP fee-drag illustrator and insurance needs-gap calculator.
 *
 * Uses user-entered aggregates only (no real policy numbers stored; text runs
 * through sanitizePolicyText). Strictly educational illustration — zero advice.
 */

export interface IlpGrossReturnScenarios {
  lowPct: number;
  midPct: number;
  highPct: number;
}

export type IlpDiyStartMode = 'current_surrender_value' | 'current_account_value';

export interface IlpAnalysisInput {
  policyLabel?: string;
  monthlyPremiumSgd: number;
  monthsPaid: number;
  currentAccountValueSgd: number;
  projectionYears: number;
  annualPolicyFeePct: number;
  annualFundOcfPct: number;
  annualAdminFeeSgd?: number;
  allocationRatePct?: number;
  /** 1-indexed policy year exit/surrender charge % (years past length default to 0%). */
  exitChargeSchedulePctByYear?: ReadonlyArray<number>;
  diyAnnualFeePct?: number;
  diyTermInsuranceMonthlySgd?: number;
  diyStartMode?: IlpDiyStartMode;
  grossReturnScenarios?: IlpGrossReturnScenarios;
}

export interface IlpProjectionYearPoint {
  yearOffset: number;
  policyYear: number;
  cumulativePremiumsPaidSgd: number;
  ilpAccountValueSgd: number;
  exitChargePct: number;
  ilpSurrenderValueSgd: number;
  diyPortfolioValueSgd: number;
  cumulativeFeeDragSgd: number;
  diyAdvantageSgd: number;
  ilpBreakEvenReached: boolean;
}

export interface IlpScenarioResult {
  grossReturnPct: number;
  netIlpReturnPct: number;
  netDiyReturnPct: number;
  points: IlpProjectionYearPoint[];
  finalIlpAccountValueSgd: number;
  finalSurrenderValueSgd: number;
  finalDiyPortfolioValueSgd: number;
  finalCumulativeFeeDragSgd: number;
  finalDiyAdvantageSgd: number;
  breakEvenYearOffset: number | null;
}

export interface IlpAnalysisResult {
  educationalOnly: true;
  status: 'ok' | 'invalid_inputs';
  disclaimer: string;
  sanitizedPolicyLabel: string;
  diyStartMode: IlpDiyStartMode;
  currentPolicyYear: number;
  currentExitChargePct: number;
  currentSurrenderValueSgd: number;
  exitChargeWindowEndYear: number;
  scenarios: {
    low: IlpScenarioResult;
    mid: IlpScenarioResult;
    high: IlpScenarioResult;
  };
  warnings: string[];
}

export interface InsuranceNeedsGapTargets {
  lifeIncomeMultiple: number;
  ciIncomeMultiple: number;
  accidentIncomeMultiple: number;
  maxRecommendedPremiumPctOfIncome: number;
}

export interface CoverageGapMetric {
  inForceSgd: number;
  targetSgd: number;
  gapSgd: number;
  surplusSgd: number;
  coveragePct: number;
  multipleOfIncome: number;
}

export interface InsuranceNeedsGapResult {
  educationalOnly: true;
  disclaimer: string;
  annualIncomeSgd: number;
  outstandingDebtSgd: number;
  targets: InsuranceNeedsGapTargets;
  summary: ProtectionSummary;
  hasHospitalisationShield: boolean;
  life: CoverageGapMetric;
  criticalIllness: CoverageGapMetric;
  accident: CoverageGapMetric;
  annualPremiumSgd: number;
  annualPremiumToIncomePct: number;
  flags: string[];
}

export const DEFAULT_ILP_GROSS_RETURN_SCENARIOS: IlpGrossReturnScenarios = {
  lowPct: 4.5,
  midPct: 6.5,
  highPct: 8.5,
};

export const DEFAULT_DIY_BENCHMARK_FEE_PCT = 0.25;

export const DEFAULT_NEEDS_GAP_TARGETS: InsuranceNeedsGapTargets = {
  lifeIncomeMultiple: 10,
  ciIncomeMultiple: 5,
  accidentIncomeMultiple: 3,
  maxRecommendedPremiumPctOfIncome: 15,
};

const ILP_DISCLAIMER =
  'Educational illustration only — not financial advice. Verify exact charges, ' +
  'allocation rates, bonuses, and surrender penalties against your insurer policy ' +
  'contract and product summary.';

const NEEDS_GAP_DISCLAIMER =
  'Educational arithmetic check only — not financial advice. Coverage multiples are ' +
  'editable rules of thumb; review actual needs with a licensed adviser if required.';

function round2(value: number): number {
  const rounded = Number(value.toFixed(2));
  return rounded === 0 ? 0 : rounded;
}

function exitChargeForPolicyYear(
  schedule: ReadonlyArray<number>,
  policyYear: number,
): number {
  if (policyYear <= 0 || policyYear > schedule.length) return 0;
  const pct = schedule[policyYear - 1];
  if (!Number.isFinite(pct) || pct <= 0) return 0;
  return Math.min(100, pct);
}

function monthlyRateFromAnnualPct(annualPct: number): number {
  if (annualPct <= -100) return -0.9999;
  return Math.pow(1 + annualPct / 100, 1 / 12) - 1;
}

function emptyScenario(grossReturnPct: number, netIlpReturnPct: number, netDiyReturnPct: number): IlpScenarioResult {
  return {
    grossReturnPct,
    netIlpReturnPct,
    netDiyReturnPct,
    points: [],
    finalIlpAccountValueSgd: 0,
    finalSurrenderValueSgd: 0,
    finalDiyPortfolioValueSgd: 0,
    finalCumulativeFeeDragSgd: 0,
    finalDiyAdvantageSgd: 0,
    breakEvenYearOffset: null,
  };
}

function simulateScenario(
  input: IlpAnalysisInput,
  grossReturnPct: number,
  diyStartValueSgd: number,
  schedule: ReadonlyArray<number>,
): IlpScenarioResult {
  const annualPolicyFeePct = input.annualPolicyFeePct;
  const annualFundOcfPct = input.annualFundOcfPct;
  const annualAdminFeeSgd = input.annualAdminFeeSgd ?? 0;
  const allocationRate = (input.allocationRatePct ?? 100) / 100;
  const diyAnnualFeePct = input.diyAnnualFeePct ?? DEFAULT_DIY_BENCHMARK_FEE_PCT;
  const diyTermMonthly = Math.max(0, input.diyTermInsuranceMonthlySgd ?? 0);

  const netIlpReturnPct = grossReturnPct - annualPolicyFeePct - annualFundOcfPct;
  const netDiyReturnPct = grossReturnPct - diyAnnualFeePct;

  const grossMonthlyRate = monthlyRateFromAnnualPct(grossReturnPct);
  const netIlpMonthlyRate = monthlyRateFromAnnualPct(netIlpReturnPct);
  const netDiyMonthlyRate = monthlyRateFromAnnualPct(netDiyReturnPct);
  const monthlyAdminFee = annualAdminFeeSgd / 12;

  let ilpValue = input.currentAccountValueSgd;
  let grossNoFeeValue = input.currentAccountValueSgd;
  let diyValue = diyStartValueSgd;
  let cumulativePremiumsPaid = input.monthlyPremiumSgd * input.monthsPaid;
  let breakEvenYearOffset: number | null = null;

  const points: IlpProjectionYearPoint[] = [];
  const totalYears = Math.round(input.projectionYears);

  for (let yearOffset = 1; yearOffset <= totalYears; yearOffset += 1) {
    for (let m = 1; m <= 12; m += 1) {
      const ilpContribution = input.monthlyPremiumSgd * allocationRate;
      const diyContribution = Math.max(0, input.monthlyPremiumSgd - diyTermMonthly);

      ilpValue = Math.max(0, (ilpValue + ilpContribution) * (1 + netIlpMonthlyRate) - monthlyAdminFee);
      grossNoFeeValue = Math.max(0, (grossNoFeeValue + input.monthlyPremiumSgd) * (1 + grossMonthlyRate));
      diyValue = Math.max(0, (diyValue + diyContribution) * (1 + netDiyMonthlyRate));
      cumulativePremiumsPaid += input.monthlyPremiumSgd;
    }

    const totalMonths = input.monthsPaid + yearOffset * 12;
    const policyYear = Math.max(1, Math.ceil(totalMonths / 12));
    const exitChargePct = exitChargeForPolicyYear(schedule, policyYear);
    const surrenderValue = ilpValue * (1 - exitChargePct / 100);
    const feeDrag = Math.max(0, grossNoFeeValue - surrenderValue);
    const diyAdvantage = diyValue - surrenderValue;
    const breakEven = surrenderValue >= cumulativePremiumsPaid;

    if (breakEven && breakEvenYearOffset === null) {
      breakEvenYearOffset = yearOffset;
    }

    points.push({
      yearOffset,
      policyYear,
      cumulativePremiumsPaidSgd: round2(cumulativePremiumsPaid),
      ilpAccountValueSgd: round2(ilpValue),
      exitChargePct: round2(exitChargePct),
      ilpSurrenderValueSgd: round2(surrenderValue),
      diyPortfolioValueSgd: round2(diyValue),
      cumulativeFeeDragSgd: round2(feeDrag),
      diyAdvantageSgd: round2(diyAdvantage),
      ilpBreakEvenReached: breakEven,
    });
  }

  const last = points[points.length - 1];
  return {
    grossReturnPct: round2(grossReturnPct),
    netIlpReturnPct: round2(netIlpReturnPct),
    netDiyReturnPct: round2(netDiyReturnPct),
    points,
    finalIlpAccountValueSgd: last ? last.ilpAccountValueSgd : 0,
    finalSurrenderValueSgd: last ? last.ilpSurrenderValueSgd : 0,
    finalDiyPortfolioValueSgd: last ? last.diyPortfolioValueSgd : 0,
    finalCumulativeFeeDragSgd: last ? last.cumulativeFeeDragSgd : 0,
    finalDiyAdvantageSgd: last ? last.diyAdvantageSgd : 0,
    breakEvenYearOffset,
  };
}

export function analyseIlpFeeDrag(input: IlpAnalysisInput): IlpAnalysisResult {
  const warnings: string[] = [];
  const sanitizedPolicyLabel = sanitizePolicyText(input.policyLabel ?? 'ILP Policy');
  const diyStartMode: IlpDiyStartMode = input.diyStartMode ?? 'current_surrender_value';
  const gross = input.grossReturnScenarios ?? DEFAULT_ILP_GROSS_RETURN_SCENARIOS;
  const schedule = input.exitChargeSchedulePctByYear ?? [];
  const allocationRatePct = input.allocationRatePct ?? 100;
  const diyAnnualFeePct = input.diyAnnualFeePct ?? DEFAULT_DIY_BENCHMARK_FEE_PCT;
  const annualAdminFeeSgd = input.annualAdminFeeSgd ?? 0;
  const diyTermInsuranceMonthlySgd = input.diyTermInsuranceMonthlySgd ?? 0;

  if (!Number.isFinite(input.monthlyPremiumSgd) || input.monthlyPremiumSgd < 0) {
    warnings.push('Monthly premium must be a finite non-negative number.');
  }
  if (!Number.isFinite(input.monthsPaid) || input.monthsPaid < 0) {
    warnings.push('Months paid must be a finite non-negative number.');
  }
  if (!Number.isFinite(input.currentAccountValueSgd) || input.currentAccountValueSgd < 0) {
    warnings.push('Current account value must be a finite non-negative number.');
  }
  if (!Number.isFinite(input.projectionYears) || input.projectionYears < 1 || input.projectionYears > 50) {
    warnings.push('Projection years must be between 1 and 50.');
  }
  if (
    !Number.isFinite(input.annualPolicyFeePct) ||
    input.annualPolicyFeePct < 0 ||
    !Number.isFinite(input.annualFundOcfPct) ||
    input.annualFundOcfPct < 0 ||
    !Number.isFinite(annualAdminFeeSgd) ||
    annualAdminFeeSgd < 0 ||
    !Number.isFinite(diyAnnualFeePct) ||
    diyAnnualFeePct < 0 ||
    !Number.isFinite(diyTermInsuranceMonthlySgd) ||
    diyTermInsuranceMonthlySgd < 0
  ) {
    warnings.push('Fee and insurance inputs must be finite non-negative numbers.');
  }
  if (!Number.isFinite(allocationRatePct) || allocationRatePct < 0 || allocationRatePct > 100) {
    warnings.push('Allocation rate must be between 0% and 100%.');
  }

  let exitChargeWindowEndYear = 0;
  for (let i = 0; i < schedule.length; i += 1) {
    if (Number.isFinite(schedule[i]) && schedule[i] > 0) {
      exitChargeWindowEndYear = i + 1;
    }
  }

  const currentPolicyYear =
    Number.isFinite(input.monthsPaid) && input.monthsPaid > 0
      ? Math.ceil(input.monthsPaid / 12)
      : 1;
  const currentExitChargePct = exitChargeForPolicyYear(schedule, currentPolicyYear);
  const currentSurrenderValueSgd = Number.isFinite(input.currentAccountValueSgd)
    ? round2(Math.max(0, input.currentAccountValueSgd) * (1 - currentExitChargePct / 100))
    : 0;

  if (warnings.length > 0) {
    const empty = (g: number) =>
      emptyScenario(g, g - input.annualPolicyFeePct - input.annualFundOcfPct, g - diyAnnualFeePct);
    return {
      educationalOnly: true,
      status: 'invalid_inputs',
      disclaimer: ILP_DISCLAIMER,
      sanitizedPolicyLabel,
      diyStartMode,
      currentPolicyYear,
      currentExitChargePct: round2(currentExitChargePct),
      currentSurrenderValueSgd,
      exitChargeWindowEndYear,
      scenarios: {
        low: empty(gross.lowPct),
        mid: empty(gross.midPct),
        high: empty(gross.highPct),
      },
      warnings,
    };
  }

  const diyStartValueSgd =
    diyStartMode === 'current_account_value'
      ? input.currentAccountValueSgd
      : currentSurrenderValueSgd;

  return {
    educationalOnly: true,
    status: 'ok',
    disclaimer: ILP_DISCLAIMER,
    sanitizedPolicyLabel,
    diyStartMode,
    currentPolicyYear,
    currentExitChargePct: round2(currentExitChargePct),
    currentSurrenderValueSgd,
    exitChargeWindowEndYear,
    scenarios: {
      low: simulateScenario(input, gross.lowPct, diyStartValueSgd, schedule),
      mid: simulateScenario(input, gross.midPct, diyStartValueSgd, schedule),
      high: simulateScenario(input, gross.highPct, diyStartValueSgd, schedule),
    },
    warnings,
  };
}

function makeCoverageMetric(
  inForceSgd: number,
  targetSgd: number,
  annualIncomeSgd: number,
): CoverageGapMetric {
  const safeInForce = round2(Math.max(0, inForceSgd));
  const safeTarget = round2(Math.max(0, targetSgd));
  const diff = round2(safeInForce - safeTarget);
  const coveragePct = safeTarget > 0 ? round2((safeInForce / safeTarget) * 100) : 100;
  const multipleOfIncome = annualIncomeSgd > 0 ? round2(safeInForce / annualIncomeSgd) : 0;
  return {
    inForceSgd: safeInForce,
    targetSgd: safeTarget,
    gapSgd: diff < 0 ? round2(-diff) : 0,
    surplusSgd: diff > 0 ? diff : 0,
    coveragePct,
    multipleOfIncome,
  };
}

export function computeInsuranceNeedsGap(input: {
  policies: InsurancePolicy[];
  annualIncomeSgd: number;
  asOfDate: string;
  outstandingDebtSgd?: number;
  targets?: Partial<InsuranceNeedsGapTargets>;
}): InsuranceNeedsGapResult {
  const annualIncomeSgd =
    Number.isFinite(input.annualIncomeSgd) && input.annualIncomeSgd > 0
      ? round2(input.annualIncomeSgd)
      : 0;
  const outstandingDebtSgd =
    typeof input.outstandingDebtSgd === 'number' &&
    Number.isFinite(input.outstandingDebtSgd) &&
    input.outstandingDebtSgd > 0
      ? round2(input.outstandingDebtSgd)
      : 0;

  const targets: InsuranceNeedsGapTargets = {
    lifeIncomeMultiple:
      input.targets?.lifeIncomeMultiple ?? DEFAULT_NEEDS_GAP_TARGETS.lifeIncomeMultiple,
    ciIncomeMultiple:
      input.targets?.ciIncomeMultiple ?? DEFAULT_NEEDS_GAP_TARGETS.ciIncomeMultiple,
    accidentIncomeMultiple:
      input.targets?.accidentIncomeMultiple ?? DEFAULT_NEEDS_GAP_TARGETS.accidentIncomeMultiple,
    maxRecommendedPremiumPctOfIncome:
      input.targets?.maxRecommendedPremiumPctOfIncome ??
      DEFAULT_NEEDS_GAP_TARGETS.maxRecommendedPremiumPctOfIncome,
  };

  const summary = computeProtectionSummary(input.policies, input.asOfDate);
  const byType = summary.sumAssuredByPolicyType;

  const lifeInForce =
    (byType['Term Life'] ?? 0) +
    (byType['Whole Life'] ?? 0) +
    (byType.ILP ?? 0) +
    (byType.Endowment ?? 0);
  const ciInForce = byType['Critical Illness'] ?? 0;
  const accidentInForce = byType.Accident ?? 0;

  const hasHospitalisationShield = input.policies.some(
    (p) => p.policyType === 'Hospitalisation / Shield' && p.status !== 'Lapsed',
  );

  const life = makeCoverageMetric(
    lifeInForce,
    annualIncomeSgd * targets.lifeIncomeMultiple + outstandingDebtSgd,
    annualIncomeSgd,
  );
  const criticalIllness = makeCoverageMetric(
    ciInForce,
    annualIncomeSgd * targets.ciIncomeMultiple,
    annualIncomeSgd,
  );
  const accident = makeCoverageMetric(
    accidentInForce,
    annualIncomeSgd * targets.accidentIncomeMultiple,
    annualIncomeSgd,
  );

  const annualPremiumSgd = summary.totalAnnualizedPremiumSgd;
  const annualPremiumToIncomePct =
    annualIncomeSgd > 0 ? round2((annualPremiumSgd / annualIncomeSgd) * 100) : 0;

  const flags: string[] = [];
  if (!hasHospitalisationShield) {
    flags.push('No in-force Hospitalisation / Shield policy recorded.');
  }
  if (life.gapSgd > 0) {
    flags.push(`Life cover is below target benchmark by S$${life.gapSgd.toLocaleString('en-SG')}.`);
  }
  if (criticalIllness.gapSgd > 0) {
    flags.push(
      `Critical Illness cover is below target benchmark by S$${criticalIllness.gapSgd.toLocaleString('en-SG')}.`,
    );
  }
  if (annualIncomeSgd > 0 && annualPremiumToIncomePct > targets.maxRecommendedPremiumPctOfIncome) {
    flags.push(
      `Annual active premiums (${annualPremiumToIncomePct}% of income) exceed the ${targets.maxRecommendedPremiumPctOfIncome}% benchmark.`,
    );
  }
  if (annualIncomeSgd === 0) {
    flags.push('Annual income is S$0 — income-multiple targets evaluate to S$0 (plus debt).');
  }

  return {
    educationalOnly: true,
    disclaimer: NEEDS_GAP_DISCLAIMER,
    annualIncomeSgd,
    outstandingDebtSgd,
    targets,
    summary,
    hasHospitalisationShield,
    life,
    criticalIllness,
    accident,
    annualPremiumSgd,
    annualPremiumToIncomePct,
    flags,
  };
}
