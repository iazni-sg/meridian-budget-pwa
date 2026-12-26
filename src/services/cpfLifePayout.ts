import type { SgReferenceMeta } from './sgReferenceTables';

/**
 * Pure beta CPF LIFE payout reference model.
 *
 * Only the Standard Plan payout table is published by CPF Board and is pinned
 * verbatim below (2026 turn-55 cohort, male member). Escalating and Basic plans
 * are labelled estimates built from CPF Board's stated plan rules; they are
 * educational illustrations, not official payout quotes or financial advice.
 */

export type CpfLifePlan = 'standard' | 'escalating' | 'basic';

export type CpfLifeConfidence = 'official_table' | 'official_rule_estimate' | 'illustrative_model';

export interface CpfLifeStandardPayoutRow {
  raAt55Sgd: number;
  raAt65Sgd: number;
  monthlyPayoutFrom65Sgd: number;
  monthlyPayoutFrom70Sgd: number;
}

export const CPF_LIFE_STANDARD_PAYOUT_TABLE_2026: ReadonlyArray<CpfLifeStandardPayoutRow> = [
  { raAt55Sgd: 50000, raAt65Sgd: 82400, monthlyPayoutFrom65Sgd: 490, monthlyPayoutFrom70Sgd: 670 },
  {
    raAt55Sgd: 110200,
    raAt65Sgd: 170100,
    monthlyPayoutFrom65Sgd: 950,
    monthlyPayoutFrom70Sgd: 1280,
  },
  {
    raAt55Sgd: 150000,
    raAt65Sgd: 227900,
    monthlyPayoutFrom65Sgd: 1250,
    monthlyPayoutFrom70Sgd: 1670,
  },
  {
    raAt55Sgd: 220400,
    raAt65Sgd: 330100,
    monthlyPayoutFrom65Sgd: 1780,
    monthlyPayoutFrom70Sgd: 2380,
  },
  {
    raAt55Sgd: 300000,
    raAt65Sgd: 445600,
    monthlyPayoutFrom65Sgd: 2380,
    monthlyPayoutFrom70Sgd: 3170,
  },
  {
    raAt55Sgd: 440800,
    raAt65Sgd: 650100,
    monthlyPayoutFrom65Sgd: 3440,
    monthlyPayoutFrom70Sgd: 4580,
  },
];

export const CPF_LIFE_STANDARD_PAYOUT_META: SgReferenceMeta = {
  effectiveFrom: '2026-01-01',
  verifiedOn: '2026-12-26',
  sourceName: 'CPF Board — How much CPF payouts can I get every month?',
  sourceUrl: 'https://www.cpf.gov.sg/service/article/how-much-cpf-payouts-can-i-get-every-month',
  provisional: false,
  note:
    'Official Standard Plan reference table for male members turning 55 in 2026, starting payouts at 65 or 70. ' +
    'CPF states payouts may be adjusted for long-term interest-rate or life-expectancy changes.',
};

export const CPF_LIFE_PLAN_RULES_META: SgReferenceMeta = {
  effectiveFrom: '2026-01-01',
  verifiedOn: '2026-12-26',
  sourceName: 'CPF Board — CPF LIFE plans and payouts',
  sourceUrl: 'https://www.cpf.gov.sg/member/retirement-income/monthly-payouts/cpf-life',
  provisional: false,
  note:
    'Payout eligibility age 65 to 70; up to 7% higher payout for each year deferred; Escalating payouts rise 2% yearly; ' +
    'automatic inclusion requires at least S$60,000 in RA when payouts start.',
};

export const CPF_LIFE_PREMIUMS_META: SgReferenceMeta = {
  effectiveFrom: '2026-01-01',
  verifiedOn: '2026-12-26',
  sourceName: 'CPF Board — CPF LIFE premiums: how does it work?',
  sourceUrl:
    'https://www.cpf.gov.sg/member/infohub/educational-resources/cpf-life-premiums-how-does-it-work',
  provisional: true,
  note:
    'CPF states Basic Plan uses about 10%-20% of RA as annuity premium, pays from remaining RA until age 90, ' +
    'and payouts fall when combined CPF balances drop below S$60,000. No official Basic payout table is published; ' +
    'Meridian uses editable illustrative assumptions.',
};

