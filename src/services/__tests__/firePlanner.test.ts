import { describe, expect, it } from 'vitest';
import type { MonthlySummary, NetWorthSummary } from '../../types/finance';
import {
  DEFAULT_FIRE_ASSUMPTIONS,
  buildFireInputFromAggregates,
  computeFireNumber,
  computeFirePlan,
  computeRealReturnPct,
  projectNetWorthAtYears,
  solveForTargetRetirementAge,
  type FirePlannerInput,
} from '../firePlanner';

function makeMonthlySummary(overrides: Partial<MonthlySummary> = {}): MonthlySummary {
  return {
    yearMonth: '2026-12',
    totalIncomeSgd: 8000,
    totalExpensesSgd: 4000,
    totalSavingsSgd: 2500,
    netCashflowSgd: 1500,
    savingsRatePct: 31.25,
    buckets: [],
    categories: [],
    ...overrides,
  };
}

function makeNetWorthSummary(overrides: Partial<NetWorthSummary> = {}): NetWorthSummary {
  return {
    cashAndSavingsSgd: 50000,
    investmentsSgd: 100000,
    liabilitiesSgd: 10000,
    retirementSgd: 120000,
    liquidNetWorthSgd: 140000,
    netWorthSgd: 260000,
    ...overrides,
  };
}

describe('DEFAULT_FIRE_ASSUMPTIONS', () => {
  it('uses documented default assumptions', () => {
    expect(DEFAULT_FIRE_ASSUMPTIONS).toEqual({
      withdrawalRatePct: 4,
      expectedNominalReturnPct: 6.5,
      inflationRatePct: 2.5,
      maxHorizonYears: 100,
    });
  });
});

describe('computeRealReturnPct', () => {
  it('computes exact Fisher equation real return', () => {
    const result = computeRealReturnPct(6.5, 2.5);
    expect(result).not.toBeNull();
    expect(result!).toBeCloseTo(((1.065 / 1.025) - 1) * 100, 10);
  });

  it('returns nominal return when inflation is 0%', () => {
    expect(computeRealReturnPct(5, 0)).toBeCloseTo(5, 10);
  });

  it('returns negative real return when inflation exceeds nominal return', () => {
    const result = computeRealReturnPct(2, 4);
    expect(result).not.toBeNull();
    expect(result!).toBeCloseTo(((1.02 / 1.04) - 1) * 100, 10);
    expect(result!).toBeLessThan(0);
  });

  it('returns null for invalid bounds or non-finite values', () => {
    expect(computeRealReturnPct(6, -100)).toBeNull();
    expect(computeRealReturnPct(6, -120)).toBeNull();
    expect(computeRealReturnPct(-100, 2)).toBeNull();
    expect(computeRealReturnPct(-150, 2)).toBeNull();
    expect(computeRealReturnPct(Number.NaN, 2)).toBeNull();
    expect(computeRealReturnPct(6, Number.POSITIVE_INFINITY)).toBeNull();
  });
});

describe('computeFireNumber', () => {
  it('computes FIRE target from annual expenses and safe withdrawal rate', () => {
    expect(computeFireNumber(48000, 4)).toBe(1200000);
    expect(computeFireNumber(48000, 3.5)).toBe(1371428.57);
  });

  it('returns 0 when annual expenses are 0', () => {
    expect(computeFireNumber(0, 4)).toBe(0);
  });

  it('returns null for invalid expenses, withdrawal rate, or non-finite inputs', () => {
    expect(computeFireNumber(-1000, 4)).toBeNull();
    expect(computeFireNumber(48000, 0)).toBeNull();
    expect(computeFireNumber(48000, -3)).toBeNull();
    expect(computeFireNumber(48000, 101)).toBeNull();
    expect(computeFireNumber(Number.NaN, 4)).toBeNull();
    expect(computeFireNumber(48000, Number.POSITIVE_INFINITY)).toBeNull();
  });
});

