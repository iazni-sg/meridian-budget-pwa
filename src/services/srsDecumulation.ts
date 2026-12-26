import type { SgReferenceMeta } from './sgReferenceTables';
import { computeResidentTaxPayableSgd, getMarginalTaxRatePct } from './sgReferenceTables';

/**
 * Pure beta SRS decumulation tax view.
 *
 * Applies IRAS SRS withdrawal rules: 50% of withdrawals on or after the
 * prescribed retirement age are taxable with no 5% penalty (spread over a
 * 10-year window, with any remainder deemed withdrawn), while early withdrawals
 * are 100% taxable plus a 5% penalty. Educational illustration only.
 */

export const SG_SRS_STATUTORY_RETIREMENT_AGE_FROM_JUL_2026 = 64;
export const SG_SRS_LEVEL_TAXABLE_PCT = 50;
export const SG_SRS_EARLY_TAXABLE_PCT = 100;
export const SG_SRS_EARLY_PENALTY_PCT = 5;
export const SG_SRS_PENALTY_FREE_WINDOW_YEARS = 10;

export const SG_SRS_WITHDRAWAL_RULES_META: SgReferenceMeta = {
  effectiveFrom: '2026-07-01',
  verifiedOn: '2026-12-26',
  sourceName: 'IRAS — Tax on SRS withdrawals',
  sourceUrl:
    'https://www.iras.gov.sg/taxes/individual-income-tax/basics-of-individual-income-tax/special-tax-schemes/tax-on-srs-withdrawals',
  provisional: false,
  note:
    'Withdrawals on/after the prescribed retirement age: 50% taxable, no 5% penalty, spread over 10 years from ' +
    'first penalty-free withdrawal. Early withdrawals: 100% taxable plus 5% penalty. Prescribed age is the statutory ' +
    'retirement age prevailing at first contribution (64 from 1 Jul 2026; earlier contributors may use 62/63).',
};

export interface SrsWithdrawalTaxInput {
  withdrawalSgd: number;
  isEarly: boolean;
  otherChargeableIncomeSgd?: number;
}

export interface SrsWithdrawalTaxResult {
  taxablePct: number;
  taxableAmountSgd: number;
  penaltyPct: number;
  penaltySgd: number;
  estimatedIncrementalTaxSgd: number;
  marginalRatePct: number;
  netWithdrawalSgd: number;
}

export interface SrsDecumulationInput {
  srsBalanceSgd: number;
  withdrawalStartAge: number;
  prescribedRetirementAge?: number;
  annualWithdrawalSgd?: number;
  withdrawalWindowYears?: number;
  otherChargeableIncomeSgd?: number;
  annualGrowthPct?: number;
}

export interface SrsDecumulationAssumptions {
  prescribedRetirementAge: number;
  withdrawalWindowYears: number;
  otherChargeableIncomeSgd: number;
  annualGrowthPct: number;
  withdrawalMode: 'level_window' | 'fixed_annual';
  plannedAnnualWithdrawalSgd: number | null;
}

export type SrsWithdrawalType = 'early' | 'penalty_free' | 'deemed_window_end';

export interface SrsDecumulationRow {
  yearOffset: number;
  age: number;
  startingBalanceSgd: number;
  growthSgd: number;
  withdrawalSgd: number;
  withdrawalType: SrsWithdrawalType;
  taxablePct: number;
  taxableAmountSgd: number;
  penaltyPct: number;
  penaltySgd: number;
  estimatedIncrementalTaxSgd: number;
  netCashSgd: number;
  endingBalanceSgd: number;
}

export interface SrsDecumulationSummary {
  totalWithdrawalsSgd: number;
  totalTaxableAmountSgd: number;
  totalPenaltySgd: number;
  totalEstimatedTaxSgd: number;
  totalNetCashSgd: number;
  firstPenaltyFreeAge: number | null;
  penaltyFreeWindowEndAge: number | null;
  deemedWithdrawalSgd: number;
  endingBalanceSgd: number;
}

export interface SrsDecumulationResult {
  beta: true;
  educationalOnly: true;
  status: 'ok' | 'invalid_inputs';
  disclaimer: string;
  sources: ReadonlyArray<SgReferenceMeta>;
  assumptions: SrsDecumulationAssumptions;
  effectiveStartAge: number;
  rows: SrsDecumulationRow[];
  summary: SrsDecumulationSummary;
  warnings: string[];
}

const SRS_DISCLAIMER =
  'Beta educational illustration only — not financial advice. SRS withdrawal tax depends on the ' +
  'statutory retirement age prevailing at your first contribution, your other taxable income, reliefs ' +
  'and IRAS assessment; verify with IRAS and your SRS operator.';

const SRS_SOURCES: ReadonlyArray<SgReferenceMeta> = [SG_SRS_WITHDRAWAL_RULES_META];

