import { describe, expect, it } from 'vitest';
import * as referenceTables from '../sgReferenceTables';
import type { SgReferenceMeta } from '../sgReferenceTables';
import {
  CPF_ESTIMATOR_RATES,
  CPF_ESTIMATOR_RATES_META,
  CPF_OFFICIAL_CONTRIBUTION_BANDS_2026,
  SG_CPF_BRS_FRS_META,
  SG_CPF_BRS_FRS_TURN55,
  SG_CPF_ERS_BY_YEAR,
  SG_CPF_ERS_META,
  SG_CPF_OW_MONTHLY_CEILING_META,
  SG_CPF_OW_MONTHLY_CEILING_SGD,
  SG_OVERALL_RELIEF_CAP_SGD,
  SG_RESIDENT_TAX_BRACKETS_META,
  SG_RESIDENT_TAX_BRACKETS_YA2024,
  SG_RSTU_FAMILY_CAP_SGD,
  SG_RSTU_SELF_CAP_SGD,
  SG_SRS_CAP_CITIZEN_PR_SGD,
  SG_SRS_CAP_FOREIGNER_SGD,
  SG_SRS_RSTU_CAPS_META,
  computeResidentTaxPayableSgd,
  getCpfBrsFrsTurn55,
  getCpfContributionRate2026,
  getCpfEnhancedRetirementSumSgd,
  getMarginalTaxRatePct,
} from '../sgReferenceTables';
import {
  SG_CPF_OW_MONTHLY_CEILING_SGD as LEGACY_OW_CEILING,
  SG_OVERALL_RELIEF_CAP_SGD as LEGACY_OVERALL_RELIEF_CAP,
  SG_RSTU_FAMILY_CAP_SGD as LEGACY_RSTU_FAMILY_CAP,
  SG_RSTU_SELF_CAP_SGD as LEGACY_RSTU_SELF_CAP,
  SG_SRS_CAP_CITIZEN_PR_SGD as LEGACY_SRS_CAP_CITIZEN_PR,
  SG_SRS_CAP_FOREIGNER_SGD as LEGACY_SRS_CAP_FOREIGNER,
} from '../singaporeWealth';

