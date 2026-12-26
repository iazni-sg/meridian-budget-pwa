import { describe, expect, it } from 'vitest';
import type { AccountItem } from '../../types/finance';
import {
  DEFAULT_CPF_PROJECTION_ASSUMPTIONS,
  ageToCpfBracket,
  buildCpfProjectionInputFromAccounts,
  projectCpfToAge55,
  resolveRetirementSumsForTurn55Year,
  type CpfProjectionInput,
} from '../cpfProjector';

function makeAccount(overrides: Partial<AccountItem>): AccountItem {
  return {
    id: 'acct-1',
    name: 'Synthetic Account',
    institution: 'Synthetic Bank',
    kind: 'CPF_OA',
    balanceSgd: 0,
    updatedAt: '2026-12-25',
    ...overrides,
  };
}

describe('DEFAULT_CPF_PROJECTION_ASSUMPTIONS', () => {
  it('uses documented CPF Board base floors and conservative growth defaults', () => {
    expect(DEFAULT_CPF_PROJECTION_ASSUMPTIONS).toEqual({
      oaInterestRatePct: 2.5,
      saInterestRatePct: 4.0,
      maInterestRatePct: 4.0,
      includeExtraInterest: true,
      retirementSumGrowthPct: 3.5,
      monthlySalaryGrowthPct: 0,
      targetAge: 55,
    });
  });
});

describe('ageToCpfBracket', () => {
  it('maps boundary ages to the correct CPF brackets', () => {
    expect(ageToCpfBracket(25)).toBe('<=35');
    expect(ageToCpfBracket(35)).toBe('<=35');
    expect(ageToCpfBracket(36)).toBe('36-45');
    expect(ageToCpfBracket(45)).toBe('36-45');
    expect(ageToCpfBracket(46)).toBe('46-50');
    expect(ageToCpfBracket(50)).toBe('46-50');
    expect(ageToCpfBracket(51)).toBe('51-55');
    expect(ageToCpfBracket(55)).toBe('51-55');
    expect(ageToCpfBracket(56)).toBe('56-60');
    expect(ageToCpfBracket(60)).toBe('56-60');
    expect(ageToCpfBracket(61)).toBe('61-65');
    expect(ageToCpfBracket(65)).toBe('61-65');
    expect(ageToCpfBracket(66)).toBe('66-70');
    expect(ageToCpfBracket(70)).toBe('66-70');
    expect(ageToCpfBracket(71)).toBe('>70');
  });
});

describe('resolveRetirementSumsForTurn55Year', () => {
  it('returns pinned exact figures for 2025, 2026, and 2027 cohorts', () => {
    const r2025 = resolveRetirementSumsForTurn55Year(2025);
    expect(r2025.brsSgd).toBe(106500);
    expect(r2025.frsSgd).toBe(213000);
    expect(r2025.ersSgd).toBe(440800);
    expect(r2025.isProjectedTarget).toBe(true); // ERS is not pinned for 2025

    const r2026 = resolveRetirementSumsForTurn55Year(2026);
    expect(r2026.brsSgd).toBe(110200);
    expect(r2026.frsSgd).toBe(220400);
    expect(r2026.ersSgd).toBe(440800);
    expect(r2026.isProjectedTarget).toBe(false);

    const r2027 = resolveRetirementSumsForTurn55Year(2027);
    expect(r2027.brsSgd).toBe(114100);
    expect(r2027.frsSgd).toBe(228200);
    expect(r2027.ersSgd).toBe(456400);
    expect(r2027.isProjectedTarget).toBe(false);
  });

  it('escalates cleanly from 2027 baseline for turn-55 years after 2027', () => {
    const r2030 = resolveRetirementSumsForTurn55Year(2030, 3.5);
    const factor = Math.pow(1.035, 3);
    expect(r2030.isProjectedTarget).toBe(true);
    expect(r2030.brsSgd).toBeCloseTo(114100 * factor, 0);
    expect(r2030.frsSgd).toBeCloseTo(228200 * factor, 0);
    expect(r2030.ersSgd).toBeCloseTo(456400 * factor, 0);
  });

  it('clamps pre-2025 years cleanly with isProjectedTarget true and a warning', () => {
    const r2020 = resolveRetirementSumsForTurn55Year(2020, 3.5);
    expect(r2020.brsSgd).toBe(106500);
    expect(r2020.frsSgd).toBe(213000);
    expect(r2020.ersSgd).toBe(440800);
    expect(r2020.isProjectedTarget).toBe(true);
    expect(r2020.warning).toBeTruthy();
  });
});