export interface CpfLifePayoutAssumptions {
  escalatingInitialPayoutPctOfStandard: number;
  escalatingAnnualGrowthPct: number;
  basicInitialPayoutPctOfStandard: number;
  basicPost90PayoutPctOfInitial: number;
  basicDropAge: number;
  projectionEndAge: number;
}

export const DEFAULT_CPF_LIFE_ASSUMPTIONS: CpfLifePayoutAssumptions = {
  escalatingInitialPayoutPctOfStandard: 80,
  escalatingAnnualGrowthPct: 2,
  basicInitialPayoutPctOfStandard: 90,
  basicPost90PayoutPctOfInitial: 95,
  basicDropAge: 90,
  projectionEndAge: 100,
};

export interface CpfLifePayoutInput {
  raAt55Sgd: number;
  payoutStartAge?: number;
  plan?: CpfLifePlan;
  assumptions?: Partial<CpfLifePayoutAssumptions>;
}

export interface CpfLifeStandardLookup {
  raAt55Sgd: number;
  monthlyPayoutFrom65Sgd: number;
  monthlyPayoutFrom70Sgd: number;
  monthlyPayoutSgd: number;
  interpolatedDeferral: boolean;
  clampedLow: boolean;
  clampedHigh: boolean;
}

export interface CpfLifeYearlyPayout {
  age: number;
  monthlyPayoutSgd: number;
  annualPayoutSgd: number;
}

export interface CpfLifePlanProjection {
  plan: CpfLifePlan;
  label: string;
  confidence: CpfLifeConfidence;
  monthlyPayoutAtStartSgd: number;
  annualPayoutAtStartSgd: number;
  payoutStartAge: number;
  yearly: CpfLifeYearlyPayout[];
  notes: string[];
}

export interface CpfLifePayoutResult {
  beta: true;
  status: 'ok' | 'invalid_inputs';
  raAt55Sgd: number;
  payoutStartAge: number;
  selectedPlan: CpfLifePlan;
  assumptions: CpfLifePayoutAssumptions;
  sources: ReadonlyArray<SgReferenceMeta>;
  disclaimer: string;
  standardMonthlyPayoutAtStartSgd: number | null;
  projections: Record<CpfLifePlan, CpfLifePlanProjection>;
  warnings: string[];
}

const CPF_LIFE_DISCLAIMER =
  'Beta educational illustration only — not financial advice. CPF LIFE payouts depend on your ' +
  'cohort, sex, plan and CPF Board assumptions; verify your actual figures with CPF Board at ' +
  'cpf.gov.sg/payout.';

const CPF_LIFE_SOURCES: ReadonlyArray<SgReferenceMeta> = [
  CPF_LIFE_STANDARD_PAYOUT_META,
  CPF_LIFE_PLAN_RULES_META,
  CPF_LIFE_PREMIUMS_META,
];

const CPF_LIFE_AUTO_INCLUSION_RA_SGD = 60000;
const MIN_PAYOUT_START_AGE = 65;
const MAX_PAYOUT_START_AGE = 70;

function round2(value: number): number {
  const rounded = Number(value.toFixed(2));
  return rounded === 0 ? 0 : rounded;
}

function isFiniteNonNegative(value: number): boolean {
  return Number.isFinite(value) && value >= 0;
}

function interpolate(start: number, end: number, fraction: number): number {
  return start + (end - start) * fraction;
}

