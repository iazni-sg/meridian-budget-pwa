export interface SgReferenceMeta {
  effectiveFrom: string;
  verifiedOn: string;
  sourceName: string;
  sourceUrl: string;
  provisional: boolean;
  note?: string;
}

export const SG_CPF_OW_MONTHLY_CEILING_SGD = 8000;
export const SG_SRS_CAP_CITIZEN_PR_SGD = 15300;
export const SG_SRS_CAP_FOREIGNER_SGD = 35700;
export const SG_RSTU_SELF_CAP_SGD = 8000;
export const SG_RSTU_FAMILY_CAP_SGD = 8000;
export const SG_OVERALL_RELIEF_CAP_SGD = 80000;

export type CpfAgeBracket =
  | '<=35'
  | '36-45'
  | '46-50'
  | '51-55'
  | '56-60'
  | '61-65'
  | '66-70'
  | '>70';

export type SgResidencyStatus = 'citizen_pr' | 'foreigner';

export interface CpfBracketRates {
  employerPct: number;
  employeePct: number;
  oaShareOfTotal: number;
  saShareOfTotal: number;
  maShareOfTotal: number;
}

export const SG_CPF_OW_MONTHLY_CEILING_META: SgReferenceMeta = {
  effectiveFrom: '2026-01-01',
  verifiedOn: '2026-12-24',
  sourceName: 'CPF Board — What is the Ordinary Wage (OW) ceiling?',
  sourceUrl: 'https://www.cpf.gov.sg/service/article/what-is-the-ordinary-wage-ow-ceiling',
  provisional: false,
};

export interface CpfContributionBand2026 {
  maxAgeYearsInclusive: number | null;
  employerPct: number;
  employeePct: number;
}

export const CPF_OFFICIAL_CONTRIBUTION_BANDS_2026: ReadonlyArray<CpfContributionBand2026> = [
  { maxAgeYearsInclusive: 55, employerPct: 17, employeePct: 20 },
  { maxAgeYearsInclusive: 60, employerPct: 16, employeePct: 18 },
  { maxAgeYearsInclusive: 65, employerPct: 12.5, employeePct: 12.5 },
  { maxAgeYearsInclusive: 70, employerPct: 9, employeePct: 7.5 },
  { maxAgeYearsInclusive: null, employerPct: 7.5, employeePct: 5 },
];

export const CPF_CONTRIBUTION_RATES_2026_META: SgReferenceMeta = {
  effectiveFrom: '2026-01-01',
  verifiedOn: '2026-12-24',
  sourceName: 'CPF Board — How much CPF contributions to pay',
  sourceUrl: 'https://www.cpf.gov.sg/employer/employer-obligations/how-much-cpf-contributions-to-pay',
  provisional: false,
  note: 'Official 2026 contribution bands for wages above S$750.',
};

export function getCpfContributionRate2026(ageYears: number): CpfContributionBand2026 {
  const age = Number.isNaN(ageYears) ? 0 : ageYears;
  for (const band of CPF_OFFICIAL_CONTRIBUTION_BANDS_2026) {
    if (band.maxAgeYearsInclusive === null || age <= band.maxAgeYearsInclusive) {
      return band;
    }
  }
  return CPF_OFFICIAL_CONTRIBUTION_BANDS_2026[CPF_OFFICIAL_CONTRIBUTION_BANDS_2026.length - 1];
}

export interface CpfBrsFrsTurn55 {
  brsSgd: number;
  frsSgd: number;
}

export const SG_CPF_BRS_FRS_TURN55: Record<number, CpfBrsFrsTurn55> = {
  2025: { brsSgd: 106500, frsSgd: 213000 },
  2026: { brsSgd: 110200, frsSgd: 220400 },
  2027: { brsSgd: 114100, frsSgd: 228200 },
};

export const SG_CPF_BRS_FRS_META: SgReferenceMeta = {
  effectiveFrom: '2025-01-01',
  verifiedOn: '2026-12-24',
  sourceName: 'CPF Board — Basic Retirement Sum (BRS) / Full Retirement Sum (FRS)',
  sourceUrl: 'https://www.cpf.gov.sg/service/article/what-is-the-basic-retirement-sum-brs',
  provisional: false,
  note: 'FRS is twice BRS for the same turn-55 cohort.',
};

export function getCpfBrsFrsTurn55(year: number): CpfBrsFrsTurn55 | undefined {
  return SG_CPF_BRS_FRS_TURN55[year];
}

export const SG_CPF_ERS_BY_YEAR: Record<number, number> = {
  2026: 440800,
  2027: 456400,
};

export const SG_CPF_ERS_META: SgReferenceMeta = {
  effectiveFrom: '2026-01-01',
  verifiedOn: '2026-12-24',
  sourceName: 'CPF Board — Enhanced Retirement Sum (ERS)',
  sourceUrl: 'https://www.cpf.gov.sg/service/article/what-is-the-enhanced-retirement-sum-ers',
  provisional: false,
  note: 'Only current 2026 and 2027 ERS values are pinned; earlier years are intentionally not derived.',
};

export function getCpfEnhancedRetirementSumSgd(year: number): number | undefined {
  return SG_CPF_ERS_BY_YEAR[year];
}

export const SG_SRS_RSTU_CAPS_META: SgReferenceMeta = {
  effectiveFrom: '2026-01-01',
  verifiedOn: '2026-12-24',
  sourceName: 'IRAS — SRS contributions and tax relief',
  sourceUrl: 'https://www.iras.gov.sg/schemes/individual-income-tax/srs-contributions-and-tax-relief',
  provisional: false,
  note: 'RSTU self/family caps are S$8,000 each, subject to the overall S$80,000 relief cap.',
};