describe('buildCpfProjectionInputFromAccounts', () => {
  it('extracts only CPF OA/SA/MA balances and excludes liquid cash and SRS', () => {
    const accounts: AccountItem[] = [
      makeAccount({ id: 'a1', name: 'Bank Cash', kind: 'Savings', balanceSgd: 50000 }),
      makeAccount({ id: 'a2', name: 'CPF OA', kind: 'CPF_OA', balanceSgd: 40000 }),
      makeAccount({ id: 'a3', name: 'CPF SA', kind: 'CPF_SA', balanceSgd: 25000 }),
      makeAccount({ id: 'a4', name: 'CPF MA', kind: 'CPF_MA', balanceSgd: 18000 }),
      makeAccount({ id: 'a5', name: 'SRS', kind: 'SRS', balanceSgd: 12000 }),
      makeAccount({ id: 'a6', name: 'Debt', kind: 'Debt', balanceSgd: 5000 }),
    ];

    const input = buildCpfProjectionInputFromAccounts(accounts, {
      currentAge: 34,
      currentYear: 2026,
      grossMonthlyWageSgd: 6500,
    });

    expect(input.oaSgd).toBe(40000);
    expect(input.saSgd).toBe(25000);
    expect(input.maSgd).toBe(18000);
    expect(input.grossMonthlyWageSgd).toBe(6500);
    expect(input.currentAge).toBe(34);
    expect(input.currentYear).toBe(2026);
  });
});