describe('sgReferenceTables', () => {
  it('pins the verified 2026 OW ceiling at S$8,000 with CPF Board source metadata', () => {
    expect(SG_CPF_OW_MONTHLY_CEILING_SGD).toBe(8000);
    expect(SG_CPF_OW_MONTHLY_CEILING_META.sourceUrl).toBe(
      'https://www.cpf.gov.sg/service/article/what-is-the-ordinary-wage-ow-ceiling',
    );
    expect(SG_CPF_OW_MONTHLY_CEILING_META.sourceName).toContain('CPF Board');
    expect(SG_CPF_OW_MONTHLY_CEILING_META.verifiedOn).toBe('2026-12-24');
    expect(SG_CPF_OW_MONTHLY_CEILING_META.provisional).toBe(false);
  });

  it('pins official 2026 contribution-rate bands at age boundaries 55/56, 60/61, 65/66, 70/71', () => {
    expect(CPF_OFFICIAL_CONTRIBUTION_BANDS_2026).toEqual([
      { maxAgeYearsInclusive: 55, employerPct: 17, employeePct: 20 },
      { maxAgeYearsInclusive: 60, employerPct: 16, employeePct: 18 },
      { maxAgeYearsInclusive: 65, employerPct: 12.5, employeePct: 12.5 },
      { maxAgeYearsInclusive: 70, employerPct: 9, employeePct: 7.5 },
      { maxAgeYearsInclusive: null, employerPct: 7.5, employeePct: 5 },
    ]);
    expect(getCpfContributionRate2026(-1).employerPct).toBe(17);
    expect(getCpfContributionRate2026(55)).toMatchObject({ employerPct: 17, employeePct: 20 });
    expect(getCpfContributionRate2026(56)).toMatchObject({ employerPct: 16, employeePct: 18 });
    expect(getCpfContributionRate2026(60)).toMatchObject({ employerPct: 16, employeePct: 18 });
    expect(getCpfContributionRate2026(61)).toMatchObject({ employerPct: 12.5, employeePct: 12.5 });
    expect(getCpfContributionRate2026(65)).toMatchObject({ employerPct: 12.5, employeePct: 12.5 });
    expect(getCpfContributionRate2026(66)).toMatchObject({ employerPct: 9, employeePct: 7.5 });
    expect(getCpfContributionRate2026(70)).toMatchObject({ employerPct: 9, employeePct: 7.5 });
    expect(getCpfContributionRate2026(71)).toMatchObject({ employerPct: 7.5, employeePct: 5 });
  });

  it('pins BRS/FRS for turn-55 cohorts 2025, 2026, 2027 with FRS = 2 x BRS (2014 undefined)', () => {
    expect(SG_CPF_BRS_FRS_TURN55[2025]).toEqual({ brsSgd: 106500, frsSgd: 213000 });
    expect(SG_CPF_BRS_FRS_TURN55[2026]).toEqual({ brsSgd: 110200, frsSgd: 220400 });
    expect(SG_CPF_BRS_FRS_TURN55[2027]).toEqual({ brsSgd: 114100, frsSgd: 228200 });
    for (const year of [2025, 2026, 2027]) {
      const row = getCpfBrsFrsTurn55(year);
      expect(row?.frsSgd).toBe(2 * (row?.brsSgd ?? 0));
    }
    expect(getCpfBrsFrsTurn55(2014)).toBeUndefined();
    expect(SG_CPF_BRS_FRS_META.provisional).toBe(false);
  });

  it('pins current ERS for 2026 and 2027 only (2025 undefined)', () => {
    expect(SG_CPF_ERS_BY_YEAR).toEqual({ 2026: 440800, 2027: 456400 });
    expect(getCpfEnhancedRetirementSumSgd(2026)).toBe(440800);
    expect(getCpfEnhancedRetirementSumSgd(2027)).toBe(456400);
    expect(getCpfEnhancedRetirementSumSgd(2025)).toBeUndefined();
    expect(SG_CPF_ERS_META.provisional).toBe(false);
  });

  it('pins SRS caps, RSTU caps and the $80,000 overall relief cap with IRAS metadata', () => {
    expect(SG_SRS_CAP_CITIZEN_PR_SGD).toBe(15300);
    expect(SG_SRS_CAP_FOREIGNER_SGD).toBe(35700);
    expect(SG_RSTU_SELF_CAP_SGD).toBe(8000);
    expect(SG_RSTU_FAMILY_CAP_SGD).toBe(8000);
    expect(SG_OVERALL_RELIEF_CAP_SGD).toBe(80000);
    expect(SG_SRS_RSTU_CAPS_META.sourceName).toContain('IRAS');
    expect(SG_SRS_RSTU_CAPS_META.provisional).toBe(false);
  });

  it('pins YA2024-onwards resident tax brackets including the 23% band', () => {
    expect(SG_RESIDENT_TAX_BRACKETS_YA2024).toHaveLength(13);
    expect(SG_RESIDENT_TAX_BRACKETS_YA2024.map((b) => b.ratePct)).toEqual([
      0, 2, 3.5, 7, 11.5, 15, 18, 19, 19.5, 20, 22, 23, 24,
    ]);
    expect(
      SG_RESIDENT_TAX_BRACKETS_YA2024.find((b) => b.ratePct === 23)?.thresholdSgd,
    ).toBe(500000);
    expect(SG_RESIDENT_TAX_BRACKETS_META.sourceName).toContain('IRAS');
    expect(SG_RESIDENT_TAX_BRACKETS_META.provisional).toBe(false);
  });

  it('computes resident tax payable matching the IRAS gross-tax column at band ceilings (20k 0; 30k 200; 40k 550; 80k 3350; 120k 7950; 160k 13950; 200k 21150; 240k 28750; 280k 36550; 320k 44550; 500k 84150; 1m 199150)', () => {
    const ceilings: Array<[number, number]> = [
      [20000, 0],
      [30000, 200],
      [40000, 550],
      [80000, 3350],
      [120000, 7950],
      [160000, 13950],
      [200000, 21150],
      [240000, 28750],
      [280000, 36550],
      [320000, 44550],
      [500000, 84150],
      [1000000, 199150],
    ];
    for (const [income, expected] of ceilings) {
      expect(computeResidentTaxPayableSgd(income)).toBe(expected);
    }
    expect(computeResidentTaxPayableSgd(-5000)).toBe(0);
    expect(computeResidentTaxPayableSgd(Number.NaN)).toBe(0);
    expect(computeResidentTaxPayableSgd(Number.POSITIVE_INFINITY)).toBe(0);
  });

  it('returns marginal rate at bracket boundaries (19999 0; 20000 2; 79999 7; 80000 11.5; 499999 22; 500000 23; 1000000 24; negative/NaN 0)', () => {
    expect(getMarginalTaxRatePct(19999)).toBe(0);
    expect(getMarginalTaxRatePct(20000)).toBe(2);
    expect(getMarginalTaxRatePct(79999)).toBe(7);
    expect(getMarginalTaxRatePct(80000)).toBe(11.5);
    expect(getMarginalTaxRatePct(499999)).toBe(22);
    expect(getMarginalTaxRatePct(500000)).toBe(23);
    expect(getMarginalTaxRatePct(1000000)).toBe(24);
    expect(getMarginalTaxRatePct(-1)).toBe(0);
    expect(getMarginalTaxRatePct(Number.NaN)).toBe(0);
  });

  it('marks every table with source metadata and flags only the legacy estimator table provisional (all _META URLs https *.gov.sg; legacy note mentions 51-65 discrepancy)', () => {
    const metas = Object.entries(referenceTables)
      .filter(([key]) => key.endsWith('_META'))
      .map(([key, value]) => [key, value as unknown as SgReferenceMeta] as [string, SgReferenceMeta]);
    expect(metas.map(([key]) => key).sort()).toEqual(
      [
        'CPF_CONTRIBUTION_RATES_2026_META',
        'CPF_ESTIMATOR_RATES_META',
        'SG_CPF_BRS_FRS_META',
        'SG_CPF_ERS_META',
        'SG_CPF_OW_MONTHLY_CEILING_META',
        'SG_RESIDENT_TAX_BRACKETS_META',
        'SG_SRS_RSTU_CAPS_META',
      ].sort(),
    );
    for (const [key, meta] of metas) {
      const url = new URL(meta.sourceUrl);
      expect(url.protocol).toBe('https:');
      expect(url.hostname.endsWith('.gov.sg')).toBe(true);
      expect(meta.effectiveFrom).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(meta.verifiedOn).toBe('2026-12-24');
      expect(meta.sourceName.length).toBeGreaterThan(0);
      expect(meta.provisional).toBe(key === 'CPF_ESTIMATOR_RATES_META');
    }
    expect(CPF_ESTIMATOR_RATES_META.provisional).toBe(true);
    expect(CPF_ESTIMATOR_RATES_META.note).toContain('51-65');
  });

  it('preserves legacy estimator bracket totals and re-exported constants verbatim (totals 37/37/37/34/32.5/23.5/16.5/12.5; all six aliases equal new module values)', () => {
    const totals = (
      [
        '<=35',
        '36-45',
        '46-50',
        '51-55',
        '56-60',
        '61-65',
        '66-70',
        '>70',
      ] as const
    ).map((bracket) => {
      const rates = CPF_ESTIMATOR_RATES[bracket];
      return rates.employerPct + rates.employeePct;
    });
    expect(totals).toEqual([37, 37, 37, 34, 32.5, 23.5, 16.5, 12.5]);
    expect(LEGACY_OW_CEILING).toBe(SG_CPF_OW_MONTHLY_CEILING_SGD);
    expect(LEGACY_SRS_CAP_CITIZEN_PR).toBe(SG_SRS_CAP_CITIZEN_PR_SGD);
    expect(LEGACY_SRS_CAP_FOREIGNER).toBe(SG_SRS_CAP_FOREIGNER_SGD);
    expect(LEGACY_RSTU_SELF_CAP).toBe(SG_RSTU_SELF_CAP_SGD);
    expect(LEGACY_RSTU_FAMILY_CAP).toBe(SG_RSTU_FAMILY_CAP_SGD);
    expect(LEGACY_OVERALL_RELIEF_CAP).toBe(SG_OVERALL_RELIEF_CAP_SGD);
  });
});
