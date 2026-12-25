import type { AccountItem } from '../types/finance';
import {
  CPF_CONTRIBUTION_RATES_2026_META,
  CPF_ESTIMATOR_RATES_META,
  SG_CPF_BRS_FRS_META,
  SG_CPF_BRS_FRS_TURN55,
  SG_CPF_ERS_BY_YEAR,
  SG_CPF_ERS_META,
  SG_CPF_OW_MONTHLY_CEILING_SGD,
  getCpfBrsFrsTurn55,
  getCpfEnhancedRetirementSumSgd,
  type CpfAgeBracket,
  type SgReferenceMeta,
} from './sgReferenceTables';
import {
  estimateMonthlyCpfContribution,
  summarizeRetirementAccounts,
} from './singaporeWealth';

/**
 * Pure beta CPF OA/SA/MA age-55 & BRS/FRS/ERS gap projector.
 *
 * Educational illustration only: uses CPF Board floor interest rates and
 * legacy Meridian allocation shares (marked provisional in sgReferenceTables.ts).
 * Always verify exact projections with CPF Board's official calculators.
 */

export interface CpfProjectionAssumptions {
  oaInterestRatePct: number;
  saInterestRatePct: number;
  maInterestRatePct: number;
  /** Standard +1% p.a. extra interest on first S$60k combined (max S$20k OA), credited to SA <55. */
  includeExtraInterest: boolean;
  /** Annual escalation rate applied to BRS/FRS/ERS beyond pinned 2027 figures. */
  retirementSumGrowthPct: number;
  monthlySalaryGrowthPct: number;
  targetAge: number;
}

export interface CpfProjectionInput {
  currentAge: number;
  currentYear: number;
  oaSgd: number;
  saSgd: number;
  maSgd: number;
  grossMonthlyWageSgd: number;
  includeContributions?: boolean;
  assumptions?: Partial<CpfProjectionAssumptions>;
}

export interface CpfYearlyProjectionPoint {
  year: number;
  age: number;
  oaSgd: number;
  saSgd: number;
  maSgd: number;
  combinedOaSaSgd: number;
  totalCpfSgd: number;
  annualContributionSgd: number;
  annualInterestSgd: number;
}

export interface CpfRetirementSumGap {
  tier: 'BRS' | 'FRS' | 'ERS';
  targetSgd: number;
  projectedOaSaSgd: number;
  shortfallSgd: number;
  surplusSgd: number;
  progressPct: number;
  met: boolean;
  isProjectedTarget: boolean;
}

export interface CpfResolvedRetirementSums {
  turn55Year: number;
  brsSgd: number;
  frsSgd: number;
  ersSgd: number;
  isProjectedTarget: boolean;
  warning?: string;
}

export type CpfProjectionStatus = 'projected' | 'already_55_or_older' | 'invalid_inputs';

export interface CpfBalancesSnapshot {
  oaSgd: number;
  saSgd: number;
  maSgd: number;
  combinedOaSaSgd: number;
  totalCpfSgd: number;
}

export interface CpfProjectionResult {
  beta: true;
  status: CpfProjectionStatus;
  turn55Year: number;
  assumptions: CpfProjectionAssumptions;
  sources: ReadonlyArray<SgReferenceMeta>;
  disclaimer: string;
  startingBalances: CpfBalancesSnapshot;
  projectedAt55: CpfBalancesSnapshot;
  yearlyBreakdown: CpfYearlyProjectionPoint[];
  gapsAt55: {
    brs: CpfRetirementSumGap;
    frs: CpfRetirementSumGap;
    ers: CpfRetirementSumGap;
  };
  warnings: string[];
}

export const DEFAULT_CPF_PROJECTION_ASSUMPTIONS: CpfProjectionAssumptions = {
  oaInterestRatePct: 2.5,
  saInterestRatePct: 4.0,
  maInterestRatePct: 4.0,
  includeExtraInterest: true,
  retirementSumGrowthPct: 3.5,
  monthlySalaryGrowthPct: 0,
  targetAge: 55,
};

const CPF_EXTRA_INTEREST_COMBINED_CAP_SGD = 60000;
const CPF_EXTRA_INTEREST_OA_CAP_SGD = 20000;
const CPF_EXTRA_INTEREST_RATE_PCT = 1.0;