describe('projectCpfToAge55', () => {
  it('projects balances year-by-year with beta metadata, source URLs, and gap checks', () => {
    const input: CpfProjectionInput = Object.freeze({
      currentAge: 34,
      currentYear: 2026,
      oaSgd: 40000,
      saSgd: 25000,
      maSgd: 18000,
      grossMonthlyWageSgd: 6500,
    });

    const result = projectCpfToAge55(input);
    expect(result.beta).toBe(true);
    expect(result.status).toBe('projected');
    expect(result.turn55Year).toBe(2047);
    expect(result.sources.length).toBeGreaterThanOrEqual(4);
    expect(result.sources.every((s) => s.sourceUrl.startsWith('https://www.cpf.gov.sg/'))).toBe(
      true,
    );
    expect(result.disclaimer.toLowerCase()).toContain('cpf');

    // 21 years from age 34 to 55, inclusive of start year 0
    expect(result.yearlyBreakdown).toHaveLength(22);
    expect(result.yearlyBreakdown[0].age).toBe(34);
    expect(result.yearlyBreakdown[result.yearlyBreakdown.length - 1].age).toBe(55);
    expect(result.projectedAt55.oaSgd).toBeGreaterThan(40000);
    expect(result.projectedAt55.saSgd).toBeGreaterThan(25000);
    expect(result.projectedAt55.maSgd).toBeGreaterThan(18000);
    expect(result.projectedAt55.combinedOaSaSgd).toBeCloseTo(
      result.projectedAt55.oaSgd + result.projectedAt55.saSgd,
      2,
    );

    expect(result.gapsAt55.brs.tier).toBe('BRS');
    expect(result.gapsAt55.frs.tier).toBe('FRS');
    expect(result.gapsAt55.ers.tier).toBe('ERS');
    expect(result.gapsAt55.frs.targetSgd).toBeGreaterThan(result.gapsAt55.brs.targetSgd);
    expect(result.gapsAt55.ers.targetSgd).toBeGreaterThan(result.gapsAt55.frs.targetSgd);
  });

  it('credits +1% extra interest (capped at $60k combined, $20k OA) to SA before age 55', () => {
    const base: CpfProjectionInput = {
      currentAge: 54,
      currentYear: 2026,
      oaSgd: 30000,
      saSgd: 25000,
      maSgd: 20000,
      grossMonthlyWageSgd: 0,
      includeContributions: false,
    };

    const withExtra = projectCpfToAge55({
      ...base,
      assumptions: { includeExtraInterest: true },
    });
    const withoutExtra = projectCpfToAge55({
      ...base,
      assumptions: { includeExtraInterest: false },
    });

    // Eligible extra base: min(60000, min(20000, 30000) + 25000 + 20000) = 60000 -> +600 to SA
    expect(withExtra.projectedAt55.oaSgd).toBe(withoutExtra.projectedAt55.oaSgd);
    expect(withExtra.projectedAt55.maSgd).toBe(withoutExtra.projectedAt55.maSgd);
    expect(withExtra.projectedAt55.saSgd - withoutExtra.projectedAt55.saSgd).toBeCloseTo(600, 2);
  });

  it('respects the 2026 OW monthly ceiling ($8,000) when adding contributions', () => {
    const atCap = projectCpfToAge55({
      currentAge: 54,
      currentYear: 2026,
      oaSgd: 10000,
      saSgd: 10000,
      maSgd: 10000,
      grossMonthlyWageSgd: 8000,
      includeContributions: true,
    });
    const aboveCap = projectCpfToAge55({
      currentAge: 54,
      currentYear: 2026,
      oaSgd: 10000,
      saSgd: 10000,
      maSgd: 10000,
      grossMonthlyWageSgd: 15000,
      includeContributions: true,
    });

    expect(aboveCap.projectedAt55).toEqual(atCap.projectedAt55);
  });

  it('stops contributions when includeContributions is false', () => {
    const withContrib = projectCpfToAge55({
      currentAge: 40,
      currentYear: 2026,
      oaSgd: 20000,
      saSgd: 20000,
      maSgd: 15000,
      grossMonthlyWageSgd: 6000,
      includeContributions: true,
    });
    const noContrib = projectCpfToAge55({
      currentAge: 40,
      currentYear: 2026,
      oaSgd: 20000,
      saSgd: 20000,
      maSgd: 15000,
      grossMonthlyWageSgd: 6000,
      includeContributions: false,
    });

    expect(withContrib.projectedAt55.totalCpfSgd).toBeGreaterThan(
      noContrib.projectedAt55.totalCpfSgd,
    );
    expect(noContrib.yearlyBreakdown.every((pt) => pt.annualContributionSgd === 0)).toBe(true);
  });

  it('handles currentAge >= 55 cleanly with already_55_or_older status', () => {
    const result = projectCpfToAge55({
      currentAge: 56,
      currentYear: 2026,
      oaSgd: 80000,
      saSgd: 150000,
      maSgd: 60000,
      grossMonthlyWageSgd: 5000,
    });

    expect(result.status).toBe('already_55_or_older');
    expect(result.yearlyBreakdown).toHaveLength(1);
    expect(result.gapsAt55.frs.met).toBe(true);
    expect(result.warnings.length).toBeGreaterThan(0);
  });

  it('returns invalid_inputs cleanly for bad values', () => {
    const bad = projectCpfToAge55({
      currentAge: -1,
      currentYear: 2026,
      oaSgd: 10000,
      saSgd: 10000,
      maSgd: 10000,
      grossMonthlyWageSgd: 5000,
    });

    expect(bad.status).toBe('invalid_inputs');
    expect(bad.yearlyBreakdown).toEqual([]);
    expect(bad.warnings.length).toBeGreaterThan(0);
  });
});