describe('projectNetWorthAtYears', () => {
  it('projects linearly at 0% real return', () => {
    expect(projectNetWorthAtYears(100000, 2000, 0, 10)).toBeCloseTo(340000, 6);
  });

  it('matches monthly compounding for positive real return', () => {
    const P = 120000;
    const C = 3500;
    const realPct = 4;
    const years = 12;
    const n = years * 12;
    const rm = Math.pow(1 + realPct / 100, 1 / 12) - 1;
    const expected = P * Math.pow(1 + rm, n) + C * ((Math.pow(1 + rm, n) - 1) / rm);
    expect(projectNetWorthAtYears(P, C, realPct, years)).toBeCloseTo(expected, 4);
  });

  it('returns starting net worth when years is 0', () => {
    expect(projectNetWorthAtYears(85000, 3000, 5, 0)).toBe(85000);
  });

  it('handles negative starting net worth (debt) crossing above zero', () => {
    const projected = projectNetWorthAtYears(-40000, 2500, 3, 5);
    expect(projected).toBeGreaterThan(100000);
  });
});

describe('computeFirePlan — individual cases & edge cases', () => {
  it('computes standard individual FIRE plan with round-trip verification and trajectory', () => {
    const input: FirePlannerInput = {
      mode: 'individual',
      currentAge: 32,
      investableNetWorthSgd: 120000,
      monthlyIncomeSgd: 7500,
      monthlyExpensesSgd: 4000,
    };

    const plan = computeFirePlan(input);
    expect(plan.mode).toBe('individual');
    expect(plan.status).toBe('reachable');
    expect(plan.fireNumberSgd).toBe(1200000);
    expect(plan.monthlySavingsSgd).toBe(3500);
    expect(plan.savingsRatePct).toBeCloseTo((3500 / 7500) * 100, 2);
    expect(plan.realReturnPct).toBe(3.9);
    expect(plan.remainingGapSgd).toBe(1080000);
    expect(plan.fiProgressPct).toBe(10);
    expect(plan.yearsToFi).not.toBeNull();
    expect(plan.yearsToFi!).toBeGreaterThan(0);
    expect(plan.projectedFiAge).toBeCloseTo(32 + plan.yearsToFi!, 2);
    expect(plan.partnerAge).toBeNull();
    expect(plan.projectedPartnerFiAge).toBeNull();

    const exactRealPct = computeRealReturnPct(6.5, 2.5)!;
    const roundTripNetWorth = projectNetWorthAtYears(120000, 3500, exactRealPct, plan.yearsToFi!);
    expect(Math.abs(roundTripNetWorth - 1200000)).toBeLessThan(500);

    expect(plan.trajectory.length).toBeGreaterThan(2);
    expect(plan.trajectory[0].year).toBe(0);
    expect(plan.trajectory[0].age).toBe(32);
    expect(plan.trajectory[0].partnerAge).toBeNull();
    for (let i = 1; i < plan.trajectory.length; i += 1) {
      expect(plan.trajectory[i].netWorthSgd).toBeGreaterThan(plan.trajectory[i - 1].netWorthSgd);
    }
    expect(plan.trajectory[plan.trajectory.length - 1].netWorthSgd).toBeGreaterThanOrEqual(
      1200000,
    );
  });

  it('handles already FI state immediately', () => {
    const plan = computeFirePlan({
      mode: 'individual',
      currentAge: 40,
      investableNetWorthSgd: 1300000,
      monthlyIncomeSgd: 8000,
      monthlyExpensesSgd: 4000,
    });

    expect(plan.status).toBe('already_fi');
    expect(plan.yearsToFi).toBe(0);
    expect(plan.remainingGapSgd).toBe(0);
    expect(plan.fiProgressPct).toBeGreaterThanOrEqual(100);
    expect(plan.projectedFiAge).toBe(40);
    expect(plan.trajectory).toHaveLength(1);
    expect(plan.trajectory[0].year).toBe(0);
  });

  it('handles zero expenses for non-negative and negative net worth', () => {
    const positivePlan = computeFirePlan({
      mode: 'individual',
      currentAge: 28,
      investableNetWorthSgd: 0,
      monthlyIncomeSgd: 5000,
      monthlyExpensesSgd: 0,
    });
    expect(positivePlan.status).toBe('already_fi');
    expect(positivePlan.fiProgressPct).toBe(100);
    expect(positivePlan.yearsToFi).toBe(0);

    const negativePlan = computeFirePlan({
      mode: 'individual',
      currentAge: 28,
      investableNetWorthSgd: -20000,
      monthlyIncomeSgd: 5000,
      monthlyExpensesSgd: 0,
      monthlySavingsSgd: 2000,
    });
    expect(negativePlan.status).toBe('reachable');
    expect(negativePlan.fiProgressPct).toBe(0);
    expect(negativePlan.yearsToFi).toBeGreaterThan(0);
  });

  it('reports unreachable_no_progress when savings and growth cannot advance toward FI', () => {
    const plan = computeFirePlan({
      mode: 'individual',
      currentAge: 35,
      investableNetWorthSgd: 50000,
      monthlyIncomeSgd: 4000,
      monthlyExpensesSgd: 4500,
      assumptions: {
        expectedNominalReturnPct: 2,
        inflationRatePct: 2,
      },
    });

    expect(plan.status).toBe('unreachable_no_progress');
    expect(plan.yearsToFi).toBeNull();
    expect(plan.projectedFiAge).toBeNull();
    expect(plan.warnings.length).toBeGreaterThan(0);
  });

  it('reports unreachable_horizon when FI exceeds maxHorizonYears', () => {
    const plan = computeFirePlan({
      mode: 'individual',
      currentAge: 30,
      investableNetWorthSgd: 10000,
      monthlyIncomeSgd: 4000,
      monthlyExpensesSgd: 3900,
      assumptions: {
        expectedNominalReturnPct: 2.5,
        inflationRatePct: 2.5,
        maxHorizonYears: 10,
      },
    });

    expect(plan.status).toBe('unreachable_horizon');
    expect(plan.yearsToFi).toBeNull();
    expect(plan.warnings.length).toBeGreaterThan(0);
  });

  it('handles negative real return: reachable below equilibrium, unreachable above it', () => {
    const reachable = computeFirePlan({
      mode: 'individual',
      currentAge: 30,
      investableNetWorthSgd: 50000,
      monthlyIncomeSgd: 6000,
      monthlyExpensesSgd: 2000,
      assumptions: {
        expectedNominalReturnPct: 1,
        inflationRatePct: 4,
        withdrawalRatePct: 4,
        maxHorizonYears: 80,
      },
    });
    expect(reachable.realReturnPct).toBeLessThan(0);
    expect(reachable.status).toBe('reachable');
    expect(reachable.yearsToFi).not.toBeNull();

    const exactRealPct = computeRealReturnPct(1, 4)!;
    const check = projectNetWorthAtYears(50000, 4000, exactRealPct, reachable.yearsToFi!);
    expect(Math.abs(check - 600000)).toBeLessThan(500);

    const unreachable = computeFirePlan({
      mode: 'individual',
      currentAge: 30,
      investableNetWorthSgd: 50000,
      monthlyIncomeSgd: 5000,
      monthlyExpensesSgd: 4500,
      assumptions: {
        expectedNominalReturnPct: 1,
        inflationRatePct: 4,
        withdrawalRatePct: 4,
      },
    });
    expect(unreachable.status).toBe('unreachable_no_progress');
    expect(unreachable.yearsToFi).toBeNull();
    expect(unreachable.warnings.length).toBeGreaterThan(0);
  });

  it('uses exact linear time to FI when real return is 0%', () => {
    const plan = computeFirePlan({
      mode: 'individual',
      currentAge: 30,
      investableNetWorthSgd: 200000,
      monthlyIncomeSgd: 7000,
      monthlyExpensesSgd: 4000,
      assumptions: {
        expectedNominalReturnPct: 2.5,
        inflationRatePct: 2.5,
        withdrawalRatePct: 4,
      },
    });

    // FIRE = 1,200,000; gap = 1,000,000; annual savings = 36,000
    expect(plan.status).toBe('reachable');
    expect(plan.realReturnPct).toBe(0);
    expect(plan.yearsToFi).toBeCloseTo(1000000 / 36000, 2);
  });

  it('returns invalid_inputs cleanly with warnings for bad values', () => {
    const badInputs: FirePlannerInput[] = [
      {
        mode: 'individual',
        currentAge: Number.NaN,
        investableNetWorthSgd: 100000,
        monthlyIncomeSgd: 6000,
        monthlyExpensesSgd: 3000,
      },
      {
        mode: 'individual',
        currentAge: -5,
        investableNetWorthSgd: 100000,
        monthlyIncomeSgd: 6000,
        monthlyExpensesSgd: 3000,
      },
      {
        mode: 'individual',
        currentAge: 30,
        investableNetWorthSgd: 100000,
        monthlyIncomeSgd: 6000,
        monthlyExpensesSgd: 3000,
        assumptions: { withdrawalRatePct: 0 },
      },
      {
        mode: 'individual',
        currentAge: 30,
        investableNetWorthSgd: 100000,
        monthlyIncomeSgd: 6000,
        monthlyExpensesSgd: -100,
      },
      {
        mode: 'individual',
        currentAge: 30,
        investableNetWorthSgd: 100000,
        monthlyIncomeSgd: 6000,
        monthlyExpensesSgd: 3000,
        assumptions: { inflationRatePct: -100 },
      },
    ];

    for (const input of badInputs) {
      const result = computeFirePlan(input);
      expect(result.status).toBe('invalid_inputs');
      expect(result.yearsToFi).toBeNull();
      expect(result.trajectory).toEqual([]);
      expect(result.warnings.length).toBeGreaterThan(0);
    }
  });
});