const CPF_PROJECTOR_DISCLAIMER =
  'Beta illustration only — not financial advice. Uses CPF Board base floor rates, ' +
  'the 2026 S$8,000 OW ceiling, and provisional OA/SA/MA allocation shares. Verify ' +
  'official figures and payouts with CPF Board (cpf.gov.sg).';

const CPF_PROJECTOR_SOURCES: ReadonlyArray<SgReferenceMeta> = [
  SG_CPF_BRS_FRS_META,
  SG_CPF_ERS_META,
  CPF_CONTRIBUTION_RATES_2026_META,
  CPF_ESTIMATOR_RATES_META,
];

function round2(value: number): number {
  const rounded = Number(value.toFixed(2));
  return rounded === 0 ? 0 : rounded;
}

function makeSnapshot(oaSgd: number, saSgd: number, maSgd: number): CpfBalancesSnapshot {
  const oa = round2(oaSgd);
  const sa = round2(saSgd);
  const ma = round2(maSgd);
  return {
    oaSgd: oa,
    saSgd: sa,
    maSgd: ma,
    combinedOaSaSgd: round2(oa + sa),
    totalCpfSgd: round2(oa + sa + ma),
  };
}

function buildGap(
  tier: 'BRS' | 'FRS' | 'ERS',
  targetSgd: number,
  projectedOaSaSgd: number,
  isProjectedTarget: boolean,
): CpfRetirementSumGap {
  const safeTarget = round2(targetSgd);
  const safeProjected = round2(projectedOaSaSgd);
  const diff = round2(safeProjected - safeTarget);
  return {
    tier,
    targetSgd: safeTarget,
    projectedOaSaSgd: safeProjected,
    shortfallSgd: diff < 0 ? round2(-diff) : 0,
    surplusSgd: diff > 0 ? diff : 0,
    progressPct: safeTarget > 0 ? round2(Math.max(0, (safeProjected / safeTarget) * 100)) : 100,
    met: safeProjected >= safeTarget,
    isProjectedTarget,
  };
}

export function ageToCpfBracket(ageYears: number): CpfAgeBracket {
  const age = Number.isFinite(ageYears) ? ageYears : 0;
  if (age <= 35) return '<=35';
  if (age <= 45) return '36-45';
  if (age <= 50) return '46-50';
  if (age <= 55) return '51-55';
  if (age <= 60) return '56-60';
  if (age <= 65) return '61-65';
  if (age <= 70) return '66-70';
  return '>70';
}

export function resolveRetirementSumsForTurn55Year(
  turn55Year: number,
  annualGrowthPct: number = DEFAULT_CPF_PROJECTION_ASSUMPTIONS.retirementSumGrowthPct,
): CpfResolvedRetirementSums {
  const year = Math.round(Number.isFinite(turn55Year) ? turn55Year : 2026);
  const safeGrowth =
    Number.isFinite(annualGrowthPct) && annualGrowthPct > -100 ? annualGrowthPct : 0;

  if (year < 2025) {
    const earliest = SG_CPF_BRS_FRS_TURN55[2025];
    const earliestErs = SG_CPF_ERS_BY_YEAR[2026];
    return {
      turn55Year: year,
      brsSgd: earliest.brsSgd,
      frsSgd: earliest.frsSgd,
      ersSgd: earliestErs,
      isProjectedTarget: true,
      warning: `Turn-55 cohort ${year} precedes pinned 2025–2027 sums; clamped to 2025 BRS/FRS and 2026 ERS.`,
    };
  }

  const pinnedBrsFrs = getCpfBrsFrsTurn55(year);
  const pinnedErs = getCpfEnhancedRetirementSumSgd(year);
  if (pinnedBrsFrs && pinnedErs !== undefined) {
    return {
      turn55Year: year,
      brsSgd: pinnedBrsFrs.brsSgd,
      frsSgd: pinnedBrsFrs.frsSgd,
      ersSgd: pinnedErs,
      isProjectedTarget: false,
    };
  }

  if (pinnedBrsFrs && pinnedErs === undefined) {
    // 2025 has pinned BRS/FRS but ERS is only pinned from 2026 onwards.
    return {
      turn55Year: year,
      brsSgd: pinnedBrsFrs.brsSgd,
      frsSgd: pinnedBrsFrs.frsSgd,
      ersSgd: SG_CPF_ERS_BY_YEAR[2026],
      isProjectedTarget: true,
      warning: `ERS is pinned for 2026–2027 only; 2026 ERS used as placeholder for cohort ${year}.`,
    };
  }

  const baseBrsFrs = SG_CPF_BRS_FRS_TURN55[2027];
  const baseErs = SG_CPF_ERS_BY_YEAR[2027];
  const yearsBeyond2027 = Math.max(0, year - 2027);
  const factor = Math.pow(1 + safeGrowth / 100, yearsBeyond2027);

  return {
    turn55Year: year,
    brsSgd: round2(baseBrsFrs.brsSgd * factor),
    frsSgd: round2(baseBrsFrs.frsSgd * factor),
    ersSgd: round2(baseErs * factor),
    isProjectedTarget: true,
  };
}

