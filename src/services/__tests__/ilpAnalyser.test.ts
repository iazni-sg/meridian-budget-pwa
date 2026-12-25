import { describe, expect, it } from 'vitest';
import type { InsurancePolicy } from '../insurancePolicies';
import {
  DEFAULT_DIY_BENCHMARK_FEE_PCT,
  DEFAULT_ILP_GROSS_RETURN_SCENARIOS,
  DEFAULT_NEEDS_GAP_TARGETS,
  analyseIlpFeeDrag,
  computeInsuranceNeedsGap,
  type IlpAnalysisInput,
} from '../ilpAnalyser';

function makePolicy(overrides: Partial<InsurancePolicy>): InsurancePolicy {
  return {
    id: 'pol-1',
    insurer: 'Synthetic Insurer',
    policyName: 'Sample Policy',
    policyType: 'Term Life',
    status: 'Active',
    premiumAmountSgd: 100,
    premiumFrequency: 'Monthly',
    nextRenewalDate: '2027-06-01',
    sumAssuredSgd: 500000,
    isIlp: false,
    ...overrides,
  };
}

describe('ILP defaults', () => {
  it('uses documented gross return scenarios and DIY benchmark fee', () => {
    expect(DEFAULT_ILP_GROSS_RETURN_SCENARIOS).toEqual({
      lowPct: 4.5,
      midPct: 6.5,
      highPct: 8.5,
    });
    expect(DEFAULT_DIY_BENCHMARK_FEE_PCT).toBe(0.25);
    expect(DEFAULT_NEEDS_GAP_TARGETS).toEqual({
      lifeIncomeMultiple: 10,
      ciIncomeMultiple: 5,
      accidentIncomeMultiple: 3,
      maxRecommendedPremiumPctOfIncome: 15,
    });
  });
});

describe('analyseIlpFeeDrag', () => {
  const baseInput: IlpAnalysisInput = Object.freeze({
    policyLabel: 'Sample ILP Plan',
    monthlyPremiumSgd: 500,
    monthsPaid: 24,
    currentAccountValueSgd: 10500,
    projectionYears: 15,
    annualPolicyFeePct: 1.5,
    annualFundOcfPct: 1.4,
    annualAdminFeeSgd: 60,
    allocationRatePct: 100,
    exitChargeSchedulePctByYear: Object.freeze([100, 100, 80, 60, 40, 20, 0]),
  });

  it('always marks output educationalOnly with disclaimer and orders high > mid > low', () => {
    const result = analyseIlpFeeDrag(baseInput);
    expect(result.educationalOnly).toBe(true);
    expect(result.status).toBe('ok');
    expect(result.disclaimer.toLowerCase()).toContain('not financial advice');
    expect(result.exitChargeWindowEndYear).toBe(6);
    expect(result.scenarios.low.points).toHaveLength(15);
    expect(result.scenarios.mid.points).toHaveLength(15);
    expect(result.scenarios.high.points).toHaveLength(15);

    const lowFinal = result.scenarios.low.finalSurrenderValueSgd;
    const midFinal = result.scenarios.mid.finalSurrenderValueSgd;
    const highFinal = result.scenarios.high.finalSurrenderValueSgd;
    expect(highFinal).toBeGreaterThan(midFinal);
    expect(midFinal).toBeGreaterThan(lowFinal);
  });

  it('shows higher ILP fees produce lower surrender value and larger DIY advantage', () => {
    const lowFee = analyseIlpFeeDrag({
      ...baseInput,
      annualPolicyFeePct: 0.5,
      annualFundOcfPct: 0.5,
    });
    const highFee = analyseIlpFeeDrag({
      ...baseInput,
      annualPolicyFeePct: 2.0,
      annualFundOcfPct: 1.8,
    });

    expect(highFee.scenarios.mid.finalSurrenderValueSgd).toBeLessThan(
      lowFee.scenarios.mid.finalSurrenderValueSgd,
    );
    expect(highFee.scenarios.mid.finalDiyAdvantageSgd).toBeGreaterThan(
      lowFee.scenarios.mid.finalDiyAdvantageSgd,
    );
    expect(highFee.scenarios.mid.finalCumulativeFeeDragSgd).toBeGreaterThan(
      lowFee.scenarios.mid.finalCumulativeFeeDragSgd,
    );
  });

  it('respects diyStartMode current_surrender_value vs current_account_value', () => {
    const fromSurrender = analyseIlpFeeDrag({
      ...baseInput,
      diyStartMode: 'current_surrender_value',
    });
    const fromAccount = analyseIlpFeeDrag({
      ...baseInput,
      diyStartMode: 'current_account_value',
    });

    expect(fromAccount.scenarios.mid.finalDiyPortfolioValueSgd).toBeGreaterThan(
      fromSurrender.scenarios.mid.finalDiyPortfolioValueSgd,
    );
  });

  it('redacts 7+ digit policy numbers and neutralizes formula prefixes in policyLabel', () => {
    const result = analyseIlpFeeDrag({
      ...baseInput,
      policyLabel: '=WealthPlan G123456789',
    });
    expect(result.sanitizedPolicyLabel).not.toContain('123456789');
    expect(result.sanitizedPolicyLabel).toContain('[redacted]');
    expect(result.sanitizedPolicyLabel.startsWith("'")).toBe(true);
  });

  it('returns invalid_inputs cleanly for bad values', () => {
    const bad = analyseIlpFeeDrag({
      ...baseInput,
      projectionYears: 0,
      monthlyPremiumSgd: -10,
    });
    expect(bad.status).toBe('invalid_inputs');
    expect(bad.educationalOnly).toBe(true);
    expect(bad.warnings.length).toBeGreaterThan(0);
    expect(bad.scenarios.mid.points).toEqual([]);
  });

  it('applies optional DIY term insurance deduction and reports exitChargeWindowEndYear 0 when empty', () => {
    const noTerm = analyseIlpFeeDrag({
      ...baseInput,
      exitChargeSchedulePctByYear: [],
      diyTermInsuranceMonthlySgd: 0,
    });
    const withTerm = analyseIlpFeeDrag({
      ...baseInput,
      exitChargeSchedulePctByYear: [],
      diyTermInsuranceMonthlySgd: 100,
    });

    expect(noTerm.exitChargeWindowEndYear).toBe(0);
    expect(withTerm.scenarios.mid.finalDiyPortfolioValueSgd).toBeLessThan(
      noTerm.scenarios.mid.finalDiyPortfolioValueSgd,
    );
  });
});