function buildPlanProjection(
  plan: CpfLifePlan,
  label: string,
  confidence: CpfLifeConfidence,
  monthlyPayoutAtStartSgd: number,
  payoutStartAge: number,
  projectionEndAge: number,
  payoutAtAge: (age: number) => number,
  notes: string[],
): CpfLifePlanProjection {
  const yearly: CpfLifeYearlyPayout[] = [];
  if (Number.isFinite(payoutStartAge) && Number.isFinite(projectionEndAge)) {
    for (let age = payoutStartAge; age <= projectionEndAge + 1e-9; age += 1) {
      const roundedAge = round2(age);
      const monthly = round2(payoutAtAge(age));
      yearly.push({
        age: roundedAge,
        monthlyPayoutSgd: monthly,
        annualPayoutSgd: round2(monthly * 12),
      });
    }
  }
  return {
    plan,
    label,
    confidence,
    monthlyPayoutAtStartSgd: round2(monthlyPayoutAtStartSgd),
    annualPayoutAtStartSgd: round2(monthlyPayoutAtStartSgd * 12),
    payoutStartAge,
    yearly,
    notes,
  };
}

function emptyProjection(
  plan: CpfLifePlan,
  label: string,
  confidence: CpfLifeConfidence,
  payoutStartAge: number,
): CpfLifePlanProjection {
  return {
    plan,
    label,
    confidence,
    monthlyPayoutAtStartSgd: 0,
    annualPayoutAtStartSgd: 0,
    payoutStartAge,
    yearly: [],
    notes: [],
  };
}

export function lookupCpfLifeStandardPayout(
  raAt55Sgd: number,
  payoutStartAge: number,
): CpfLifeStandardLookup | null {
  if (
    !Number.isFinite(raAt55Sgd) ||
    raAt55Sgd < 0 ||
    !Number.isFinite(payoutStartAge) ||
    payoutStartAge < MIN_PAYOUT_START_AGE ||
    payoutStartAge > MAX_PAYOUT_START_AGE
  ) {
    return null;
  }

  const rows = CPF_LIFE_STANDARD_PAYOUT_TABLE_2026;
  const first = rows[0];
  const last = rows[rows.length - 1];
  let from65: number;
  let from70: number;
  let clampedLow = false;
  let clampedHigh = false;

  if (raAt55Sgd <= first.raAt55Sgd) {
    if (Math.abs(raAt55Sgd - first.raAt55Sgd) < 1e-9) {
      from65 = first.monthlyPayoutFrom65Sgd;
      from70 = first.monthlyPayoutFrom70Sgd;
    } else {
      const fraction = raAt55Sgd / first.raAt55Sgd;
      from65 = first.monthlyPayoutFrom65Sgd * fraction;
      from70 = first.monthlyPayoutFrom70Sgd * fraction;
      clampedLow = true;
    }
  } else if (raAt55Sgd >= last.raAt55Sgd) {
    from65 = last.monthlyPayoutFrom65Sgd;
    from70 = last.monthlyPayoutFrom70Sgd;
    clampedHigh = raAt55Sgd > last.raAt55Sgd;
  } else {
    let lower = rows[0];
    let upper = rows[rows.length - 1];
    for (let i = 0; i < rows.length - 1; i += 1) {
      if (raAt55Sgd >= rows[i].raAt55Sgd && raAt55Sgd <= rows[i + 1].raAt55Sgd) {
        lower = rows[i];
        upper = rows[i + 1];
        break;
      }
    }
    const span = upper.raAt55Sgd - lower.raAt55Sgd;
    const fraction = span > 0 ? (raAt55Sgd - lower.raAt55Sgd) / span : 0;
    from65 = interpolate(lower.monthlyPayoutFrom65Sgd, upper.monthlyPayoutFrom65Sgd, fraction);
    from70 = interpolate(lower.monthlyPayoutFrom70Sgd, upper.monthlyPayoutFrom70Sgd, fraction);
  }

  const deferralFraction = (payoutStartAge - MIN_PAYOUT_START_AGE) / 5;
  const monthly = interpolate(from65, from70, deferralFraction);
  const interpolatedDeferral = payoutStartAge > MIN_PAYOUT_START_AGE && payoutStartAge < MAX_PAYOUT_START_AGE;

  return {
    raAt55Sgd: round2(raAt55Sgd),
    monthlyPayoutFrom65Sgd: round2(from65),
    monthlyPayoutFrom70Sgd: round2(from70),
    monthlyPayoutSgd: round2(monthly),
    interpolatedDeferral,
    clampedLow,
    clampedHigh,
  };
}