export function buildCpfProjectionInputFromAccounts(
  accounts: ReadonlyArray<AccountItem>,
  options: {
    currentAge: number;
    currentYear: number;
    grossMonthlyWageSgd?: number;
    includeContributions?: boolean;
    assumptions?: Partial<CpfProjectionAssumptions>;
  },
): CpfProjectionInput {
  const summary = summarizeRetirementAccounts(accounts);
  return {
    currentAge: options.currentAge,
    currentYear: options.currentYear,
    oaSgd: summary.oaSgd,
    saSgd: summary.saSgd,
    maSgd: summary.maSgd,
    grossMonthlyWageSgd: options.grossMonthlyWageSgd ?? 0,
    includeContributions: options.includeContributions,
    assumptions: options.assumptions,
  };
}

export function projectCpfToAge55(input: CpfProjectionInput): CpfProjectionResult {
  const assumptions: CpfProjectionAssumptions = {
    oaInterestRatePct:
      input.assumptions?.oaInterestRatePct ?? DEFAULT_CPF_PROJECTION_ASSUMPTIONS.oaInterestRatePct,
    saInterestRatePct:
      input.assumptions?.saInterestRatePct ?? DEFAULT_CPF_PROJECTION_ASSUMPTIONS.saInterestRatePct,
    maInterestRatePct:
      input.assumptions?.maInterestRatePct ?? DEFAULT_CPF_PROJECTION_ASSUMPTIONS.maInterestRatePct,
    includeExtraInterest:
      input.assumptions?.includeExtraInterest ??
      DEFAULT_CPF_PROJECTION_ASSUMPTIONS.includeExtraInterest,
    retirementSumGrowthPct:
      input.assumptions?.retirementSumGrowthPct ??
      DEFAULT_CPF_PROJECTION_ASSUMPTIONS.retirementSumGrowthPct,
    monthlySalaryGrowthPct:
      input.assumptions?.monthlySalaryGrowthPct ??
      DEFAULT_CPF_PROJECTION_ASSUMPTIONS.monthlySalaryGrowthPct,
    targetAge: input.assumptions?.targetAge ?? DEFAULT_CPF_PROJECTION_ASSUMPTIONS.targetAge,
  };

  const warnings: string[] = [];

  if (!Number.isFinite(input.currentAge) || input.currentAge < 0 || input.currentAge > 120) {
    warnings.push('Current age must be a finite number between 0 and 120.');
  }
  if (!Number.isFinite(input.currentYear) || input.currentYear < 2000 || input.currentYear > 2150) {
    warnings.push('Current year must be between 2000 and 2150.');
  }
  if (
    !Number.isFinite(input.oaSgd) ||
    input.oaSgd < 0 ||
    !Number.isFinite(input.saSgd) ||
    input.saSgd < 0 ||
    !Number.isFinite(input.maSgd) ||
    input.maSgd < 0
  ) {
    warnings.push('CPF OA, SA, and MA balances must be finite non-negative numbers.');
  }
  if (!Number.isFinite(input.grossMonthlyWageSgd) || input.grossMonthlyWageSgd < 0) {
    warnings.push('Gross monthly wage must be a finite non-negative number.');
  }
  if (
    !Number.isFinite(assumptions.oaInterestRatePct) ||
    assumptions.oaInterestRatePct < 0 ||
    !Number.isFinite(assumptions.saInterestRatePct) ||
    assumptions.saInterestRatePct < 0 ||
    !Number.isFinite(assumptions.maInterestRatePct) ||
    assumptions.maInterestRatePct < 0
  ) {
    warnings.push('CPF interest rates must be finite non-negative numbers.');
  }
  if (!Number.isFinite(assumptions.retirementSumGrowthPct) || assumptions.retirementSumGrowthPct <= -100) {
    warnings.push('Retirement sum growth rate must be finite and greater than -100%.');
  }
  if (!Number.isFinite(assumptions.monthlySalaryGrowthPct) || assumptions.monthlySalaryGrowthPct <= -100) {
    warnings.push('Monthly salary growth rate must be finite and greater than -100%.');
  }

  const safeStart = makeSnapshot(
    Number.isFinite(input.oaSgd) ? Math.max(0, input.oaSgd) : 0,
    Number.isFinite(input.saSgd) ? Math.max(0, input.saSgd) : 0,
    Number.isFinite(input.maSgd) ? Math.max(0, input.maSgd) : 0,
  );
  const startAge = Number.isFinite(input.currentAge) ? Math.floor(input.currentAge) : 0;
  const startYear = Number.isFinite(input.currentYear) ? Math.round(input.currentYear) : 2026;
  const targetAge = Math.max(1, Math.round(assumptions.targetAge));
  const turn55Year = startYear + (targetAge - startAge);

  const sums = resolveRetirementSumsForTurn55Year(turn55Year, assumptions.retirementSumGrowthPct);

  if (warnings.length > 0) {
    return {
      beta: true,
      status: 'invalid_inputs',
      turn55Year,
      assumptions,
      sources: CPF_PROJECTOR_SOURCES,
      disclaimer: CPF_PROJECTOR_DISCLAIMER,
      startingBalances: safeStart,
      projectedAt55: safeStart,
      yearlyBreakdown: [],
      gapsAt55: {
        brs: buildGap('BRS', sums.brsSgd, safeStart.combinedOaSaSgd, sums.isProjectedTarget),
        frs: buildGap('FRS', sums.frsSgd, safeStart.combinedOaSaSgd, sums.isProjectedTarget),
        ers: buildGap('ERS', sums.ersSgd, safeStart.combinedOaSaSgd, sums.isProjectedTarget),
      },
      warnings,
    };
  }

  if (sums.warning) {
    warnings.push(sums.warning);
  }

  if (startAge >= targetAge) {
    warnings.push(
      `Age ${startAge} is at or above ${targetAge}; at age 55 a Retirement Account (RA) is formed from SA and OA up to the cohort FRS.`,
    );
    return {
      beta: true,
      status: 'already_55_or_older',
      turn55Year,
      assumptions,
      sources: CPF_PROJECTOR_SOURCES,
      disclaimer: CPF_PROJECTOR_DISCLAIMER,
      startingBalances: safeStart,
      projectedAt55: safeStart,
      yearlyBreakdown: [
        {
          year: startYear,
          age: startAge,
          oaSgd: safeStart.oaSgd,
          saSgd: safeStart.saSgd,
          maSgd: safeStart.maSgd,
          combinedOaSaSgd: safeStart.combinedOaSaSgd,
          totalCpfSgd: safeStart.totalCpfSgd,
          annualContributionSgd: 0,
          annualInterestSgd: 0,
        },
      ],
      gapsAt55: {
        brs: buildGap('BRS', sums.brsSgd, safeStart.combinedOaSaSgd, sums.isProjectedTarget),
        frs: buildGap('FRS', sums.frsSgd, safeStart.combinedOaSaSgd, sums.isProjectedTarget),
        ers: buildGap('ERS', sums.ersSgd, safeStart.combinedOaSaSgd, sums.isProjectedTarget),
      },
      warnings,
    };
  }

  const includeContributions = input.includeContributions !== false;
  const yearsToProject = targetAge - startAge;

  let oa = input.oaSgd;
  let sa = input.saSgd;
  let ma = input.maSgd;
  let wage = Math.min(input.grossMonthlyWageSgd, SG_CPF_OW_MONTHLY_CEILING_SGD);

  const yearlyBreakdown: CpfYearlyProjectionPoint[] = [
    {
      year: startYear,
      age: startAge,
      oaSgd: safeStart.oaSgd,
      saSgd: safeStart.saSgd,
      maSgd: safeStart.maSgd,
      combinedOaSaSgd: safeStart.combinedOaSaSgd,
      totalCpfSgd: safeStart.totalCpfSgd,
      annualContributionSgd: 0,
      annualInterestSgd: 0,
    },
  ];

  // Simplified transparent annual model: base and extra interest apply to opening balances,
  // and annual contributions are credited for that year (respecting the S$8,000 OW ceiling).
  for (let step = 1; step <= yearsToProject; step += 1) {
    const ageAtStep = startAge + step - 1;
    const calendarYear = startYear + step;

    const oaInterest = oa * (assumptions.oaInterestRatePct / 100);
    const saInterest = sa * (assumptions.saInterestRatePct / 100);
    const maInterest = ma * (assumptions.maInterestRatePct / 100);

    const eligibleExtraBase = assumptions.includeExtraInterest
      ? Math.min(
          CPF_EXTRA_INTEREST_COMBINED_CAP_SGD,
          Math.min(CPF_EXTRA_INTEREST_OA_CAP_SGD, oa) + sa + ma,
        )
      : 0;
    const extraInterestToSa = eligibleExtraBase * (CPF_EXTRA_INTEREST_RATE_PCT / 100);
    const totalInterest = oaInterest + saInterest + maInterest + extraInterestToSa;

    let annualContribOa = 0;
    let annualContribSa = 0;
    let annualContribMa = 0;
    let annualContribution = 0;

    if (includeContributions && input.grossMonthlyWageSgd > 0) {
      const grownWage =
        step === 1
          ? input.grossMonthlyWageSgd
          : input.grossMonthlyWageSgd * Math.pow(1 + assumptions.monthlySalaryGrowthPct / 100, step - 1);
      wage = Math.min(grownWage, SG_CPF_OW_MONTHLY_CEILING_SGD);
      const monthly = estimateMonthlyCpfContribution({
        grossMonthlyWageSgd: wage,
        ageBracket: ageToCpfBracket(ageAtStep),
      });
      annualContribOa = monthly.oaSgd * 12;
      annualContribSa = monthly.saSgd * 12;
      annualContribMa = monthly.maSgd * 12;
      annualContribution = monthly.totalSgd * 12;
    }

    oa += oaInterest + annualContribOa;
    sa += saInterest + extraInterestToSa + annualContribSa;
    ma += maInterest + annualContribMa;

    const snap = makeSnapshot(oa, sa, ma);
    yearlyBreakdown.push({
      year: calendarYear,
      age: startAge + step,
      oaSgd: snap.oaSgd,
      saSgd: snap.saSgd,
      maSgd: snap.maSgd,
      combinedOaSaSgd: snap.combinedOaSaSgd,
      totalCpfSgd: snap.totalCpfSgd,
      annualContributionSgd: round2(annualContribution),
      annualInterestSgd: round2(totalInterest),
    });
  }

  const projectedAt55 = makeSnapshot(oa, sa, ma);

  return {
    beta: true,
    status: 'projected',
    turn55Year,
    assumptions,
    sources: CPF_PROJECTOR_SOURCES,
    disclaimer: CPF_PROJECTOR_DISCLAIMER,
    startingBalances: safeStart,
    projectedAt55,
    yearlyBreakdown,
    gapsAt55: {
      brs: buildGap('BRS', sums.brsSgd, projectedAt55.combinedOaSaSgd, sums.isProjectedTarget),
      frs: buildGap('FRS', sums.frsSgd, projectedAt55.combinedOaSaSgd, sums.isProjectedTarget),
      ers: buildGap('ERS', sums.ersSgd, projectedAt55.combinedOaSaSgd, sums.isProjectedTarget),
    },
    warnings,
  };
}