describe('computeInsuranceNeedsGap', () => {
  it('computes coverage multiples, excludes lapsed policies, includes paid-up, and adds debt to life target', () => {
    const policies: InsurancePolicy[] = [
      makePolicy({
        id: 'p1',
        policyType: 'Term Life',
        status: 'Active',
        sumAssuredSgd: 500000,
        premiumAmountSgd: 1200,
        premiumFrequency: 'Annual',
      }),
      makePolicy({
        id: 'p2',
        policyType: 'Whole Life',
        status: 'Paid-Up',
        sumAssuredSgd: 100000,
        premiumAmountSgd: 0,
        premiumFrequency: 'Annual',
      }),
      makePolicy({
        id: 'p3',
        policyType: 'Critical Illness',
        status: 'Lapsed',
        sumAssuredSgd: 300000,
        premiumAmountSgd: 2000,
        premiumFrequency: 'Annual',
      }),
      makePolicy({
        id: 'p4',
        policyType: 'Hospitalisation / Shield',
        status: 'Active',
        sumAssuredSgd: 0,
        premiumAmountSgd: 800,
        premiumFrequency: 'Annual',
      }),
    ];

    const result = computeInsuranceNeedsGap({
      policies,
      annualIncomeSgd: 100000,
      outstandingDebtSgd: 200000,
      asOfDate: '2026-12-25',
    });

    expect(result.educationalOnly).toBe(true);
    expect(result.hasHospitalisationShield).toBe(true);
    expect(result.life.inForceSgd).toBe(600000); // Active Term + Paid-Up Whole Life
    expect(result.life.targetSgd).toBe(1200000); // 10x 100k + 200k debt
    expect(result.life.gapSgd).toBe(600000);
    expect(result.life.multipleOfIncome).toBe(6);

    expect(result.criticalIllness.inForceSgd).toBe(0); // Lapsed excluded
    expect(result.criticalIllness.targetSgd).toBe(500000);
    expect(result.criticalIllness.gapSgd).toBe(500000);

    expect(result.accident.inForceSgd).toBe(0);
    expect(result.accident.targetSgd).toBe(300000);

    expect(result.annualPremiumSgd).toBe(2000); // Active only
    expect(result.annualPremiumToIncomePct).toBe(2);
    expect(result.flags.some((f) => f.toLowerCase().includes('critical illness'))).toBe(true);
    expect(result.flags.some((f) => f.toLowerCase().includes('hospitalisation'))).toBe(false);
  });

  it('flags missing hospitalisation shield and elevated premium-to-income ratio', () => {
    const policies: InsurancePolicy[] = [
      makePolicy({
        id: 'p1',
        policyType: 'ILP',
        status: 'Active',
        sumAssuredSgd: 100000,
        premiumAmountSgd: 1500,
        premiumFrequency: 'Monthly', // 18,000/yr = 18% of 100k
        isIlp: true,
      }),
    ];

    const result = computeInsuranceNeedsGap({
      policies,
      annualIncomeSgd: 100000,
      asOfDate: '2026-12-25',
    });

    expect(result.hasHospitalisationShield).toBe(false);
    expect(result.annualPremiumToIncomePct).toBe(18);
    expect(result.flags.some((f) => f.toLowerCase().includes('hospitalisation'))).toBe(true);
    expect(result.flags.some((f) => f.toLowerCase().includes('premium'))).toBe(true);
  });

  it('handles zero annual income cleanly without NaN or Infinity', () => {
    const result = computeInsuranceNeedsGap({
      policies: [],
      annualIncomeSgd: 0,
      asOfDate: '2026-12-25',
    });

    expect(result.life.multipleOfIncome).toBe(0);
    expect(result.annualPremiumToIncomePct).toBe(0);
    expect(Number.isNaN(result.life.coveragePct)).toBe(false);
    expect(result.flags.length).toBeGreaterThan(0);
  });
});