describe('computeFirePlan — individual vs couple household mode', () => {
  it('combines primary and partner values in couple mode and computes partner FI age', () => {
    const partner = Object.freeze({
      currentAge: 29,
      investableNetWorthSgd: 80000,
      monthlyIncomeSgd: 6000,
      monthlyExpensesSgd: 2500,
    });
    const input: FirePlannerInput = Object.freeze({
      mode: 'couple',
      currentAge: 32,
      investableNetWorthSgd: 120000,
      monthlyIncomeSgd: 7500,
      monthlyExpensesSgd: 3500,
      partner,
    });

    const plan = computeFirePlan(input);
    expect(plan.mode).toBe('couple');
    expect(plan.currentNetWorthSgd).toBe(200000);
    expect(plan.monthlyIncomeSgd).toBe(13500);
    expect(plan.monthlyExpensesSgd).toBe(6000);
    expect(plan.monthlySavingsSgd).toBe(7500);
    expect(plan.fireNumberSgd).toBe(1800000);
    expect(plan.partnerAge).toBe(29);
    expect(plan.yearsToFi).not.toBeNull();
    expect(plan.projectedFiAge).toBeCloseTo(32 + plan.yearsToFi!, 2);
    expect(plan.projectedPartnerFiAge).toBeCloseTo(29 + plan.yearsToFi!, 2);
    expect(plan.trajectory[0].partnerAge).toBe(29);
  });

  it('ignores partner completely when mode is individual', () => {
    const partner = {
      currentAge: 29,
      investableNetWorthSgd: 80000,
      monthlyIncomeSgd: 6000,
      monthlyExpensesSgd: 2500,
    };
    const withPartner = computeFirePlan({
      mode: 'individual',
      currentAge: 32,
      investableNetWorthSgd: 120000,
      monthlyIncomeSgd: 7500,
      monthlyExpensesSgd: 3500,
      partner,
    });
    const withoutPartner = computeFirePlan({
      mode: 'individual',
      currentAge: 32,
      investableNetWorthSgd: 120000,
      monthlyIncomeSgd: 7500,
      monthlyExpensesSgd: 3500,
    });

    expect(withPartner).toEqual(withoutPartner);
    expect(withPartner.partnerAge).toBeNull();
    expect(withPartner.projectedPartnerFiAge).toBeNull();
  });

  it('supports couple mode when household totals are already in primary fields', () => {
    const plan = computeFirePlan({
      mode: 'couple',
      currentAge: 33,
      investableNetWorthSgd: 250000,
      monthlyIncomeSgd: 12000,
      monthlyExpensesSgd: 6000,
      partner: { currentAge: 30 },
    });

    expect(plan.currentNetWorthSgd).toBe(250000);
    expect(plan.monthlyIncomeSgd).toBe(12000);
    expect(plan.monthlyExpensesSgd).toBe(6000);
    expect(plan.partnerAge).toBe(30);
    expect(plan.projectedPartnerFiAge).toBeCloseTo(30 + plan.yearsToFi!, 2);
  });
});