const SRS_MAX_SIMULATION_YEARS = 120;

function round2(value: number): number {
  const rounded = Number(value.toFixed(2));
  return rounded === 0 ? 0 : rounded;
}

function isFiniteNonNegative(value: number): boolean {
  return Number.isFinite(value) && value >= 0;
}

function emptySummary(): SrsDecumulationSummary {
  return {
    totalWithdrawalsSgd: 0,
    totalTaxableAmountSgd: 0,
    totalPenaltySgd: 0,
    totalEstimatedTaxSgd: 0,
    totalNetCashSgd: 0,
    firstPenaltyFreeAge: null,
    penaltyFreeWindowEndAge: null,
    deemedWithdrawalSgd: 0,
    endingBalanceSgd: 0,
  };
}

export function computeSrsWithdrawalTax(
  input: SrsWithdrawalTaxInput,
): SrsWithdrawalTaxResult | null {
  const otherIncome = input.otherChargeableIncomeSgd ?? 0;
  if (
    !isFiniteNonNegative(input.withdrawalSgd) ||
    !isFiniteNonNegative(otherIncome)
  ) {
    return null;
  }

  const taxablePct = input.isEarly ? SG_SRS_EARLY_TAXABLE_PCT : SG_SRS_LEVEL_TAXABLE_PCT;
  const penaltyPct = input.isEarly ? SG_SRS_EARLY_PENALTY_PCT : 0;
  const taxableAmountSgd = round2(input.withdrawalSgd * (taxablePct / 100));
  const penaltySgd = round2(input.withdrawalSgd * (penaltyPct / 100));
  const safeOther = round2(otherIncome);
  const taxBefore = computeResidentTaxPayableSgd(safeOther);
  const taxAfter = computeResidentTaxPayableSgd(safeOther + taxableAmountSgd);
  const estimatedIncrementalTaxSgd = round2(taxAfter - taxBefore);
  const marginalRatePct =
    taxableAmountSgd > 0 ? getMarginalTaxRatePct(safeOther + taxableAmountSgd) : 0;
  const netWithdrawalSgd = round2(input.withdrawalSgd - penaltySgd - estimatedIncrementalTaxSgd);

  return {
    taxablePct,
    taxableAmountSgd,
    penaltyPct,
    penaltySgd,
    estimatedIncrementalTaxSgd,
    marginalRatePct,
    netWithdrawalSgd,
  };
}

function resolveLevelAnnualWithdrawal(
  balanceSgd: number,
  windowYears: number,
  annualGrowthPct: number,
): number {
  if (balanceSgd <= 0) return 0;
  const r = annualGrowthPct / 100;
  if (Math.abs(r) < 1e-12) {
    return round2(balanceSgd / windowYears);
  }
  const factor = 1 - Math.pow(1 + r, -windowYears);
  if (!Number.isFinite(factor) || Math.abs(factor) < 1e-12) {
    return round2(balanceSgd / windowYears);
  }
  return round2((balanceSgd * r) / factor);
}