export interface SgResidentTaxBracket {
  thresholdSgd: number;
  ratePct: number;
}

export const SG_RESIDENT_TAX_BRACKETS_YA2024: ReadonlyArray<SgResidentTaxBracket> = [
  { thresholdSgd: 0, ratePct: 0 },
  { thresholdSgd: 20000, ratePct: 2 },
  { thresholdSgd: 30000, ratePct: 3.5 },
  { thresholdSgd: 40000, ratePct: 7 },
  { thresholdSgd: 80000, ratePct: 11.5 },
  { thresholdSgd: 120000, ratePct: 15 },
  { thresholdSgd: 160000, ratePct: 18 },
  { thresholdSgd: 200000, ratePct: 19 },
  { thresholdSgd: 240000, ratePct: 19.5 },
  { thresholdSgd: 280000, ratePct: 20 },
  { thresholdSgd: 320000, ratePct: 22 },
  { thresholdSgd: 500000, ratePct: 23 },
  { thresholdSgd: 1000000, ratePct: 24 },
];

export const SG_RESIDENT_TAX_BRACKETS_META: SgReferenceMeta = {
  effectiveFrom: '2024-01-01',
  verifiedOn: '2026-12-24',
  sourceName: 'IRAS — Individual income tax rates (resident, YA2024 onwards)',
  sourceUrl:
    'https://www.iras.gov.sg/taxes/individual-income-tax/basics-of-individual-income-tax/tax-residency-and-tax-rates/individual-income-tax-rates',
  provisional: false,
};

export function getMarginalTaxRatePct(chargeableIncomeSgd: number): number {
  if (Number.isNaN(chargeableIncomeSgd) || chargeableIncomeSgd <= 0) return 0;
  let ratePct = 0;
  for (const bracket of SG_RESIDENT_TAX_BRACKETS_YA2024) {
    if (chargeableIncomeSgd >= bracket.thresholdSgd) ratePct = bracket.ratePct;
  }
  return ratePct;
}

export function computeResidentTaxPayableSgd(chargeableIncomeSgd: number): number {
  if (!Number.isFinite(chargeableIncomeSgd) || chargeableIncomeSgd <= 0) return 0;
  let taxSgd = 0;
  for (let i = 0; i < SG_RESIDENT_TAX_BRACKETS_YA2024.length; i += 1) {
    const bracket = SG_RESIDENT_TAX_BRACKETS_YA2024[i];
    const next = SG_RESIDENT_TAX_BRACKETS_YA2024[i + 1];
    const upperBound = next ? next.thresholdSgd : Number.POSITIVE_INFINITY;
    const taxableSgd = Math.min(chargeableIncomeSgd, upperBound) - bracket.thresholdSgd;
    if (taxableSgd > 0) taxSgd += taxableSgd * (bracket.ratePct / 100);
  }
  return Number(taxSgd.toFixed(2));
}

// Legacy estimator rates carried over verbatim from singaporeWealth. Employer/employee
// percentages for ages 51-65 differ from the official 2026 bands, and the OA/SA/MA
// allocation shares are provisional pending primary-source confirmation.
export const CPF_ESTIMATOR_RATES: Record<CpfAgeBracket, CpfBracketRates> = {
  '<=35': {
    employerPct: 17,
    employeePct: 20,
    oaShareOfTotal: 0.6217,
    saShareOfTotal: 0.1621,
    maShareOfTotal: 0.2162,
  },
  '36-45': {
    employerPct: 17,
    employeePct: 20,
    oaShareOfTotal: 0.5677,
    saShareOfTotal: 0.1891,
    maShareOfTotal: 0.2432,
  },
  '46-50': {
    employerPct: 17,
    employeePct: 20,
    oaShareOfTotal: 0.5136,
    saShareOfTotal: 0.2162,
    maShareOfTotal: 0.2702,
  },
  '51-55': {
    employerPct: 16,
    employeePct: 18,
    oaShareOfTotal: 0.4411,
    saShareOfTotal: 0.25,
    maShareOfTotal: 0.3089,
  },
  '56-60': {
    employerPct: 15.5,
    employeePct: 17,
    oaShareOfTotal: 0.3846,
    saShareOfTotal: 0.2923,
    maShareOfTotal: 0.3231,
  },
  '61-65': {
    employerPct: 12,
    employeePct: 11.5,
    oaShareOfTotal: 0.1489,
    saShareOfTotal: 0.4043,
    maShareOfTotal: 0.4468,
  },
  '66-70': {
    employerPct: 9,
    employeePct: 7.5,
    oaShareOfTotal: 0.0606,
    saShareOfTotal: 0.303,
    maShareOfTotal: 0.6364,
  },
  '>70': {
    employerPct: 7.5,
    employeePct: 5,
    oaShareOfTotal: 0.08,
    saShareOfTotal: 0.08,
    maShareOfTotal: 0.84,
  },
};

export const CPF_ESTIMATOR_RATES_META: SgReferenceMeta = {
  effectiveFrom: '2026-01-01',
  verifiedOn: '2026-12-24',
  sourceName: 'Legacy Meridian estimator (carried over from singaporeWealth)',
  sourceUrl: 'https://www.cpf.gov.sg/service/article/what-are-the-cpf-allocation-rates',
  provisional: true,
  note:
    'Legacy behaviour preserved verbatim: employer/employee percentages for ages 51-65 differ from official 2026 bands (51-55, 56-60, 61-65), and OA/SA/MA allocation shares are provisional pending primary-source confirmation against the CPF Board allocation rates article.',
};