describe('solveForTargetRetirementAge & computeFirePlan targetRetirementAge', () => {
  it('solves required monthly savings and required real/nominal return when target is earlier than projected FI', () => {
    const realReturnPct = computeRealReturnPct(6.5, 2.5)!;
    const solve = solveForTargetRetirementAge({
      currentAge: 32,
      targetRetirementAge: 45,
      currentNetWorthSgd: 120000,
      monthlySavingsSgd: 3500,
      fireNumberSgd: 1200000,
      realReturnPct,
      inflationRatePct: 2.5,
    });

    expect(solve.feasible).toBe(false);
    expect(solve.alreadyMetAtTargetAge).toBe(false);
    expect(solve.gapAtTargetSgd).toBeGreaterThan(0);
    expect(solve.requiredMonthlySavingsSgd).not.toBeNull();
    expect(solve.requiredMonthlySavingsSgd!).toBeGreaterThan(3500);
    expect(solve.additionalMonthlySavingsSgd!).toBeCloseTo(
      solve.requiredMonthlySavingsSgd! - 3500,
      2,
    );

    const checkSavings = projectNetWorthAtYears(
      120000,
      solve.requiredMonthlySavingsSgd!,
      realReturnPct,
      13,
    );
    expect(Math.abs(checkSavings - 1200000)).toBeLessThan(5);

    expect(solve.requiredRealReturnPct).not.toBeNull();
    expect(solve.requiredRealReturnPct!).toBeGreaterThan(realReturnPct);
    const checkReturn = projectNetWorthAtYears(
      120000,
      3500,
      solve.requiredRealReturnPct!,
      13,
    );
    expect(Math.abs(checkReturn - 1200000)).toBeLessThan(50);

    const expectedNominal =
      ((1 + solve.requiredRealReturnPct! / 100) * (1 + 2.5 / 100) - 1) * 100;
    expect(solve.requiredNominalReturnPct!).toBeCloseTo(expectedNominal, 1);

    const plan = computeFirePlan({
      mode: 'individual',
      currentAge: 32,
      investableNetWorthSgd: 120000,
      monthlyIncomeSgd: 7500,
      monthlyExpensesSgd: 4000,
      targetRetirementAge: 45,
    });
    expect(plan.targetSolve).not.toBeNull();
    expect(plan.targetSolve!.feasible).toBe(false);
  });

  it('marks later target retirement age as feasible with non-positive additional savings', () => {
    const realReturnPct = computeRealReturnPct(6.5, 2.5)!;
    const solve = solveForTargetRetirementAge({
      currentAge: 32,
      targetRetirementAge: 60,
      currentNetWorthSgd: 120000,
      monthlySavingsSgd: 3500,
      fireNumberSgd: 1200000,
      realReturnPct,
      inflationRatePct: 2.5,
    });

    expect(solve.feasible).toBe(true);
    expect(solve.alreadyMetAtTargetAge).toBe(true);
    expect(solve.gapAtTargetSgd).toBeLessThanOrEqual(0);
    expect(solve.additionalMonthlySavingsSgd!).toBeLessThanOrEqual(0);
  });

  it('handles Coast FIRE case where existing portfolio alone hits target', () => {
    const solve = solveForTargetRetirementAge({
      currentAge: 30,
      targetRetirementAge: 60,
      currentNetWorthSgd: 500000,
      monthlySavingsSgd: 2000,
      fireNumberSgd: 1200000,
      realReturnPct: 4,
      inflationRatePct: 2.5,
    });

    expect(solve.feasible).toBe(true);
    expect(solve.requiredMonthlySavingsSgd).toBe(0);
    expect(solve.additionalMonthlySavingsSgd).toBe(-2000);
  });

  it('handles targetRetirementAge <= currentAge without NaN or Infinity', () => {
    const unmet = solveForTargetRetirementAge({
      currentAge: 40,
      targetRetirementAge: 38,
      currentNetWorthSgd: 100000,
      monthlySavingsSgd: 3000,
      fireNumberSgd: 1200000,
      realReturnPct: 4,
      inflationRatePct: 2.5,
    });
    expect(unmet.yearsAvailable).toBe(0);
    expect(unmet.feasible).toBe(false);
    expect(unmet.requiredMonthlySavingsSgd).toBeNull();
    expect(unmet.requiredRealReturnPct).toBeNull();
    expect(unmet.requiredNominalReturnPct).toBeNull();

    const met = solveForTargetRetirementAge({
      currentAge: 40,
      targetRetirementAge: 40,
      currentNetWorthSgd: 1200000,
      monthlySavingsSgd: 0,
      fireNumberSgd: 1200000,
      realReturnPct: 4,
      inflationRatePct: 2.5,
    });
    expect(met.yearsAvailable).toBe(0);
    expect(met.feasible).toBe(true);
    expect(met.alreadyMetAtTargetAge).toBe(true);
  });

  it('returns null required return when >100% real annual return would be required', () => {
    const solve = solveForTargetRetirementAge({
      currentAge: 35,
      targetRetirementAge: 36,
      currentNetWorthSgd: 10000,
      monthlySavingsSgd: 1000,
      fireNumberSgd: 1200000,
      realReturnPct: 4,
      inflationRatePct: 2.5,
    });

    expect(solve.feasible).toBe(false);
    expect(solve.requiredRealReturnPct).toBeNull();
    expect(solve.requiredNominalReturnPct).toBeNull();
    expect(solve.requiredMonthlySavingsSgd).not.toBeNull();
    expect(Number.isFinite(solve.requiredMonthlySavingsSgd!)).toBe(true);
  });
});