export function computeCpfLifePayouts(input: CpfLifePayoutInput): CpfLifePayoutResult {
  const assumptions: CpfLifePayoutAssumptions = {
    escalatingInitialPayoutPctOfStandard:
      input.assumptions?.escalatingInitialPayoutPctOfStandard ??
      DEFAULT_CPF_LIFE_ASSUMPTIONS.escalatingInitialPayoutPctOfStandard,
    escalatingAnnualGrowthPct:
      input.assumptions?.escalatingAnnualGrowthPct ??
      DEFAULT_CPF_LIFE_ASSUMPTIONS.escalatingAnnualGrowthPct,
    basicInitialPayoutPctOfStandard:
      input.assumptions?.basicInitialPayoutPctOfStandard ??
      DEFAULT_CPF_LIFE_ASSUMPTIONS.basicInitialPayoutPctOfStandard,
    basicPost90PayoutPctOfInitial:
      input.assumptions?.basicPost90PayoutPctOfInitial ??
      DEFAULT_CPF_LIFE_ASSUMPTIONS.basicPost90PayoutPctOfInitial,
    basicDropAge: input.assumptions?.basicDropAge ?? DEFAULT_CPF_LIFE_ASSUMPTIONS.basicDropAge,
    projectionEndAge:
      input.assumptions?.projectionEndAge ?? DEFAULT_CPF_LIFE_ASSUMPTIONS.projectionEndAge,
  };

  const selectedPlan: CpfLifePlan =
    input.plan === 'escalating' || input.plan === 'basic' || input.plan === 'standard'
      ? input.plan
      : 'standard';
  const payoutStartAge =
    input.payoutStartAge === undefined ? MIN_PAYOUT_START_AGE : input.payoutStartAge;

  const warnings: string[] = [];
  if (!isFiniteNonNegative(input.raAt55Sgd)) {
    warnings.push('RA savings at age 55 must be a finite non-negative number.');
  }
  if (
    !Number.isFinite(payoutStartAge) ||
    payoutStartAge < MIN_PAYOUT_START_AGE ||
    payoutStartAge > MAX_PAYOUT_START_AGE
  ) {
    warnings.push('Payout start age must be a finite number between 65 and 70.');
  }
  if (!Number.isFinite(assumptions.projectionEndAge)) {
    warnings.push('Projection end age must be a finite number.');
  }
  if (
    !Number.isFinite(assumptions.escalatingInitialPayoutPctOfStandard) ||
    assumptions.escalatingInitialPayoutPctOfStandard < 0 ||
    !Number.isFinite(assumptions.escalatingAnnualGrowthPct) ||
    assumptions.escalatingAnnualGrowthPct <= -100 ||
    !Number.isFinite(assumptions.basicInitialPayoutPctOfStandard) ||
    assumptions.basicInitialPayoutPctOfStandard < 0 ||
    !Number.isFinite(assumptions.basicPost90PayoutPctOfInitial) ||
    assumptions.basicPost90PayoutPctOfInitial < 0 ||
    !Number.isFinite(assumptions.basicDropAge)
  ) {
    warnings.push('CPF LIFE plan assumptions must be finite valid percentages and ages.');
  }

  if (warnings.length === 0 && payoutStartAge > assumptions.projectionEndAge) {
    warnings.push('Projection end age must be at or above the payout start age.');
  }

  const lookup =
    warnings.length === 0 ? lookupCpfLifeStandardPayout(input.raAt55Sgd, payoutStartAge) : null;

  if (warnings.length > 0 || lookup === null) {
    if (lookup === null && warnings.length === 0) {
      warnings.push('Unable to resolve CPF LIFE payout for the supplied inputs.');
    }
    return {
      beta: true,
      status: 'invalid_inputs',
      raAt55Sgd: Number.isFinite(input.raAt55Sgd) ? round2(input.raAt55Sgd) : 0,
      payoutStartAge: Number.isFinite(payoutStartAge) ? payoutStartAge : 0,
      selectedPlan,
      assumptions,
      sources: CPF_LIFE_SOURCES,
      disclaimer: CPF_LIFE_DISCLAIMER,
      standardMonthlyPayoutAtStartSgd: null,
      projections: {
        standard: emptyProjection('standard', 'Standard Plan', 'official_table', payoutStartAge),
        escalating: emptyProjection(
          'escalating',
          'Escalating Plan',
          'official_rule_estimate',
          payoutStartAge,
        ),
        basic: emptyProjection('basic', 'Basic Plan', 'illustrative_model', payoutStartAge),
      },
      warnings,
    };
  }

  if (lookup.clampedLow) {
    warnings.push(
      'RA savings are below CPF Board’s lowest published table row (S$50,000); payout is scaled from zero and is an estimate.',
    );
  }
  if (lookup.clampedHigh) {
    warnings.push(
      'RA savings exceed the top published 2026 ERS reference row (S$440,800); payout is clamped to that row — use CPF Board’s payout estimator.',
    );
  }
  if (input.raAt55Sgd < CPF_LIFE_AUTO_INCLUSION_RA_SGD) {
    warnings.push(
      'CPF LIFE auto-inclusion requires at least S$60,000 in your Retirement Account when payouts start; below that, RA payouts may be depleted.',
    );
  }
  if (lookup.interpolatedDeferral) {
    warnings.push(
      'Payout start ages between 65 and 70 are linearly interpolated between CPF Board’s published age-65 and age-70 estimates.',
    );
  }
  warnings.push(
    'Escalating and Basic projections are estimates: CPF Board publishes a Standard Plan payout table only. Escalating uses CPF’s stated ~20% lower start and 2% annual growth; Basic uses editable illustrative assumptions — verify with CPF Board’s payout estimator.',
  );

  const standardStart = lookup.monthlyPayoutSgd;
  const escalatingStart = round2(
    standardStart * (assumptions.escalatingInitialPayoutPctOfStandard / 100),
  );
  const basicStart = round2(standardStart * (assumptions.basicInitialPayoutPctOfStandard / 100));

  const standard = buildPlanProjection(
    'standard',
    'Standard Plan',
    'official_table',
    standardStart,
    payoutStartAge,
    assumptions.projectionEndAge,
    () => standardStart,
    ['Level payout for life from CPF Board’s published Standard Plan reference table.'],
  );

  const escalating = buildPlanProjection(
    'escalating',
    'Escalating Plan',
    'official_rule_estimate',
    escalatingStart,
    payoutStartAge,
    assumptions.projectionEndAge,
    (age) =>
      escalatingStart *
      Math.pow(1 + assumptions.escalatingAnnualGrowthPct / 100, Math.max(0, age - payoutStartAge)),
    [
      'Estimate: initial payout is about 20% below Standard (CPF Board), rising 2% each year for life. CPF does not publish an Escalating payout table.',
    ],
  );

  const basic = buildPlanProjection(
    'basic',
    'Basic Plan',
    'illustrative_model',
    basicStart,
    payoutStartAge,
    assumptions.projectionEndAge,
    (age) =>
      age >= assumptions.basicDropAge
        ? basicStart * (assumptions.basicPost90PayoutPctOfInitial / 100)
        : basicStart,
    [
      'Illustrative model, not published by CPF: starts at an assumed share of Standard and steps down after age 90. CPF states about 10%-20% of RA is premium and payouts fall when combined CPF balances drop below S$60,000.',
    ],
  );

  return {
    beta: true,
    status: 'ok',
    raAt55Sgd: round2(input.raAt55Sgd),
    payoutStartAge,
    selectedPlan,
    assumptions,
    sources: CPF_LIFE_SOURCES,
    disclaimer: CPF_LIFE_DISCLAIMER,
    standardMonthlyPayoutAtStartSgd: standardStart,
    projections: { standard, escalating, basic },
    warnings,
  };
}
