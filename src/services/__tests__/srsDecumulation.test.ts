import { describe, expect, it } from 'vitest';
import {
  SG_SRS_STATUTORY_RETIREMENT_AGE_FROM_JUL_2026,
  SG_SRS_WITHDRAWAL_RULES_META,
  computeSrsWithdrawalTax,
  projectSrsDecumulation,
  type SrsDecumulationInput,
} from '../srsDecumulation';

describe('SRS reference metadata', () => {
  it('pins the IRAS source and 64 statutory retirement age from 1 Jul 2026', () => {
    expect(SG_SRS_STATUTORY_RETIREMENT_AGE_FROM_JUL_2026).toBe(64);
    expect(SG_SRS_WITHDRAWAL_RULES_META.sourceName).toContain('IRAS');
    expect(SG_SRS_WITHDRAWAL_RULES_META.sourceUrl.startsWith('https://www.iras.gov.sg/')).toBe(true);
    expect(SG_SRS_WITHDRAWAL_RULES_META.verifiedOn).toBe('2026-12-26');
  });
});

describe('computeSrsWithdrawalTax', () => {
  it('taxes 50% of a penalty-free withdrawal with no 5% penalty', () => {
    const result = computeSrsWithdrawalTax({
      withdrawalSgd: 40000,
      isEarly: false,
      otherChargeableIncomeSgd: 0,
    });
    expect(result).not.toBeNull();
    expect(result!.taxablePct).toBe(50);
    expect(result!.taxableAmountSgd).toBe(20000);
    expect(result!.penaltyPct).toBe(0);
    expect(result!.penaltySgd).toBe(0);
    expect(result!.estimatedIncrementalTaxSgd).toBe(0);
    expect(result!.netWithdrawalSgd).toBe(40000);
  });

  it('adds the taxable withdrawal to other chargeable income at resident rates', () => {
    const result = computeSrsWithdrawalTax({
      withdrawalSgd: 40000,
      isEarly: false,
      otherChargeableIncomeSgd: 100000,
    });
    expect(result).not.toBeNull();
    expect(result!.taxableAmountSgd).toBe(20000);
    expect(result!.estimatedIncrementalTaxSgd).toBe(2300);
    expect(result!.marginalRatePct).toBe(15);
    expect(result!.netWithdrawalSgd).toBe(37700);
  });

  it('taxes early withdrawals at 100% and applies the 5% penalty', () => {
    const result = computeSrsWithdrawalTax({
      withdrawalSgd: 40000,
      isEarly: true,
      otherChargeableIncomeSgd: 0,
    });
    expect(result).not.toBeNull();
    expect(result!.taxablePct).toBe(100);
    expect(result!.taxableAmountSgd).toBe(40000);
    expect(result!.penaltyPct).toBe(5);
    expect(result!.penaltySgd).toBe(2000);
    expect(result!.estimatedIncrementalTaxSgd).toBe(550);
    expect(result!.netWithdrawalSgd).toBe(37450);
  });

  it('handles zero withdrawal and rejects invalid inputs', () => {
    const zero = computeSrsWithdrawalTax({ withdrawalSgd: 0, isEarly: false });
    expect(zero).not.toBeNull();
    expect(zero!.netWithdrawalSgd).toBe(0);
    expect(zero!.marginalRatePct).toBe(0);

    expect(computeSrsWithdrawalTax({ withdrawalSgd: -1, isEarly: false })).toBeNull();
    expect(computeSrsWithdrawalTax({ withdrawalSgd: Number.NaN, isEarly: false })).toBeNull();
    expect(
      computeSrsWithdrawalTax({ withdrawalSgd: 1000, isEarly: false, otherChargeableIncomeSgd: -5 }),
    ).toBeNull();
  });
});