describe('buildFireInputFromAggregates', () => {
  it('defaults to liquidNetWorthSgd (excluding CPF/SRS) and net surplus savings', () => {
    const input = buildFireInputFromAggregates(makeMonthlySummary(), makeNetWorthSummary(), {
      currentAge: 31,
    });

    expect(input.mode).toBe('individual');
    expect(input.investableNetWorthSgd).toBe(140000);
    expect(input.monthlyIncomeSgd).toBe(8000);
    expect(input.monthlyExpensesSgd).toBe(4000);
    expect(input.monthlySavingsSgd).toBe(4000);
  });

  it('includes retirementSgd only when includeRetirementWealth is true', () => {
    const input = buildFireInputFromAggregates(makeMonthlySummary(), makeNetWorthSummary(), {
      currentAge: 31,
      includeRetirementWealth: true,
    });
    expect(input.investableNetWorthSgd).toBe(260000);
  });

  it('falls back to cash + investments - liabilities when liquidNetWorthSgd is omitted', () => {
    const input = buildFireInputFromAggregates(
      makeMonthlySummary(),
      makeNetWorthSummary({ liquidNetWorthSgd: undefined }),
      { currentAge: 31 },
    );
    expect(input.investableNetWorthSgd).toBe(140000);
  });

  it('supports explicit_savings source', () => {
    const input = buildFireInputFromAggregates(makeMonthlySummary(), makeNetWorthSummary(), {
      currentAge: 31,
      savingsSource: 'explicit_savings',
    });
    expect(input.monthlySavingsSgd).toBe(2500);
  });

  it('averages multiple MonthlySummary entries and handles empty array cleanly', () => {
    const multi = buildFireInputFromAggregates(
      [
        makeMonthlySummary({ totalIncomeSgd: 6000, totalExpensesSgd: 3000, totalSavingsSgd: 2000 }),
        makeMonthlySummary({ totalIncomeSgd: 9000, totalExpensesSgd: 4500, totalSavingsSgd: 3000 }),
        makeMonthlySummary({ totalIncomeSgd: 9000, totalExpensesSgd: 4500, totalSavingsSgd: 4000 }),
      ],
      makeNetWorthSummary(),
      { currentAge: 31, savingsSource: 'explicit_savings' },
    );
    expect(multi.monthlyIncomeSgd).toBe(8000);
    expect(multi.monthlyExpensesSgd).toBe(4000);
    expect(multi.monthlySavingsSgd).toBe(3000);

    const empty = buildFireInputFromAggregates([], makeNetWorthSummary(), { currentAge: 31 });
    expect(empty.monthlyIncomeSgd).toBe(0);
    expect(empty.monthlyExpensesSgd).toBe(0);
    expect(empty.monthlySavingsSgd).toBe(0);
    expect(Number.isNaN(empty.monthlyIncomeSgd)).toBe(false);
  });

  it('feeds directly into computeFirePlan end-to-end', () => {
    const input = buildFireInputFromAggregates(makeMonthlySummary(), makeNetWorthSummary(), {
      currentAge: 31,
      targetRetirementAge: 48,
    });
    const plan = computeFirePlan(input);
    expect(plan.status).toBe('reachable');
    expect(plan.fireNumberSgd).toBe(1200000);
    expect(plan.targetSolve).not.toBeNull();
  });
});