export function projectSrsDecumulation(input: SrsDecumulationInput): SrsDecumulationResult {
  const balanceInput = input.srsBalanceSgd;
  const startAge = input.withdrawalStartAge;
  const prescribedAge =
    input.prescribedRetirementAge ?? SG_SRS_STATUTORY_RETIREMENT_AGE_FROM_JUL_2026;
  const windowYears = input.withdrawalWindowYears ?? SG_SRS_PENALTY_FREE_WINDOW_YEARS;
  const otherIncome = input.otherChargeableIncomeSgd ?? 0;
  const growthPct = input.annualGrowthPct ?? 0;
  const hasFixedAnnual = input.annualWithdrawalSgd !== undefined;
  const fixedAnnual = input.annualWithdrawalSgd ?? 0;

  const warnings: string[] = [];
  if (!isFiniteNonNegative(balanceInput)) {
    warnings.push('SRS balance must be a finite non-negative number.');
  }
  if (!Number.isFinite(startAge) || startAge < 18 || startAge > 100) {
    warnings.push('Withdrawal start age must be a finite number between 18 and 100.');
  }
  if (!Number.isFinite(prescribedAge) || prescribedAge < 55 || prescribedAge > 75) {
    warnings.push('Prescribed retirement age must be a finite number between 55 and 75.');
  }
  if (
    !Number.isFinite(windowYears) ||
    !Number.isInteger(windowYears) ||
    windowYears < 1 ||
    windowYears > SG_SRS_PENALTY_FREE_WINDOW_YEARS
  ) {
    warnings.push('Withdrawal window must be a whole number of years between 1 and 10.');
  }
  if (!isFiniteNonNegative(otherIncome)) {
    warnings.push('Other chargeable income must be a finite non-negative number.');
  }
  if (!Number.isFinite(growthPct) || growthPct <= -100) {
    warnings.push('Annual growth rate must be finite and greater than -100%.');
  }
  if (hasFixedAnnual && (!Number.isFinite(fixedAnnual) || fixedAnnual <= 0)) {
    warnings.push('Fixed annual withdrawal must be a finite positive number when supplied.');
  }

  const levelMode = !hasFixedAnnual;
  const effectiveStartAge = levelMode ? Math.max(startAge, prescribedAge) : startAge;

  if (warnings.length > 0 || !Number.isFinite(effectiveStartAge)) {
    warnings.push(
      'Prescribed retirement age depends on the statutory retirement age when you made your first SRS contribution.',
    );
    return {
      beta: true,
      educationalOnly: true,
      status: 'invalid_inputs',
      disclaimer: SRS_DISCLAIMER,
      sources: SRS_SOURCES,
      assumptions: {
        prescribedRetirementAge: prescribedAge,
        withdrawalWindowYears: windowYears,
        otherChargeableIncomeSgd: otherIncome,
        annualGrowthPct: growthPct,
        withdrawalMode: levelMode ? 'level_window' : 'fixed_annual',
        plannedAnnualWithdrawalSgd: null,
      },
      effectiveStartAge: Number.isFinite(effectiveStartAge) ? effectiveStartAge : 0,
      rows: [],
      summary: emptySummary(),
      warnings,
    };
  }

  warnings.push(
    'Prescribed retirement age depends on the statutory retirement age when you made your first SRS contribution (64 from 1 Jul 2026; earlier contributions may use 62/63).',
  );
  warnings.push(
    'Estimated tax adds the taxable SRS withdrawal to other chargeable income using YA2024+ resident tax brackets; rebates, reliefs and tax assessed in the following Year of Assessment are simplified.',
  );
  if (levelMode && startAge < prescribedAge && balanceInput > 0) {
    warnings.push(
      'No fixed annual withdrawal was supplied; level withdrawals were delayed to the prescribed retirement age to avoid early-withdrawal penalties.',
    );
  }
  if (hasFixedAnnual && startAge < prescribedAge && balanceInput > 0) {
    warnings.push(
      'Early withdrawals before the prescribed retirement age are 100% taxable and attract a 5% penalty; IRAS exceptional grounds are not modelled.',
    );
  }

  if (balanceInput === 0) {
    return {
      beta: true,
      educationalOnly: true,
      status: 'ok',
      disclaimer: SRS_DISCLAIMER,
      sources: SRS_SOURCES,
      assumptions: {
        prescribedRetirementAge: prescribedAge,
        withdrawalWindowYears: windowYears,
        otherChargeableIncomeSgd: otherIncome,
        annualGrowthPct: growthPct,
        withdrawalMode: levelMode ? 'level_window' : 'fixed_annual',
        plannedAnnualWithdrawalSgd: null,
      },
      effectiveStartAge,
      rows: [],
      summary: emptySummary(),
      warnings,
    };
  }

  const plannedAnnual = levelMode
    ? resolveLevelAnnualWithdrawal(balanceInput, windowYears, growthPct)
    : fixedAnnual;

  const rows: SrsDecumulationRow[] = [];
  const summary = emptySummary();
  let balance = round2(balanceInput);
  let firstPenaltyFreeAge: number | null = null;
  let penaltyFreeWindowEndAge: number | null = null;
  let deemedWithdrawalTotal = 0;
  let sawDeemed = false;

  for (let offset = 0; offset < SRS_MAX_SIMULATION_YEARS; offset += 1) {
    if (balance <= 0) break;
    const age = round2(effectiveStartAge + offset);

    if (
      penaltyFreeWindowEndAge !== null &&
      age > penaltyFreeWindowEndAge &&
      balance > 0
    ) {
      const tax = computeSrsWithdrawalTax({
        withdrawalSgd: balance,
        isEarly: false,
        otherChargeableIncomeSgd: otherIncome,
      });
      if (!tax) break;
      const startingBalance = balance;
      rows.push({
        yearOffset: offset,
        age,
        startingBalanceSgd: startingBalance,
        growthSgd: 0,
        withdrawalSgd: startingBalance,
        withdrawalType: 'deemed_window_end',
        taxablePct: tax.taxablePct,
        taxableAmountSgd: tax.taxableAmountSgd,
        penaltyPct: tax.penaltyPct,
        penaltySgd: tax.penaltySgd,
        estimatedIncrementalTaxSgd: tax.estimatedIncrementalTaxSgd,
        netCashSgd: tax.netWithdrawalSgd,
        endingBalanceSgd: 0,
      });
      summary.totalWithdrawalsSgd = round2(summary.totalWithdrawalsSgd + startingBalance);
      summary.totalTaxableAmountSgd = round2(
        summary.totalTaxableAmountSgd + tax.taxableAmountSgd,
      );
      summary.totalPenaltySgd = round2(summary.totalPenaltySgd + tax.penaltySgd);
      summary.totalEstimatedTaxSgd = round2(
        summary.totalEstimatedTaxSgd + tax.estimatedIncrementalTaxSgd,
      );
      summary.totalNetCashSgd = round2(summary.totalNetCashSgd + tax.netWithdrawalSgd);
      deemedWithdrawalTotal = round2(deemedWithdrawalTotal + startingBalance);
      sawDeemed = true;
      balance = 0;
      break;
    }

    const startingBalance = balance;
    const growthSgd = round2(startingBalance * (growthPct / 100));
    const available = round2(startingBalance + growthSgd);
    const ageBeforePrescribed = age < prescribedAge;

    if (ageBeforePrescribed && levelMode) {
      // Level mode never starts before the prescribed age; this is unreachable
      // because effectiveStartAge >= prescribedAge, kept for clarity.
      break;
    }

    const withdrawalType: SrsWithdrawalType = ageBeforePrescribed ? 'early' : 'penalty_free';
    const isFinalLevelWindowYear =
      levelMode && penaltyFreeWindowEndAge !== null && age === penaltyFreeWindowEndAge;
    const targetWithdrawal = isFinalLevelWindowYear
      ? available
      : levelMode
        ? plannedAnnual
        : fixedAnnual;
    const withdrawalSgd = Math.min(available, targetWithdrawal);

    if (withdrawalSgd <= 0) break;

    if (withdrawalType === 'penalty_free' && firstPenaltyFreeAge === null) {
      firstPenaltyFreeAge = age;
      penaltyFreeWindowEndAge = round2(age + windowYears - 1);
    }

    const tax = computeSrsWithdrawalTax({
      withdrawalSgd,
      isEarly: withdrawalType === 'early',
      otherChargeableIncomeSgd: otherIncome,
    });
    if (!tax) break;

    const endingBalance = round2(available - withdrawalSgd);
    rows.push({
      yearOffset: offset,
      age,
      startingBalanceSgd: startingBalance,
      growthSgd,
      withdrawalSgd,
      withdrawalType,
      taxablePct: tax.taxablePct,
      taxableAmountSgd: tax.taxableAmountSgd,
      penaltyPct: tax.penaltyPct,
      penaltySgd: tax.penaltySgd,
      estimatedIncrementalTaxSgd: tax.estimatedIncrementalTaxSgd,
      netCashSgd: tax.netWithdrawalSgd,
      endingBalanceSgd: endingBalance,
    });
    summary.totalWithdrawalsSgd = round2(summary.totalWithdrawalsSgd + withdrawalSgd);
    summary.totalTaxableAmountSgd = round2(
      summary.totalTaxableAmountSgd + tax.taxableAmountSgd,
    );
    summary.totalPenaltySgd = round2(summary.totalPenaltySgd + tax.penaltySgd);
    summary.totalEstimatedTaxSgd = round2(
      summary.totalEstimatedTaxSgd + tax.estimatedIncrementalTaxSgd,
    );
    summary.totalNetCashSgd = round2(summary.totalNetCashSgd + tax.netWithdrawalSgd);
    balance = endingBalance;

    if (balance === 0) break;
  }

  if (balance > 0 && !sawDeemed) {
    warnings.push(
      'SRS balance remains after the simulated period; review the withdrawal amount or starting age.',
    );
  }
  if (sawDeemed) {
    warnings.push(
      'Remaining SRS balance after the 10-year penalty-free withdrawal window was deemed withdrawn and 50% is taxable in the following year.',
    );
  }
  if (rows.some((r) => r.withdrawalType === 'early')) {
    warnings.push(
      'Early withdrawals before the prescribed retirement age are 100% taxable and attract a 5% penalty; IRAS exceptional grounds are not modelled.',
    );
  }

  summary.firstPenaltyFreeAge = firstPenaltyFreeAge;
  summary.penaltyFreeWindowEndAge = penaltyFreeWindowEndAge;
  summary.deemedWithdrawalSgd = deemedWithdrawalTotal;
  summary.endingBalanceSgd = balance;

  return {
    beta: true,
    educationalOnly: true,
    status: 'ok',
    disclaimer: SRS_DISCLAIMER,
    sources: SRS_SOURCES,
    assumptions: {
      prescribedRetirementAge: prescribedAge,
      withdrawalWindowYears: windowYears,
      otherChargeableIncomeSgd: otherIncome,
      annualGrowthPct: growthPct,
      withdrawalMode: levelMode ? 'level_window' : 'fixed_annual',
      plannedAnnualWithdrawalSgd: levelMode ? plannedAnnual : fixedAnnual,
    },
    effectiveStartAge,
    rows,
    summary,
    warnings,
  };
}