describe('projectSrsDecumulation', () => {
  it('reproduces the IRAS S$40k over 10 years example with zero tax', () => {
    const input: SrsDecumulationInput = Object.freeze({
      srsBalanceSgd: 400000,
      withdrawalStartAge: 64,
      annualWithdrawalSgd: 40000,
      otherChargeableIncomeSgd: 0,
    });
    const result = projectSrsDecumulation(input);

    expect(result.beta).toBe(true);
    expect(result.educationalOnly).toBe(true);
    expect(result.status).toBe('ok');
    expect(result.rows).toHaveLength(10);
    expect(result.rows.map((r) => r.age)).toEqual([64, 65, 66, 67, 68, 69, 70, 71, 72, 73]);
    for (const row of result.rows) {
      expect(row.withdrawalType).toBe('penalty_free');
      expect(row.taxablePct).toBe(50);
      expect(row.taxableAmountSgd).toBe(20000);
      expect(row.penaltySgd).toBe(0);
      expect(row.estimatedIncrementalTaxSgd).toBe(0);
      expect(row.netCashSgd).toBe(40000);
    }
    expect(result.summary.totalWithdrawalsSgd).toBe(400000);
    expect(result.summary.totalTaxableAmountSgd).toBe(200000);
    expect(result.summary.totalPenaltySgd).toBe(0);
    expect(result.summary.totalEstimatedTaxSgd).toBe(0);
    expect(result.summary.totalNetCashSgd).toBe(400000);
    expect(result.summary.firstPenaltyFreeAge).toBe(64);
    expect(result.summary.penaltyFreeWindowEndAge).toBe(73);
    expect(result.summary.deemedWithdrawalSgd).toBe(0);
    expect(result.summary.endingBalanceSgd).toBe(0);
    expect(result.disclaimer.toLowerCase()).toContain('not financial advice');
    expect(result.sources.length).toBeGreaterThan(0);
  });

  it('applies early-withdrawal tax and penalty before the prescribed age, then normal treatment', () => {
    const result = projectSrsDecumulation({
      srsBalanceSgd: 200000,
      withdrawalStartAge: 60,
      prescribedRetirementAge: 64,
      annualWithdrawalSgd: 40000,
    });

    expect(result.status).toBe('ok');
    expect(result.rows).toHaveLength(5);
    const earlyRows = result.rows.slice(0, 4);
    expect(earlyRows.map((r) => r.age)).toEqual([60, 61, 62, 63]);
    for (const row of earlyRows) {
      expect(row.withdrawalType).toBe('early');
      expect(row.taxablePct).toBe(100);
      expect(row.taxableAmountSgd).toBe(40000);
      expect(row.penaltyPct).toBe(5);
      expect(row.penaltySgd).toBe(2000);
      expect(row.estimatedIncrementalTaxSgd).toBe(550);
      expect(row.netCashSgd).toBe(37450);
    }
    const normalRow = result.rows[4];
    expect(normalRow.age).toBe(64);
    expect(normalRow.withdrawalType).toBe('penalty_free');
    expect(normalRow.taxableAmountSgd).toBe(20000);
    expect(normalRow.penaltySgd).toBe(0);
    expect(normalRow.netCashSgd).toBe(40000);
    expect(result.summary.totalPenaltySgd).toBe(8000);
    expect(result.summary.totalEstimatedTaxSgd).toBe(2200);
    expect(result.summary.firstPenaltyFreeAge).toBe(64);
    expect(result.warnings.join(' ').toLowerCase()).toMatch(/early/);
  });

  it('deems the remaining balance withdrawn at 50% taxable after the 10-year window', () => {
    const result = projectSrsDecumulation({
      srsBalanceSgd: 400000,
      withdrawalStartAge: 64,
      annualWithdrawalSgd: 20000,
      otherChargeableIncomeSgd: 0,
    });

    expect(result.rows).toHaveLength(11);
    expect(result.rows.slice(0, 10).every((r) => r.endingBalanceSgd > 0)).toBe(true);
    const deemed = result.rows[10];
    expect(deemed.age).toBe(74);
    expect(deemed.withdrawalType).toBe('deemed_window_end');
    expect(deemed.withdrawalSgd).toBe(200000);
    expect(deemed.taxablePct).toBe(50);
    expect(deemed.taxableAmountSgd).toBe(100000);
    expect(deemed.penaltySgd).toBe(0);
    expect(deemed.estimatedIncrementalTaxSgd).toBe(5650);
    expect(deemed.netCashSgd).toBe(194350);
    expect(deemed.endingBalanceSgd).toBe(0);
    expect(result.summary.deemedWithdrawalSgd).toBe(200000);
    expect(result.summary.endingBalanceSgd).toBe(0);
    expect(result.warnings.join(' ').toLowerCase()).toMatch(/deemed|10-year/);
  });

  it('derives a level annual withdrawal over the window when no amount is supplied', () => {
    const result = projectSrsDecumulation({
      srsBalanceSgd: 120000,
      withdrawalStartAge: 64,
      otherChargeableIncomeSgd: 100000,
    });

    expect(result.assumptions.withdrawalMode).toBe('level_window');
    expect(result.assumptions.plannedAnnualWithdrawalSgd).toBe(12000);
    expect(result.rows).toHaveLength(10);
    expect(result.rows[0].withdrawalSgd).toBe(12000);
    expect(result.rows[0].taxableAmountSgd).toBe(6000);
    expect(result.rows[0].estimatedIncrementalTaxSgd).toBe(690);
    expect(result.rows[0].netCashSgd).toBe(11310);
    expect(result.summary.endingBalanceSgd).toBe(0);
    expect(result.summary.totalWithdrawalsSgd).toBe(120000);
  });

  it('delays default level withdrawals to the prescribed age to avoid early penalties', () => {
    const result = projectSrsDecumulation({
      srsBalanceSgd: 120000,
      withdrawalStartAge: 58,
      prescribedRetirementAge: 64,
    });
    expect(result.rows[0].age).toBe(64);
    expect(result.rows.every((r) => r.withdrawalType === 'penalty_free')).toBe(true);
    expect(result.warnings.join(' ').toLowerCase()).toMatch(/delay|prescribed/);
  });

  it('supports annual growth while withdrawing over the window', () => {
    const result = projectSrsDecumulation({
      srsBalanceSgd: 100000,
      withdrawalStartAge: 64,
      annualGrowthPct: 4,
    });
    expect(result.status).toBe('ok');
    expect(result.rows).toHaveLength(10);
    expect(result.rows[0].growthSgd).toBe(4000);
    expect(result.rows[0].withdrawalSgd).toBeCloseTo(12329.09, 2);
    expect(result.summary.totalWithdrawalsSgd).toBeGreaterThan(100000);
    expect(result.summary.endingBalanceSgd).toBe(0);
    expect(result.summary.totalWithdrawalsSgd).toBeCloseTo(100000 + result.rows.reduce((s, r) => s + r.growthSgd, 0) - 0, 2);
  });

  it('handles zero balance cleanly with an empty schedule', () => {
    const result = projectSrsDecumulation({ srsBalanceSgd: 0, withdrawalStartAge: 64 });
    expect(result.status).toBe('ok');
    expect(result.rows).toEqual([]);
    expect(result.summary.totalWithdrawalsSgd).toBe(0);
    expect(result.summary.endingBalanceSgd).toBe(0);
  });

  it('returns invalid_inputs with empty schedule for bad values', () => {
    const badBalance = projectSrsDecumulation({ srsBalanceSgd: -1, withdrawalStartAge: 64 });
    expect(badBalance.status).toBe('invalid_inputs');
    expect(badBalance.rows).toEqual([]);
    expect(badBalance.warnings.length).toBeGreaterThan(0);

    const badAge = projectSrsDecumulation({ srsBalanceSgd: 100000, withdrawalStartAge: 17 });
    expect(badAge.status).toBe('invalid_inputs');

    const badWindow = projectSrsDecumulation({
      srsBalanceSgd: 100000,
      withdrawalStartAge: 64,
      withdrawalWindowYears: 11,
    });
    expect(badWindow.status).toBe('invalid_inputs');

    const badGrowth = projectSrsDecumulation({
      srsBalanceSgd: 100000,
      withdrawalStartAge: 64,
      annualGrowthPct: -100,
    });
    expect(badGrowth.status).toBe('invalid_inputs');

    const zeroAnnual = projectSrsDecumulation({
      srsBalanceSgd: 100000,
      withdrawalStartAge: 64,
      annualWithdrawalSgd: 0,
    });
    expect(zeroAnnual.status).toBe('invalid_inputs');
    expect(zeroAnnual.warnings.length).toBeGreaterThan(0);
  });
});
